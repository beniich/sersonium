import fs from 'node:fs/promises';
import path from 'node:path';
import { initialApprovals, initialWorkflows } from '../../src/data/fieldnoteSeed.ts';
import { initialGroups } from '../../src/data/initialGroups.ts';
import {
  INITIAL_MEMBERS,
  INITIAL_ORGANIZATIONS,
  type AvatarAccent,
  type OrgMember,
  type Organization,
  type UserNotificationPreferences,
} from '../../src/data/organizations.ts';
import {
  type CafmClaim,
  type CafmSettings,
  buildDefaultCafmSettings,
  buildSeedClaims,
  normalizeCafmSettings,
} from '../../src/data/cafmClaims.ts';
import {
  type InventoryItem,
  type InventoryMovement,
  type InventorySettings,
  buildDefaultInventorySettings,
  buildSeedInventory,
  buildSeedInventoryMovements,
  normalizeInventorySettings,
} from '../../src/data/inventoryStock.ts';
import {
  type BillingCycle,
  PLAN_BY_CODE,
  type PlanCode,
  normalizeBillingCycle,
  normalizePlanCode,
  planCodeToOrgPlanLabel,
} from '../../src/data/plans.ts';
import type {
  Agent,
  AgentIconKey,
  ApprovalItem,
  Group,
  RunRecord,
  StudioSession,
  WorkflowIconKey,
  WorkflowItem,
  WorkflowStatus,
} from '../../src/types/agent.ts';
import {
  addAgentToGroup,
  applyApprovalDecision,
  createWorkflowItem,
  deleteAgentFromGroups,
  updateAgentInGroups,
} from '../../src/utils/orchestrator.ts';
import { deriveOrgInitials } from '../../src/utils/organizations.ts';
import type { MemberRole } from './services/jwt.ts';

export interface StoredUser {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  initials: string;
  role: MemberRole;
  passwordHash: string | null;
  isActive: boolean;
  googleConnected?: boolean;
  googleEmail?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
  jobTitle?: string;
  department?: string;
  phone?: string;
  location?: string;
  bio?: string;
  avatarDataUrl?: string | null;
  avatarAccent?: AvatarAccent;
  language?: 'fr' | 'en';
  timezone?: string;
  notifications?: UserNotificationPreferences;
}

export interface StoredInvitation {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: MemberRole;
  tokenHash: string;
  expiresAt: string;
  acceptedAt: string | null;
  invitedById: string;
  createdAt: string;
}

export interface StoredPayPalOrder {
  orderId: string;
  tenantId: string;
  userId: string;
  planCode: PlanCode;
  cycle: BillingCycle;
  amountEur: number;
  currency: 'EUR';
  status: 'CREATED' | 'COMPLETED' | 'CANCELED';
  paypalSubscriptionId?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface StoredInvoice {
  id: string;
  tenantId: string;
  planCode: PlanCode;
  cycle: BillingCycle;
  amountEur: number;
  currency: 'EUR';
  status: 'paid' | 'pending' | 'refunded';
  paypalOrderId?: string | null;
  paypalSubscriptionId?: string | null;
  createdAt: string;
}

export interface ProcessedWebhookEvent {
  eventId: string;
  eventType: string;
  processedAt: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  actorId: string;
  action: string;
  target: string;
  createdAt: string;
}

export interface SecurityPolicy {
  tenantId: string;
  zeroTrustEnforced: boolean;
  mfaRequired: boolean;
  wafMode: 'blocking' | 'monitoring';
  updatedAt: string;
}

export interface ServiceActivationRecord {
  activatedAt: string;
  activatedBy: string;
  mode: 'activated' | 'remediated';
  latencyMs: number;
}

export interface TenantWorkspaceState {
  groups: Group[];
  runHistory: RunRecord[];
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  claims: CafmClaim[];
  cafmSettings: CafmSettings;
  inventory: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  inventorySettings: InventorySettings;
}

export type OrchestratorStoreState = {
  groups: Group[];
  runHistory: RunRecord[];
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  organizations: Organization[];
  users: StoredUser[];
  invitations: StoredInvitation[];
  paypalOrders: StoredPayPalOrder[];
  invoices: StoredInvoice[];
  processedWebhookEvents: ProcessedWebhookEvent[];
  auditLogs: AuditLogEntry[];
  securityPolicies: SecurityPolicy[];
  serviceActivationsByTenant: Record<string, Record<string, ServiceActivationRecord>>;
  agentRecoveryByTenant: Record<string, Record<string, string>>;
  studioSessionsByTenant: Record<string, StudioSession[]>;
  tenantWorkspaces?: Record<string, TenantWorkspaceState>;
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'orchestrator-store.json');

let writeQueue: Promise<void> = Promise.resolve();
let mutationQueue: Promise<unknown> = Promise.resolve();
let memoryCache: OrchestratorStoreState | null = null;

function seedUsers(): StoredUser[] {
  const now = new Date().toISOString();
  return INITIAL_MEMBERS.map((m) => ({
    id: m.id,
    tenantId: m.tenantId ?? 'org-entreprise-m',
    name: m.name,
    email: m.email.toLowerCase(),
    initials: m.initials,
    role: m.role,
    passwordHash: null,
    isActive: true,
    googleConnected: m.id === 'mem-1',
    googleEmail: m.id === 'mem-1' ? 'beniich.contact@gmail.com' : null,
    lastLoginAt: null,
    createdAt: now,
  }));
}

function seedSecurityPolicies(orgs: Organization[]): SecurityPolicy[] {
  const now = new Date().toISOString();
  return orgs.map((org) => ({
    tenantId: org.id,
    zeroTrustEnforced: true,
    mfaRequired: org.plan === 'Enterprise',
    wafMode: 'blocking',
    updatedAt: now,
  }));
}

function cloneInitialState(): OrchestratorStoreState {
  const organizations = structuredClone(INITIAL_ORGANIZATIONS);
  return {
    groups: structuredClone(initialGroups),
    runHistory: [],
    workflows: structuredClone(initialWorkflows),
    approvals: structuredClone(initialApprovals),
    organizations,
    users: seedUsers(),
    invitations: [],
    paypalOrders: [],
    invoices: [],
    processedWebhookEvents: [],
    auditLogs: [],
    securityPolicies: seedSecurityPolicies(organizations),
    serviceActivationsByTenant: {},
    agentRecoveryByTenant: {},
    studioSessionsByTenant: {},
  };
}

async function persistState(state: OrchestratorStoreState): Promise<void> {
  const payload = JSON.stringify(state, null, 2);
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tempPath = `${STORE_PATH}.tmp`;
    await fs.writeFile(tempPath, payload, 'utf8');
    await fs.rename(tempPath, STORE_PATH);
  });
  await writeQueue;
}

export async function flushStore(): Promise<void> {
  await mutationQueue.catch(() => undefined);
  await writeQueue.catch(() => undefined);
}

export function resetMemoryCacheForTests(): void {
  memoryCache = null;
}

export async function loadStore(): Promise<OrchestratorStoreState> {
  if (memoryCache) {
    return memoryCache;
  }

  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<OrchestratorStoreState>;
    if (Array.isArray(parsed.groups) && Array.isArray(parsed.runHistory)) {
      const hasLegacyEnterpriseSeed = parsed.groups.some(
        (g) =>
          g.id === 'data-analysis' ||
          g.id === 'cybersecurity' ||
          g.id === 'workflow-automation' ||
          g.id === 'orchestration'
      );
      const enterpriseToOrbitIdMap: Record<string, string> = {
        da1: 'r1',
        da2: 'p1',
        da4: 'r1',
        or1: 'r2',
        or2: 'c4',
        io1: 'l1',
        io2: 'l6',
        io3: 'c1',
        io4: 'l3',
        io5: 'r4',
        io6: 'c5',
        gv1: 'r5',
        gv2: 's3',
        gv5: 'l4',
        wa1: 's1',
        wa2: 'l2',
        wa3: 's5',
        wa4: 'r6',
        wa5: 'l5',
        wa6: 's6',
        cs1: 'c6',
        cs4: 'cm5',
        cs5: 'cm1',
      };

      const organizations =
        Array.isArray(parsed.organizations) && parsed.organizations.length > 0
          ? parsed.organizations.map((org) => {
              if (org.id === 'org-entreprise-m' && org.name === 'Entreprise M') {
                return { ...org, name: 'Enterprise M' };
              }
              if (org.id === 'org-personal' && org.name === 'Personnel / Sandbox') {
                return { ...org, name: 'Personal / Sandbox' };
              }
              return org;
            })
          : structuredClone(INITIAL_ORGANIZATIONS);

      const englishAgentById = new Map(
        initialGroups.flatMap((g) => g.agents.map((a) => [a.id, a] as const))
      );
      const englishWorkflowById = new Map(initialWorkflows.map((w) => [w.id, w] as const));
      const englishApprovalById = new Map(initialApprovals.map((a) => [a.id, a] as const));

      let seedTranslated = false;

      const rawGroups = hasLegacyEnterpriseSeed ? structuredClone(initialGroups) : parsed.groups;
      const migratedGroups = rawGroups.map((group) => ({
        ...group,
        agents: group.agents.map((agent) => {
          const seedAgent = englishAgentById.get(agent.id);
          if (seedAgent && agent.description !== seedAgent.description) {
            seedTranslated = true;
            return { ...agent, description: seedAgent.description };
          }
          return agent;
        }),
      }));

      const migratedWorkflows = hasLegacyEnterpriseSeed
        ? structuredClone(initialWorkflows)
        : Array.isArray(parsed.workflows)
          ? parsed.workflows.map((wf) => {
              const linkedAgentId = enterpriseToOrbitIdMap[wf.linkedAgentId] ?? wf.linkedAgentId;
              const seedWf = englishWorkflowById.get(wf.id);
              if (seedWf) {
                const nextStatusLabel =
                  wf.statusLabel === 'Planifié' ? 'Scheduled' : wf.statusLabel;
                if (
                  wf.name !== seedWf.name ||
                  wf.description !== seedWf.description ||
                  wf.statusLabel !== nextStatusLabel ||
                  wf.linkedAgentId !== linkedAgentId
                ) {
                  seedTranslated = true;
                }
                return {
                  ...wf,
                  name: seedWf.name,
                  description: seedWf.description,
                  statusLabel: nextStatusLabel,
                  linkedAgentId,
                };
              }
              return { ...wf, linkedAgentId };
            })
          : structuredClone(initialWorkflows);

      const migratedApprovals = hasLegacyEnterpriseSeed
        ? structuredClone(initialApprovals)
        : Array.isArray(parsed.approvals)
          ? parsed.approvals.map((ap) => {
              const seedAp = englishApprovalById.get(ap.id);
              if (seedAp && (ap.title !== seedAp.title || ap.subtitle !== seedAp.subtitle)) {
                seedTranslated = true;
                return { ...ap, title: seedAp.title, subtitle: seedAp.subtitle };
              }
              return ap;
            })
          : structuredClone(initialApprovals);

      const needsMigration =
        hasLegacyEnterpriseSeed ||
        seedTranslated ||
        JSON.stringify(organizations) !== JSON.stringify(parsed.organizations) ||
        !Array.isArray(parsed.workflows) ||
        !Array.isArray(parsed.approvals) ||
        !Array.isArray(parsed.organizations) ||
        !Array.isArray(parsed.users) ||
        !Array.isArray(parsed.invitations) ||
        !Array.isArray(parsed.paypalOrders) ||
        !Array.isArray(parsed.invoices) ||
        !Array.isArray(parsed.processedWebhookEvents) ||
        !Array.isArray(parsed.auditLogs) ||
        !Array.isArray(parsed.securityPolicies);

      memoryCache = {
        groups: migratedGroups,
        runHistory: parsed.runHistory,
        workflows: migratedWorkflows,
        approvals: migratedApprovals,
        organizations,
        users: Array.isArray(parsed.users) ? parsed.users : seedUsers(),
        invitations: Array.isArray(parsed.invitations) ? parsed.invitations : [],
        paypalOrders: Array.isArray(parsed.paypalOrders) ? parsed.paypalOrders : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        processedWebhookEvents: Array.isArray(parsed.processedWebhookEvents)
          ? parsed.processedWebhookEvents
          : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        securityPolicies: Array.isArray(parsed.securityPolicies)
          ? parsed.securityPolicies
          : seedSecurityPolicies(organizations),
        serviceActivationsByTenant:
          parsed.serviceActivationsByTenant &&
          typeof parsed.serviceActivationsByTenant === 'object'
            ? parsed.serviceActivationsByTenant
            : {},
        agentRecoveryByTenant:
          parsed.agentRecoveryByTenant &&
          typeof parsed.agentRecoveryByTenant === 'object'
            ? parsed.agentRecoveryByTenant
            : {},
        studioSessionsByTenant:
          parsed.studioSessionsByTenant &&
          typeof parsed.studioSessionsByTenant === 'object'
            ? parsed.studioSessionsByTenant
            : {},
        tenantWorkspaces:
          parsed.tenantWorkspaces && typeof parsed.tenantWorkspaces === 'object'
            ? parsed.tenantWorkspaces
            : {},
      };

      if (needsMigration) {
        await persistState(memoryCache);
      }
      return memoryCache;
    }
  } catch {
    // Initialize fresh store when file does not exist yet
  }

  memoryCache = cloneInitialState();
  await persistState(memoryCache);
  return memoryCache;
}

export function getOrInitTenantWorkspace(
  state: OrchestratorStoreState,
  tenantId: string
): TenantWorkspaceState {
  if (!state.tenantWorkspaces) {
    state.tenantWorkspaces = {};
  }
  const existing = state.tenantWorkspaces[tenantId];
  if (existing) {
    if (!Array.isArray(existing.claims)) {
      existing.claims = buildSeedClaims(tenantId);
    }
    if (!Array.isArray(existing.inventory)) {
      existing.inventory = buildSeedInventory(tenantId);
    }
    if (!Array.isArray(existing.inventoryMovements)) {
      existing.inventoryMovements = buildSeedInventoryMovements(tenantId);
    }
    existing.cafmSettings = normalizeCafmSettings(existing.cafmSettings);
    existing.inventorySettings = normalizeInventorySettings(existing.inventorySettings);
    return existing;
  }

  const nowMs = Date.now();
  const created: TenantWorkspaceState = {
    groups: state.groups,
    runHistory: state.runHistory,
    workflows: state.workflows,
    approvals: state.approvals,
    claims: buildSeedClaims(tenantId, nowMs),
    cafmSettings: buildDefaultCafmSettings(new Date(nowMs).toISOString()),
    inventory: buildSeedInventory(tenantId, nowMs),
    inventoryMovements: buildSeedInventoryMovements(tenantId, nowMs),
    inventorySettings: buildDefaultInventorySettings(new Date(nowMs).toISOString()),
  };
  state.tenantWorkspaces[tenantId] = created;
  return created;
}

export async function withStoreTransaction<T>(
  fn: (state: OrchestratorStoreState) => Promise<T> | T
): Promise<T> {
  const run = mutationQueue.then(async () => {
    const state = await loadStore();
    const result = await fn(state);
    await persistState(state);
    return result;
  });
  mutationQueue = run.catch(() => undefined);
  return run;
}

export function toPublicMember(u: StoredUser): OrgMember {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    initials: u.initials,
    tenantId: u.tenantId,
    isActive: u.isActive,
    hasPassword: Boolean(u.passwordHash),
    googleConnected: Boolean(u.googleConnected),
    googleEmail: u.googleEmail ?? null,
    lastLoginAt: u.lastLoginAt ?? null,
    createdAt: u.createdAt,
    jobTitle: u.jobTitle,
    department: u.department,
    phone: u.phone,
    location: u.location,
    bio: u.bio,
    avatarDataUrl: u.avatarDataUrl ?? null,
    avatarAccent: u.avatarAccent,
    language: u.language,
    timezone: u.timezone,
    notifications: u.notifications,
  };
}

export function recordAuditLog(
  state: OrchestratorStoreState,
  entry: { tenantId: string; actorId: string; action: string; target: string }
): void {
  state.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tenantId: entry.tenantId,
    actorId: entry.actorId,
    action: entry.action,
    target: entry.target,
    createdAt: new Date().toISOString(),
  });
  if (state.auditLogs.length > 500) {
    state.auditLogs.length = 500;
  }
}

export async function deductTenantQuotaInStore(
  tenantId: string,
  amount = 1
): Promise<Organization | null> {
  return withStoreTransaction((state) => {
    const org = state.organizations.find((o) => o.id === tenantId);
    if (!org) return null;
    org.quotaUsed = Math.min(org.quotaLimit, org.quotaUsed + Math.max(0, amount));
    return org;
  });
}

export async function applyPlanToOrganizationInStore(
  state: OrchestratorStoreState,
  params: {
    tenantId: string;
    planCode: PlanCode;
    cycle: BillingCycle;
    subscriptionStatus: 'active' | 'trialing' | 'past_due' | 'canceled';
    paypalSubscriptionId?: string | null;
    paypalOrderId?: string | null;
    amountEur?: number;
    actorId?: string;
  }
): Promise<{ org: Organization | null; invoiceCreated: boolean }> {
  const org = state.organizations.find((o) => o.id === params.tenantId) ?? null;
  if (!org) return { org: null, invoiceCreated: false };

  const planDef = PLAN_BY_CODE[params.planCode];
  const normalizedCycle = normalizeBillingCycle(params.cycle);
  org.planCode = planDef.code;
  org.plan = planCodeToOrgPlanLabel(planDef.code);
  org.subscriptionStatus = params.subscriptionStatus;
  org.subscriptionCycle = normalizedCycle;
  org.quotaLimit =
    params.subscriptionStatus === 'canceled' || params.subscriptionStatus === 'past_due'
      ? 0
      : planDef.quotaLimit;
  if (params.paypalSubscriptionId !== undefined) {
    org.paypalSubscriptionId = params.paypalSubscriptionId;
  }

  if (params.subscriptionStatus === 'active') {
    if (planDef.code === 'FREE') {
      org.subscriptionExpiresAt = undefined;
    } else {
      const expires = new Date();
      expires.setDate(expires.getDate() + (normalizedCycle === 'yearly' ? 365 : 30));
      org.subscriptionExpiresAt = expires.toISOString();
    }
    org.passDaysLeft = undefined;
    org.passHoursLeft = undefined;
    org.trialType = null;
  }

  let invoiceCreated = false;
  if (
    params.subscriptionStatus === 'active' &&
    typeof params.amountEur === 'number' &&
    params.amountEur > 0
  ) {
    const duplicate =
      (params.paypalOrderId &&
        state.invoices.some((inv) => inv.paypalOrderId === params.paypalOrderId)) ||
      false;

    if (!duplicate) {
      state.invoices.unshift({
        id: `INV-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        tenantId: org.id,
        planCode: planDef.code,
        cycle: normalizedCycle,
        amountEur: params.amountEur,
        currency: 'EUR',
        status: 'paid',
        paypalOrderId: params.paypalOrderId ?? null,
        paypalSubscriptionId: params.paypalSubscriptionId ?? null,
        createdAt: new Date().toISOString(),
      });
      invoiceCreated = true;
    }
  }

  recordAuditLog(state, {
    tenantId: org.id,
    actorId: params.actorId ?? 'system',
    action: `SUBSCRIPTION_${params.subscriptionStatus.toUpperCase()}`,
    target: `${planDef.code}:${normalizedCycle}`,
  });

  return { org, invoiceCreated };
}

export async function createOrganizationInStore(params: {
  name: string;
  planCode?: PlanCode;
  ownerUserId?: string;
}): Promise<Organization> {
  return withStoreTransaction((state) => {
    const planDef = PLAN_BY_CODE[normalizePlanCode(params.planCode ?? 'FREE')];
    const org: Organization = {
      id: `org-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: params.name.trim(),
      initials: deriveOrgInitials(params.name),
      plan: planCodeToOrgPlanLabel(planDef.code),
      planCode: planDef.code,
      subscriptionStatus: 'active',
      subscriptionCycle: 'monthly',
      membersCount: 1,
      quotaUsed: 0,
      quotaLimit: planDef.quotaLimit,
      accentTone: 'neutral',
    };
    state.organizations.push(org);
    state.securityPolicies.push({
      tenantId: org.id,
      zeroTrustEnforced: true,
      mfaRequired: planDef.code === 'ENTERPRISE',
      wafMode: 'blocking',
      updatedAt: new Date().toISOString(),
    });
    if (params.ownerUserId) {
      recordAuditLog(state, {
        tenantId: org.id,
        actorId: params.ownerUserId,
        action: 'ORG_CREATED',
        target: org.name,
      });
    }
    return org;
  });
}

export function findAgentContext(
  state: OrchestratorStoreState,
  agentId: string
): { agent: Agent; group: Group } | null {
  for (const group of state.groups) {
    const found = group.agents.find((a) => a.id === agentId);
    if (found) {
      return { agent: found, group };
    }
  }
  return null;
}

export async function createAgentInStore(input: {
  groupId: string;
  name: string;
  description: string;
  icon: AgentIconKey;
  highlighted?: boolean;
  platform?: string;
}): Promise<{ agent: Agent | null; state: OrchestratorStoreState }> {
  return withStoreTransaction((state) => {
    const groupExists = state.groups.some((g) => g.id === input.groupId);
    if (!groupExists) {
      return { agent: null, state };
    }

    const { groups, createdAgent } = addAgentToGroup(state.groups, input.groupId, input);
    if (!createdAgent) {
      return { agent: null, state };
    }

    state.groups = groups;
    return { agent: createdAgent, state };
  });
}

export async function updateAgentInStore(
  agentId: string,
  updates: { name?: string; description?: string; highlighted?: boolean }
): Promise<{ agent: Agent | null; state: OrchestratorStoreState }> {
  return withStoreTransaction((state) => {
    const ctx = findAgentContext(state, agentId);
    if (!ctx) {
      return { agent: null, state };
    }

    const nextName =
      typeof updates.name === 'string' && updates.name.trim().length > 0
        ? updates.name.trim()
        : ctx.agent.name;
    const nextDescription =
      typeof updates.description === 'string' && updates.description.trim().length > 0
        ? updates.description.trim()
        : ctx.agent.description;
    const nextHighlighted =
      typeof updates.highlighted === 'boolean'
        ? updates.highlighted
        : Boolean(ctx.agent.highlighted);

    state.groups = updateAgentInGroups(state.groups, agentId, (a) => ({
      ...a,
      name: nextName,
      description: nextDescription,
      highlighted: nextHighlighted,
    }));

    const updated = findAgentContext(state, agentId)?.agent ?? null;
    return { agent: updated, state };
  });
}

export async function deleteAgentInStore(
  agentId: string
): Promise<{ deleted: boolean; state: OrchestratorStoreState }> {
  return withStoreTransaction((state) => {
    const ctx = findAgentContext(state, agentId);
    if (!ctx) {
      return { deleted: false, state };
    }

    state.groups = deleteAgentFromGroups(state.groups, agentId);
    return { deleted: true, state };
  });
}

export async function setAgentStatusInStore(
  agentId: string,
  status: Agent['status']
): Promise<OrchestratorStoreState> {
  return withStoreTransaction((state) => {
    state.groups = updateAgentInGroups(state.groups, agentId, (a) => ({
      ...a,
      status,
    }));
    return state;
  });
}

export async function resetAllAgentsInStore(): Promise<OrchestratorStoreState> {
  return withStoreTransaction((state) => {
    state.groups = state.groups.map((group) => ({
      ...group,
      agents: group.agents.map((agent) => ({
        ...agent,
        status: 'idle',
      })),
    }));
    return state;
  });
}

export async function recordAgentRunInStore(
  run: RunRecord
): Promise<OrchestratorStoreState> {
  return withStoreTransaction((state) => {
    state.groups = updateAgentInGroups(state.groups, run.agentId, (a) => ({
      ...a,
      status: run.status,
    }));
    state.runHistory = [run, ...state.runHistory].slice(0, 200);
    return state;
  });
}

export async function clearRunHistoryInStore(): Promise<OrchestratorStoreState> {
  return withStoreTransaction((state) => {
    state.runHistory = [];
    return state;
  });
}

export async function createWorkflowInStore(input: {
  name: string;
  integrations: string;
  folder: WorkflowItem['folder'];
  subfolder?: string;
  status?: WorkflowStatus;
  icon?: WorkflowIconKey;
  linkedAgentId?: string;
  description?: string;
}): Promise<{ workflow: WorkflowItem | null; state: OrchestratorStoreState }> {
  return withStoreTransaction((state) => {
    const workflow = createWorkflowItem(input);
    if (!workflow) {
      return { workflow: null, state };
    }
    state.workflows = [workflow, ...state.workflows];
    return { workflow, state };
  });
}

export async function updateWorkflowStatusInStore(
  workflowId: string,
  status: WorkflowStatus
): Promise<{ workflow: WorkflowItem | null; state: OrchestratorStoreState }> {
  return withStoreTransaction((state) => {
    let updated: WorkflowItem | null = null;
    state.workflows = state.workflows.map((wf) => {
      if (wf.id !== workflowId) return wf;
      updated = {
        ...wf,
        status,
        isLive: status === 'active',
        statusLabel: status === 'active' ? 'Live' : status === 'paused' ? 'Paused' : 'Draft',
      };
      return updated;
    });

    if (!updated) {
      return { workflow: null, state };
    }

    return { workflow: updated, state };
  });
}

export async function recordWorkflowRunInStore(
  workflowId: string,
  run: RunRecord
): Promise<OrchestratorStoreState> {
  return withStoreTransaction((state) => {
    state.groups = updateAgentInGroups(state.groups, run.agentId, (a) => ({
      ...a,
      status: run.status,
    }));
    state.workflows = state.workflows.map((wf) => {
      if (wf.id !== workflowId) return wf;
      const nextSpark = [...wf.sparkline.slice(1), run.status === 'success' ? 9 : 4];
      return {
        ...wf,
        status: 'active' as WorkflowStatus,
        statusLabel: run.status === 'success' ? 'Just now' : 'Failed',
        isLive: run.status === 'success',
        runsCount: wf.runsCount + 1,
        sparkline: nextSpark,
      };
    });
    state.runHistory = [run, ...state.runHistory].slice(0, 200);
    return state;
  });
}

export async function decideApprovalInStore(
  approvalId: string,
  decision: 'approved' | 'declined'
): Promise<{ approval: ApprovalItem | null; state: OrchestratorStoreState }> {
  return withStoreTransaction((state) => {
    const exists = state.approvals.some((item) => item.id === approvalId);
    if (!exists) {
      return { approval: null, state };
    }

    state.approvals = applyApprovalDecision(state.approvals, approvalId, decision);
    const approval = state.approvals.find((item) => item.id === approvalId) ?? null;
    return { approval, state };
  });
}

export async function batchDecideApprovalsInStore(
  decision: 'approved' | 'declined'
): Promise<OrchestratorStoreState> {
  return withStoreTransaction((state) => {
    const decidedAt = new Date().toISOString();
    state.approvals = state.approvals.map((item) =>
      item.status === 'pending' ? { ...item, status: decision, decidedAt } : item
    );
    return state;
  });
}
