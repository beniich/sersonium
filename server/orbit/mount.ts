import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  AgentIconKey,
  AiProvider,
  RunRecord,
  StudioArtifactDocument,
  StudioConversationMessage,
  WorkflowIconKey,
  WorkflowItem,
  WorkflowStatus,
} from '../../src/types/agent';
import { createRunRecord } from '../../src/utils/orchestrator';
import { normalizePlanCode } from '../../src/data/plans';
import {
  ACTIVE_MODEL,
  listOpenSourceModels,
  runAgentWithProvider,
  sanitizeStudioAttachments,
} from './agentRunner';
import { getProductionDiagnostics, isProductionEnv } from './config/security';
import { asyncHandler } from './middleware/asyncHandler';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireTenant,
} from './middleware/auth';
import {
  isPaidSubscriptionExpired,
  requireActiveSubscription,
  requireTokenQuota,
} from './middleware/gates';
import { rateLimit } from './middleware/rateLimit';
import { authRouter } from './routes/auth';
import { bridgeRouter, syncTrialCounters } from './routes/bridge';
import { iamRouter } from './routes/iam';
import {
  billingManageRouter,
  paypalRouter,
  unifiedPayPalWebhookHandler,
} from './routes/paypal';
import { securityRouter } from './routes/security';
import { servicesRouter } from './routes/services';
import { claimsRouter } from './routes/claims';
import { inventoryRouter } from './routes/inventory';
import { ingestRouter } from './routes/ingest';
import { fleetRouter } from './routes/fleet';
import { issueAccessToken, issueCsrfToken, issueRefreshToken } from './services/jwt';
import {
  buildBaselineServiceTelemetry,
  isAiConfigured,
  probeServicesTelemetry,
} from './services/serviceTelemetry';
import {
  appendStudioTurnToRunInStore,
  batchDecideApprovalsInStore,
  clearRunHistoryInStore,
  createAgentInStore,
  createApprovalInStore,
  createOrganizationInStore,
  createWorkflowInStore,
  decideApprovalInStore,
  deductTenantQuotaInStore,
  deleteAgentInStore,
  findAgentContext,
  flushStore,
  getOrInitTenantWorkspace,
  getStoreDiagnostics,
  loadStore,
  recordAgentRunInStore,
  recordAuditLog,
  recordWorkflowRunInStore,
  resetAllAgentsInStore,
  setAgentStatusInStore,
  syncOrganizationMemberCount,
  toPublicMember,
  updateAgentInStore,
  updateWorkflowStatusInStore,
  withStoreTransaction,
} from './store';
import { deriveWorkflowMetrics } from '../../src/utils/dashboardMetrics';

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

export function createOrbitApiRouter(): express.Router {
  const router = express.Router();

  const generalApiLimiter = rateLimit({
    keyPrefix: 'orbit-api',
    maxRequests: 240,
    windowSeconds: 60,
  });

  const aiExecutionLimiter = rateLimit({
    keyPrefix: 'orbit-ai-exec',
    maxRequests: 30,
    windowSeconds: 60,
  });
  router.use(generalApiLimiter);

  // Production Health Check
  router.get('/health', asyncHandler(async (_req, res) => {
    const store = await getStoreDiagnostics();
    res.json({
      ok: store.dataDirWritable,
      environment: process.env.NODE_ENV || 'development',
      aiConfigured: isAiConfigured(),
      model: ACTIVE_MODEL,
      uptimeSeconds: Math.round(process.uptime()),
      diagnostics: getProductionDiagnostics(),
      storage: store,
    });
  }));

  // List locally available Open-Source AI models (Ollama / OpenAI-compatible)
  router.get('/ai/models',
    authenticateToken,
    requireTenant,
    asyncHandler(async (_req, res) => {
      const info = await listOpenSourceModels();
      res.json(info);
    })
  );

  // Load persisted orchestrator state (requires authenticated session + active/trialing subscription)
  router.get('/state',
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

      const syncedOrg = syncOrganizationMemberCount(state, syncTrialCounters(org));
      const currentUser = state.users.find((u) => u.id === req.auth!.sub);
      const members = state.users
        .filter((u) => u.tenantId === tenantId && u.isActive)
        .map(toPublicMember);

      const workspace = getOrInitTenantWorkspace(state, tenantId);
      const securityPolicy =
        state.securityPolicies.find((p) => p.tenantId === tenantId) ?? {
          tenantId,
          zeroTrustEnforced: true,
          mfaRequired: false,
          wafMode: 'blocking' as const,
          updatedAt: new Date().toISOString(),
        };
      const aiReady = isAiConfigured();
      const activatedServiceIds = state.serviceActivationsByTenant?.[tenantId] ?? null;
      const serviceTelemetry = probeServicesTelemetry(
        state.serviceTelemetryByTenant?.[tenantId],
        workspace.groups,
        workspace.runHistory,
        null,
        {
          aiConfigured: aiReady,
          securityPolicy,
          activatedServiceIds,
        }
      ).telemetry;
      const derivedWorkflows = deriveWorkflowMetrics(workspace.workflows, workspace.runHistory);

      res.json({
        organization: syncedOrg,
        organizations: [syncedOrg],
        members,
        googleConnected: Boolean(currentUser?.googleConnected),
        googleEmail: currentUser?.googleEmail ?? null,
        groups: workspace.groups,
        runHistory: workspace.runHistory,
        workflows: derivedWorkflows,
        approvals: workspace.approvals,
        claims: workspace.claims ?? [],
        cafmSettings: workspace.cafmSettings,
        inventory: workspace.inventory ?? [],
        inventoryMovements: workspace.inventoryMovements ?? [],
        inventorySettings: workspace.inventorySettings,
        securityPolicy,
        serviceTelemetry,
        aiConfigured: aiReady,
        model: ACTIVE_MODEL,
        diagnostics: getProductionDiagnostics(),
      });
    })
  );

  // Phase 2-5 Production v1 Routers
  router.use('/auth', authRouter);
  router.use('/iam', iamRouter);
  router.use('/bridge', bridgeRouter);
  router.use('/paypal', paypalRouter);
  router.use('/manage', billingManageRouter);
  router.use('/security', securityRouter);
  router.use('/services', servicesRouter);
  router.use('/claims', claimsRouter);
  router.use('/inventory', inventoryRouter);
  router.use('/ingest', ingestRouter);
  router.use('/fleet', fleetRouter);
  router.use('/security', securityRouter);
  

  // Authenticated Tenant Organization Creation & Switching
  router.get('/orgs',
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

  router.post('/orgs',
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
        const previousTenantId = u.tenantId;
        u.tenantId = org.id;
        u.role = 'Owner';
        if (previousTenantId && previousTenantId !== org.id) {
          const prevOrg = state.organizations.find((o) => o.id === previousTenantId);
          if (prevOrg) {
            syncOrganizationMemberCount(state, prevOrg);
          }
        }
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
      const { refreshToken } = await issueRefreshToken(updatedUser.id, org.id);
      const csrfToken = issueCsrfToken(updatedUser.id);

      res.status(201).json({
        organization: org,
        accessToken,
        refreshToken,
        csrfToken,
      });
    })
  );

  // Create a new agent (Authenticated + Tenant + Active Subscription + CSRF)
  router.post('/agents',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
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
      const rawProvider = typeof body.provider === 'string' ? body.provider : 'gemini';
      const provider: AiProvider =
        rawProvider === 'ollama' || rawProvider === 'openai-compatible' ? rawProvider : 'gemini';
      const model = typeof body.model === 'string' ? body.model.trim().slice(0, 120) : undefined;

      if (!groupId || !name || name.length > 80) {
        res.status(400).json({ error: 'Valid groupId and agent name (1-80 chars) are required.' });
        return;
      }

      const tenantId = req.auth!.tenantId;
      const { agent, workspace } = await createAgentInStore({
        groupId,
        name,
        description: description.slice(0, 500),
        icon,
        highlighted,
        platform: platform.slice(0, 40),
        provider,
        model: model || undefined,
        tenantId,
      });

      if (!agent) {
        res.status(404).json({ error: `Group "${groupId}" not found.` });
        return;
      }

      res.status(201).json({ agent, groups: workspace.groups });
    })
  );

  // Update an existing agent (Authenticated + Tenant + Active Subscription + CSRF)
  router.patch('/agents/:id',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const agentId = req.params.id;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : undefined;
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 500) : undefined;
      const highlighted =
        typeof body.highlighted === 'boolean' ? body.highlighted : undefined;
      const provider: AiProvider | undefined =
        body.provider === 'gemini' ||
        body.provider === 'ollama' ||
        body.provider === 'openai-compatible'
          ? body.provider
          : undefined;
      const model = typeof body.model === 'string' ? body.model.trim().slice(0, 120) : undefined;

      if (name !== undefined && name.length === 0) {
        res.status(400).json({ error: 'Agent name cannot be empty.' });
        return;
      }

      const { agent, workspace } = await updateAgentInStore(
        agentId,
        {
          name,
          description,
          highlighted,
          provider,
          model,
        },
        tenantId
      );

      if (!agent) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }

      res.json({ agent, groups: workspace.groups });
    })
  );

  // Delete an agent (Authenticated + Tenant + Active Subscription + CSRF)
  router.delete('/agents/:id',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const { deleted, workspace } = await deleteAgentInStore(req.params.id, req.auth!.tenantId);
      if (!deleted) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }
      res.json({ groups: workspace.groups });
    })
  );

  // Reset all agents back to idle
  router.post('/agents/reset-all',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const nextState = await resetAllAgentsInStore(req.auth!.tenantId);
      res.json({ groups: nextState.workspace.groups });
    })
  );

  // Reset an agent's status back to idle
  router.post('/agents/:id/reset',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const state = await loadStore();
      const currentWorkspace = getOrInitTenantWorkspace(state, tenantId);
      if (!findAgentContext(currentWorkspace, req.params.id)) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }
      const nextState = await setAgentStatusInStore(req.params.id, 'idle', tenantId);
      res.json({ groups: nextState.workspace.groups });
    })
  );

  // Execute an agent using Gemini API (Authenticated + Tenant + CSRF + Quota Gate + AI Rate Limit)
  router.post('/agents/:id/run',
    authenticateToken,
    requireTenant,
    csrfProtection,
    requireTokenQuota,
    aiExecutionLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const agentId = req.params.id;
      const state = await loadStore();
      const currentWorkspace = getOrInitTenantWorkspace(state, tenantId);
      const ctx = findAgentContext(currentWorkspace, agentId);
      if (!ctx) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const userBrief = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 6000) : '';
      const { attachments, persistedAttachments } = sanitizeStudioAttachments(body.attachments);

      const result = await runAgentWithProvider({
        agent: ctx.agent,
        group: ctx.group,
        userBrief,
        attachments,
      });

      const tsLabel = new Date().toLocaleTimeString();

      if (result.ok) {
        const logs = [
          `[${tsLabel}] POST /api/agents/${ctx.agent.id}/run`,
          `[${tsLabel}] Model: ${result.model}`,
          ...(persistedAttachments.length > 0
            ? [`[${tsLabel}] Ingested ${persistedAttachments.length} attachment(s)`]
            : []),
          `[${tsLabel}] 200 OK (${result.durationMs}ms)`,
          `[${tsLabel}] ${result.summary}`,
        ];

        const nowIso = new Date().toISOString();
        const initialConversation: StudioConversationMessage[] = [
          {
            id: `msg-u-${Date.now()}`,
            role: 'user',
            content:
              userBrief ||
              (persistedAttachments.length > 0
                ? `Analyser les ${persistedAttachments.length} pièce(s) jointe(s) et produire les livrables.`
                : `Exécuter le cycle de production pour ${ctx.agent.name}.`),
            timestamp: nowIso,
            attachments: persistedAttachments.length > 0 ? persistedAttachments : undefined,
          },
          {
            id: `msg-a-${Date.now() + 1}`,
            role: 'agent',
            content: result.assistantReply,
            timestamp: nowIso,
            reasoningSteps: result.reasoningSteps,
            executedCommandsCount: result.executedCommandsCount,
            generatedFilesCount: result.artifacts.length,
            artifactIds: result.artifacts.map((a) => a.id),
          },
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
          attachments: persistedAttachments.length > 0 ? persistedAttachments : undefined,
          reasoningSteps: result.reasoningSteps,
          executedCommandsCount: result.executedCommandsCount,
          artifacts: result.artifacts,
          conversation: initialConversation,
        });

        const nextState = await recordAgentRunInStore(run, tenantId);
        const updatedOrg = await deductTenantQuotaInStore(tenantId, 1);

        let updatedApprovals = nextState.workspace.approvals;
        if (ctx.agent.id === 'c6') {
          const createdAp = await createApprovalInStore(
            {
              title: result.deliverables[0] || `Review ${ctx.agent.name} output`,
              subtitle: result.summary,
              locked: true,
            },
            tenantId
          );
          updatedApprovals = createdAp.approvals;
        }

        const securityPolicy =
          nextState.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
        const serviceTelemetry = buildBaselineServiceTelemetry(
          nextState.workspace.groups,
          nextState.workspace.runHistory,
          new Date().toISOString(),
          {
            aiConfigured: isAiConfigured(),
            securityPolicy,
            activatedServiceIds: nextState.serviceActivationsByTenant?.[tenantId] ?? null,
          }
        );

        res.json({
          run,
          groups: nextState.workspace.groups,
          runHistory: nextState.workspace.runHistory,
          approvals: updatedApprovals,
          organization: updatedOrg,
          serviceTelemetry,
        });
        return;
      }

      const logs = [
        `[${tsLabel}] POST /api/agents/${ctx.agent.id}/run`,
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
        attachments: persistedAttachments.length > 0 ? persistedAttachments : undefined,
      });

      const nextState = await recordAgentRunInStore(run, tenantId);
      const securityPolicy =
        nextState.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
      const serviceTelemetry = buildBaselineServiceTelemetry(
        nextState.workspace.groups,
        nextState.workspace.runHistory,
        new Date().toISOString(),
        {
          aiConfigured: isAiConfigured(),
          securityPolicy,
          activatedServiceIds: nextState.serviceActivationsByTenant?.[tenantId] ?? null,
        }
      );
      res.status(result.statusCode).json({
        error: result.error,
        run,
        groups: nextState.workspace.groups,
        runHistory: nextState.workspace.runHistory,
        serviceTelemetry,
      });
    })
  );

  // Studio conversational follow-up & artifact refinement (Authenticated + Tenant + CSRF + Quota Gate + AI Rate Limit)
  router.post('/agents/:id/studio-chat',
    authenticateToken,
    requireTenant,
    csrfProtection,
    requireTokenQuota,
    aiExecutionLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const agentId = req.params.id;
      const state = await loadStore();
      const currentWorkspace = getOrInitTenantWorkspace(state, tenantId);
      const ctx = findAgentContext(currentWorkspace, agentId);
      if (!ctx) {
        res.status(404).json({ error: 'Agent not found.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const runId = typeof body.runId === 'string' ? body.runId.trim() : undefined;
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 6000) : '';
      const { attachments, persistedAttachments } = sanitizeStudioAttachments(body.attachments);

      if (!message && attachments.length === 0) {
        res.status(400).json({ error: 'A follow-up message or attachment is required.' });
        return;
      }

      const existingRun = runId
        ? currentWorkspace.runHistory.find((r) => r.id === runId)
        : undefined;

      const bodyHistory = Array.isArray(body.conversationHistory)
        ? body.conversationHistory
            .filter(
              (m): m is { role: 'user' | 'agent'; content: string } =>
                Boolean(
                  m &&
                    typeof m === 'object' &&
                    ((m as { role?: unknown }).role === 'user' ||
                      (m as { role?: unknown }).role === 'agent') &&
                    typeof (m as { content?: unknown }).content === 'string'
                )
            )
            .slice(-10)
        : existingRun?.conversation?.map((m) => ({ role: m.role, content: m.content })) ?? [];

      const existingArtifacts = Array.isArray(body.existingArtifacts)
        ? (body.existingArtifacts as StudioArtifactDocument[]).slice(0, 6)
        : existingRun?.artifacts ?? [];

      const allPersistedAttachments = [
        ...(existingRun?.attachments ?? []),
        ...persistedAttachments,
      ].slice(-12);

      const result = await runAgentWithProvider({
        agent: ctx.agent,
        group: ctx.group,
        userBrief: message,
        attachments,
        conversationHistory: bodyHistory,
        existingArtifacts,
      });

      const tsLabel = new Date().toLocaleTimeString();

      if (!result.ok) {
        res.status(result.statusCode).json({
          error: result.error,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const priorConversation: StudioConversationMessage[] =
        existingRun?.conversation && existingRun.conversation.length > 0
          ? existingRun.conversation
          : [];

      const nextConversation: StudioConversationMessage[] = [
        ...priorConversation,
        {
          id: `msg-u-${Date.now()}`,
          role: 'user',
          content:
            message ||
            `Analyse complémentaire sur ${persistedAttachments.length} document(s).`,
          timestamp: nowIso,
          attachments: persistedAttachments.length > 0 ? persistedAttachments : undefined,
        },
        {
          id: `msg-a-${Date.now() + 1}`,
          role: 'agent',
          content: result.assistantReply,
          timestamp: nowIso,
          reasoningSteps: result.reasoningSteps,
          executedCommandsCount: result.executedCommandsCount,
          generatedFilesCount: result.artifacts.length,
          artifactIds: result.artifacts.map((a) => a.id),
        },
      ];

      // Merge updated tabs by tabTitle or append new ones cleanly
      const mergedArtifactsMap = new Map<string, StudioArtifactDocument>();
      for (const art of existingArtifacts) {
        mergedArtifactsMap.set(art.tabTitle.toLowerCase(), art);
      }
      for (const art of result.artifacts) {
        mergedArtifactsMap.set(art.tabTitle.toLowerCase(), art);
      }
      const mergedArtifacts = Array.from(mergedArtifactsMap.values()).slice(0, 8);

      const nextRun: RunRecord = existingRun
        ? {
            ...existingRun,
            status: 'success',
            durationMs: result.durationMs,
            timestamp: nowIso,
            summary: result.summary,
            deliverables: result.deliverables,
            nextActions: result.nextActions,
            model: result.model,
            attachments: allPersistedAttachments.length > 0 ? allPersistedAttachments : undefined,
            reasoningSteps: result.reasoningSteps,
            executedCommandsCount:
              (existingRun.executedCommandsCount ?? 0) + result.executedCommandsCount,
            artifacts: mergedArtifacts,
            conversation: nextConversation,
            logs: [
              ...existingRun.logs,
              `[${tsLabel}] Studio follow-up (${result.durationMs}ms): ${result.summary}`,
            ].slice(-30),
          }
        : createRunRecord({
            agentId: ctx.agent.id,
            agentName: ctx.agent.name,
            groupId: ctx.group.id,
            groupTitle: ctx.group.title,
            status: 'success',
            durationMs: result.durationMs,
            summary: result.summary,
            logs: [
              `[${tsLabel}] POST /api/agents/${ctx.agent.id}/studio-chat`,
              `[${tsLabel}] Model: ${result.model}`,
              `[${tsLabel}] 200 OK (${result.durationMs}ms)`,
            ],
            prompt: message || undefined,
            deliverables: result.deliverables,
            nextActions: result.nextActions,
            model: result.model,
            attachments: allPersistedAttachments.length > 0 ? allPersistedAttachments : undefined,
            reasoningSteps: result.reasoningSteps,
            executedCommandsCount: result.executedCommandsCount,
            artifacts: mergedArtifacts,
            conversation: nextConversation,
          });

      const nextState = await appendStudioTurnToRunInStore(existingRun?.id, nextRun, tenantId);
      const updatedOrg = await deductTenantQuotaInStore(tenantId, 1);

      const securityPolicy =
        nextState.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
      const serviceTelemetry = buildBaselineServiceTelemetry(
        nextState.workspace.groups,
        nextState.workspace.runHistory,
        new Date().toISOString(),
        {
          aiConfigured: isAiConfigured(),
          securityPolicy,
          activatedServiceIds: nextState.serviceActivationsByTenant?.[tenantId] ?? null,
        }
      );

      res.json({
        run: nextState.run,
        groups: nextState.workspace.groups,
        runHistory: nextState.workspace.runHistory,
        organization: updatedOrg,
        serviceTelemetry,
      });
    })
  );

  // Clear run history
  router.delete('/runs',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const nextState = await clearRunHistoryInStore(req.auth!.tenantId);
      res.json({
        runHistory: nextState.workspace.runHistory,
        workflows: nextState.workspace.workflows,
      });
    })
  );

  // Create a new workflow
  router.post('/workflows',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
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
          : 'r2';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';

      if (!name) {
        res.status(400).json({ error: 'Workflow name is required.' });
        return;
      }

      const { workflow, workspace } = await createWorkflowInStore({
        name,
        integrations,
        folder,
        subfolder,
        status,
        icon,
        linkedAgentId,
        description,
        tenantId,
      });

      res.status(201).json({ workflow, workflows: workspace.workflows });
    })
  );

  // Update workflow status (active / paused / draft)
  router.patch('/workflows/:id',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawStatus = typeof body.status === 'string' ? body.status : '';
      if (rawStatus !== 'active' && rawStatus !== 'paused' && rawStatus !== 'draft') {
        res.status(400).json({ error: 'Valid status (active, paused, draft) is required.' });
        return;
      }

      const { workflow, workspace } = await updateWorkflowStatusInStore(
        req.params.id,
        rawStatus,
        tenantId
      );
      if (!workflow) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }

      res.json({ workflow, workflows: workspace.workflows });
    })
  );

  // Execute a workflow via its linked Gemini agent (Quota Gate + AI Rate Limit)
  router.post('/workflows/:id/run',
    authenticateToken,
    requireTenant,
    csrfProtection,
    requireTokenQuota,
    aiExecutionLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const tenantId = req.auth!.tenantId;
      const state = await loadStore();
      const currentWorkspace = getOrInitTenantWorkspace(state, tenantId);
      const workflow = currentWorkspace.workflows.find((w) => w.id === req.params.id);
      if (!workflow) {
        res.status(404).json({ error: 'Workflow not found.' });
        return;
      }

      const ctx =
        findAgentContext(currentWorkspace, workflow.linkedAgentId) ??
        findAgentContext(currentWorkspace, 'r2') ??
        (currentWorkspace.groups[0]?.agents[0]
          ? { agent: currentWorkspace.groups[0].agents[0], group: currentWorkspace.groups[0] }
          : null);

      if (!ctx) {
        res.status(500).json({ error: 'No orchestration agent available to run workflow.' });
        return;
      }

      const result = await runAgentWithProvider({
        agent: ctx.agent,
        group: ctx.group,
        userBrief: `Execute Fieldnote workflow "${workflow.name}" (${workflow.integrations} · folder: ${workflow.folder}). ${workflow.description}`,
      });

      const tsLabel = new Date().toLocaleTimeString();

      if (result.ok) {
        const logs = [
          `[${tsLabel}] POST /api/workflows/${workflow.id}/run`,
          `[${tsLabel}] Orchestrated by ${ctx.agent.name} (${ctx.group.title}) · ${result.model}`,
          `[${tsLabel}] 200 OK (${result.durationMs}ms)`,
          `[${tsLabel}] ${result.summary}`,
        ];

        const run = createRunRecord({
          agentId: ctx.agent.id,
          agentName: `${workflow.name} · ${ctx.agent.name}`,
          groupId: ctx.group.id,
          groupTitle: workflow.folder,
          workflowId: workflow.id,
          status: 'success',
          durationMs: result.durationMs,
          summary: result.summary,
          logs,
          deliverables: result.deliverables,
          nextActions: result.nextActions,
          model: result.model,
        });

        const nextState = await recordWorkflowRunInStore(workflow.id, run, tenantId);
        const updatedOrg = await deductTenantQuotaInStore(tenantId, 1);
        const securityPolicy =
          nextState.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
        const serviceTelemetry = buildBaselineServiceTelemetry(
          nextState.workspace.groups,
          nextState.workspace.runHistory,
          new Date().toISOString(),
          {
            aiConfigured: isAiConfigured(),
            securityPolicy,
            activatedServiceIds: nextState.serviceActivationsByTenant?.[tenantId] ?? null,
          }
        );
        res.json({
          run,
          workflows: nextState.workspace.workflows,
          groups: nextState.workspace.groups,
          runHistory: nextState.workspace.runHistory,
          organization: updatedOrg,
          serviceTelemetry,
        });
        return;
      }

      const logs = [
        `[${tsLabel}] POST /api/workflows/${workflow.id}/run`,
        `[${tsLabel}] Error ${result.statusCode} (${result.durationMs}ms)`,
        `[${tsLabel}] ${result.error}`,
      ];

      const run = createRunRecord({
        agentId: ctx.agent.id,
        agentName: `${workflow.name} · ${ctx.agent.name}`,
        groupId: ctx.group.id,
        groupTitle: workflow.folder,
        workflowId: workflow.id,
        status: 'error',
        durationMs: result.durationMs,
        summary: result.error,
        logs,
      });

      const nextState = await recordWorkflowRunInStore(workflow.id, run, tenantId);
      const securityPolicy =
        nextState.securityPolicies.find((p) => p.tenantId === tenantId) ?? null;
      const serviceTelemetry = buildBaselineServiceTelemetry(
        nextState.workspace.groups,
        nextState.workspace.runHistory,
        new Date().toISOString(),
        {
          aiConfigured: isAiConfigured(),
          securityPolicy,
          activatedServiceIds: nextState.serviceActivationsByTenant?.[tenantId] ?? null,
        }
      );
      res.status(result.statusCode).json({
        error: result.error,
        run,
        workflows: nextState.workspace.workflows,
        groups: nextState.workspace.groups,
        runHistory: nextState.workspace.runHistory,
        serviceTelemetry,
      });
    })
  );

  // Create a new approval item
  router.post('/approvals',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const subtitle =
        typeof body.subtitle === 'string' && body.subtitle.trim().length > 0
          ? body.subtitle.trim()
          : 'Submitted for human-in-the-loop review';
      if (!title) {
        res.status(400).json({ error: 'Approval title is required.' });
        return;
      }
      const created = await createApprovalInStore(
        {
          title,
          subtitle,
          locked: Boolean(body.locked),
          workflowId: typeof body.workflowId === 'string' ? body.workflowId : undefined,
        },
        req.auth!.tenantId
      );
      res.status(201).json(created);
    })
  );

  // Approve or decline a pending approval item
  router.post('/approvals/:id/decide',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const decision = body.decision;
      if (decision !== 'approved' && decision !== 'declined') {
        res.status(400).json({ error: 'decision must be "approved" or "declined".' });
        return;
      }

      const { approval, workspace } = await decideApprovalInStore(
        req.params.id,
        decision,
        req.auth!.tenantId
      );
      if (!approval) {
        res.status(404).json({ error: 'Approval item not found.' });
        return;
      }

      res.json({ approval, approvals: workspace.approvals });
    })
  );

  // Batch approve or decline all pending approvals
  router.post('/approvals/batch',
    authenticateToken,
    requireTenant,
    requireActiveSubscription,
    csrfProtection,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const decision = body.decision;
      if (decision !== 'approved' && decision !== 'declined') {
        res.status(400).json({ error: 'decision must be "approved" or "declined".' });
        return;
      }
      const nextState = await batchDecideApprovalsInStore(decision, req.auth!.tenantId);
      res.json({ approvals: nextState.workspace.approvals });
    })
  );

  // Scoped JSON error handler for API routes (never leak stack traces in production)
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error ? err.message : 'Internal server error.';
    console.error('[api-error]', {
      message,
      ...(isProductionEnv() ? {} : { stack: err instanceof Error ? err.stack : undefined }),
    });
    if (res.headersSent) return;
    res.status(500).json({
      error: isProductionEnv() ? 'Internal server error.' : message,
    });
  });

  // Return JSON 404 for unmatched /api/* endpoints instead of falling through to SPA HTML
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
  return router;
}