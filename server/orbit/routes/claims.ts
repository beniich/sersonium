import express from 'express';
import { getOrInitTenantWorkspace, loadStore } from '../store.ts';
import { GoogleGenAI, Type } from '@google/genai';
import {
  CLAIM_CATEGORIES,
  CLAIM_PRIORITY_SLA,
  type CafmDefaultParams,
  type CafmRubriqueConfig,
  type CafmSiteConfig,
  type CafmSlaRule,
  type CafmTeamConfig,
  type ClaimAiTriage,
  type ClaimCategory,
  type ClaimImpact,
  type ClaimPriority,
  type ClaimStatus,
  type ClaimUrgency,
  computeClaimsKpis,
  normalizeCafmSettings,
} from '../../../src/data/cafmClaims.ts';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth.ts';
import { isProductionEnv } from '../config/security.ts';
import { asyncHandler } from '../middleware/asyncHandler.ts';
import { requireActiveSubscription, requireTokenQuota } from '../middleware/gates.ts';
import { rateLimit } from '../middleware/rateLimit.ts';
import { isAiConfigured } from '../serviceTelemetry.ts';
import {
  addClaimCommentInStore,
  attachClaimAiTriageInStore,
  createClaimInStore,
  createWorkOrderFromClaimInStore,
  deleteClaimInStore,
  
  resetCafmSettingsInStore,
  transitionClaimInStore,
  updateCafmSettingsInStore,
  updateClaimInStore,
} from '../claimsInventoryStore.ts';

export const claimsRouter = express.Router();

const claimsAiRateLimit = rateLimit({
  keyPrefix: 'ai-claims',
  maxRequests: 30,
  windowSeconds: 60,
});

claimsRouter.use(authenticateToken, requireTenant, requireActiveSubscription);

const ACTIVE_MODEL = 'gemini-4-hydrogen';

const VALID_IMPACTS = new Set<ClaimImpact>(['critical', 'high', 'medium', 'low']);
const VALID_URGENCIES = new Set<ClaimUrgency>(['immediate', 'urgent', 'normal', 'planned']);
const VALID_PRIORITIES = new Set<ClaimPriority>(['P1', 'P2', 'P3', 'P4']);
const VALID_STATUSES = new Set<ClaimStatus>([
  'NEW',
  'TRIAGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
]);
const VALID_CATEGORIES = new Set<ClaimCategory>(CLAIM_CATEGORIES);

claimsRouter.get(
  '/settings',
  authenticateToken,
  requireTenant,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const settings = normalizeCafmSettings(workspace.cafmSettings);
    res.json({
      settings,
      isSuperadmin: req.auth!.role === 'Owner',
      role: req.auth!.role,
    });
  })
);

claimsRouter.put(
  '/settings',
  authenticateToken,
  requireTenant,
  requireRole('Owner'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawRubriques = Array.isArray(body.rubriques) ? body.rubriques : [];
    const rawSites = Array.isArray(body.sites) ? body.sites : [];
    const rawTeams = Array.isArray(body.teams) ? body.teams : [];

    const rubriques: CafmRubriqueConfig[] = [];
    const seenNames = new Set<string>();
    for (let i = 0; i < rawRubriques.length; i++) {
      const r = (rawRubriques[i] ?? {}) as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name.trim().slice(0, 70) : '';
      if (!name || seenNames.has(name.toLowerCase())) continue;
      seenNames.add(name.toLowerCase());
      const codeRaw = typeof r.code === 'string' ? r.code.trim().toUpperCase().slice(0, 10) : '';
      const code = codeRaw || `RUB${i + 1}`;
      const prioRaw = r.defaultPriority as ClaimPriority;
      const defaultPriority: ClaimPriority = VALID_PRIORITIES.has(prioRaw) ? prioRaw : 'P3';
      const slaOverrideHours =
        typeof r.slaOverrideHours === 'number' &&
        Number.isFinite(r.slaOverrideHours) &&
        r.slaOverrideHours > 0
          ? Math.min(720, Math.round(r.slaOverrideHours))
          : null;
      rubriques.push({
        id:
          typeof r.id === 'string' && r.id.trim()
            ? r.id.trim().slice(0, 50)
            : `rub-${Date.now()}-${i}`,
        code,
        name,
        description:
          typeof r.description === 'string' ? r.description.trim().slice(0, 220) : '',
        defaultTeam:
          typeof r.defaultTeam === 'string' && r.defaultTeam.trim()
            ? r.defaultTeam.trim().slice(0, 80)
            : null,
        defaultPriority,
        slaOverrideHours,
        active: r.active !== false,
        order: i + 1,
      });
    }

    if (rubriques.length === 0) {
      res.status(400).json({ error: 'At least one active CAFM category is required.' });
      return;
    }

    const sites: CafmSiteConfig[] = [];
    for (let i = 0; i < rawSites.length; i++) {
      const s = (rawSites[i] ?? {}) as Record<string, unknown>;
      const siteName =
        typeof s.siteName === 'string' ? s.siteName.trim().slice(0, 80) : '';
      if (!siteName) continue;
      const buildings = Array.isArray(s.buildings)
        ? s.buildings
            .map((b) => String(b).trim().slice(0, 60))
            .filter(Boolean)
        : [];
      const floors = Array.isArray(s.floors)
        ? s.floors
            .map((f) => String(f).trim().slice(0, 30))
            .filter(Boolean)
        : [];
      sites.push({
        id:
          typeof s.id === 'string' && s.id.trim()
            ? s.id.trim().slice(0, 50)
            : `site-${Date.now()}-${i}`,
        siteName,
        buildings: buildings.length > 0 ? buildings : ['Main Building'],
        floors: floors.length > 0 ? floors : ['GF'],
        active: s.active !== false,
      });
    }
    if (sites.length === 0) {
      res.status(400).json({ error: 'At least one CAFM property site is required.' });
      return;
    }

    const teams: CafmTeamConfig[] = [];
    for (let i = 0; i < rawTeams.length; i++) {
      const t = (rawTeams[i] ?? {}) as Record<string, unknown>;
      const team = typeof t.team === 'string' ? t.team.trim().slice(0, 80) : '';
      if (!team) continue;
      teams.push({
        id:
          typeof t.id === 'string' && t.id.trim()
            ? t.id.trim().slice(0, 50)
            : `team-${Date.now()}-${i}`,
        team,
        lead:
          typeof t.lead === 'string' && t.lead.trim()
            ? t.lead.trim().slice(0, 70)
            : 'Team Lead',
        active: t.active !== false,
      });
    }

    const rawSla = (body.slaRules ?? {}) as Record<string, Record<string, unknown>>;
    const slaRules = {} as Record<ClaimPriority, CafmSlaRule>;
    for (const prio of ['P1', 'P2', 'P3', 'P4'] as ClaimPriority[]) {
      const def = CLAIM_PRIORITY_SLA[prio];
      const entry = rawSla[prio] ?? {};
      const responseMinutes =
        typeof entry.responseMinutes === 'number' &&
        Number.isFinite(entry.responseMinutes) &&
        entry.responseMinutes >= 5
          ? Math.min(10080, Math.round(entry.responseMinutes))
          : def.responseMinutes;
      const resolutionHours =
        typeof entry.resolutionHours === 'number' &&
        Number.isFinite(entry.resolutionHours) &&
        entry.resolutionHours >= 1
          ? Math.min(720, Math.round(entry.resolutionHours))
          : def.resolutionHours;
      slaRules[prio] = {
        label:
          typeof entry.label === 'string' && entry.label.trim()
            ? entry.label.trim().slice(0, 40)
            : def.label,
        responseMinutes,
        resolutionHours,
      };
    }

    const renames = Array.isArray(body.renames)
      ? body.renames
          .map((pair) => {
            const p = (pair ?? {}) as Record<string, unknown>;
            return {
              from: typeof p.from === 'string' ? p.from.trim().slice(0, 70) : '',
              to: typeof p.to === 'string' ? p.to.trim().slice(0, 70) : '',
            };
          })
          .filter((p) => p.from && p.to && p.from !== p.to)
      : [];

    const rawDefaults =
      body.defaults && typeof body.defaults === 'object'
        ? (body.defaults as Record<string, unknown>)
        : null;
    const defaults: CafmDefaultParams | undefined = rawDefaults
      ? {
          defaultCategory:
            typeof rawDefaults.defaultCategory === 'string' && rawDefaults.defaultCategory.trim()
              ? rawDefaults.defaultCategory.trim().slice(0, 70)
              : (rubriques.find((r) => r.active)?.name ?? rubriques[0].name),
          defaultSite:
            typeof rawDefaults.defaultSite === 'string' && rawDefaults.defaultSite.trim()
              ? rawDefaults.defaultSite.trim().slice(0, 80)
              : (sites.find((s) => s.active)?.siteName ?? sites[0].siteName),
          defaultTeam:
            typeof rawDefaults.defaultTeam === 'string' && rawDefaults.defaultTeam.trim()
              ? rawDefaults.defaultTeam.trim().slice(0, 80)
              : null,
          defaultPriority: VALID_PRIORITIES.has(rawDefaults.defaultPriority as ClaimPriority)
            ? (rawDefaults.defaultPriority as ClaimPriority)
            : 'P3',
          defaultImpact: VALID_IMPACTS.has(rawDefaults.defaultImpact as ClaimImpact)
            ? (rawDefaults.defaultImpact as ClaimImpact)
            : 'high',
          defaultUrgency: VALID_URGENCIES.has(rawDefaults.defaultUrgency as ClaimUrgency)
            ? (rawDefaults.defaultUrgency as ClaimUrgency)
            : 'urgent',
          defaultSlaHours:
            typeof rawDefaults.defaultSlaHours === 'number' &&
            Number.isFinite(rawDefaults.defaultSlaHours) &&
            rawDefaults.defaultSlaHours > 0
              ? Math.min(720, Math.round(rawDefaults.defaultSlaHours))
              : null,
        }
      : undefined;

    const result = await updateCafmSettingsInStore(
      req.auth!.tenantId,
      {
        rubriques,
        sites,
        teams,
        slaRules,
        defaults,
        approvalThresholdEur:
          typeof body.approvalThresholdEur === 'number' &&
          Number.isFinite(body.approvalThresholdEur)
            ? Math.max(0, Math.round(body.approvalThresholdEur))
            : 1500,
        autoEscalateP1: body.autoEscalateP1 !== false,
        allowManualPriorityOverride: body.allowManualPriorityOverride !== false,
        renames,
      },
      req.auth!.name,
      req.auth!.sub
    );

    res.json({
      settings: result.settings,
      claims: result.claims,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);

claimsRouter.post(
  '/settings/reset',
  authenticateToken,
  requireTenant,
  requireRole('Owner'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await resetCafmSettingsInStore(
      req.auth!.tenantId,
      req.auth!.name,
      req.auth!.sub
    );
    res.json({
      settings: result.settings,
      claims: result.claims,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);

claimsRouter.get(
  '/',
  authenticateToken,
  requireTenant,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const claims = workspace.claims ?? [];
    res.json({
      claims,
      settings: normalizeCafmSettings(workspace.cafmSettings),
      kpis: computeClaimsKpis(claims),
    });
  })
);

claimsRouter.post(
  '/',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 1500) : '';

    if (!title) {
      res.status(400).json({ error: 'Claim title is required.' });
      return;
    }

    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const settings = normalizeCafmSettings(workspace.cafmSettings);
    const configuredRubriques = settings.rubriques;
    const allowedCategories = new Set<string>([
      ...VALID_CATEGORIES,
      ...configuredRubriques.map((r) => r.name),
      ...(settings.defaults.defaultCategory ? [settings.defaults.defaultCategory] : []),
    ]);

    const rawCategory =
      typeof body.category === 'string' ? body.category.trim().slice(0, 70) : '';
    const category: ClaimCategory = allowedCategories.has(rawCategory)
      ? rawCategory
      : settings.defaults.defaultCategory ||
        configuredRubriques.find((r) => r.active)?.name ||
        'HVAC & Climate Control';
    const rawImpact = body.impact as ClaimImpact;
    const impact: ClaimImpact = VALID_IMPACTS.has(rawImpact)
      ? rawImpact
      : settings.defaults.defaultImpact;
    const rawUrgency = body.urgency as ClaimUrgency;
    const urgency: ClaimUrgency = VALID_URGENCIES.has(rawUrgency)
      ? rawUrgency
      : settings.defaults.defaultUrgency;
    const rawPriority = body.priority as ClaimPriority | undefined;
    const priority = rawPriority && VALID_PRIORITIES.has(rawPriority) ? rawPriority : undefined;

    const siteName =
      typeof body.siteName === 'string' && body.siteName.trim()
        ? body.siteName.trim().slice(0, 80)
        : settings.defaults.defaultSite || 'Paris-La Défense Campus';
    const matchedSite =
      settings.sites.find((s) => s.siteName === siteName) ?? settings.sites[0];
    const building =
      typeof body.building === 'string' && body.building.trim()
        ? body.building.trim().slice(0, 80)
        : matchedSite?.buildings[0] ?? 'Horizon Tower A';
    const floor =
      typeof body.floor === 'string' && body.floor.trim()
        ? body.floor.trim().slice(0, 30)
        : matchedSite?.floors[0] ?? 'GF';
    const zone =
      typeof body.zone === 'string' && body.zone.trim()
        ? body.zone.trim().slice(0, 80)
        : 'General Zone';
    const assetTag =
      typeof body.assetTag === 'string' && body.assetTag.trim()
        ? body.assetTag.trim().slice(0, 40)
        : 'AST-GEN-01';
    const assetName =
      typeof body.assetName === 'string' && body.assetName.trim()
        ? body.assetName.trim().slice(0, 80)
        : 'Technical Equipment';

    const requesterName =
      typeof body.requesterName === 'string' && body.requesterName.trim()
        ? body.requesterName.trim().slice(0, 80)
        : req.auth!.name;
    const requesterEmail =
      typeof body.requesterEmail === 'string' && body.requesterEmail.trim()
        ? body.requesterEmail.trim().slice(0, 120)
        : req.auth!.email;

    const result = await createClaimInStore(
      req.auth!.tenantId,
      {
        title,
        description,
        category,
        impact,
        urgency,
        priority,
        siteName,
        building,
        floor,
        zone,
        assetTag,
        assetName,
        requesterName,
        requesterEmail,
        assigneeName:
          typeof body.assigneeName === 'string' ? body.assigneeName.trim().slice(0, 80) : null,
        assigneeTeam:
          typeof body.assigneeTeam === 'string' ? body.assigneeTeam.trim().slice(0, 80) : null,
        estimatedCostEur:
          typeof body.estimatedCostEur === 'number' ? body.estimatedCostEur : 0,
      },
      req.auth!.sub
    );

    res.status(201).json({
      claim: result.claim,
      claims: result.claims,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);

claimsRouter.patch(
  '/:id',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updates: Parameters<typeof updateClaimInStore>[2] = {};

    if (typeof body.title === 'string' && body.title.trim()) {
      updates.title = body.title.trim().slice(0, 140);
    }
    if (typeof body.description === 'string') {
      updates.description = body.description.trim().slice(0, 1500);
    }
    if (typeof body.category === 'string' && body.category.trim()) {
      updates.category = body.category.trim().slice(0, 70);
    }
    if (typeof body.priority === 'string' && VALID_PRIORITIES.has(body.priority as ClaimPriority)) {
      updates.priority = body.priority as ClaimPriority;
    }
    if (typeof body.impact === 'string' && VALID_IMPACTS.has(body.impact as ClaimImpact)) {
      updates.impact = body.impact as ClaimImpact;
    }
    if (typeof body.urgency === 'string' && VALID_URGENCIES.has(body.urgency as ClaimUrgency)) {
      updates.urgency = body.urgency as ClaimUrgency;
    }
    if (typeof body.siteName === 'string' && body.siteName.trim()) {
      updates.siteName = body.siteName.trim().slice(0, 80);
    }
    if (typeof body.building === 'string' && body.building.trim()) {
      updates.building = body.building.trim().slice(0, 80);
    }
    if (typeof body.floor === 'string' && body.floor.trim()) {
      updates.floor = body.floor.trim().slice(0, 30);
    }
    if (typeof body.zone === 'string') {
      updates.zone = body.zone.trim().slice(0, 80);
    }
    if (typeof body.assetTag === 'string') {
      updates.assetTag = body.assetTag.trim().slice(0, 40);
    }
    if (typeof body.assetName === 'string') {
      updates.assetName = body.assetName.trim().slice(0, 80);
    }
    if (body.assigneeName === null || typeof body.assigneeName === 'string') {
      updates.assigneeName = body.assigneeName ? body.assigneeName.trim().slice(0, 80) : null;
    }
    if (body.assigneeTeam === null || typeof body.assigneeTeam === 'string') {
      updates.assigneeTeam = body.assigneeTeam ? body.assigneeTeam.trim().slice(0, 80) : null;
    }
    if (typeof body.estimatedCostEur === 'number' && Number.isFinite(body.estimatedCostEur)) {
      updates.estimatedCostEur = Math.max(0, body.estimatedCostEur);
    }
    if (typeof body.actualCostEur === 'number' && Number.isFinite(body.actualCostEur)) {
      updates.actualCostEur = Math.max(0, body.actualCostEur);
    }
    if (typeof body.escalated === 'boolean') {
      updates.escalated = body.escalated;
    }
    if (typeof body.rootCause === 'string') {
      updates.rootCause = body.rootCause.trim().slice(0, 400);
    }
    if (typeof body.resolutionNotes === 'string') {
      updates.resolutionNotes = body.resolutionNotes.trim().slice(0, 600);
    }
    if (
      body.csatRating === null ||
      (typeof body.csatRating === 'number' && body.csatRating >= 1 && body.csatRating <= 5)
    ) {
      updates.csatRating = body.csatRating;
    }

    const result = await updateClaimInStore(
      req.auth!.tenantId,
      req.params.id,
      updates,
      req.auth!.name,
      req.auth!.sub
    );
    if (!result.claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    res.json({
      claim: result.claim,
      claims: result.claims,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);

claimsRouter.post(
  '/:id/transition',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const status = body.status as ClaimStatus;
    if (!VALID_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid CAFM workflow status.' });
      return;
    }

    const result = await transitionClaimInStore(
      req.auth!.tenantId,
      req.params.id,
      {
        status,
        note: typeof body.note === 'string' ? body.note.slice(0, 300) : undefined,
        rootCause: typeof body.rootCause === 'string' ? body.rootCause.slice(0, 400) : undefined,
        resolutionNotes:
          typeof body.resolutionNotes === 'string'
            ? body.resolutionNotes.slice(0, 600)
            : undefined,
        actualCostEur:
          typeof body.actualCostEur === 'number' && Number.isFinite(body.actualCostEur)
            ? body.actualCostEur
            : undefined,
      },
      req.auth!.name,
      req.auth!.sub
    );

    if (!result.claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    res.json({
      claim: result.claim,
      claims: result.claims,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);

claimsRouter.post(
  '/:id/comments',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';
    if (!message) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }

    const result = await addClaimCommentInStore(
      req.auth!.tenantId,
      req.params.id,
      message,
      req.auth!.name,
      req.auth!.sub
    );
    if (!result.claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    res.json({
      claim: result.claim,
      claims: result.claims,
    });
  })
);

claimsRouter.post(
  '/:id/work-order',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await createWorkOrderFromClaimInStore(
      req.auth!.tenantId,
      req.params.id,
      {
        assigneeName:
          typeof body.assigneeName === 'string' ? body.assigneeName.slice(0, 80) : undefined,
        assigneeTeam:
          typeof body.assigneeTeam === 'string' ? body.assigneeTeam.slice(0, 80) : undefined,
        estimatedCostEur:
          typeof body.estimatedCostEur === 'number' && Number.isFinite(body.estimatedCostEur)
            ? body.estimatedCostEur
            : undefined,
      },
      req.auth!.name,
      req.auth!.sub
    );

    if (!result.claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    res.json({
      claim: result.claim,
      claims: result.claims,
      approvals: result.approvals,
      workOrderId: result.workOrderId,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);

claimsRouter.post(
  '/:id/ai-triage',
  authenticateToken,
  requireTenant,
  csrfProtection,
  requireTokenQuota,
  claimsAiRateLimit,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const claim = (workspace.claims ?? []).find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }

    if (!isAiConfigured()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server for AI triage.',
      });
      return;
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const prompt = `You are a senior CMMS / CAFM engineering specialist (IBM Maximo & IBM TRIRIGA standard).
Analyze this technical claim and respond in English in strict JSON format:
- Reference: ${claim.reference}
- Title: ${claim.title}
- Description: ${claim.description}
- Category: ${claim.category}
- Current priority: ${claim.priority} (Impact: ${claim.impact}, Urgency: ${claim.urgency})
- Location: ${claim.siteName} / ${claim.building} / ${claim.floor} / ${claim.zone}
- Asset: ${claim.assetTag} (${claim.assetName})`;

    let rawText = '';
    try {
      const response = await ai.models.generateContent({
        model: ACTIVE_MODEL,
        contents: prompt,
        config: {
          temperature: 0.25,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedPriority: { type: Type.STRING, enum: ['P1', 'P2', 'P3', 'P4'] },
              probableCause: { type: Type.STRING },
              recommendedTrade: { type: Type.STRING },
              estimatedHours: { type: Type.NUMBER },
              checklist: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'recommendedPriority',
              'probableCause',
              'recommendedTrade',
              'estimatedHours',
              'checklist',
            ],
          },
        },
      });
      rawText = response.text?.trim() ?? '';
    } catch (err) {
      res.status(502).json({
        error: isProductionEnv()
          ? 'AI triage service temporarily unavailable.'
          : err instanceof Error
            ? err.message
            : 'AI triage request failed.',
      });
      return;
    }

    if (!rawText) {
      res.status(502).json({ error: 'Empty response from triage model.' });
      return;
    }

    let parsed: {
      recommendedPriority?: ClaimPriority;
      probableCause?: string;
      recommendedTrade?: string;
      estimatedHours?: number;
      checklist?: string[];
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: 'Malformed JSON received from triage model.' });
      return;
    }

    const triage: ClaimAiTriage = {
      analyzedAt: new Date().toISOString(),
      recommendedPriority: VALID_PRIORITIES.has(parsed.recommendedPriority as ClaimPriority)
        ? (parsed.recommendedPriority as ClaimPriority)
        : claim.priority,
      probableCause: (parsed.probableCause || 'On-site technical inspection required.').slice(0, 300),
      recommendedTrade: (parsed.recommendedTrade || claim.category).slice(0, 80),
      estimatedHours:
        typeof parsed.estimatedHours === 'number' && parsed.estimatedHours > 0
          ? Number(parsed.estimatedHours.toFixed(1))
          : 2,
      checklist: Array.isArray(parsed.checklist)
        ? parsed.checklist.slice(0, 6).map((s) => String(s).slice(0, 140))
        : ['Verify safety lockout/tagout', 'Inspect BMS control parameters'],
      model: ACTIVE_MODEL,
    };

    const updated = await attachClaimAiTriageInStore(
      req.auth!.tenantId,
      claim.id,
      triage,
      req.auth!.name,
      req.auth!.sub
    );

    res.json({
      claim: updated.claim,
      claims: updated.claims,
      triage,
    });
  })
);

claimsRouter.delete(
  '/:id',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await deleteClaimInStore(
      req.auth!.tenantId,
      req.params.id,
      req.auth!.sub
    );
    if (!result.deleted) {
      res.status(404).json({ error: 'Claim not found.' });
      return;
    }
    res.json({
      ok: true,
      claims: result.claims,
      kpis: computeClaimsKpis(result.claims),
    });
  })
);
