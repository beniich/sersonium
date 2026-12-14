import { createWorkflowItem } from '../../src/utils/orchestrator.ts';
import {
  CLAIM_PRIORITY_SLA,
  type CafmClaim,
  type CafmDefaultParams,
  type CafmRubriqueConfig,
  type CafmSettings,
  type CafmSiteConfig,
  type CafmSlaRule,
  type CafmTeamConfig,
  type ClaimAiTriage,
  type ClaimCategory,
  type ClaimImpact,
  type ClaimPriority,
  type ClaimStatus,
  type ClaimUrgency,
  buildDefaultCafmSettings,
  buildSeedClaims,
  computePriorityFromMatrix,
  computeSlaDeadlines,
  normalizeCafmSettings,
} from '../../src/data/cafmClaims.ts';
import {
  type InventoryCategory,
  type InventoryCategoryConfig,
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementKind,
  type InventoryQrConfig,
  type InventorySettings,
  type InventorySkuRule,
  type InventoryWarehouseConfig,
  buildDefaultInventorySettings,
  buildSeedInventory,
  buildSeedInventoryMovements,
  computeInventoryMovementStatus,
  formatInventoryTimestamp,
  generateNextSku,
  normalizeInventorySettings,
} from '../../src/data/inventoryStock.ts';
import {
  type TenantWorkspaceState,
  getOrInitTenantWorkspace,
  recordAuditLog,
  withStoreTransaction,
} from './store.ts';

function ensureClaimsArray(workspace: TenantWorkspaceState, tenantId: string): CafmClaim[] {
  if (!Array.isArray(workspace.claims)) {
    workspace.claims = buildSeedClaims(tenantId);
  }
  return workspace.claims;
}

function ensureCafmSettings(workspace: TenantWorkspaceState): CafmSettings {
  workspace.cafmSettings = normalizeCafmSettings(workspace.cafmSettings);
  return workspace.cafmSettings;
}

export async function createClaimInStore(
  tenantId: string,
  input: {
    title: string;
    description: string;
    category: ClaimCategory;
    impact: ClaimImpact;
    urgency: ClaimUrgency;
    priority?: ClaimPriority;
    siteName: string;
    building: string;
    floor: string;
    zone: string;
    assetTag: string;
    assetName: string;
    requesterName: string;
    requesterEmail: string;
    assigneeName?: string | null;
    assigneeTeam?: string | null;
    estimatedCostEur?: number;
  },
  actorId: string
): Promise<{ claim: CafmClaim; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const settings = ensureCafmSettings(workspace);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const priority = input.priority ?? computePriorityFromMatrix(input.impact, input.urgency);
    const matchedRubrique = settings.rubriques.find(
      (r) => r.name.toLowerCase() === input.category.toLowerCase()
    );
    const sla = computeSlaDeadlines(
      priority,
      nowMs,
      settings.slaRules,
      matchedRubrique?.slaOverrideHours ?? settings.defaults.defaultSlaHours ?? null
    );

    const maxSeq = claims.reduce((max, c) => {
      const m = c.reference.match(/(\d+)$/);
      const n = m ? Number.parseInt(m[1], 10) : 0;
      return Number.isFinite(n) && n > max ? n : max;
    }, 421);
    const year = new Date(nowMs).getFullYear();
    const reference = `SR-${year}-${String(maxSeq + 1).padStart(4, '0')}`;

    const hasExplicitAssignee = Boolean(input.assigneeName?.trim() || input.assigneeTeam?.trim());
    const resolvedTeam =
      input.assigneeTeam?.trim() ||
      matchedRubrique?.defaultTeam ||
      settings.defaults.defaultTeam ||
      null;
    const initialStatus: ClaimStatus = hasExplicitAssignee ? 'ASSIGNED' : 'NEW';
    const hasAssignee = hasExplicitAssignee;

    const claim: CafmClaim = {
      id: `clm-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      reference,
      tenantId,
      title: input.title,
      description: input.description,
      category: input.category,
      priority,
      impact: input.impact,
      urgency: input.urgency,
      status: initialStatus,
      siteName: input.siteName,
      building: input.building,
      floor: input.floor,
      zone: input.zone,
      assetTag: input.assetTag,
      assetName: input.assetName,
      requesterName: input.requesterName,
      requesterEmail: input.requesterEmail,
      assigneeName: input.assigneeName?.trim() || null,
      assigneeTeam: resolvedTeam,
      workOrderId: null,
      estimatedCostEur: Math.max(0, Number(input.estimatedCostEur) || 0),
      actualCostEur: 0,
      slaResponseMinutes: sla.slaResponseMinutes,
      slaResolutionHours: sla.slaResolutionHours,
      slaResponseDueAt: sla.slaResponseDueAt,
      slaResolutionDueAt: sla.slaResolutionDueAt,
      respondedAt: hasAssignee ? nowIso : null,
      resolvedAt: null,
      closedAt: null,
      escalated: priority === 'P1' && settings.autoEscalateP1,
      rootCause: '',
      resolutionNotes: '',
      csatRating: null,
      aiTriage: null,
      history: [
        {
          id: `evt-${nowMs}-1`,
          at: nowIso,
          actor: input.requesterName,
          kind: 'created',
          message: `Claim ${reference} created (${priority} · ${input.assetTag || input.building})`,
        },
        ...(hasAssignee
          ? [
              {
                id: `evt-${nowMs}-2`,
                at: nowIso,
                actor: input.requesterName,
                kind: 'assignment' as const,
                message: `Assigned on creation to ${input.assigneeName ?? input.assigneeTeam}`,
              },
            ]
          : []),
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    workspace.claims = [claim, ...claims];
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_CLAIM_CREATED',
      target: `${claim.reference}:${claim.priority}`,
    });
    return { claim, claims: workspace.claims };
  });
}

export async function updateClaimInStore(
  tenantId: string,
  claimId: string,
  updates: Partial<{
    title: string;
    description: string;
    category: ClaimCategory;
    priority: ClaimPriority;
    impact: ClaimImpact;
    urgency: ClaimUrgency;
    siteName: string;
    building: string;
    floor: string;
    zone: string;
    assetTag: string;
    assetName: string;
    assigneeName: string | null;
    assigneeTeam: string | null;
    estimatedCostEur: number;
    actualCostEur: number;
    escalated: boolean;
    rootCause: string;
    resolutionNotes: string;
    csatRating: number | null;
  }>,
  actorName: string,
  actorId: string
): Promise<{ claim: CafmClaim | null; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const idx = claims.findIndex((c) => c.id === claimId);
    if (idx < 0) {
      return { claim: null, claims };
    }

    const current = claims[idx];
    const nowIso = new Date().toISOString();
    const nextPriority = updates.priority ?? current.priority;
    let slaFields = {
      slaResponseMinutes: current.slaResponseMinutes,
      slaResolutionHours: current.slaResolutionHours,
      slaResponseDueAt: current.slaResponseDueAt,
      slaResolutionDueAt: current.slaResolutionDueAt,
    };

    if (updates.priority && updates.priority !== current.priority) {
      const settings = ensureCafmSettings(workspace);
      const matchedRubrique = settings.rubriques.find(
        (r) => r.name.toLowerCase() === (updates.category ?? current.category).toLowerCase()
      );
      const createdMs = Date.parse(current.createdAt);
      slaFields = computeSlaDeadlines(
        updates.priority,
        Number.isNaN(createdMs) ? Date.now() : createdMs,
        settings.slaRules,
        matchedRubrique?.slaOverrideHours ?? null
      );
    }

    const nextAssigneeName =
      updates.assigneeName !== undefined ? updates.assigneeName : current.assigneeName;
    const nextAssigneeTeam =
      updates.assigneeTeam !== undefined ? updates.assigneeTeam : current.assigneeTeam;

    const events = [...current.history];
    if (
      updates.assigneeName !== undefined &&
      updates.assigneeName !== current.assigneeName &&
      updates.assigneeName
    ) {
      events.unshift({
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        at: nowIso,
        actor: actorName,
        kind: 'assignment',
        message: `Reassigned to ${updates.assigneeName}${nextAssigneeTeam ? ` (${nextAssigneeTeam})` : ''}`,
      });
    }
    if (updates.priority && updates.priority !== current.priority) {
      events.unshift({
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        at: nowIso,
        actor: actorName,
        kind: 'sla',
        message: `Priority changed from ${current.priority} to ${updates.priority} (SLA ${slaFields.slaResolutionHours}h)`,
      });
    }
    if (updates.escalated !== undefined && updates.escalated !== current.escalated) {
      events.unshift({
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        at: nowIso,
        actor: actorName,
        kind: 'sla',
        message: updates.escalated
          ? 'Executive escalation enabled (Management On-Call)'
          : 'Escalation cleared',
      });
    }

    const updated: CafmClaim = {
      ...current,
      ...updates,
      ...slaFields,
      priority: nextPriority,
      assigneeName: nextAssigneeName,
      assigneeTeam: nextAssigneeTeam,
      history: events.slice(0, 60),
      updatedAt: nowIso,
    };

    workspace.claims = claims.map((c, i) => (i === idx ? updated : c));
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_CLAIM_UPDATED',
      target: updated.reference,
    });
    return { claim: updated, claims: workspace.claims };
  });
}

export async function transitionClaimInStore(
  tenantId: string,
  claimId: string,
  params: {
    status: ClaimStatus;
    note?: string;
    rootCause?: string;
    resolutionNotes?: string;
    actualCostEur?: number;
  },
  actorName: string,
  actorId: string
): Promise<{ claim: CafmClaim | null; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const idx = claims.findIndex((c) => c.id === claimId);
    if (idx < 0) {
      return { claim: null, claims };
    }

    const current = claims[idx];
    const nowIso = new Date().toISOString();

    const respondedAt =
      current.respondedAt ?? (params.status !== 'NEW' ? nowIso : null);
    const resolvedAt =
      params.status === 'RESOLVED'
        ? current.resolvedAt ?? nowIso
        : params.status === 'CLOSED'
          ? current.resolvedAt ?? nowIso
          : params.status === 'IN_PROGRESS' || params.status === 'ASSIGNED'
            ? null
            : current.resolvedAt;
    const closedAt = params.status === 'CLOSED' ? nowIso : null;

    const statusLabels: Record<ClaimStatus, string> = {
      NEW: 'New',
      TRIAGED: 'Triaged',
      ASSIGNED: 'Assigned',
      IN_PROGRESS: 'In Progress',
      ON_HOLD: 'On Hold',
      RESOLVED: 'Resolved',
      CLOSED: 'Closed',
    };

    const eventMessage = params.note?.trim()
      ? `Status -> ${statusLabels[params.status]} · ${params.note.trim()}`
      : `Workflow transition: ${statusLabels[current.status]} -> ${statusLabels[params.status]}`;

    const updated: CafmClaim = {
      ...current,
      status: params.status,
      respondedAt,
      resolvedAt,
      closedAt,
      rootCause:
        params.rootCause !== undefined ? params.rootCause : current.rootCause,
      resolutionNotes:
        params.resolutionNotes !== undefined
          ? params.resolutionNotes
          : current.resolutionNotes,
      actualCostEur:
        params.actualCostEur !== undefined
          ? Math.max(0, params.actualCostEur)
          : current.actualCostEur,
      history: [
        {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          at: nowIso,
          actor: actorName,
          kind: 'status' as const,
          message: eventMessage,
        },
        ...current.history,
      ].slice(0, 60),
      updatedAt: nowIso,
    };

    workspace.claims = claims.map((c, i) => (i === idx ? updated : c));
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_CLAIM_TRANSITIONED',
      target: `${updated.reference}:${params.status}`,
    });
    return { claim: updated, claims: workspace.claims };
  });
}

export async function addClaimCommentInStore(
  tenantId: string,
  claimId: string,
  message: string,
  actorName: string,
  actorId: string
): Promise<{ claim: CafmClaim | null; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const idx = claims.findIndex((c) => c.id === claimId);
    if (idx < 0) return { claim: null, claims };

    const current = claims[idx];
    const nowIso = new Date().toISOString();
    const updated: CafmClaim = {
      ...current,
      history: [
        {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          at: nowIso,
          actor: actorName,
          kind: 'comment' as const,
          message,
        },
        ...current.history,
      ].slice(0, 60),
      updatedAt: nowIso,
    };
    workspace.claims = claims.map((c, i) => (i === idx ? updated : c));
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_CLAIM_COMMENTED',
      target: updated.reference,
    });
    return { claim: updated, claims: workspace.claims };
  });
}

export async function createWorkOrderFromClaimInStore(
  tenantId: string,
  claimId: string,
  params: {
    assigneeName?: string;
    assigneeTeam?: string;
    estimatedCostEur?: number;
  },
  actorName: string,
  actorId: string
): Promise<{
  claim: CafmClaim | null;
  claims: CafmClaim[];
  approvals: ApprovalItem[];
  workOrderId: string | null;
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const idx = claims.findIndex((c) => c.id === claimId);
    if (idx < 0) {
      return { claim: null, claims, approvals: workspace.approvals, workOrderId: null };
    }

    const current = claims[idx];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const workOrderId =
      current.workOrderId ||
      `WO-${new Date(nowMs).getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    const nextStatus: ClaimStatus =
      current.status === 'NEW' || current.status === 'TRIAGED' ? 'ASSIGNED' : current.status;
    const assigneeName = params.assigneeName?.trim() || current.assigneeName || 'Karim Mansouri';
    const assigneeTeam =
      params.assigneeTeam?.trim() || current.assigneeTeam || 'Multi-Technical Maintenance';
    const estimatedCostEur =
      params.estimatedCostEur !== undefined
        ? Math.max(0, params.estimatedCostEur)
        : current.estimatedCostEur;

    const updated: CafmClaim = {
      ...current,
      workOrderId,
      status: nextStatus,
      assigneeName,
      assigneeTeam,
      estimatedCostEur,
      respondedAt: current.respondedAt ?? nowIso,
      history: [
        {
          id: `evt-${nowMs}-wo`,
          at: nowIso,
          actor: actorName,
          kind: 'work_order' as const,
          message: `Work order ${workOrderId} generated -> ${assigneeName} (${assigneeTeam})`,
        },
        ...current.history,
      ].slice(0, 60),
      updatedAt: nowIso,
    };

    workspace.claims = claims.map((c, i) => (i === idx ? updated : c));

    const settings = ensureCafmSettings(workspace);
    const threshold = Math.max(0, settings.approvalThresholdEur ?? 1500);
    if (!current.workOrderId && (current.priority === 'P1' || estimatedCostEur >= threshold)) {
      const numericIds = workspace.approvals
        .map((a) => Number.parseInt(a.id.replace(/\D+/g, ''), 10))
        .filter((n) => Number.isFinite(n));
      const nextNum = (numericIds.length > 0 ? Math.max(...numericIds) : 204) + 1;
      workspace.approvals = [
        {
          id: `AP-${nextNum}`,
          title: `Approve WO ${workOrderId} · ${current.reference} (${estimatedCostEur} €)`,
          subtitle: `${current.siteName} · ${current.building} (${current.priority})`,
          ageLabel: 'Just now',
          createdAt: nowIso,
          locked: current.priority === 'P1',
          status: 'pending',
        },
        ...workspace.approvals,
      ];
    }

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_WORK_ORDER_CREATED',
      target: `${current.reference}->${workOrderId}`,
    });

    return {
      claim: updated,
      claims: workspace.claims,
      approvals: workspace.approvals,
      workOrderId,
    };
  });
}

export async function attachClaimAiTriageInStore(
  tenantId: string,
  claimId: string,
  triage: ClaimAiTriage,
  actorName: string,
  actorId: string
): Promise<{ claim: CafmClaim | null; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const idx = claims.findIndex((c) => c.id === claimId);
    if (idx < 0) return { claim: null, claims };

    const current = claims[idx];
    const nowIso = new Date().toISOString();
    const updated: CafmClaim = {
      ...current,
      aiTriage: triage,
      rootCause: current.rootCause || triage.probableCause,
      history: [
        {
          id: `evt-${Date.now()}-ai`,
          at: nowIso,
          actor: actorName,
          kind: 'ai_triage' as const,
          message: `AI Triage (${triage.model}) · Recommended priority ${triage.recommendedPriority} · ${triage.recommendedTrade}`,
        },
        ...current.history,
      ].slice(0, 60),
      updatedAt: nowIso,
    };

    workspace.claims = claims.map((c, i) => (i === idx ? updated : c));
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_CLAIM_AI_TRIAGED',
      target: updated.reference,
    });
    return { claim: updated, claims: workspace.claims };
  });
}

export async function deleteClaimInStore(
  tenantId: string,
  claimId: string,
  actorId: string
): Promise<{ deleted: boolean; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const target = claims.find((c) => c.id === claimId);
    if (!target) {
      return { deleted: false, claims };
    }
    workspace.claims = claims.filter((c) => c.id !== claimId);
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_CLAIM_DELETED',
      target: target.reference,
    });
    return { deleted: true, claims: workspace.claims };
  });
}

export async function updateCafmSettingsInStore(
  tenantId: string,
  input: {
    rubriques: CafmRubriqueConfig[];
    sites: CafmSiteConfig[];
    teams: CafmTeamConfig[];
    slaRules: Record<ClaimPriority, CafmSlaRule>;
    defaults?: CafmDefaultParams;
    approvalThresholdEur: number;
    autoEscalateP1: boolean;
    allowManualPriorityOverride: boolean;
    renames?: Array<{ from: string; to: string }>;
  },
  actorName: string,
  actorId: string
): Promise<{ settings: CafmSettings; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const prevSettings = ensureCafmSettings(workspace);
    const nowIso = new Date().toISOString();

    const renameMap = new Map<string, string>();
    for (const pair of input.renames ?? []) {
      const from = pair.from.trim();
      const to = pair.to.trim();
      if (from && to && from !== to) {
        renameMap.set(from, to);
      }
    }

    const incomingDefaults = input.defaults ?? prevSettings.defaults;
    const mappedDefaultCategory =
      renameMap.get(incomingDefaults.defaultCategory) ?? incomingDefaults.defaultCategory;

    const nextSettings = normalizeCafmSettings({
      rubriques: input.rubriques.map((r, idx) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        defaultTeam: r.defaultTeam,
        defaultPriority: r.defaultPriority,
        slaOverrideHours: r.slaOverrideHours,
        active: Boolean(r.active),
        order: idx + 1,
      })),
      sites: input.sites,
      teams: input.teams,
      slaRules: input.slaRules,
      defaults: {
        ...incomingDefaults,
        defaultCategory: mappedDefaultCategory,
      },
      approvalThresholdEur: Math.max(0, Number(input.approvalThresholdEur) || 0),
      autoEscalateP1: Boolean(input.autoEscalateP1),
      allowManualPriorityOverride: Boolean(input.allowManualPriorityOverride),
      updatedAt: nowIso,
      updatedBy: actorName,
    });

    workspace.cafmSettings = nextSettings;

    // Propagate renamed rubriques onto existing claims in this tenant workspace
    if (renameMap.size > 0) {
      workspace.claims = claims.map((c) => {
        const nextCat = renameMap.get(c.category);
        if (!nextCat) return c;
        return {
          ...c,
          category: nextCat,
          updatedAt: nowIso,
        };
      });
    }

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_SETTINGS_UPDATED',
      target: `${nextSettings.rubriques.length} categories · Threshold €${nextSettings.approvalThresholdEur}`,
    });

    return {
      settings: nextSettings,
      claims: workspace.claims ?? claims,
    };
  });
}

export async function resetCafmSettingsInStore(
  tenantId: string,
  actorName: string,
  actorId: string
): Promise<{ settings: CafmSettings; claims: CafmClaim[] }> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const claims = ensureClaimsArray(workspace, tenantId);
    const defaults = buildDefaultCafmSettings(new Date().toISOString());
    defaults.updatedBy = actorName;
    workspace.cafmSettings = defaults;

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'CAFM_SETTINGS_RESET',
      target: 'Default IBM CAFM Referential',
    });

    return {
      settings: defaults,
      claims,
    };
  });
}

function ensureInventoryArrays(
  workspace: TenantWorkspaceState,
  tenantId: string
): { items: InventoryItem[]; movements: InventoryMovement[] } {
  if (!Array.isArray(workspace.inventory)) {
    workspace.inventory = buildSeedInventory(tenantId);
  }
  if (!Array.isArray(workspace.inventoryMovements)) {
    workspace.inventoryMovements = buildSeedInventoryMovements(tenantId);
  }
  return {
    items: workspace.inventory,
    movements: workspace.inventoryMovements,
  };
}

function ensureInventorySettings(workspace: TenantWorkspaceState): InventorySettings {
  const normalized = normalizeInventorySettings(workspace.inventorySettings);
  workspace.inventorySettings = normalized;
  return normalized;
}

export async function createInventoryItemInStore(
  tenantId: string,
  input: {
    sku?: string;
    name: string;
    category: InventoryCategory;
    quantity: number;
    minThreshold: number;
    unitCostEur: number;
    location: string;
    supplier: string;
  },
  actorName: string,
  actorId: string
): Promise<{
  item: InventoryItem;
  items: InventoryItem[];
  movements: InventoryMovement[];
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { items, movements } = ensureInventoryArrays(workspace, tenantId);
    const settings = ensureInventorySettings(workspace);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updatedAt = formatInventoryTimestamp(nowMs);
    const matchedCat = settings.categories.find(
      (c) => c.name.toLowerCase() === input.category.trim().toLowerCase()
    );
    const sku =
      input.sku?.trim().toUpperCase() ||
      generateNextSku(items, settings.skuRule, matchedCat?.code);
    const quantity = Math.max(0, Math.round(input.quantity));
    const minThreshold = Math.max(0, Math.round(input.minThreshold));
    const unitCostEur = Math.max(0, Math.round(input.unitCostEur * 100) / 100);

    const item: InventoryItem = {
      id: `inv-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId,
      sku,
      name: input.name,
      category: input.category,
      quantity,
      minThreshold,
      unitCostEur,
      location: input.location,
      supplier: input.supplier,
      updatedAt,
    };

    workspace.inventory = [item, ...items];

    if (quantity > 0) {
      const movement: InventoryMovement = {
        id: `mov-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        itemId: item.id,
        sku: item.sku,
        itemName: item.name,
        kind: 'IN',
        delta: quantity,
        previousQty: 0,
        newQty: quantity,
        reason: 'Initial stock registration',
        workOrderRef: null,
        actorName,
        createdAt: nowIso,
      };
      workspace.inventoryMovements = [movement, ...movements].slice(0, 250);
    }

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'INVENTORY_ITEM_CREATED',
      target: `${item.sku} · ${item.name}`,
    });

    return {
      item,
      items: workspace.inventory,
      movements: workspace.inventoryMovements ?? [],
    };
  });
}

export async function updateInventoryItemInStore(
  tenantId: string,
  itemId: string,
  updates: Partial<{
    sku: string;
    name: string;
    category: InventoryCategory;
    quantity: number;
    minThreshold: number;
    unitCostEur: number;
    location: string;
    supplier: string;
  }>,
  actorName: string,
  actorId: string
): Promise<{
  item: InventoryItem | null;
  items: InventoryItem[];
  movements: InventoryMovement[];
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { items, movements } = ensureInventoryArrays(workspace, tenantId);
    const idx = items.findIndex((i) => i.id === itemId);
    if (idx < 0) {
      return { item: null, items, movements };
    }

    const current = items[idx];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updatedAt = formatInventoryTimestamp(nowMs);

    const nextQuantity =
      updates.quantity !== undefined
        ? Math.max(0, Math.round(updates.quantity))
        : current.quantity;

    const updated: InventoryItem = {
      ...current,
      sku: updates.sku !== undefined ? updates.sku.trim().toUpperCase() || current.sku : current.sku,
      name: updates.name !== undefined ? updates.name.trim() || current.name : current.name,
      category: updates.category ?? current.category,
      quantity: nextQuantity,
      minThreshold:
        updates.minThreshold !== undefined
          ? Math.max(0, Math.round(updates.minThreshold))
          : current.minThreshold,
      unitCostEur:
        updates.unitCostEur !== undefined
          ? Math.max(0, Math.round(updates.unitCostEur * 100) / 100)
          : current.unitCostEur,
      location:
        updates.location !== undefined
          ? updates.location.trim() || current.location
          : current.location,
      supplier:
        updates.supplier !== undefined
          ? updates.supplier.trim() || current.supplier
          : current.supplier,
      updatedAt,
    };

    workspace.inventory = items.map((i, pos) => (pos === idx ? updated : i));

    if (nextQuantity !== current.quantity) {
      const delta = nextQuantity - current.quantity;
      const movement: InventoryMovement = {
        id: `mov-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        itemId: updated.id,
        sku: updated.sku,
        itemName: updated.name,
        kind: 'ADJUST',
        delta,
        previousQty: current.quantity,
        newQty: nextQuantity,
        reason: 'Manual quantity edit in Stock Register',
        workOrderRef: null,
        actorName,
        createdAt: nowIso,
      };
      workspace.inventoryMovements = [movement, ...movements].slice(0, 250);
    }

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'INVENTORY_ITEM_UPDATED',
      target: `${updated.sku} · ${updated.name}`,
    });

    return {
      item: updated,
      items: workspace.inventory,
      movements: workspace.inventoryMovements ?? [],
    };
  });
}

export async function adjustInventoryStockInStore(
  tenantId: string,
  itemId: string,
  input: {
    delta: number;
    kind?: InventoryMovementKind;
    reason?: string;
    workOrderRef?: string | null;
  },
  actorName: string,
  actorId: string
): Promise<{
  item: InventoryItem | null;
  movement: InventoryMovement | null;
  items: InventoryItem[];
  movements: InventoryMovement[];
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { items, movements } = ensureInventoryArrays(workspace, tenantId);
    const idx = items.findIndex((i) => i.id === itemId);
    if (idx < 0) {
      return { item: null, movement: null, items, movements };
    }

    const current = items[idx];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updatedAt = formatInventoryTimestamp(nowMs);
    const nextQty = Math.max(0, Math.round(current.quantity + input.delta));
    const appliedDelta = nextQty - current.quantity;
    const resolvedKind: InventoryMovementKind =
      input.kind ?? (appliedDelta >= 0 ? 'IN' : 'OUT');

    const updated: InventoryItem = {
      ...current,
      quantity: nextQty,
      updatedAt,
    };

    const movement: InventoryMovement = {
      id: `mov-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId,
      itemId: current.id,
      sku: current.sku,
      itemName: current.name,
      kind: resolvedKind,
      delta: appliedDelta,
      previousQty: current.quantity,
      newQty: nextQty,
      reason:
        input.reason?.trim() ||
        (appliedDelta >= 0 ? 'Stock replenishment' : 'Parts issued for maintenance'),
      workOrderRef: input.workOrderRef?.trim() || null,
      actorName,
      createdAt: nowIso,
    };

    workspace.inventory = items.map((i, pos) => (pos === idx ? updated : i));
    workspace.inventoryMovements = [movement, ...movements].slice(0, 250);

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: `INVENTORY_STOCK_${resolvedKind}`,
      target: `${current.sku} (${current.quantity} -> ${nextQty})`,
    });

    return {
      item: updated,
      movement,
      items: workspace.inventory,
      movements: workspace.inventoryMovements,
    };
  });
}

export async function deleteInventoryItemInStore(
  tenantId: string,
  itemId: string,
  actorId: string
): Promise<{
  deleted: boolean;
  items: InventoryItem[];
  movements: InventoryMovement[];
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { items, movements } = ensureInventoryArrays(workspace, tenantId);
    const target = items.find((i) => i.id === itemId);
    if (!target) {
      return { deleted: false, items, movements };
    }

    workspace.inventory = items.filter((i) => i.id !== itemId);
    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'INVENTORY_ITEM_DELETED',
      target: `${target.sku} · ${target.name}`,
    });

    return {
      deleted: true,
      items: workspace.inventory,
      movements,
    };
  });
}

export async function updateInventorySettingsInStore(
  tenantId: string,
  input: {
    categories: InventoryCategoryConfig[];
    warehouses: InventoryWarehouseConfig[];
    defaultCategory: string;
    defaultWarehouse: string;
    defaultMinThreshold: number;
    requireWorkOrderOnOut: boolean;
    skuRule: InventorySkuRule;
    qrConfig: InventoryQrConfig;
    categoryRenames?: Array<{ from: string; to: string }>;
    warehouseRenames?: Array<{ from: string; to: string }>;
  },
  actorName: string,
  actorId: string
): Promise<{
  settings: InventorySettings;
  items: InventoryItem[];
  movements: InventoryMovement[];
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { items, movements } = ensureInventoryArrays(workspace, tenantId);
    const nowIso = new Date().toISOString();
    const updatedAtTs = formatInventoryTimestamp();

    const catRenameMap = new Map<string, string>();
    for (const pair of input.categoryRenames ?? []) {
      const from = pair.from.trim();
      const to = pair.to.trim();
      if (from && to && from !== to) {
        catRenameMap.set(from, to);
      }
    }

    const whRenameMap = new Map<string, string>();
    for (const pair of input.warehouseRenames ?? []) {
      const from = pair.from.trim();
      const to = pair.to.trim();
      if (from && to && from !== to) {
        whRenameMap.set(from, to);
      }
    }

    const mappedDefaultCategory =
      catRenameMap.get(input.defaultCategory) ?? input.defaultCategory;
    let mappedDefaultWarehouse = input.defaultWarehouse;
    for (const [from, to] of whRenameMap.entries()) {
      if (mappedDefaultWarehouse === from || mappedDefaultWarehouse.startsWith(`${from} - `)) {
        mappedDefaultWarehouse = mappedDefaultWarehouse.replace(from, to);
        break;
      }
    }

    const nextSettings = normalizeInventorySettings({
      categories: input.categories,
      warehouses: input.warehouses,
      defaultCategory: mappedDefaultCategory,
      defaultWarehouse: mappedDefaultWarehouse,
      defaultMinThreshold: input.defaultMinThreshold,
      requireWorkOrderOnOut: input.requireWorkOrderOnOut,
      skuRule: input.skuRule,
      qrConfig: qrConfigOrDefault(input.qrConfig),
      updatedAt: nowIso,
      updatedBy: actorName,
    });

    workspace.inventorySettings = nextSettings;

    if (catRenameMap.size > 0 || whRenameMap.size > 0) {
      workspace.inventory = items.map((item) => {
        let nextCat = item.category;
        if (catRenameMap.has(item.category)) {
          nextCat = catRenameMap.get(item.category)!;
        }
        let nextLoc = item.location;
        for (const [from, to] of whRenameMap.entries()) {
          if (nextLoc === from || nextLoc.startsWith(`${from} - `)) {
            nextLoc = nextLoc.replace(from, to);
            break;
          }
        }
        if (nextCat === item.category && nextLoc === item.location) {
          return item;
        }
        return {
          ...item,
          category: nextCat,
          location: nextLoc,
          updatedAt: updatedAtTs,
        };
      });
    }

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'INVENTORY_SETTINGS_UPDATED',
      target: `${nextSettings.categories.length} categories · QR:${nextSettings.qrConfig.payloadMode} · Prefix:${nextSettings.skuRule.prefix}`,
    });

    return {
      settings: nextSettings,
      items: workspace.inventory ?? items,
      movements,
    };
  });
}

function qrConfigOrDefault(qr: InventoryQrConfig): InventoryQrConfig {
  return qr ?? buildDefaultInventorySettings().qrConfig;
}

export async function resetInventorySettingsInStore(
  tenantId: string,
  actorName: string,
  actorId: string
): Promise<{
  settings: InventorySettings;
  items: InventoryItem[];
  movements: InventoryMovement[];
}> {
  return withStoreTransaction((state) => {
    const workspace = getOrInitTenantWorkspace(state, tenantId);
    const { items, movements } = ensureInventoryArrays(workspace, tenantId);
    const defaults = buildDefaultInventorySettings(new Date().toISOString());
    defaults.updatedBy = actorName;
    workspace.inventorySettings = defaults;

    recordAuditLog(state, {
      tenantId,
      actorId,
      action: 'INVENTORY_SETTINGS_RESET',
      target: 'Default Stock & QR Referential',
    });

    return {
      settings: defaults,
      items,
      movements,
    };
  });
}

