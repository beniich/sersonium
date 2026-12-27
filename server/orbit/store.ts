import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildSeedApprovals,
  initialApprovals,
  initialWorkflows,
} from '../../src/data/fieldnoteSeed';
import { initialGroups } from '../../src/data/initialGroups';
import {
  INITIAL_MEMBERS,
  INITIAL_ORGANIZATIONS,
  type AvatarAccent,
  type OrgMember,
  type Organization,
  type UserNotificationPreferences,
} from '../../src/data/organizations';
import {
  type BillingCycle,
  PLAN_BY_CODE,
  type PlanCode,
  normalizeBillingCycle,
  normalizePlanCode,
  planCodeToOrgPlanLabel,
} from '../../src/data/plans';
import type {
  Agent,
  AgentIconKey,
  ApprovalItem,
  Group,
  RunRecord,
  WorkflowIconKey,
  WorkflowItem,
  WorkflowStatus,
} from '../../src/types/agent';
import {
  deriveWorkflowMetrics,
  formatRelativeAge,
} from '../../src/utils/dashboardMetrics';
import {
  addAgentToGroup,
  applyApprovalDecision,
  createWorkflowItem,
  deleteAgentFromGroups,
  updateAgentInGroups,
} from '../../src/utils/orchestrator';
import { deriveOrgInitials } from '../../src/utils/organizations';
import type { ServiceTelemetrySnapshot } from '../../src/utils/servicesAnalytics';
import {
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
} from '../../src/data/cafmClaims';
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
  formatInventoryTimestamp,
  generateNextSku,
  normalizeInventorySettings,
} from '../../src/data/inventoryStock';
import type { MemberRole } from './services/jwt';
import type {
  IngestionApiKeyRecord,
  IngestionBatch,
  ServiceRecord,
} from '../../src/data/ingestionSchemas';
import {
  type FleetTenantState,
  buildSeedFleetState,
} from '../../src/data/geoFlotte';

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

export interface TenantWorkspaceState {
  groups: Group[];
  runHistory: RunRecord[];
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  claims?: CafmClaim[];
  cafmSettings?: CafmSettings;
  inventory?: InventoryItem[];
  inventoryMovements?: InventoryMovement[];
  inventorySettings?: InventorySettings;
  serviceRecords?: ServiceRecord[];
  ingestionBatches?: IngestionBatch[];
  ingestionApiKeys?: IngestionApiKeyRecord[];
  ingestionIdempotency?: Record<string, { refId: string; targetId: string; createdAt: string }>;
  fleetState?: FleetTenantState;
}

export type OrchestratorStoreState = {
  groups: Group[];
  runHistory: RunRecord[];
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  claims?: CafmClaim[];
  cafmSettings?: CafmSettings;
  inventory?: InventoryItem[];
  inventoryMovements?: InventoryMovement[];
  inventorySettings?: InventorySettings;
  tenantWorkspaces?: Record<string, TenantWorkspaceState>;
  organizations: Organization[];
  users: StoredUser[];
  invitations: StoredInvitation[];
  paypalOrders: StoredPayPalOrder[];
  invoices: StoredInvoice[];
  processedWebhookEvents: ProcessedWebhookEvent[];
  auditLogs: AuditLogEntry[];
  securityPolicies: SecurityPolicy[];
  serviceTelemetryByTenant?: Record<string, Record<string, ServiceTelemetrySnapshot>>;
  serviceActivationsByTenant?: Record<string, Record<string, string>>;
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
  const workflows = deriveWorkflowMetrics(structuredClone(initialWorkflows), []);
  const approvals = buildSeedApprovals();
  return {
    groups: structuredClone(initialGroups),
    runHistory: [],
    workflows,
    approvals,
    tenantWorkspaces: {},
    organizations,
    users: seedUsers(),
    invitations: [],
    paypalOrders: [],
    invoices: [],
    processedWebhookEvents: [],
    auditLogs: [],
    securityPolicies: seedSecurityPolicies(organizations),
    serviceTelemetryByTenant: {},
    serviceActivationsByTenant: {},
  };
}

function reconcileWorkspaceApprovals(
  approvals: ApprovalItem[],
  nowMs = Date.now()
): { approvals: ApprovalItem[]; changed: boolean } {
  let changed = false;
  const next = approvals.map((ap, idx) => {
    if (ap.createdAt && !Number.isNaN(Date.parse(ap.createdAt))) {
      return ap;
    }
    changed = true;
    const fallbackMs =
      ap.decidedAt && !Number.isNaN(Date.parse(ap.decidedAt))
        ? Date.parse(ap.decidedAt)
        : nowMs - (idx + 1) * 15 * 60_000;
    const createdAt = new Date(fallbackMs).toISOString();
    return {
      ...ap,
      createdAt,
      ageLabel: formatRelativeAge(createdAt, nowMs),
    };
  });
  return { approvals: next, changed };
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
    if (!existing.fleetState || typeof existing.fleetState !== 'object') {
      existing.fleetState = buildSeedFleetState(tenantId);
    }
    return existing;
  }

  const nowMs = Date.now();
  const useTopLevelSeed = tenantId === 'org-entreprise-m' && state.runHistory.length > 0;
  const rawWorkflows = useTopLevelSeed
    ? structuredClone(state.workflows)
    : structuredClone(initialWorkflows);
  const rawRuns = useTopLevelSeed ? structuredClone(state.runHistory) : [];
  const rawApprovals = useTopLevelSeed
    ? reconcileWorkspaceApprovals(structuredClone(state.approvals), nowMs).approvals
    : buildSeedApprovals(nowMs);

  const created: TenantWorkspaceState = {
    groups: useTopLevelSeed ? structuredClone(state.groups) : structuredClone(initialGroups),
    runHistory: rawRuns,
    workflows: deriveWorkflowMetrics(rawWorkflows, rawRuns, nowMs),
    approvals: rawApprovals,
    claims: buildSeedClaims(tenantId, nowMs),
    cafmSettings: buildDefaultCafmSettings(new Date(nowMs).toISOString()),
    inventory: buildSeedInventory(tenantId, nowMs),
    inventoryMovements: buildSeedInventoryMovements(tenantId, nowMs),
    inventorySettings: buildDefaultInventorySettings(new Date(nowMs).toISOString()),
  };
  state.tenantWorkspaces[tenantId] = created;
  return created;
}

function getWorkspaceSlice(
  state: OrchestratorStoreState,
  tenantId?: string
): TenantWorkspaceState {
  if (!tenantId) {
    return state;
  }
  return getOrInitTenantWorkspace(state, tenantId);
}

export function syncOrganizationMemberCount(
  state: OrchestratorStoreState,
  org: Organization
): Organization {
  const activeMembersCount = state.users.filter(
    (u) => u.tenantId === org.id && u.isActive
  ).length;
  return {
    ...org,
    membersCount: activeMembersCount,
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

export async function getStoreDiagnostics(): Promise<{
  backend: 'json-file';
  storePath: string;
  fileExists: boolean;
  dataDirWritable: boolean;
  organizationsCount: number;
  usersCount: number;
}> {
  let fileExists = false;
  let dataDirWritable = false;
  try {
    await fs.access(STORE_PATH);
    fileExists = true;
  } catch {
    fileExists = false;
  }
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.access(DATA_DIR, fs.constants.W_OK);
    dataDirWritable = true;
  } catch {
    dataDirWritable = false;
  }

  return {
    backend: 'json-file',
    storePath: 'data/orchestrator-store.json',
    fileExists,
    dataDirWritable,
    organizationsCount: memoryCache?.organizations.length ?? 0,
    usersCount: memoryCache?.users.length ?? 0,
  };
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

      const rawWorkflows = hasLegacyEnterpriseSeed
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

      const migratedWorkflows = deriveWorkflowMetrics(rawWorkflows, parsed.runHistory);

      const rawApprovals = hasLegacyEnterpriseSeed
        ? buildSeedApprovals()
        : Array.isArray(parsed.approvals)
          ? parsed.approvals.map((ap) => {
              const seedAp = englishApprovalById.get(ap.id);
              if (seedAp && (ap.title !== seedAp.title || ap.subtitle !== seedAp.subtitle)) {
                seedTranslated = true;
                return { ...ap, title: seedAp.title, subtitle: seedAp.subtitle };
              }
              return ap;
            })
          : buildSeedApprovals();

      const reconciledApprovals = reconcileWorkspaceApprovals(rawApprovals);
      const migratedApprovals = reconciledApprovals.approvals;

      const tenantWorkspaces: Record<string, TenantWorkspaceState> = {};
      if (parsed.tenantWorkspaces && typeof parsed.tenantWorkspaces === 'object') {
        for (const [tid, ws] of Object.entries(parsed.tenantWorkspaces)) {
          if (ws && Array.isArray(ws.groups) && Array.isArray(ws.runHistory)) {
            const wsWorkflows = deriveWorkflowMetrics(
              Array.isArray(ws.workflows) ? ws.workflows : structuredClone(initialWorkflows),
              ws.runHistory
            );
            const wsApprovals = reconcileWorkspaceApprovals(
              Array.isArray(ws.approvals) ? ws.approvals : buildSeedApprovals()
            ).approvals;
            tenantWorkspaces[tid] = {
              groups: ws.groups,
              runHistory: ws.runHistory,
              workflows: wsWorkflows,
              approvals: wsApprovals,
              claims: Array.isArray(ws.claims) ? ws.claims : buildSeedClaims(tid),
              cafmSettings: normalizeCafmSettings(ws.cafmSettings),
              inventory: Array.isArray(ws.inventory) ? ws.inventory : buildSeedInventory(tid),
              inventoryMovements: Array.isArray(ws.inventoryMovements)
                ? ws.inventoryMovements
                : buildSeedInventoryMovements(tid),
              inventorySettings: normalizeInventorySettings(ws.inventorySettings),
              serviceRecords: Array.isArray(ws.serviceRecords) ? ws.serviceRecords : [],
              ingestionBatches: Array.isArray(ws.ingestionBatches) ? ws.ingestionBatches : [],
              ingestionApiKeys: Array.isArray(ws.ingestionApiKeys) ? ws.ingestionApiKeys : [],
              ingestionIdempotency:
                ws.ingestionIdempotency &&
                typeof ws.ingestionIdempotency === 'object' &&
                !Array.isArray(ws.ingestionIdempotency)
                  ? ws.ingestionIdempotency
                  : {},
              fleetState:
                ws.fleetState &&
                typeof ws.fleetState === 'object' &&
                Array.isArray(ws.fleetState.vehicles)
                  ? ws.fleetState
                  : undefined,
            };
          }
        }
      }

      const workflowsReconciled =
        JSON.stringify(migratedWorkflows) !== JSON.stringify(parsed.workflows);

      const needsMigration =
        hasLegacyEnterpriseSeed ||
        seedTranslated ||
        workflowsReconciled ||
        reconciledApprovals.changed ||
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
        tenantWorkspaces,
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
        serviceTelemetryByTenant:
          parsed.serviceTelemetryByTenant &&
          typeof parsed.serviceTelemetryByTenant === 'object'
            ? parsed.serviceTelemetryByTenant
            : {},
        serviceActivationsByTenant:
          parsed.serviceActivationsByTenant &&
          typeof parsed.serviceActivationsByTenant === 'object'
            ? parsed.serviceActivationsByTenant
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
    googleConnected: Boolean(u.googleConnected),
    googleEmail: u.googleEmail ?? null,
    lastLoginAt: u.lastLoginAt ?? null,
    createdAt: u.createdAt,
    jobTitle: u.jobTitle ?? '',
    department: u.department ?? '',
    phone: u.phone ?? '',
    location: u.location ?? '',
    bio: u.bio ?? '',
    avatarDataUrl: u.avatarDataUrl ?? null,
    avatarAccent: u.avatarAccent ?? 'slate',
    language: u.language ?? 'fr',
    timezone: u.timezone ?? 'Europe/Paris',
    notifications: u.notifications ?? {
      emailDigest: true,
      approvalAlerts: true,
      securityAlerts: true,
    },
    hasPassword: Boolean(u.passwordHash),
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
    const isPaidPlan = planDef.code !== 'FREE';
    const org: Organization = {
      id: `org-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: params.name.trim(),
      initials: deriveOrgInitials(params.name),
      plan: planCodeToOrgPlanLabel(planDef.code),
      planCode: planDef.code,
      subscriptionStatus: isPaidPlan ? 'pending' : 'active',
      subscriptionCycle: 'monthly',
      membersCount: 1,
      quotaUsed: 0,
      quotaLimit: isPaidPlan ? 0 : planDef.quotaLimit,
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
  state: Pick<TenantWorkspaceState, 'groups'>,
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
  tenantId?: string;
}): Promise<{ agent: Agent | null; state: OrchestratorStoreState; workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, input.tenantId);
    const groupExists = workspace.groups.some((g) => g.id === input.groupId);
    if (!groupExists) {
      return { agent: null, state, workspace };
    }

    const { groups, createdAgent } = addAgentToGroup(workspace.groups, input.groupId, input);
    if (!createdAgent) {
      return { agent: null, state, workspace };
    }

    workspace.groups = groups;
    return { agent: createdAgent, state, workspace };
  });
}

export async function updateAgentInStore(
  agentId: string,
  updates: { name?: string; description?: string; highlighted?: boolean },
  tenantId?: string
): Promise<{ agent: Agent | null; state: OrchestratorStoreState; workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    const ctx = findAgentContext(workspace, agentId);
    if (!ctx) {
      return { agent: null, state, workspace };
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

    workspace.groups = updateAgentInGroups(workspace.groups, agentId, (a) => ({
      ...a,
      name: nextName,
      description: nextDescription,
      highlighted: nextHighlighted,
    }));

    const updated = findAgentContext(workspace, agentId)?.agent ?? null;
    return { agent: updated, state, workspace };
  });
}

export async function deleteAgentInStore(
  agentId: string,
  tenantId?: string
): Promise<{ deleted: boolean; state: OrchestratorStoreState; workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    const ctx = findAgentContext(workspace, agentId);
    if (!ctx) {
      return { deleted: false, state, workspace };
    }

    workspace.groups = deleteAgentFromGroups(workspace.groups, agentId);
    return { deleted: true, state, workspace };
  });
}

export async function setAgentStatusInStore(
  agentId: string,
  status: Agent['status'],
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    workspace.groups = updateAgentInGroups(workspace.groups, agentId, (a) => ({
      ...a,
      status,
    }));
    return { ...state, groups: workspace.groups, workspace };
  });
}

export async function resetAllAgentsInStore(
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    workspace.groups = workspace.groups.map((group) => ({
      ...group,
      agents: group.agents.map((agent) => ({
        ...agent,
        status: 'idle',
      })),
    }));
    return { ...state, groups: workspace.groups, workspace };
  });
}

export async function recordAgentRunInStore(
  run: RunRecord,
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    workspace.groups = updateAgentInGroups(workspace.groups, run.agentId, (a) => ({
      ...a,
      status: run.status,
    }));
    workspace.runHistory = [run, ...workspace.runHistory].slice(0, 200);
    return {
      ...state,
      groups: workspace.groups,
      runHistory: workspace.runHistory,
      workspace,
    };
  });
}

export async function appendStudioTurnToRunInStore(
  runId: string | undefined,
  updatedRun: RunRecord,
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState; run: RunRecord }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    workspace.groups = updateAgentInGroups(workspace.groups, updatedRun.agentId, (a) => ({
      ...a,
      status: updatedRun.status,
    }));

    const existingIdx = runId
      ? workspace.runHistory.findIndex((r) => r.id === runId)
      : -1;

    if (existingIdx >= 0) {
      workspace.runHistory[existingIdx] = updatedRun;
    } else {
      workspace.runHistory = [updatedRun, ...workspace.runHistory].slice(0, 200);
    }

    return {
      ...state,
      groups: workspace.groups,
      runHistory: workspace.runHistory,
      workspace,
      run: updatedRun,
    };
  });
}

export async function clearRunHistoryInStore(
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    workspace.runHistory = [];
    workspace.workflows = deriveWorkflowMetrics(workspace.workflows, []);
    return {
      ...state,
      runHistory: workspace.runHistory,
      workflows: workspace.workflows,
      workspace,
    };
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
  tenantId?: string;
}): Promise<{
  workflow: WorkflowItem | null;
  state: OrchestratorStoreState;
  workspace: TenantWorkspaceState;
}> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, input.tenantId);
    const workflow = createWorkflowItem(input);
    if (!workflow) {
      return { workflow: null, state, workspace };
    }
    workspace.workflows = deriveWorkflowMetrics(
      [workflow, ...workspace.workflows],
      workspace.runHistory
    );
    const persisted = workspace.workflows.find((w) => w.id === workflow.id) ?? workflow;
    return { workflow: persisted, state, workspace };
  });
}

export async function updateWorkflowStatusInStore(
  workflowId: string,
  status: WorkflowStatus,
  tenantId?: string
): Promise<{
  workflow: WorkflowItem | null;
  state: OrchestratorStoreState;
  workspace: TenantWorkspaceState;
}> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    let found = false;
    const updatedList = workspace.workflows.map((wf) => {
      if (wf.id !== workflowId) return wf;
      found = true;
      return {
        ...wf,
        status,
        isLive: status === 'active',
        statusLabel: status === 'active' ? 'Live' : status === 'paused' ? 'Paused' : 'Draft',
      };
    });

    if (!found) {
      return { workflow: null, state, workspace };
    }

    workspace.workflows = deriveWorkflowMetrics(updatedList, workspace.runHistory);
    const updated = workspace.workflows.find((wf) => wf.id === workflowId) ?? null;
    return { workflow: updated, state, workspace };
  });
}

export async function recordWorkflowRunInStore(
  workflowId: string,
  run: RunRecord,
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    workspace.groups = updateAgentInGroups(workspace.groups, run.agentId, (a) => ({
      ...a,
      status: run.status,
    }));
    const enrichedRun: RunRecord = run.workflowId ? run : { ...run, workflowId };
    workspace.runHistory = [enrichedRun, ...workspace.runHistory].slice(0, 200);
    const activatedWorkflows = workspace.workflows.map((wf) =>
      wf.id === workflowId ? { ...wf, status: 'active' as WorkflowStatus } : wf
    );
    workspace.workflows = deriveWorkflowMetrics(activatedWorkflows, workspace.runHistory);
    return {
      ...state,
      groups: workspace.groups,
      workflows: workspace.workflows,
      runHistory: workspace.runHistory,
      workspace,
    };
  });
}

export async function createApprovalInStore(
  input: {
    title: string;
    subtitle: string;
    locked?: boolean;
    workflowId?: string;
  },
  tenantId?: string
): Promise<{ approval: ApprovalItem; approvals: ApprovalItem[] }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    const createdAt = new Date().toISOString();
    const numericIds = workspace.approvals
      .map((a) => Number.parseInt(a.id.replace(/\D+/g, ''), 10))
      .filter((n) => Number.isFinite(n));
    const nextNum = (numericIds.length > 0 ? Math.max(...numericIds) : 204) + 1;
    const approval: ApprovalItem = {
      id: `AP-${nextNum}`,
      title: input.title.trim().slice(0, 140),
      subtitle: input.subtitle.trim().slice(0, 200),
      ageLabel: 'Just now',
      createdAt,
      locked: input.locked,
      status: 'pending',
      workflowId: input.workflowId,
    };
    workspace.approvals = [approval, ...workspace.approvals];
    return { approval, approvals: workspace.approvals };
  });
}

export async function decideApprovalInStore(
  approvalId: string,
  decision: 'approved' | 'declined',
  tenantId?: string
): Promise<{
  approval: ApprovalItem | null;
  state: OrchestratorStoreState;
  workspace: TenantWorkspaceState;
}> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    const exists = workspace.approvals.some((item) => item.id === approvalId);
    if (!exists) {
      return { approval: null, state, workspace };
    }

    workspace.approvals = applyApprovalDecision(workspace.approvals, approvalId, decision);
    const approval = workspace.approvals.find((item) => item.id === approvalId) ?? null;
    return { approval, state, workspace };
  });
}

export async function batchDecideApprovalsInStore(
  decision: 'approved' | 'declined',
  tenantId?: string
): Promise<OrchestratorStoreState & { workspace: TenantWorkspaceState }> {
  return withStoreTransaction((state) => {
    const workspace = getWorkspaceSlice(state, tenantId);
    const decidedAt = new Date().toISOString();
    workspace.approvals = workspace.approvals.map((item) =>
      item.status === 'pending' ? { ...item, status: decision, decidedAt } : item
    );
    return { ...state, approvals: workspace.approvals, workspace };
  });
}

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


