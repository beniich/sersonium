import express from 'express';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireTenant,
} from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { requireActiveSubscription, requireTokenQuota } from '../middleware/gates';
import { rateLimit } from '../middleware/rateLimit';
import {
  buildBaselineServiceTelemetry,
  computeTenantOperationalPlan,
  diagnoseServiceWithGemini,
  executeServicesRemediation,
  generateAiActionPlanBrief,
  isAiConfigured,
  probeServicesTelemetry,
} from '../services/serviceTelemetry';
import {
  getOrInitTenantWorkspace,
  loadStore,
  recordAuditLog,
  withStoreTransaction,
} from '../store';
import { SENSORIUM_RUBRIQUES } from '../../../src/data/sensoriumCatalog';
import {
  computeServiceStatistics,
  enrichRubriquesWithTelemetry,
} from '../../../src/utils/servicesAnalytics';

export const servicesRouter = express.Router();

const servicesAiRateLimit = rateLimit({
  keyPrefix: 'ai-services',
  maxRequests: 30,
  windowSeconds: 60,
});

servicesRouter.use(authenticateToken, requireTenant, requireActiveSubscription);

servicesRouter.get(
  '/telemetry',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const measuredStart = Date.now();
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, tenantId);
    const securityPolicy =
      store.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
    const aiConfigured = isAiConfigured();
    const activatedServiceIds = store.serviceActivationsByTenant?.[tenantId] ?? null;
    const probed = probeServicesTelemetry(
      store.serviceTelemetryByTenant?.[tenantId],
      workspace.groups,
      workspace.runHistory,
      null,
      {
        aiConfigured,
        securityPolicy,
        activatedServiceIds,
        probeLatencyMs: Math.max(0, Date.now() - measuredStart),
      }
    );
    const plan = computeTenantOperationalPlan({
      telemetryMap: probed.telemetry,
      groups: workspace.groups,
      runHistory: workspace.runHistory,
      aiConfigured,
      securityPolicy,
    });

    res.json({
      ...probed,
      plan,
      aiConfigured,
      securityPolicy,
    });
  })
);

servicesRouter.post(
  '/refresh',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rubriqueId =
      typeof body.rubriqueId === 'string' && body.rubriqueId.trim().length > 0
        ? body.rubriqueId.trim()
        : null;

    const measuredStart = Date.now();
    const outcome = await withStoreTransaction((tx) => {
      if (!tx.serviceTelemetryByTenant) {
        tx.serviceTelemetryByTenant = {};
      }
      const workspace = getOrInitTenantWorkspace(tx, tenantId);
      const securityPolicy =
        tx.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
      const aiConfigured = isAiConfigured();
      const activatedServiceIds = tx.serviceActivationsByTenant?.[tenantId] ?? null;
      const probed = probeServicesTelemetry(
        tx.serviceTelemetryByTenant[tenantId],
        workspace.groups,
        workspace.runHistory,
        rubriqueId,
        {
          aiConfigured,
          securityPolicy,
          activatedServiceIds,
          probeLatencyMs: Math.max(0, Date.now() - measuredStart),
        }
      );
      tx.serviceTelemetryByTenant[tenantId] = probed.telemetry;
      recordAuditLog(tx, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'SERVICES_TELEMETRY_REFRESHED',
        target: rubriqueId ?? 'all-128-services',
      });
      const plan = computeTenantOperationalPlan({
        telemetryMap: probed.telemetry,
        groups: workspace.groups,
        runHistory: workspace.runHistory,
        aiConfigured,
        securityPolicy,
      });
      return {
        ...probed,
        plan,
        aiConfigured,
        securityPolicy,
      };
    });

    res.json(outcome);
  })
);

servicesRouter.get(
  '/operational-plan',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const measuredStart = Date.now();
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, tenantId);
    const securityPolicy =
      store.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
    const aiConfigured = isAiConfigured();
    const activatedServiceIds = store.serviceActivationsByTenant?.[tenantId] ?? null;
    const probed = probeServicesTelemetry(
      store.serviceTelemetryByTenant?.[tenantId],
      workspace.groups,
      workspace.runHistory,
      null,
      {
        aiConfigured,
        securityPolicy,
        activatedServiceIds,
        probeLatencyMs: Math.max(0, Date.now() - measuredStart),
      }
    );
    const plan = computeTenantOperationalPlan({
      telemetryMap: probed.telemetry,
      groups: workspace.groups,
      runHistory: workspace.runHistory,
      aiConfigured,
      securityPolicy,
    });

    res.json({
      plan,
      telemetry: probed.telemetry,
      lastRefreshedAt: probed.lastRefreshedAt,
      aiConfigured,
      securityPolicy,
    });
  })
);

servicesRouter.post(
  '/operational-plan/ai',
  csrfProtection,
  requireTokenQuota,
  servicesAiRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, tenantId);
    const securityPolicy =
      store.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
    const aiConfigured = isAiConfigured();
    const activatedServiceIds = store.serviceActivationsByTenant?.[tenantId] ?? null;

    const telemetryMap = probeServicesTelemetry(
      store.serviceTelemetryByTenant?.[tenantId],
      workspace.groups,
      workspace.runHistory,
      null,
      { aiConfigured, securityPolicy, activatedServiceIds }
    ).telemetry;

    const plan = computeTenantOperationalPlan({
      telemetryMap,
      groups: workspace.groups,
      runHistory: workspace.runHistory,
      aiConfigured,
      securityPolicy,
    });

    const { rubriques, services } = enrichRubriquesWithTelemetry(
      SENSORIUM_RUBRIQUES,
      telemetryMap
    );
    const stats = computeServiceStatistics(services, rubriques);
    const statsSummary = `${stats.onlineCount}/${stats.totalServices} online (${stats.availabilityPct}%), degraded=${stats.degradedCount}, standby=${stats.standbyCount}, p50=${stats.p50LatencyMs}ms, p95=${stats.p95LatencyMs}ms`;

    const aiRes = await generateAiActionPlanBrief({ plan, statsSummary });
    if (!aiRes.ok) {
      const failure = aiRes as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    await withStoreTransaction((tx) => {
      recordAuditLog(tx, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'SERVICES_AI_ACTION_PLAN_GENERATED',
        target: `readiness:${plan.readinessPct}%`,
      });
    });

    res.json({ aiBrief: aiRes.aiBrief });
  })
);

servicesRouter.post(
  '/remediate',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawScope = body.scope;
    const scope =
      rawScope === 'all' ||
      rawScope === 'step' ||
      rawScope === 'service' ||
      rawScope === 'rubrique'
        ? rawScope
        : null;

    if (!scope) {
      res.status(400).json({
        error: 'scope must be "all", "step", "service", or "rubrique".',
      });
      return;
    }

    const targetId =
      typeof body.targetId === 'string' && body.targetId.trim().length > 0
        ? body.targetId.trim()
        : undefined;
    const stepId =
      typeof body.stepId === 'string' && body.stepId.trim().length > 0
        ? body.stepId.trim()
        : undefined;

    if (scope === 'step' && !stepId) {
      res.status(400).json({ error: 'stepId is required when scope is "step".' });
      return;
    }
    if ((scope === 'service' || scope === 'rubrique') && !targetId) {
      res.status(400).json({
        error: `targetId is required when scope is "${scope}".`,
      });
      return;
    }

    const startedAt = Date.now();
    const outcome = await withStoreTransaction((tx) =>
      executeServicesRemediation({
        tx,
        tenantId,
        actorId: req.auth!.sub,
        scope,
        targetId,
        stepId,
        probeLatencyMs: Math.max(1, Date.now() - startedAt),
      })
    );

    res.json(outcome);
  })
);

servicesRouter.post(
  '/diagnose',
  csrfProtection,
  requireTokenQuota,
  servicesAiRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawScope = body.scope;
    const scope =
      rawScope === 'service' || rawScope === 'rubrique' || rawScope === 'cluster'
        ? rawScope
        : null;

    if (!scope) {
      res.status(400).json({ error: 'scope must be "service", "rubrique", or "cluster".' });
      return;
    }

    const targetId =
      typeof body.targetId === 'string' && body.targetId.trim().length > 0
        ? body.targetId.trim()
        : undefined;

    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, tenantId);
    const securityPolicy =
      store.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
    const activatedServiceIds = store.serviceActivationsByTenant?.[tenantId] ?? null;
    const telemetryMap =
      store.serviceTelemetryByTenant?.[tenantId] ??
      buildBaselineServiceTelemetry(workspace.groups, workspace.runHistory, undefined, {
        aiConfigured: isAiConfigured(),
        securityPolicy,
        activatedServiceIds,
      });

    const result = await diagnoseServiceWithGemini({
      scope,
      targetId,
      telemetryMap,
      groups: workspace.groups,
      workflows: workspace.workflows,
      runHistory: workspace.runHistory,
    });

    if (!result.ok) {
      const failure = result as { ok: false; statusCode: number; error: string };
      res.status(failure.statusCode).json({ error: failure.error });
      return;
    }

    await withStoreTransaction((tx) => {
      recordAuditLog(tx, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'SERVICES_GEMINI_DIAGNOSED',
        target: targetId ? `${scope}:${targetId}` : scope,
      });
    });

    res.json({ diagnostic: result.diagnostic });
  })
);
