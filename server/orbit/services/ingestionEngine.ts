import crypto from 'node:crypto';
import {
  type DuplicatePolicy,
  type IngestionApiKeyRecord,
  type IngestionApiKeySummary,
  type IngestionAttachment,
  type IngestionBatch,
  type IngestionBatchError,
  type IngestionChannel,
  type IngestionLocation,
  type ServiceRecord,
  resolveIngestionSchema,
  validateAndNormalizeRow,
} from '../../../src/data/ingestionSchemas';
import {
  type CafmClaim,
  type ClaimImpact,
  type ClaimUrgency,
  computePriorityFromMatrix,
  computeSlaDeadlines,
  normalizeCafmSettings,
} from '../../../src/data/cafmClaims';
import {
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementKind,
  formatInventoryTimestamp,
  generateNextSku,
  normalizeInventorySettings,
} from '../../../src/data/inventoryStock';
import { isPaidSubscriptionExpired } from '../middleware/gates';
import {
  getOrInitTenantWorkspace,
  loadStore,
  recordAuditLog,
  withStoreTransaction,
  type TenantWorkspaceState,
} from '../store';

export const MAX_BATCH_ROWS = 1000;
const MAX_STORED_RECORDS = 1500;
const MAX_STORED_BATCHES = 200;
const MAX_IDEMPOTENCY_KEYS = 3000;
const MAX_ATTACHMENTS_PER_ROW = 4;
const MAX_ATTACHMENT_DATAURL_CHARS = 2_600_000;

const VALID_IMPACTS = new Set<ClaimImpact>(['critical', 'high', 'medium', 'low']);
const VALID_URGENCIES = new Set<ClaimUrgency>(['immediate', 'urgent', 'normal', 'planned']);
const VALID_IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;

export interface IngestRowInput {
  payload: Record<string, unknown>;
  idempotencyKey?: string;
  attachments?: unknown;
  location?: unknown;
}

export interface IngestBatchParams {
  tenantId: string;
  actorId: string;
  actorName: string;
  actorEmail?: string;
  channel: IngestionChannel;
  targetId: string;
  rows: IngestRowInput[];
  duplicatePolicy?: DuplicatePolicy;
  dryRun?: boolean;
  fileName?: string | null;
}

export interface IngestBatchResult {
  batch: IngestionBatch;
  preview: Array<{
    rowIndex: number;
    action: 'create' | 'update' | 'skip' | 'error';
    summary: string;
    refId?: string;
    warnings: string[];
    errors: Array<{ field: string; message: string }>;
  }>;
  createdRecords: ServiceRecord[];
  touchedClaims: boolean;
  touchedInventory: boolean;
}

function ensureIngestionWorkspace(workspace: TenantWorkspaceState) {
  if (!Array.isArray(workspace.serviceRecords)) workspace.serviceRecords = [];
  if (!Array.isArray(workspace.ingestionBatches)) workspace.ingestionBatches = [];
  if (!Array.isArray(workspace.ingestionApiKeys)) workspace.ingestionApiKeys = [];
  if (!workspace.ingestionIdempotency || typeof workspace.ingestionIdempotency !== 'object') {
    workspace.ingestionIdempotency = {};
  }
  return {
    serviceRecords: workspace.serviceRecords,
    ingestionBatches: workspace.ingestionBatches,
    ingestionApiKeys: workspace.ingestionApiKeys,
    ingestionIdempotency: workspace.ingestionIdempotency,
  };
}

export function sanitizeAttachments(raw: unknown): IngestionAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: IngestionAttachment[] = [];
  for (const item of raw) {
    if (out.length >= MAX_ATTACHMENTS_PER_ROW) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl.trim() : '';
    if (!dataUrl || dataUrl.length > MAX_ATTACHMENT_DATAURL_CHARS) continue;
    if (!VALID_IMAGE_DATA_URL.test(dataUrl)) continue;
    const mimeMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,/i.exec(dataUrl);
    const mimeType = mimeMatch ? mimeMatch[1].toLowerCase().replace('image/jpg', 'image/jpeg') : 'image/jpeg';
    const base64Len = dataUrl.slice(dataUrl.indexOf(',') + 1).length;
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `att-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 120)
          : `photo-${out.length + 1}.jpg`,
      mimeType,
      sizeBytes: Math.round((base64Len * 3) / 4),
      dataUrl,
      capturedAt:
        typeof obj.capturedAt === 'string' && !Number.isNaN(Date.parse(obj.capturedAt))
          ? new Date(obj.capturedAt).toISOString()
          : new Date().toISOString(),
    });
  }
  return out;
}

export function sanitizeLocation(raw: unknown): IngestionLocation | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const accuracy = Number(obj.accuracyMeters);
  return {
    lat: Math.round(lat * 1_000_000) / 1_000_000,
    lng: Math.round(lng * 1_000_000) / 1_000_000,
    accuracyMeters: Number.isFinite(accuracy) && accuracy >= 0 ? Math.round(accuracy) : undefined,
    capturedAt:
      typeof obj.capturedAt === 'string' && !Number.isNaN(Date.parse(obj.capturedAt))
        ? new Date(obj.capturedAt).toISOString()
        : new Date().toISOString(),
  };
}

function asStr(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val.trim() || fallback;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

function asNum(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function pruneIdempotencyMap(map: Record<string, { refId: string; targetId: string; createdAt: string }>) {
  const keys = Object.keys(map);
  if (keys.length <= MAX_IDEMPOTENCY_KEYS) return;
  const sorted = keys.sort((a, b) => Date.parse(map[a].createdAt) - Date.parse(map[b].createdAt));
  const drop = sorted.length - MAX_IDEMPOTENCY_KEYS;
  for (let i = 0; i < drop; i += 1) {
    delete map[sorted[i]];
  }
}

function processBatchAgainstWorkspace(
  workspace: TenantWorkspaceState,
  params: IngestBatchParams,
  mutate: boolean
): IngestBatchResult {
  const schema = resolveIngestionSchema(params.targetId);
  if (!schema) {
    throw new Error(`Unknown ingestion target: ${params.targetId}`);
  }

  const duplicatePolicy: DuplicatePolicy =
    params.duplicatePolicy === 'update' || params.duplicatePolicy === 'create'
      ? params.duplicatePolicy
      : 'skip';

  const ing = ensureIngestionWorkspace(workspace);
  const claims = workspace.claims ?? [];
  const inventory = workspace.inventory ?? [];
  const movements = workspace.inventoryMovements ?? [];
  const cafmSettings = normalizeCafmSettings(workspace.cafmSettings);
  const invSettings = normalizeInventorySettings(workspace.inventorySettings);

  // Clone lookup indices for dry-run so within-batch duplicates are detected accurately
  const seenIdempotency = new Map<string, string>(
    Object.entries(ing.ingestionIdempotency).map(([k, v]) => [k, v.refId])
  );
  const claimByRef = new Map<string, number>();
  claims.forEach((c, idx) => claimByRef.set(c.reference.toUpperCase(), idx));
  const invBySku = new Map<string, number>();
  inventory.forEach((i, idx) => invBySku.set(i.sku.toUpperCase(), idx));
  const assetByTag = new Map<string, number>();
  const invRecordBySku = new Map<string, number>();
  ing.serviceRecords.forEach((r, idx) => {
    if (r.adapterKind === 'asset_360' && r.assetTag) {
      assetByTag.set(r.assetTag.toUpperCase(), idx);
    }
    if (r.adapterKind === 'inventory_item' && r.linkedRef) {
      invRecordBySku.set(r.linkedRef.toUpperCase(), idx);
    }
  });

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const batchId = `bat-${nowMs}-${crypto.randomBytes(3).toString('hex')}`;

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;
  const errors: IngestionBatchError[] = [];
  const createdRefs: string[] = [];
  const createdRecords: ServiceRecord[] = [];
  const preview: IngestBatchResult['preview'] = [];
  let touchedClaims = false;
  let touchedInventory = false;

  const newClaims: CafmClaim[] = [];
  const updatedClaimsMap = new Map<number, CafmClaim>();
  const newItems: InventoryItem[] = [];
  const updatedItemsMap = new Map<number, InventoryItem>();
  const newMovements: InventoryMovement[] = [];
  const newRecords: ServiceRecord[] = [];
  const updatedRecordsMap = new Map<number, ServiceRecord>();

  let maxClaimSeq = claims.reduce((max, c) => {
    const m = c.reference.match(/(\d+)$/);
    const n = m ? Number.parseInt(m[1], 10) : 0;
    return Number.isFinite(n) && n > max ? n : max;
  }, 421);

  const pushPreview = (entry: IngestBatchResult['preview'][number]) => {
    if (preview.length < 150) preview.push(entry);
  };

  for (let i = 0; i < params.rows.length; i += 1) {
    const rowInput = params.rows[i];
    const idemKey =
      typeof rowInput.idempotencyKey === 'string' && rowInput.idempotencyKey.trim()
        ? rowInput.idempotencyKey.trim().slice(0, 120)
        : null;

    if (idemKey && seenIdempotency.has(idemKey)) {
      const existingRef = seenIdempotency.get(idemKey)!;
      skippedCount += 1;
      createdRefs.push(existingRef);
      pushPreview({
        rowIndex: i,
        action: 'skip',
        refId: existingRef,
        summary: `Already synced (${existingRef})`,
        warnings: ['Idempotency key already processed — duplicate skipped.'],
        errors: [],
      });
      continue;
    }

    const validation = validateAndNormalizeRow(schema, rowInput.payload ?? {}, i);
    const data = validation.normalized;
    const rowWarnings = [...validation.warnings];

    if (!validation.valid) {
      errorCount += 1;
      for (const e of validation.errors) {
        errors.push({ rowIndex: i, field: e.field, message: e.message, raw: rowInput.payload });
      }
      pushPreview({
        rowIndex: i,
        action: 'error',
        summary: asStr(data.title || data.name || data.sku || data.assetTag, `Row ${i + 1}`),
        warnings: rowWarnings,
        errors: validation.errors,
      });
      continue;
    }

    const attachments = sanitizeAttachments(rowInput.attachments);
    const location = sanitizeLocation(rowInput.location);
    const recordedAtRaw = asStr(data.recordedAt);
    const recordedAt =
      recordedAtRaw && !Number.isNaN(Date.parse(recordedAtRaw))
        ? new Date(recordedAtRaw).toISOString()
        : nowIso;
    const recordId = `rec-${nowMs}-${i}-${crypto.randomBytes(3).toString('hex')}`;

    const recordIdem = (refId: string) => {
      if (!idemKey) return;
      seenIdempotency.set(idemKey, refId);
      if (mutate) {
        ing.ingestionIdempotency[idemKey] = { refId, targetId: schema.targetId, createdAt: nowIso };
      }
    };

    if (schema.adapterKind === 'cafm_claim') {
      const rawRef = asStr(data.reference).toUpperCase();
      const existingIdx = rawRef ? claimByRef.get(rawRef) : undefined;
      if (existingIdx !== undefined && duplicatePolicy === 'skip') {
        skippedCount += 1;
        pushPreview({
          rowIndex: i,
          action: 'skip',
          refId: rawRef,
          summary: `${rawRef} — already exists (skipped)`,
          warnings: rowWarnings,
          errors: [],
        });
        continue;
      }

      const impactRaw = asStr(data.impact, cafmSettings.defaults.defaultImpact || 'medium').toLowerCase() as ClaimImpact;
      const urgencyRaw = asStr(data.urgency, cafmSettings.defaults.defaultUrgency || 'normal').toLowerCase() as ClaimUrgency;
      const impact: ClaimImpact = VALID_IMPACTS.has(impactRaw) ? impactRaw : 'medium';
      const urgency: ClaimUrgency = VALID_URGENCIES.has(urgencyRaw) ? urgencyRaw : 'normal';
      const category = asStr(data.category, cafmSettings.defaults.defaultCategory || 'HVAC & Climate Control');
      const title = asStr(data.title);
      const description = asStr(data.description);
      const siteName = asStr(data.siteName, cafmSettings.defaults.defaultSite || 'Main Campus');
      const building = asStr(data.building);
      const floor = asStr(data.floor);
      const assetTag = asStr(data.assetTag).toUpperCase();
      const assetName = asStr(data.assetName);
      const assigneeTeam = asStr(data.assigneeTeam) || null;
      const estimatedCostEur = Math.max(0, asNum(data.estimatedCostEur, 0));

      if (existingIdx !== undefined && duplicatePolicy === 'update') {
        const base = updatedClaimsMap.get(existingIdx) ?? claims[existingIdx];
        const nextClaim: CafmClaim = {
          ...base,
          title: title || base.title,
          description: description || base.description,
          category: category || base.category,
          siteName: siteName || base.siteName,
          building: building || base.building,
          floor: floor || base.floor,
          assetTag: assetTag || base.assetTag,
          assetName: assetName || base.assetName,
          estimatedCostEur: estimatedCostEur || base.estimatedCostEur,
          updatedAt: nowIso,
          history: [
            ...base.history,
            {
              id: `evt-${nowMs}-${i}`,
              at: nowIso,
              actor: params.actorName,
              kind: 'comment',
              message: `Updated via ${params.channel} (batch ${batchId}).`,
            },
          ],
        };
        updatedClaimsMap.set(existingIdx, nextClaim);
        touchedClaims = true;
        updatedCount += 1;
        createdRefs.push(nextClaim.reference);
        recordIdem(nextClaim.reference);
        pushPreview({
          rowIndex: i,
          action: 'update',
          refId: nextClaim.reference,
          summary: `${nextClaim.reference} · ${nextClaim.title}`,
          warnings: rowWarnings,
          errors: [],
        });
        continue;
      }

      maxClaimSeq += 1;
      const year = new Date(nowMs).getFullYear();
      const reference = rawRef && !claimByRef.has(rawRef)
        ? rawRef
        : `SR-${year}-${String(maxClaimSeq).padStart(4, '0')}`;
      const priority = computePriorityFromMatrix(impact, urgency);
      const matchedRub = cafmSettings.rubriques.find(
        (r) => r.name.toLowerCase() === category.toLowerCase()
      );
      const sla = computeSlaDeadlines(
        priority,
        nowMs,
        cafmSettings.slaRules,
        matchedRub?.slaOverrideHours ?? cafmSettings.defaults.defaultSlaHours ?? null
      );
      const claim: CafmClaim = {
        id: `clm-${nowMs}-${i}-${crypto.randomBytes(2).toString('hex')}`,
        reference,
        tenantId: params.tenantId,
        title,
        description,
        category,
        priority,
        impact,
        urgency,
        status: assigneeTeam ? 'ASSIGNED' : 'NEW',
        siteName,
        building,
        floor,
        zone: '',
        assetTag,
        assetName,
        requesterName: params.actorName,
        requesterEmail: params.actorEmail ?? '',
        assigneeName: null,
        assigneeTeam: assigneeTeam || matchedRub?.defaultTeam || cafmSettings.defaults.defaultTeam || null,
        workOrderId: null,
        estimatedCostEur,
        actualCostEur: 0,
        slaResponseMinutes: sla.slaResponseMinutes,
        slaResolutionHours: sla.slaResolutionHours,
        slaResponseDueAt: sla.slaResponseDueAt,
        slaResolutionDueAt: sla.slaResolutionDueAt,
        respondedAt: null,
        resolvedAt: null,
        closedAt: null,
        escalated: false,
        rootCause: '',
        resolutionNotes: '',
        csatRating: null,
        aiTriage: null,
        history: [
          {
            id: `evt-${nowMs}-${i}`,
            at: nowIso,
            actor: params.actorName,
            kind: 'created',
            message: `Created via ${params.channel}${attachments.length ? ` (${attachments.length} photo(s))` : ''}.`,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      newClaims.push(claim);
      claimByRef.set(reference.toUpperCase(), -1);
      touchedClaims = true;

      const rec: ServiceRecord = {
        id: recordId,
        tenantId: params.tenantId,
        targetId: schema.targetId,
        adapterKind: 'cafm_claim',
        serviceId: 'patrimoine-cafm-gmao-svc-3',
        rubriqueId: 'patrimoine-cafm-gmao',
        title,
        siteName,
        building,
        floor,
        assetTag,
        recordedAt,
        recordedBy: params.actorName,
        recordedById: params.actorId,
        sourceChannel: params.channel,
        batchId,
        idempotencyKey: idemKey,
        severity: priority === 'P1' ? 'alert' : priority === 'P2' ? 'warning' : 'normal',
        linkedRef: reference,
        payload: { ...data, reference, priority },
        attachments,
        location,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      newRecords.push(rec);
      createdCount += 1;
      createdRefs.push(reference);
      recordIdem(reference);
      pushPreview({
        rowIndex: i,
        action: 'create',
        refId: reference,
        summary: `${reference} (${priority}) · ${title}`,
        warnings: rowWarnings,
        errors: [],
      });
      continue;
    }

    if (schema.adapterKind === 'inventory_item') {
      const name = asStr(data.name);
      const category = asStr(data.category, invSettings.defaultCategory || 'HVAC Spare Parts');
      const matchedCat = invSettings.categories.find(
        (c) => c.name.toLowerCase() === category.toLowerCase()
      );
      const allKnownItems = [...inventory, ...newItems];
      const rawSku = asStr(data.sku).toUpperCase();
      const existingIdx = rawSku ? invBySku.get(rawSku) : undefined;

      if (existingIdx !== undefined && duplicatePolicy === 'skip') {
        skippedCount += 1;
        pushPreview({
          rowIndex: i,
          action: 'skip',
          refId: rawSku,
          summary: `${rawSku} — already in stock (skipped)`,
          warnings: rowWarnings,
          errors: [],
        });
        continue;
      }

      const quantity = Math.max(0, Math.round(asNum(data.quantity, 0)));
      const minThreshold = Math.max(
        0,
        Math.round(asNum(data.minThreshold, invSettings.defaultMinThreshold || 5))
      );
      const unitCostEur = Math.max(0, Math.round(asNum(data.unitCostEur, 0) * 100) / 100);
      const locationStr = asStr(data.location, invSettings.defaultWarehouse || 'Warehouse A');
      const supplier = asStr(data.supplier, 'Unspecified');
      const updatedAtLabel = formatInventoryTimestamp(nowMs);

      if (existingIdx !== undefined && duplicatePolicy === 'update') {
        const base = updatedItemsMap.get(existingIdx) ?? inventory[existingIdx];
        const nextItem: InventoryItem = {
          ...base,
          name: name || base.name,
          category: category || base.category,
          quantity,
          minThreshold,
          unitCostEur: unitCostEur || base.unitCostEur,
          location: locationStr || base.location,
          supplier: supplier || base.supplier,
          updatedAt: updatedAtLabel,
        };
        updatedItemsMap.set(existingIdx, nextItem);
        if (quantity !== base.quantity) {
          newMovements.push({
            id: `mov-${nowMs}-${i}-${crypto.randomBytes(2).toString('hex')}`,
            tenantId: params.tenantId,
            itemId: base.id,
            sku: base.sku,
            itemName: nextItem.name,
            kind: 'ADJUST',
            delta: quantity - base.quantity,
            previousQty: base.quantity,
            newQty: quantity,
            reason: `Updated via ${params.channel}`,
            workOrderRef: null,
            actorName: params.actorName,
            createdAt: nowIso,
          });
        }
        const invRecIdx = invRecordBySku.get(nextItem.sku.toUpperCase());
        const recTitle = `${nextItem.sku} · ${nextItem.name} (${quantity} u.)`;
        const recSeverity: ServiceRecord['severity'] =
          quantity <= minThreshold ? 'warning' : 'normal';
        const recPayload = {
          ...data,
          sku: nextItem.sku,
          name: nextItem.name,
          category: nextItem.category,
          quantity,
          minThreshold,
          unitCostEur: nextItem.unitCostEur,
          location: nextItem.location,
          supplier: nextItem.supplier,
        };
        if (invRecIdx !== undefined && invRecIdx >= 0) {
          const baseRec = updatedRecordsMap.get(invRecIdx) ?? ing.serviceRecords[invRecIdx];
          updatedRecordsMap.set(invRecIdx, {
            ...baseRec,
            title: recTitle,
            siteName: nextItem.location,
            severity: recSeverity,
            payload: recPayload,
            attachments: attachments.length ? [...attachments, ...baseRec.attachments].slice(0, 6) : baseRec.attachments,
            location: location ?? baseRec.location,
            updatedAt: nowIso,
          });
        } else {
          newRecords.push({
            id: recordId,
            tenantId: params.tenantId,
            targetId: schema.targetId,
            adapterKind: 'inventory_item',
            serviceId: 'patrimoine-cafm-gmao-svc-7',
            rubriqueId: 'patrimoine-cafm-gmao',
            title: recTitle,
            siteName: nextItem.location,
            building: '',
            floor: '',
            assetTag: nextItem.sku,
            recordedAt,
            recordedBy: params.actorName,
            recordedById: params.actorId,
            sourceChannel: params.channel,
            batchId,
            idempotencyKey: idemKey,
            severity: recSeverity,
            linkedRef: nextItem.sku,
            payload: recPayload,
            attachments,
            location,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          invRecordBySku.set(nextItem.sku.toUpperCase(), -1);
        }
        touchedInventory = true;
        updatedCount += 1;
        createdRefs.push(nextItem.sku);
        recordIdem(nextItem.sku);
        pushPreview({
          rowIndex: i,
          action: 'update',
          refId: nextItem.sku,
          summary: `${nextItem.sku} · ${nextItem.name} (qty ${quantity})`,
          warnings: rowWarnings,
          errors: [],
        });
        continue;
      }

      const sku =
        rawSku && !invBySku.has(rawSku)
          ? rawSku
          : generateNextSku(allKnownItems, invSettings.skuRule, matchedCat?.code);
      const item: InventoryItem = {
        id: `inv-${nowMs}-${i}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId: params.tenantId,
        sku,
        name,
        category,
        quantity,
        minThreshold,
        unitCostEur,
        location: locationStr,
        supplier,
        updatedAt: updatedAtLabel,
      };
      newItems.push(item);
      invBySku.set(sku.toUpperCase(), -1);
      if (quantity > 0) {
        newMovements.push({
          id: `mov-${nowMs}-${i}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId: params.tenantId,
          itemId: item.id,
          sku: item.sku,
          itemName: item.name,
          kind: 'IN',
          delta: quantity,
          previousQty: 0,
          newQty: quantity,
          reason: `Initial import via ${params.channel}`,
          workOrderRef: null,
          actorName: params.actorName,
          createdAt: nowIso,
        });
      }
      newRecords.push({
        id: recordId,
        tenantId: params.tenantId,
        targetId: schema.targetId,
        adapterKind: 'inventory_item',
        serviceId: 'patrimoine-cafm-gmao-svc-7',
        rubriqueId: 'patrimoine-cafm-gmao',
        title: `${sku} · ${name} (${quantity} u.)`,
        siteName: locationStr,
        building: '',
        floor: '',
        assetTag: sku,
        recordedAt,
        recordedBy: params.actorName,
        recordedById: params.actorId,
        sourceChannel: params.channel,
        batchId,
        idempotencyKey: idemKey,
        severity: quantity <= minThreshold ? 'warning' : 'normal',
        linkedRef: sku,
        payload: { ...data, sku, category, quantity, minThreshold, unitCostEur, location: locationStr, supplier },
        attachments,
        location,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      invRecordBySku.set(sku.toUpperCase(), -1);
      touchedInventory = true;
      createdCount += 1;
      createdRefs.push(sku);
      recordIdem(sku);
      pushPreview({
        rowIndex: i,
        action: 'create',
        refId: sku,
        summary: `${sku} · ${name} (${quantity} u.)`,
        warnings: rowWarnings,
        errors: [],
      });
      continue;
    }

    if (schema.adapterKind === 'inventory_movement') {
      const sku = asStr(data.sku).toUpperCase();
      const idx = invBySku.get(sku);
      if (idx === undefined || idx < 0) {
        const msg = `SKU "${sku}" not found in organization inventory.`;
        errorCount += 1;
        errors.push({ rowIndex: i, field: 'sku', message: msg, raw: rowInput.payload });
        pushPreview({
          rowIndex: i,
          action: 'error',
          summary: `${sku} · not found`,
          warnings: rowWarnings,
          errors: [{ field: 'sku', message: msg }],
        });
        continue;
      }

      const kindRaw = asStr(data.kind, 'OUT').toUpperCase() as InventoryMovementKind;
      const kind: InventoryMovementKind =
        kindRaw === 'IN' || kindRaw === 'OUT' || kindRaw === 'ADJUST' ? kindRaw : 'OUT';
      const qty = Math.max(0, Math.round(asNum(data.quantity, 0)));
      const workOrderRef = asStr(data.workOrderRef) || null;
      const reason =
        asStr(data.reason) ||
        (kind === 'OUT'
          ? 'Field withdrawal'
          : kind === 'IN'
            ? 'Field restock'
            : 'Field inventory adjustment');

      if (kind === 'OUT' && invSettings.requireWorkOrderOnOut && !workOrderRef) {
        const msg = 'A work order number is required for stock withdrawals.';
        errorCount += 1;
        errors.push({ rowIndex: i, field: 'workOrderRef', message: msg, raw: rowInput.payload });
        pushPreview({
          rowIndex: i,
          action: 'error',
          summary: `${sku} · work order required`,
          warnings: rowWarnings,
          errors: [{ field: 'workOrderRef', message: msg }],
        });
        continue;
      }

      const current = updatedItemsMap.get(idx) ?? inventory[idx];
      const nextQty =
        kind === 'IN'
          ? current.quantity + qty
          : kind === 'OUT'
            ? Math.max(0, current.quantity - qty)
            : qty;
      const appliedDelta = nextQty - current.quantity;
      const nextItem: InventoryItem = {
        ...current,
        quantity: nextQty,
        updatedAt: formatInventoryTimestamp(nowMs),
      };
      updatedItemsMap.set(idx, nextItem);
      const movId = `mov-${nowMs}-${i}-${crypto.randomBytes(2).toString('hex')}`;
      newMovements.push({
        id: movId,
        tenantId: params.tenantId,
        itemId: current.id,
        sku: current.sku,
        itemName: current.name,
        kind,
        delta: appliedDelta,
        previousQty: current.quantity,
        newQty: nextQty,
        reason,
        workOrderRef,
        actorName: params.actorName,
        createdAt: nowIso,
      });
      touchedInventory = true;

      const rec: ServiceRecord = {
        id: recordId,
        tenantId: params.tenantId,
        targetId: schema.targetId,
        adapterKind: 'inventory_movement',
        serviceId: 'patrimoine-cafm-gmao-svc-7',
        rubriqueId: 'patrimoine-cafm-gmao',
        title: `${kind} ${qty}× ${current.sku} (${current.name})`,
        siteName: current.location,
        building: '',
        floor: '',
        assetTag: current.sku,
        recordedAt,
        recordedBy: params.actorName,
        recordedById: params.actorId,
        sourceChannel: params.channel,
        batchId,
        idempotencyKey: idemKey,
        severity: nextQty <= current.minThreshold ? 'warning' : 'normal',
        linkedRef: movId,
        payload: { ...data, sku: current.sku, kind, previousQty: current.quantity, newQty: nextQty },
        attachments,
        location,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      newRecords.push(rec);
      createdCount += 1;
      createdRefs.push(movId);
      recordIdem(movId);
      pushPreview({
        rowIndex: i,
        action: 'update',
        refId: current.sku,
        summary: `${current.sku} : ${current.quantity} → ${nextQty} (${kind})`,
        warnings: rowWarnings,
        errors: [],
      });
      continue;
    }

    // Asset 360, Telemetry Reading, Field Intervention, Generic 128 Service
    const assetTag = asStr(data.assetTag).toUpperCase();
    const title = asStr(data.title, `${schema.shortLabel} #${i + 1}`);
    const siteName = asStr(data.siteName);
    const building = asStr(data.building);
    const floor = asStr(data.floor);

    if (schema.adapterKind === 'asset_360' && assetTag) {
      const existingIdx = assetByTag.get(assetTag);
      if (existingIdx !== undefined && duplicatePolicy === 'skip') {
        skippedCount += 1;
        pushPreview({
          rowIndex: i,
          action: 'skip',
          refId: assetTag,
          summary: `${assetTag} — already registered (skipped)`,
          warnings: rowWarnings,
          errors: [],
        });
        continue;
      }
      if (existingIdx !== undefined && duplicatePolicy === 'update') {
        const base = updatedRecordsMap.get(existingIdx) ?? ing.serviceRecords[existingIdx];
        const nextRec: ServiceRecord = {
          ...base,
          title: title || base.title,
          siteName: siteName || base.siteName,
          building: building || base.building,
          floor: floor || base.floor,
          payload: { ...base.payload, ...data },
          attachments: attachments.length ? [...attachments, ...base.attachments].slice(0, 6) : base.attachments,
          location: location ?? base.location,
          updatedAt: nowIso,
        };
        updatedRecordsMap.set(existingIdx, nextRec);
        updatedCount += 1;
        createdRefs.push(assetTag);
        recordIdem(assetTag);
        pushPreview({
          rowIndex: i,
          action: 'update',
          refId: assetTag,
          summary: `${assetTag} · ${nextRec.title}`,
          warnings: rowWarnings,
          errors: [],
        });
        continue;
      }
      assetByTag.set(assetTag, -1);
    }

    let severity: ServiceRecord['severity'] = 'normal';
    if (schema.adapterKind === 'telemetry_reading') {
      const val = asNum(data.value, NaN);
      const minT = data.minThreshold !== null && data.minThreshold !== undefined ? asNum(data.minThreshold, NaN) : NaN;
      const maxT = data.maxThreshold !== null && data.maxThreshold !== undefined ? asNum(data.maxThreshold, NaN) : NaN;
      if (Number.isFinite(val) && ((Number.isFinite(minT) && val < minT) || (Number.isFinite(maxT) && val > maxT))) {
        severity = 'alert';
        rowWarnings.push('Value out of threshold — recorded with alert status.');
      }
    } else if (schema.adapterKind === 'field_intervention') {
      const outcome = asStr(data.outcome).toLowerCase();
      if (
        outcome.includes('non-compliant') ||
        outcome.includes('escalation') ||
        outcome.includes('non conforme') ||
        outcome.includes('escalade')
      ) {
        severity = 'alert';
      } else if (
        outcome.includes('reservation') ||
        outcome.includes('part') ||
        outcome.includes('réserve') ||
        outcome.includes('pièce')
      ) {
        severity = 'warning';
      }

      // Link intervention note back to matching CAFM claim history when reference matches
      const woRef = asStr(data.workOrderRef).toUpperCase();
      const claimIdx = woRef ? claimByRef.get(woRef) : undefined;
      if (claimIdx !== undefined && claimIdx >= 0) {
        const base = updatedClaimsMap.get(claimIdx) ?? claims[claimIdx];
        updatedClaimsMap.set(claimIdx, {
          ...base,
          updatedAt: nowIso,
          history: [
            ...base.history,
            {
              id: `evt-${nowMs}-${i}`,
              at: nowIso,
              actor: params.actorName,
              kind: 'comment',
              message: `Field report (${asStr(data.kind)} · ${asStr(data.outcome)}): ${asStr(data.actionsTaken).slice(0, 180)}`,
            },
          ],
        });
        touchedClaims = true;
      }
    } else {
      const rawSev = asStr(data.severity || data.verdict || data.status).toLowerCase();
      if (
        rawSev.includes('alert') ||
        rawSev.includes('major') ||
        rawSev.includes('blocked') ||
        rawSev.includes('penalty') ||
        rawSev.includes('majeur') ||
        rawSev.includes('bloqué') ||
        rawSev.includes('pénalité')
      ) {
        severity = 'alert';
      } else if (
        rawSev.includes('warn') ||
        rawSev.includes('verify') ||
        rawSev.includes('minor') ||
        rawSev.includes('watchlist') ||
        rawSev.includes('degraded') ||
        rawSev.includes('vérifier') ||
        rawSev.includes('mineur') ||
        rawSev.includes('vigilance') ||
        rawSev.includes('dégradé')
      ) {
        severity = 'warning';
      }
    }

    const rec: ServiceRecord = {
      id: recordId,
      tenantId: params.tenantId,
      targetId: schema.targetId,
      adapterKind: schema.adapterKind,
      serviceId: schema.serviceId ?? null,
      rubriqueId: schema.rubriqueId ?? null,
      title,
      siteName,
      building,
      floor,
      assetTag,
      recordedAt,
      recordedBy: params.actorName,
      recordedById: params.actorId,
      sourceChannel: params.channel,
      batchId,
      idempotencyKey: idemKey,
      severity,
      linkedRef: assetTag || asStr(data.workOrderRef) || null,
      payload: data,
      attachments,
      location,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    newRecords.push(rec);
    createdCount += 1;
    createdRefs.push(rec.id);
    recordIdem(rec.id);
    pushPreview({
      rowIndex: i,
      action: 'create',
      refId: assetTag || rec.id,
      summary: `${title}${schema.adapterKind === 'telemetry_reading' ? ` · ${asStr(data.value)} ${asStr(data.unit)}` : ''}`,
      warnings: rowWarnings,
      errors: [],
    });
  }

  const batchStatus: IngestionBatch['status'] = !mutate
    ? 'dry_run'
    : errorCount === 0
      ? 'completed'
      : createdCount + updatedCount > 0
        ? 'partial'
        : 'failed';

  const batch: IngestionBatch = {
    id: batchId,
    tenantId: params.tenantId,
    channel: params.channel,
    targetId: schema.targetId,
    targetLabel: schema.label,
    actorId: params.actorId,
    actorName: params.actorName,
    fileName: params.fileName ?? null,
    duplicatePolicy,
    totalRows: params.rows.length,
    createdCount,
    updatedCount,
    skippedCount,
    errorCount,
    status: batchStatus,
    errors: errors.slice(0, 200),
    createdRefs: createdRefs.slice(0, 100),
    createdAt: nowIso,
  };

  if (mutate) {
    if (touchedClaims) {
      const merged = claims.map((c, idx) => updatedClaimsMap.get(idx) ?? c);
      workspace.claims = [...newClaims, ...merged];
    }
    if (touchedInventory) {
      const merged = inventory.map((it, idx) => updatedItemsMap.get(idx) ?? it);
      workspace.inventory = [...newItems, ...merged];
      workspace.inventoryMovements = [...newMovements, ...movements].slice(0, 400);
    }
    if (newRecords.length > 0 || updatedRecordsMap.size > 0) {
      const merged = ing.serviceRecords.map((r, idx) => updatedRecordsMap.get(idx) ?? r);
      workspace.serviceRecords = [...newRecords, ...merged].slice(0, MAX_STORED_RECORDS);
      createdRecords.push(...newRecords);
    }
    workspace.ingestionBatches = [batch, ...ing.ingestionBatches].slice(0, MAX_STORED_BATCHES);
    pruneIdempotencyMap(ing.ingestionIdempotency);
  }

  return {
    batch,
    preview,
    createdRecords,
    touchedClaims,
    touchedInventory,
  };
}

export async function runIngestionBatch(params: IngestBatchParams): Promise<IngestBatchResult> {
  if (!Array.isArray(params.rows) || params.rows.length === 0) {
    throw new Error('No records to ingest.');
  }
  if (params.rows.length > MAX_BATCH_ROWS) {
    throw new Error(`Maximum ${MAX_BATCH_ROWS} rows per batch.`);
  }

  if (params.dryRun) {
    const state = await loadStore();
    const workspace = getOrInitTenantWorkspace(state, params.tenantId);
    return processBatchAgainstWorkspace(workspace, params, false);
  }

  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, params.tenantId);
    const result = processBatchAgainstWorkspace(workspace, params, true);
    recordAuditLog(state, {
      tenantId: params.tenantId,
      actorId: params.actorId,
      action: `INGEST_${params.channel.toUpperCase()}`,
      target: `${result.batch.targetLabel} · +${result.batch.createdCount} / ~${result.batch.updatedCount} / !${result.batch.errorCount}`,
    });
    return result;
  });
}

export async function listServiceRecords(
  tenantId: string,
  filters: {
    targetId?: string;
    serviceId?: string;
    rubriqueId?: string;
    channel?: string;
    q?: string;
    limit?: number;
  } = {}
): Promise<ServiceRecord[]> {
  const state = await loadStore();
  const workspace = getOrInitTenantWorkspace(state, tenantId);
  const { serviceRecords } = ensureIngestionWorkspace(workspace);
  const q = (filters.q ?? '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(filters.limit ?? 200, 500));

  return serviceRecords
    .filter((r) => {
      if (filters.targetId && r.targetId !== filters.targetId) return false;
      if (filters.serviceId && r.serviceId !== filters.serviceId) return false;
      if (filters.rubriqueId && r.rubriqueId !== filters.rubriqueId) return false;
      if (filters.channel && r.sourceChannel !== filters.channel) return false;
      if (q) {
        const hay = `${r.title} ${r.assetTag} ${r.siteName} ${r.building} ${r.recordedBy} ${r.linkedRef ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice(0, limit);
}

export async function listIngestionBatches(tenantId: string, limit = 100): Promise<IngestionBatch[]> {
  const state = await loadStore();
  const workspace = getOrInitTenantWorkspace(state, tenantId);
  const { ingestionBatches } = ensureIngestionWorkspace(workspace);
  return ingestionBatches.slice(0, Math.max(1, Math.min(limit, 200)));
}

export async function deleteServiceRecord(
  tenantId: string,
  recordId: string,
  actorId: string
): Promise<boolean> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { serviceRecords } = ensureIngestionWorkspace(workspace);
    const before = serviceRecords.length;
    workspace.serviceRecords = serviceRecords.filter((r) => r.id !== recordId);
    const removed = workspace.serviceRecords.length < before;
    if (removed) {
      recordAuditLog(state, {
        tenantId,
        actorId,
        action: 'INGEST_RECORD_DELETED',
        target: recordId,
      });
    }
    return removed;
  });
}

// --- Scoped Ingestion API Keys ---

export function hashIngestionApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function generateIngestionApiKeySecret(): { plainKey: string; keyPrefix: string; keyHash: string } {
  const token = crypto.randomBytes(24).toString('base64url');
  const plainKey = `sens_ing_${token}`;
  return {
    plainKey,
    keyPrefix: `${plainKey.slice(0, 14)}…`,
    keyHash: hashIngestionApiKey(plainKey),
  };
}

function toKeySummary(rec: IngestionApiKeyRecord): IngestionApiKeySummary {
  const { keyHash: _omit, ...rest } = rec;
  return rest;
}

export function isTargetAllowedByKey(key: IngestionApiKeyRecord, targetId: string): boolean {
  if (key.allowedTargets.includes('*')) return true;
  if (key.allowedTargets.includes(targetId)) return true;
  const schema = resolveIngestionSchema(targetId);
  if (schema?.rubriqueId && key.allowedTargets.includes(`rubrique:${schema.rubriqueId}`)) {
    return true;
  }
  return false;
}

export async function listIngestionApiKeys(tenantId: string): Promise<IngestionApiKeySummary[]> {
  const state = await loadStore();
  const workspace = getOrInitTenantWorkspace(state, tenantId);
  const { ingestionApiKeys } = ensureIngestionWorkspace(workspace);
  return ingestionApiKeys.map(toKeySummary);
}

export async function createIngestionApiKey(params: {
  tenantId: string;
  label: string;
  allowedTargets: string[];
  expiresInDays?: number | null;
  actorId: string;
  actorName: string;
}): Promise<{ key: IngestionApiKeySummary; plainKey: string }> {
  const label = params.label.trim().slice(0, 80);
  if (label.length < 2) {
    throw new Error('Key label must be at least 2 characters.');
  }
  const cleanTargets = Array.from(
    new Set(
      (params.allowedTargets.length ? params.allowedTargets : ['*'])
        .map((t) => t.trim())
        .filter(Boolean)
    )
  ).slice(0, 50);

  const secret = generateIngestionApiKeySecret();
  const nowMs = Date.now();
  const expiresAt =
    typeof params.expiresInDays === 'number' && params.expiresInDays > 0
      ? new Date(nowMs + Math.min(params.expiresInDays, 730) * 86_400_000).toISOString()
      : null;

  const record: IngestionApiKeyRecord = {
    id: `ikey-${nowMs}-${crypto.randomBytes(3).toString('hex')}`,
    tenantId: params.tenantId,
    label,
    keyPrefix: secret.keyPrefix,
    keyHash: secret.keyHash,
    allowedTargets: cleanTargets,
    status: 'active',
    expiresAt,
    lastUsedAt: null,
    requestCount: 0,
    createdBy: params.actorName,
    createdAt: new Date(nowMs).toISOString(),
  };

  await withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, params.tenantId);
    const { ingestionApiKeys } = ensureIngestionWorkspace(workspace);
    workspace.ingestionApiKeys = [record, ...ingestionApiKeys].slice(0, 50);
    recordAuditLog(state, {
      tenantId: params.tenantId,
      actorId: params.actorId,
      action: 'INGEST_API_KEY_CREATED',
      target: `${record.label} (${record.keyPrefix})`,
    });
  });

  return { key: toKeySummary(record), plainKey: secret.plainKey };
}

export async function revokeIngestionApiKey(
  tenantId: string,
  keyId: string,
  actorId: string
): Promise<boolean> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { ingestionApiKeys } = ensureIngestionWorkspace(workspace);
    const target = ingestionApiKeys.find((k) => k.id === keyId);
    if (!target) return false;
    target.status = 'revoked';
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'INGEST_API_KEY_REVOKED',
      target: `${target.label} (${target.keyPrefix})`,
    });
    return true;
  });
}

export async function authenticateIngestionApiKey(
  rawKey: string
): Promise<
  | { ok: true; tenantId: string; key: IngestionApiKeyRecord }
  | { ok: false; statusCode: number; error: string }
> {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith('sens_ing_') || trimmed.length < 20) {
    return { ok: false, statusCode: 401, error: 'Invalid or malformed ingestion key.' };
  }
  const providedBuf = Buffer.from(hashIngestionApiKey(trimmed), 'hex');
  const state = await loadStore();
  const workspaces = state.tenantWorkspaces ?? {};
  const nowMs = Date.now();

  for (const [tenantId, ws] of Object.entries(workspaces)) {
    const keys = ws.ingestionApiKeys ?? [];
    for (const candidate of keys) {
      if (candidate.status !== 'active') continue;
      const storedBuf = Buffer.from(candidate.keyHash, 'hex');
      if (storedBuf.length !== providedBuf.length) continue;
      if (!crypto.timingSafeEqual(storedBuf, providedBuf)) continue;

      if (candidate.expiresAt && Date.parse(candidate.expiresAt) <= nowMs) {
        return { ok: false, statusCode: 401, error: 'Ingestion key expired.' };
      }
      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) {
        return { ok: false, statusCode: 403, error: 'Organization not found.' };
      }
      const subStatus = org.subscriptionStatus ?? 'active';
      const trialExpired =
        subStatus === 'trialing' && org.trialEndsAt ? Date.parse(org.trialEndsAt) <= nowMs : false;
      if (
        (subStatus !== 'active' && subStatus !== 'trialing') ||
        trialExpired ||
        isPaidSubscriptionExpired(org)
      ) {
        return {
          ok: false,
          statusCode: 402,
          error: 'Subscription inactive or expired for this organization.',
        };
      }

      // Record usage timestamp asynchronously without blocking failure
      await withStoreTransaction((tx) => {
        const tws = getOrInitTenantWorkspace(tx, tenantId);
        const found = (tws.ingestionApiKeys ?? []).find((k) => k.id === candidate.id);
        if (found) {
          found.lastUsedAt = new Date().toISOString();
          found.requestCount = (found.requestCount ?? 0) + 1;
        }
      });

      return { ok: true, tenantId, key: candidate };
    }
  }

  return { ok: false, statusCode: 401, error: 'Ingestion key not recognized or revoked.' };
}
