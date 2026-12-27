import express from 'express';
import {
  type DuplicatePolicy,
  type IngestionChannel,
  resolveIngestionSchema,
} from '../../../src/data/ingestionSchemas';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { requireActiveSubscription, requireTokenQuota } from '../middleware/gates';
import { rateLimit } from '../middleware/rateLimit';
import { extractStructuredFieldsWithGemini } from '../services/ingestionAi';
import {
  MAX_BATCH_ROWS,
  authenticateIngestionApiKey,
  createIngestionApiKey,
  deleteServiceRecord,
  isTargetAllowedByKey,
  listIngestionApiKeys,
  listIngestionBatches,
  listServiceRecords,
  revokeIngestionApiKey,
  runIngestionBatch,
  type IngestRowInput,
} from '../services/ingestionEngine';

export const ingestRouter = express.Router();

const webhookRateLimit = rateLimit({
  keyPrefix: 'ingest-webhook',
  maxRequests: 120,
  windowSeconds: 60,
});

const extractRateLimit = rateLimit({
  keyPrefix: 'ingest-ai-extract',
  maxRequests: 20,
  windowSeconds: 60,
});

const batchRateLimit = rateLimit({
  keyPrefix: 'ingest-batch',
  maxRequests: 40,
  windowSeconds: 60,
});

function parseDuplicatePolicy(raw: unknown): DuplicatePolicy {
  if (raw === 'update' || raw === 'create' || raw === 'skip') return raw;
  return 'skip';
}

function normalizeRowsInput(body: Record<string, unknown>): IngestRowInput[] {
  const rawList = Array.isArray(body.records)
    ? body.records
    : Array.isArray(body.rows)
      ? body.rows
      : body.payload && typeof body.payload === 'object'
        ? [{ payload: body.payload, idempotencyKey: body.idempotencyKey, attachments: body.attachments, location: body.location }]
        : body.record && typeof body.record === 'object'
          ? [body.record]
          : [];

  return rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item) => {
      if (item.payload && typeof item.payload === 'object' && !Array.isArray(item.payload)) {
        return {
          payload: item.payload as Record<string, unknown>,
          idempotencyKey: typeof item.idempotencyKey === 'string' ? item.idempotencyKey : undefined,
          attachments: item.attachments,
          location: item.location,
        };
      }
      return {
        payload: item,
        idempotencyKey: typeof item.idempotencyKey === 'string' ? item.idempotencyKey : undefined,
        attachments: item.attachments,
        location: item.location,
      };
    });
}

// ---------------------------------------------------------------------------
// 1. External API / Webhook / IoT endpoint (scoped API key, no JWT/CSRF)
// ---------------------------------------------------------------------------
ingestRouter.post(
  '/webhook',
  webhookRateLimit,
  asyncHandler(async (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerKey =
      typeof req.headers['x-ingest-api-key'] === 'string' ? req.headers['x-ingest-api-key'].trim() : '';
    const rawKey = bearer || headerKey;

    if (!rawKey) {
      res.status(401).json({
        error: 'Ingestion key required (Authorization: Bearer <key> or x-ingest-api-key).',
      });
      return;
    }

    const verified = await authenticateIngestionApiKey(rawKey);
    if (!verified.ok) {
      const failure = verified as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : '';
    if (!targetId) {
      res.status(400).json({ error: 'targetId field is required.' });
      return;
    }

    const schema = resolveIngestionSchema(targetId);
    if (!schema) {
      res.status(400).json({ error: `Unknown ingestion target: ${targetId}` });
      return;
    }

    if (!isTargetAllowedByKey(verified.key, schema.targetId)) {
      res.status(403).json({
        error: `This API key is not authorized to write to "${schema.label}".`,
      });
      return;
    }

    const rows = normalizeRowsInput(body);
    if (rows.length === 0) {
      res.status(400).json({ error: 'Provide a record/payload object or a records array.' });
      return;
    }
    if (rows.length > MAX_BATCH_ROWS) {
      res.status(400).json({ error: `Maximum ${MAX_BATCH_ROWS} records per request.` });
      return;
    }

    // Optional single-request idempotency header
    const headerIdem =
      typeof req.headers['x-idempotency-key'] === 'string'
        ? req.headers['x-idempotency-key'].trim()
        : '';
    if (headerIdem && rows.length === 1 && !rows[0].idempotencyKey) {
      rows[0].idempotencyKey = headerIdem;
    }

    const dryRun = Boolean(body.dryRun);
    const duplicatePolicy = parseDuplicatePolicy(body.duplicatePolicy);

    const result = await runIngestionBatch({
      tenantId: verified.tenantId,
      actorId: `apikey:${verified.key.id}`,
      actorName: `API · ${verified.key.label}`,
      channel: 'api_webhook',
      targetId: schema.targetId,
      rows,
      duplicatePolicy,
      dryRun,
      fileName: null,
    });

    res.status(result.batch.status === 'failed' && !dryRun ? 422 : 200).json({
      ok: result.batch.status !== 'failed',
      dryRun,
      batch: result.batch,
      preview: result.preview,
      touchedClaims: result.touchedClaims,
      touchedInventory: result.touchedInventory,
    });
  })
);

// ---------------------------------------------------------------------------
// 2. Authenticated Web routes (JWT + Tenant + Active Subscription)
// ---------------------------------------------------------------------------
ingestRouter.use(authenticateToken, requireTenant, requireActiveSubscription);

// List ingested records (all authenticated roles including Viewer)
ingestRouter.get(
  '/records',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const records = await listServiceRecords(req.auth!.tenantId, {
      targetId: typeof req.query.targetId === 'string' ? req.query.targetId : undefined,
      serviceId: typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined,
      rubriqueId: typeof req.query.rubriqueId === 'string' ? req.query.rubriqueId : undefined,
      channel: typeof req.query.channel === 'string' ? req.query.channel : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    res.json({ records });
  })
);

// List ingestion batches (all authenticated roles)
ingestRouter.get(
  '/batches',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    const batches = await listIngestionBatches(req.auth!.tenantId, limit);
    res.json({ batches });
  })
);

// Single field technician submission (Owner, Admin, Operator, Member)
ingestRouter.post(
  '/submit',
  requireRole('Owner', 'Admin', 'Operator', 'Member'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : '';
    const schema = resolveIngestionSchema(targetId);
    if (!schema) {
      res.status(400).json({ error: 'Invalid or missing ingestion target.' });
      return;
    }

    const payload =
      body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : null;
    if (!payload) {
      res.status(400).json({ error: 'Missing form payload.' });
      return;
    }

    const channelRaw = body.channel;
    const channel: IngestionChannel = channelRaw === 'ai_extract' ? 'ai_extract' : 'field_mobile';
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : undefined;
    const duplicatePolicy = parseDuplicatePolicy(body.duplicatePolicy ?? 'create');

    const result = await runIngestionBatch({
      tenantId: req.auth!.tenantId,
      actorId: req.auth!.sub,
      actorName: req.auth!.name || req.auth!.email || 'Technician',
      actorEmail: req.auth!.email,
      channel,
      targetId: schema.targetId,
      rows: [
        {
          payload,
          idempotencyKey,
          attachments: body.attachments,
          location: body.location,
        },
      ],
      duplicatePolicy,
      dryRun: false,
    });

    if (result.batch.errorCount > 0 && result.batch.createdCount + result.batch.updatedCount === 0) {
      const firstErr = result.batch.errors[0]?.message ?? 'Validation rejected.';
      res.status(400).json({ error: firstErr, errors: result.batch.errors });
      return;
    }

    res.status(201).json({
      ok: true,
      batch: result.batch,
      record: result.createdRecords[0] ?? null,
      refId: result.batch.createdRefs[0] ?? null,
      touchedClaims: result.touchedClaims,
      touchedInventory: result.touchedInventory,
    });
  })
);

// Bulk import & dry-run validation (Owner, Admin ONLY)
ingestRouter.post(
  '/batch',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  batchRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : '';
    const schema = resolveIngestionSchema(targetId);
    if (!schema) {
      res.status(400).json({ error: 'Invalid import target.' });
      return;
    }

    const rows = normalizeRowsInput(body);
    if (rows.length === 0) {
      res.status(400).json({ error: 'No valid rows submitted.' });
      return;
    }
    if (rows.length > MAX_BATCH_ROWS) {
      res.status(400).json({ error: `A batch cannot exceed ${MAX_BATCH_ROWS} rows.` });
      return;
    }

    const dryRun = Boolean(body.dryRun);
    const duplicatePolicy = parseDuplicatePolicy(body.duplicatePolicy);
    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 160)
        : null;

    const result = await runIngestionBatch({
      tenantId: req.auth!.tenantId,
      actorId: req.auth!.sub,
      actorName: req.auth!.name || req.auth!.email || 'Administrator',
      actorEmail: req.auth!.email,
      channel: 'file_import',
      targetId: schema.targetId,
      rows,
      duplicatePolicy,
      dryRun,
      fileName,
    });

    res.json({
      ok: true,
      dryRun,
      batch: result.batch,
      preview: result.preview,
      touchedClaims: result.touchedClaims,
      touchedInventory: result.touchedInventory,
    });
  })
);

// AI extraction from PDF or photo (Owner, Admin, Operator, Member)
ingestRouter.post(
  '/extract',
  requireRole('Owner', 'Admin', 'Operator', 'Member'),
  csrfProtection,
  requireTokenQuota,
  extractRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : '';
    const schema = resolveIngestionSchema(targetId);
    if (!schema) {
      res.status(400).json({ error: 'Invalid extraction target.' });
      return;
    }
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const base64Data = typeof body.base64Data === 'string' ? body.base64Data : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 140) : undefined;
    const hint = typeof body.hint === 'string' ? body.hint.slice(0, 300) : undefined;

    const outcome = await extractStructuredFieldsWithGemini({
      schema,
      mimeType,
      base64Data,
      fileName,
      hint,
    });

    if (!outcome.ok) {
      const failure = outcome as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    res.json(outcome);
  })
);

// Delete an ingested service record (Owner, Admin ONLY)
ingestRouter.delete(
  '/records/:id',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const removed = await deleteServiceRecord(req.auth!.tenantId, req.params.id, req.auth!.sub);
    if (!removed) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

// Scoped API keys management (Owner, Admin ONLY)
ingestRouter.get(
  '/api-keys',
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const keys = await listIngestionApiKeys(req.auth!.tenantId);
    res.json({ keys });
  })
);

ingestRouter.post(
  '/api-keys',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const label = typeof body.label === 'string' ? body.label : '';
    const allowedTargets = Array.isArray(body.allowedTargets)
      ? body.allowedTargets.filter((t): t is string => typeof t === 'string')
      : ['*'];
    const expiresInDays =
      typeof body.expiresInDays === 'number' && Number.isFinite(body.expiresInDays)
        ? body.expiresInDays
        : null;

    try {
      const created = await createIngestionApiKey({
        tenantId: req.auth!.tenantId,
        label,
        allowedTargets,
        expiresInDays,
        actorId: req.auth!.sub,
        actorName: req.auth!.name || req.auth!.email || 'Administrator',
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Error creating key.' });
    }
  })
);

ingestRouter.delete(
  '/api-keys/:id',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const revoked = await revokeIngestionApiKey(req.auth!.tenantId, req.params.id, req.auth!.sub);
    if (!revoked) {
      res.status(404).json({ error: 'Key not found.' });
      return;
    }
    res.json({ ok: true });
  })
);
