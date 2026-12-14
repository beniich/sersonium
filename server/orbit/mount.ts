import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  AgentIconKey,
  StudioAttachment,
  StudioFileType,
  StudioMessage,
  StudioSession,
  WorkflowIconKey,
  WorkflowItem,
  WorkflowStatus,
} from '../../src/types/agent.ts';
import { createRunRecord } from '../../src/utils/orchestrator.ts';
import { normalizePlanCode } from '../../src/data/plans.ts';
import {
  ACTIVE_MODEL,
  runAgentStudioWithGemini,
  runAgentWithGemini,
} from './agentRunner.ts';
import { getProductionDiagnostics, isProductionEnv } from './config/security.ts';
import { asyncHandler } from './middleware/asyncHandler.ts';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireTenant,
} from './middleware/auth.ts';
import { isPaidSubscriptionExpired, requireTokenQuota } from './middleware/gates.ts';
import { rateLimit } from './middleware/rateLimit.ts';
import { authRouter } from './routes/auth.ts';
import { bridgeRouter, syncTrialCounters } from './routes/bridge.ts';
import { iamRouter } from './routes/iam.ts';
import { billingManageRouter, paypalRouter, unifiedPayPalWebhookHandler } from './routes/paypal.ts';
import { securityRouter } from './routes/security.ts';
import { claimsRouter } from './routes/claims.ts';
import { inventoryRouter } from './routes/inventory.ts';
import {
  buildOperationalActionPlan,
  computeServiceStats,
  probeSingleService,
  reflectOnCatalog,
  reflectOnScope,
  reflectOnService,
  remediateServicesForTenant,
} from './serviceTelemetry.ts';
import { issueAccessToken, issueCsrfToken } from './services/jwt.ts';
import {
  batchDecideApprovalsInStore,
  clearRunHistoryInStore,
  createAgentInStore,
  createOrganizationInStore,
  createWorkflowInStore,
  decideApprovalInStore,
  deductTenantQuotaInStore,
  deleteAgentInStore,
  findAgentContext,
  loadStore,
  recordAgentRunInStore,
  recordAuditLog,
  recordWorkflowRunInStore,
  resetAllAgentsInStore,
  setAgentStatusInStore,
  toPublicMember,
  updateAgentInStore,
  updateWorkflowStatusInStore,
  withStoreTransaction,
} from './store.ts';

const ALLOWED_ICONS = new Set<AgentIconKey>([
  'tiktok',
  'reddit',
  'instagram',
  'youtube',
  'flower',
  'mail',
  'figma',
  'mic',
  'chart',
  'stripe',
  'calendar',
  'x',
  'newsletter',
  'hubspot',
  'zoom',
  'doc',
  'dollar',
  'message',
  'google',
  'spark',
  'database',
  'activity',
  'terminal',
  'cpu',
  'lock',
  'shield',
  'workflow',
  'bot',
  'network',
  'server',
]);

function isAiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0 && key.trim() !== 'MY_GEMINI_API_KEY');
}

export function createOrbitApiRouter(): express.Router {
  const router = express.Router();

  const generalApiLimiter = rateLimit({
    keyPrefix: 'orbit-api',
    maxRequests: 240,
    windowSeconds: 60,
  });

  router.use(generalApiLimiter);

  // Orbit Health Check
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      environment: process.env.NODE_ENV || 'development',
      aiConfigured: isAiConfigured(),
      model: ACTIVE_MODEL,
      uptimeSeconds: Math.round(process.uptime()),
      diagnostics: getProductionDiagnostics(),
    });
  });

  // Load persisted orchestrator state (requires authenticated session + active/trialing subscription)
  router.get(
    '/state',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      const tenantId = req.auth!.tenantId;
      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) {
        res.status(404).json({ error: 'Organization not found.' });
        return;
      }

      const subStatus = org.subscriptionStatus ?? 'active';
      if (subStatus === 'trialing' && org.trialEndsAt && Date.parse(org.trialEndsAt) <= Date.now()) {
        res.status(402).json({
          error:
            org.trialType === 'gmail_24h'
              ? 'Your 24-hour Gmail trial has expired. Upgrade to a subscription plan to continue.'
              : 'Your 10-Day Discovery Pass has expired. Upgrade to continue.',
          code: 'TRIAL_EXPIRED',
        });
        return;
      }
      if (subStatus !== 'active' && subStatus !== 'trialing') {
        res.status(402).json({
          error: 'An active subscription or 24h Gmail trial is required to unlock workspace data.',
          code: 'SUBSCRIPTION_REQUIRED',
        });
        return;
      }
      if (isPaidSubscriptionExpired(org)) {
        res.status(402).json({
          error: 'Your subscription period has expired. Renew your plan to unlock workspace data.',
          code: 'SUBSCRIPTION_EXPIRED',
        });
        return;
      }

      const syncedOrg = syncTrialCounters(org);
      const currentUser = state.users.find((u) => u.id === req.auth!.sub);
      const members = state.users
        .filter((u) => u.tenantId === tenantId && u.isActive)
        .map(toPublicMember);

      res.json({
        organization: syncedOrg,
        organizations: [syncedOrg],
        members,
        googleConnected: Boolean(currentUser?.googleConnected),
        googleEmail: currentUser?.googleEmail ?? null,
        groups: state.groups,
        runHistory: state.runHistory,
        workflows: state.workflows,
        approvals: state.approvals,
        aiConfigured: isAiConfigured(),
        model: ACTIVE_MODEL,
        diagnostics: getProductionDiagnostics(),
      });
    })
  );

  // Orbit v1 Routers
  router.use('/auth', authRouter);
  router.use('/iam', iamRouter);
  router.use('/bridge', bridgeRouter);
  router.use('/paypal', paypalRouter);
  router.use('/manage', billingManageRouter);
  router.use('/security', securityRouter);
  router.use('/claims', claimsRouter);
  router.use('/inventory', inventoryRouter);

  // Authenticated Tenant Organization Creation & Switching
  router.get(
    '/orgs',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const store = await loadStore();
      const userOrgs = store.organizations.filter((o) => o.id === req.auth!.tenantId);
      res.json({
        organizations: userOrgs,
        activeOrgId: req.auth!.tenantId,
      });
    })
  );

  router.post(
    '/orgs',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
      const rawPlan = typeof body.plan === 'string' ? body.plan : 'FREE';
      const planCode = normalizePlanCode(rawPlan);

      if (!name) {
        res.status(400).json({ error: 'Organization name is required.' });
        return;
      }

      const org = await createOrganizationInStore({
        name,
        planCode,
        ownerUserId: req.auth!.sub,
      });

      const updatedUser = await withStoreTransaction((state) => {
        const u = state.users.find((user) => user.id === req.auth!.sub);
        if (!u) return null;
        u.tenantId = org.id;
        u.role = 'Owner';
        recordAuditLog(state, {
          tenantId: org.id,
          actorId: u.id,
          action: 'ORG_SWITCHED_ON_CREATE',
          target: org.id,
        });
        return u;
      });

      if (!updatedUser) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const accessToken = issueAccessToken(updatedUser);
      const csrfToken = issueCsrfToken(updatedUser.id);

      res.status(201).json({
        organization: org,
        accessToken,
        csrfToken,
      });
    })
  );

  // Create a new agent
  router.post(
    '/agents',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const groupId = typeof body.groupId === 'string' ? body.groupId.trim() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      const platform = typeof body.platform === 'string' ? body.platform.trim() : '';
      const highlighted = Boolean(body.highlighted);
      const rawIcon = typeof body.icon === 'string' ? (body.icon as AgentIconKey) : 'spark';
      const icon: AgentIconKey = ALLOWED_ICONS.has(rawIcon) ? rawIcon : 'spark';

      if (!groupId || !name || name.length > 80) {
        res.status(400).json({ error: 'Valid groupId and agent name (1-80 chars) are required.' });
        return;
      }

      const { agent, state } = await createAgentInStore({
        groupId,
        name,
        description: description.slice(0, 500),
        icon,
        highlighted,
        platform: platform.slice(0, 40),
      });

      if (!agent) {
        res.status(404).json({ error: `Group "${groupId}" not found.` });
        return;
      }

      res.status(201).json({ agent, groups: state.groups });
    })
  );

  // Update an existing agent
  router.patch(
    '/agents/:id',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const agentId = req.params.id;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : undefined;
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 500) : undefined;
      const highlighted = typeof body.highlighted === 'boolean' ? body.highlighted : undefined;

      if (name !== undefined && name.length === 0) {
        res.status(400).json({ error: 'Agent name cannot be empty.' });
        return;
      }

      const { agent, state } = await updateAgentInStore(agentId, {
        name,
        description,
        highlighted,
      });

      if (!agent) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }

      res.json({ agent, groups: state.groups });
    })
  );

  // Delete an agent
  router.delete(
    '/agents/:id',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const { deleted, state } = await deleteAgentInStore(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }
      res.json({ groups: state.groups });
    })
  );

  // Reset all agents
  router.post(
    '/agents/reset-all',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const nextState = await resetAllAgentsInStore();
      res.json({ groups: nextState.groups });
    })
  );

  // Reset one agent
  router.post(
    '/agents/:id/reset',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      if (!findAgentContext(state, req.params.id)) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }
      const nextState = await setAgentStatusInStore(req.params.id, 'idle');
      res.json({ groups: nextState.groups });
    })
  );

  // Execute an agent
  router.post(
    '/agents/:id/run',
    authenticateToken,
    requireTenant,
    csrfProtection,
    requireTokenQuota,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const agentId = req.params.id;
      const state = await loadStore();
      const ctx = findAgentContext(state, agentId);
      if (!ctx) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const userBrief = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1500) : '';

      const result = await runAgentWithGemini({
        agent: ctx.agent,
        group: ctx.group,
        userBrief,
      });

      const tsLabel = new Date().toLocaleTimeString();

      if (result.ok) {
        const logs = [
          `[${tsLabel}] POST /api/orbit-v1/agents/${ctx.agent.id}/run`,
          `[${tsLabel}] Model: ${result.model}`,
          `[${tsLabel}] 200 OK (${result.durationMs}ms)`,
          `[${tsLabel}] ${result.summary}`,
        ];

        const run = createRunRecord({
          agentId: ctx.agent.id,
          agentName: ctx.agent.name,
          groupId: ctx.group.id,
          groupTitle: ctx.group.title,
          status: 'success',
          durationMs: result.durationMs,
          summary: result.summary,
          logs,
          prompt: userBrief || undefined,
          deliverables: result.deliverables,
          nextActions: result.nextActions,
          model: result.model,
          reflection: result.reflection,
        });

        const nextState = await recordAgentRunInStore(run);
        const updatedOrg = await deductTenantQuotaInStore(req.auth!.tenantId, 1);
        res.json({
          run,
          groups: nextState.groups,
          runHistory: nextState.runHistory,
          organization: updatedOrg,
        });
        return;
      }

      const logs = [
        `[${tsLabel}] POST /api/orbit-v1/agents/${ctx.agent.id}/run`,
        `[${tsLabel}] Error ${result.statusCode} (${result.durationMs}ms)`,
        `[${tsLabel}] ${result.error}`,
      ];

      const run = createRunRecord({
        agentId: ctx.agent.id,
        agentName: ctx.agent.name,
        groupId: ctx.group.id,
        groupTitle: ctx.group.title,
        status: 'error',
        durationMs: result.durationMs,
        summary: result.error,
        logs,
        prompt: userBrief || undefined,
      });

      const nextState = await recordAgentRunInStore(run);
      res.status(result.statusCode).json({
        error: result.error,
        run,
        groups: nextState.groups,
        runHistory: nextState.runHistory,
      });
    })
  );

  // Clear run history
  router.delete(
    '/runs',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const nextState = await clearRunHistoryInStore();
      res.json({ runHistory: nextState.runHistory });
    })
  );

  // Create workflow
  router.post(
    '/workflows',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
      const integrations =
        typeof body.integrations === 'string' ? body.integrations.trim().slice(0, 80) : '';
      const rawFolder = typeof body.folder === 'string' ? body.folder : 'Finance';
      const folder: WorkflowItem['folder'] =
        rawFolder === 'People ops' || rawFolder === 'IT & access' ? rawFolder : 'Finance';
      const subfolder =
        typeof body.subfolder === 'string' ? body.subfolder.trim().slice(0, 60) : undefined;
      const rawStatus = typeof body.status === 'string' ? body.status : 'active';
      const status: WorkflowStatus =
        rawStatus === 'paused' || rawStatus === 'draft' ? rawStatus : 'active';
      const rawIcon = typeof body.icon === 'string' ? body.icon : 'spark';
      const allowedWorkflowIcons = new Set<WorkflowIconKey>([
        'invoice',
        'user',
        'shield',
        'calendar',
        'wallet',
        'spark',
      ]);
      const icon: WorkflowIconKey = allowedWorkflowIcons.has(rawIcon as WorkflowIconKey)
        ? (rawIcon as WorkflowIconKey)
        : 'spark';
      const linkedAgentId =
        typeof body.linkedAgentId === 'string' && body.linkedAgentId.trim()
          ? body.linkedAgentId.trim()
          : 'or1';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';

      if (!name) {
        res.status(400).json({ error: 'Workflow name is required.' });
        return;
      }

      const { workflow, state } = await createWorkflowInStore({
        name,
        integrations,
        folder,
        subfolder,
        status,
        icon,
        linkedAgentId,
        description,
      });

      res.status(201).json({ workflow, workflows: state.workflows });
    })
  );

  // Update workflow status
  router.patch(
    '/workflows/:id',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawStatus = typeof body.status === 'string' ? body.status : '';
      if (rawStatus !== 'active' && rawStatus !== 'paused' && rawStatus !== 'draft') {
        res.status(400).json({ error: 'Valid status (active, paused, draft) is required.' });
        return;
      }

      const { workflow, state } = await updateWorkflowStatusInStore(req.params.id, rawStatus);
      if (!workflow) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }

      res.json({ workflow, workflows: state.workflows });
    })
  );

  // Run workflow
  router.post(
    '/workflows/:id/run',
    authenticateToken,
    requireTenant,
    csrfProtection,
    requireTokenQuota,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      const workflow = state.workflows.find((w) => w.id === req.params.id);
      if (!workflow) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }

      const ctx =
        findAgentContext(state, workflow.linkedAgentId) ??
        findAgentContext(state, 'or1') ??
        (state.groups[0]?.agents[0]
          ? { agent: state.groups[0].agents[0], group: state.groups[0] }
          : null);

      if (!ctx) {
        res.status(500).json({ error: 'No orchestration agent available to run workflow.' });
        return;
      }

      const result = await runAgentWithGemini({
        agent: ctx.agent,
        group: ctx.group,
        userBrief: `Execute Fieldnote workflow "${workflow.name}" (${workflow.integrations} · folder: ${workflow.folder}). ${workflow.description}`,
      });

      const tsLabel = new Date().toLocaleTimeString();

      if (result.ok) {
        const logs = [
          `[${tsLabel}] POST /api/orbit-v1/workflows/${workflow.id}/run`,
          `[${tsLabel}] Orchestrated by ${ctx.agent.name} (${ctx.group.title}) · ${result.model}`,
          `[${tsLabel}] 200 OK (${result.durationMs}ms)`,
          `[${tsLabel}] ${result.summary}`,
        ];

        const run = createRunRecord({
          agentId: ctx.agent.id,
          agentName: `${workflow.name} · ${ctx.agent.name}`,
          groupId: ctx.group.id,
          groupTitle: workflow.folder,
          status: 'success',
          durationMs: result.durationMs,
          summary: result.summary,
          logs,
          deliverables: result.deliverables,
          nextActions: result.nextActions,
          model: result.model,
          reflection: result.reflection,
        });

        const nextState = await recordWorkflowRunInStore(workflow.id, run);
        const updatedOrg = await deductTenantQuotaInStore(req.auth!.tenantId, 1);
        res.json({
          run,
          workflows: nextState.workflows,
          groups: nextState.groups,
          runHistory: nextState.runHistory,
          organization: updatedOrg,
        });
        return;
      }

      const logs = [
        `[${tsLabel}] POST /api/orbit-v1/workflows/${workflow.id}/run`,
        `[${tsLabel}] Error ${result.statusCode} (${result.durationMs}ms)`,
        `[${tsLabel}] ${result.error}`,
      ];

      const run = createRunRecord({
        agentId: ctx.agent.id,
        agentName: `${workflow.name} · ${ctx.agent.name}`,
        groupId: ctx.group.id,
        groupTitle: workflow.folder,
        status: 'error',
        durationMs: result.durationMs,
        summary: result.error,
        logs,
      });

      const nextState = await recordWorkflowRunInStore(workflow.id, run);
      res.status(result.statusCode).json({
        error: result.error,
        run,
        workflows: nextState.workflows,
        groups: nextState.groups,
        runHistory: nextState.runHistory,
      });
    })
  );

  // Approvals
  router.post(
    '/approvals/:id/decide',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const decision = body.decision;
      if (decision !== 'approved' && decision !== 'declined') {
        res.status(400).json({ error: 'decision must be "approved" or "declined".' });
        return;
      }

      const { approval, state } = await decideApprovalInStore(req.params.id, decision);
      if (!approval) {
        res.status(404).json({ error: 'Approval item not found.' });
        return;
      }

      res.json({ approval, approvals: state.approvals });
    })
  );

  router.post(
    '/approvals/batch',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const decision = body.decision;
      if (decision !== 'approved' && decision !== 'declined') {
        res.status(400).json({ error: 'decision must be "approved" or "declined".' });
        return;
      }
      const nextState = await batchDecideApprovalsInStore(decision);
      res.json({ approvals: nextState.approvals });
    })
  );

  // Live service telemetry & refresh probes
  router.get(
    '/services/status',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const t0 = Date.now();
      const state = await loadStore();
      const storeLatencyMs = Math.max(1, Date.now() - t0);
      const { stats, services } = computeServiceStats(
        state,
        '24h',
        storeLatencyMs,
        req.auth!.tenantId
      );
      res.json({
        checkedAt: new Date().toISOString(),
        stats,
        services,
      });
    })
  );

  router.post(
    '/services/:id/refresh',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const t0 = Date.now();
      const state = await loadStore();
      const storeLatencyMs = Math.max(1, Date.now() - t0);
      const service = probeSingleService(
        req.params.id,
        state,
        storeLatencyMs,
        req.auth!.tenantId
      );
      if (!service) {
        res.status(404).json({ error: 'Service not found.' });
        return;
      }
      res.json({
        checkedAt: service.lastCheckedAt,
        service,
      });
    })
  );

  router.get(
    '/services/stats',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawWindow = typeof req.query.window === 'string' ? req.query.window : '24h';
      const windowParam: '1h' | '24h' | '7d' =
        rawWindow === '1h' || rawWindow === '7d' ? rawWindow : '24h';
      const t0 = Date.now();
      const state = await loadStore();
      const storeLatencyMs = Math.max(1, Date.now() - t0);
      const { stats, services } = computeServiceStats(
        state,
        windowParam,
        storeLatencyMs,
        req.auth!.tenantId
      );
      res.json({ stats, services });
    })
  );

  router.get(
    '/services/operational-plan',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const t0 = Date.now();
      const state = await loadStore();
      const storeLatencyMs = Math.max(1, Date.now() - t0);
      const includeAi = req.query.ai === '1' || req.query.ai === 'true';
      const plan = await buildOperationalActionPlan(
        state,
        req.auth!.tenantId,
        storeLatencyMs,
        includeAi
      );
      res.json({ plan });
    })
  );

  router.post(
    '/services/remediate',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawScope = typeof body.scope === 'string' ? body.scope : 'all';
      if (
        rawScope !== 'all' &&
        rawScope !== 'service' &&
        rawScope !== 'step' &&
        rawScope !== 'rubrique'
      ) {
        res.status(400).json({ error: 'Invalid remediation scope.' });
        return;
      }
      const targetId =
        typeof body.targetId === 'string' ? body.targetId.trim().slice(0, 120) : undefined;
      if (rawScope !== 'all' && !targetId) {
        res.status(400).json({ error: 'targetId is required for targeted remediation.' });
        return;
      }

      const t0 = Date.now();
      const outcome = await remediateServicesForTenant({
        tenantId: req.auth!.tenantId,
        actorId: req.auth!.sub,
        scope: rawScope,
        targetId,
        storeLatencyMs: Math.max(1, Date.now() - t0),
      });
      res.json(outcome);
    })
  );

  router.post(
    '/services/:id/reflect',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      const reflection = await reflectOnService(req.params.id, state);
      if (!reflection) {
        res.status(404).json({ error: 'Service not found.' });
        return;
      }
      res.json({ reflection });
    })
  );

  router.post(
    '/services/reflect-all',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      const reflection = reflectOnCatalog(state);
      res.json({ reflection });
    })
  );

  router.post(
    '/services/reflect-scope',
    authenticateToken,
    requireTenant,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const scopeType = body.scopeType === 'cluster' ? 'cluster' : body.scopeType === 'rubrique' ? 'rubrique' : null;
      const targetId = typeof body.targetId === 'string' ? body.targetId.trim().slice(0, 120) : '';
      if (!scopeType || !targetId) {
        res.status(400).json({ error: 'Valid scopeType (rubrique | cluster) and targetId are required.' });
        return;
      }
      const state = await loadStore();
      const reflection = await reflectOnScope({
        scopeType,
        targetId,
        store: state,
        tenantId: req.auth!.tenantId,
      });
      if (!reflection) {
        res.status(404).json({ error: 'Target rubrique or cluster not found.' });
        return;
      }
      res.json({ reflection });
    })
  );

  // Studio Documentaire Double Volet
  router.get(
    '/studio/sessions',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      const sessions = state.studioSessionsByTenant?.[req.auth!.tenantId] ?? [];
      res.json({ sessions });
    })
  );

  router.get(
    '/studio/sessions/:id',
    authenticateToken,
    requireTenant,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const state = await loadStore();
      const sessions = state.studioSessionsByTenant?.[req.auth!.tenantId] ?? [];
      const session = sessions.find((s) => s.id === req.params.id);
      if (!session) {
        res.status(404).json({ error: 'Studio session not found.' });
        return;
      }
      res.json({ session });
    })
  );

  router.post(
    '/studio/execute',
    authenticateToken,
    requireTenant,
    csrfProtection,
    requireTokenQuota,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
      const sessionId =
        typeof body.sessionId === 'string' && body.sessionId.trim()
          ? body.sessionId.trim()
          : undefined;
      const prompt =
        typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';

      const state = await loadStore();
      const ctx = findAgentContext(state, agentId);
      if (!ctx) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }

      const allowedTypes = new Set<StudioFileType>(['pdf', 'docx', 'txt', 'csv']);
      const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
      if (rawAttachments.length > 12) {
        res.status(400).json({ error: 'Maximum 12 attachments per request.' });
        return;
      }

      let totalBytes = 0;
      const attachments: StudioAttachment[] = [];
      for (const item of rawAttachments) {
        if (!item || typeof item !== 'object') continue;
        const a = item as Record<string, unknown>;
        const fileType = typeof a.fileType === 'string' ? (a.fileType as StudioFileType) : null;
        if (!fileType || !allowedTypes.has(fileType)) {
          res.status(400).json({ error: 'Unsupported attachment format. Allowed: pdf, docx, txt, csv.' });
          return;
        }
        const sizeBytes = typeof a.sizeBytes === 'number' && Number.isFinite(a.sizeBytes) ? a.sizeBytes : 0;
        totalBytes += sizeBytes;
        if (sizeBytes > 10 * 1024 * 1024 || totalBytes > 18 * 1024 * 1024) {
          res.status(413).json({ error: 'Attachment payload exceeds maximum allowed size.' });
          return;
        }
        const safeName =
          typeof a.name === 'string'
            ? a.name.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim().slice(0, 140) || 'document'
            : 'document';
        attachments.push({
          id: typeof a.id === 'string' && a.id ? a.id.slice(0, 60) : `att-${Date.now()}`,
          name: safeName,
          fileType,
          mimeType: typeof a.mimeType === 'string' ? a.mimeType.slice(0, 120) : 'application/octet-stream',
          sizeBytes,
          extractedText: typeof a.extractedText === 'string' ? a.extractedText.slice(0, 45000) : undefined,
          base64Data: typeof a.base64Data === 'string' ? a.base64Data : undefined,
        });
      }

      const tenantId = req.auth!.tenantId;
      const existingSession = sessionId
        ? (state.studioSessionsByTenant?.[tenantId] ?? []).find((s) => s.id === sessionId)
        : undefined;

      const studioResult = await runAgentStudioWithGemini({
        agent: ctx.agent,
        group: ctx.group,
        prompt,
        attachments,
        history: existingSession?.messages,
        existingArtifacts: existingSession?.artifacts,
      });

      if (!studioResult.ok) {
        res.status(studioResult.statusCode).json({ error: studioResult.error });
        return;
      }

      const now = new Date().toISOString();
      const userMsg: StudioMessage = {
        id: `msg-u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'user',
        timestamp: now,
        content: prompt || `Exécution Studio avec ${attachments.length} pièce(s).`,
        attachments: attachments.map((a) => ({
          id: a.id,
          name: a.name,
          fileType: a.fileType,
          sizeBytes: a.sizeBytes,
        })),
      };

      const assistantMsg: StudioMessage = {
        id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'assistant',
        timestamp: now,
        content: studioResult.reply,
        reasoningSteps: studioResult.reasoningSteps,
        executedCommands: studioResult.executedCommands,
        deliverablesCount: studioResult.artifacts.length,
      };

      const { session, run, nextState, updatedOrg } = await withStoreTransaction(async (txState) => {
        if (!txState.studioSessionsByTenant) {
          txState.studioSessionsByTenant = {};
        }
        if (!txState.studioSessionsByTenant[tenantId]) {
          txState.studioSessionsByTenant[tenantId] = [];
        }

        const list = txState.studioSessionsByTenant[tenantId];
        let targetSession = existingSession
          ? list.find((s) => s.id === existingSession.id)
          : undefined;

        const attSummaries = attachments.map((a) => ({
          id: a.id,
          name: a.name,
          fileType: a.fileType,
          sizeBytes: a.sizeBytes,
        }));

        if (targetSession) {
          targetSession.updatedAt = now;
          targetSession.messages.push(userMsg, assistantMsg);
          if (attSummaries.length > 0) {
            targetSession.attachments = [...targetSession.attachments, ...attSummaries].slice(-16);
          }
          if (studioResult.artifacts.length > 0) {
            const merged = [...targetSession.artifacts];
            for (const nextArt of studioResult.artifacts) {
              const existingIdx = merged.findIndex(
                (m) => m.tabTitle.toLowerCase() === nextArt.tabTitle.toLowerCase()
              );
              if (existingIdx >= 0) merged[existingIdx] = nextArt;
              else merged.push(nextArt);
            }
            targetSession.artifacts = merged;
          }
        } else {
          targetSession = {
            id: `studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            agentId: ctx.agent.id,
            agentName: ctx.agent.name,
            groupId: ctx.group.id,
            groupTitle: ctx.group.title,
            createdAt: now,
            updatedAt: now,
            attachments: attSummaries,
            messages: [userMsg, assistantMsg],
            artifacts: studioResult.artifacts,
          };
          list.unshift(targetSession);
          if (list.length > 30) list.length = 30;
        }

        const runRecord = createRunRecord({
          agentId: ctx.agent.id,
          agentName: ctx.agent.name,
          groupId: ctx.group.id,
          groupTitle: ctx.group.title,
          status: 'success',
          durationMs: studioResult.durationMs,
          summary: studioResult.reply,
          logs: [
            `[${new Date().toLocaleTimeString()}] POST /api/orbit-v1/studio/execute`,
            `[${new Date().toLocaleTimeString()}] Model: ${studioResult.model} (${studioResult.artifacts.length} tab(s))`,
          ],
          prompt: prompt || undefined,
          deliverables: studioResult.artifacts.map((a) => `${a.tabTitle}: ${a.documentTitle}`),
          model: studioResult.model,
          studioSessionId: targetSession.id,
        });

        txState.runHistory.unshift(runRecord);
        if (txState.runHistory.length > 120) txState.runHistory.length = 120;

        for (const g of txState.groups) {
          const ag = g.agents.find((a) => a.id === ctx.agent.id);
          if (ag) {
            ag.status = 'success';
            ag.lastRun = 'Just now';
          }
        }

        const org = txState.organizations.find((o) => o.id === tenantId) ?? null;
        if (org) {
          org.quotaUsed = Math.min(org.quotaLimit, org.quotaUsed + 1);
        }

        txState.auditLogs.unshift({
          id: `audit-stu-${Date.now()}`,
          tenantId,
          actorId: req.auth!.sub,
          action: 'studio.execute',
          target: `${ctx.agent.id} (${attachments.length} files, ${studioResult.artifacts.length} tabs)`,
          createdAt: now,
        });

        return {
          session: targetSession,
          run: runRecord,
          nextState: txState,
          updatedOrg: org,
        };
      });

      res.json({
        session,
        run,
        groups: nextState.groups,
        runHistory: nextState.runHistory,
        organization: updatedOrg,
      });
    })
  );

  // Explicit JSON 404 for unknown /api/orbit-v1/* routes
  router.use((req: Request, res: Response) => {
    res.status(404).json({
      error: 'Orbit API endpoint not found.',
      path: req.originalUrl,
    });
  });

  // Scoped JSON error handler for /api/orbit-v1
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error.';
    console.error('[orbit-api-error]', {
      message,
      ...(isProductionEnv() ? {} : { stack: err instanceof Error ? err.stack : undefined }),
    });
    if (res.headersSent) return;
    res.status(500).json({
      error: isProductionEnv() ? 'Internal server error.' : message,
    });
  });

  return router;
}

export async function createOrbitTestApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));
  app.use('/api/orbit-v1', createOrbitApiRouter());
  app.post('/webhooks/paypal', unifiedPayPalWebhookHandler);
  return app;
}


