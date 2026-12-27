import type {
  AvatarAccent,
  OrgMember,
  Organization,
  UserNotificationPreferences,
} from '../data/organizations';
import type { BillingCycle, PlanCode, PlanDefinition } from '../data/plans';
import type {
  ApprovalItem,
  Group,
  RunRecord,
  StudioArtifactDocument,
  StudioAttachment,
  WorkflowItem,
} from '../types/agent';
import type {
  GeminiServiceDiagnostic,
  OperationalActionPlan,
  OperationalAiBrief,
  ServiceTelemetrySnapshot,
} from '../utils/servicesAnalytics';
import type {
  CafmClaim,
  CafmDefaultParams,
  CafmRubriqueConfig,
  CafmSettings,
  CafmSiteConfig,
  CafmSlaRule,
  CafmTeamConfig,
  ClaimAiTriage,
  ClaimCategory,
  ClaimImpact,
  ClaimPriority,
  ClaimStatus,
  ClaimUrgency,
  ClaimsKpiSummary,
} from '../data/cafmClaims';
import type {
  InventoryCategory,
  InventoryCategoryConfig,
  InventoryItem,
  InventoryKpis,
  InventoryMovement,
  InventoryMovementKind,
  InventoryQrConfig,
  InventorySettings,
  InventorySkuRule,
  InventoryWarehouseConfig,
} from '../data/inventoryStock';
import type {
  DuplicatePolicy,
  IngestionApiKeySummary,
  IngestionAttachment,
  IngestionBatch,
  IngestionLocation,
  ServiceRecord,
} from '../data/ingestionSchemas';

export interface AuthSessionSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  csrfToken: string | null;
  user: OrgMember | null;
  organization: Organization | null;
  isAuthenticated: boolean;
}

export interface PendingInvitationSummary {
  id: string;
  name: string;
  email: string;
  role: OrgMember['role'];
  expiresAt: string;
}

export interface InvoiceRecord {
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

export interface SubscriptionStatusResponse {
  tenantId: string;
  planCode: PlanCode;
  planName: string;
  subscriptionStatus: 'active' | 'trialing' | 'past_due' | 'canceled' | 'pending' | 'inactive';
  subscriptionCycle?: BillingCycle;
  hasAccess: boolean;
  quotaUsed: number;
  quotaLimit: number;
  maxUsers: number;
  trialUsed: boolean;
  trialType?: 'gmail_24h' | 'discovery_10d' | null;
  gmailTrialUsed?: boolean;
  gmailTrialEmail?: string | null;
  trialEndsAt: string | null;
  trialRemainingHours?: number;
  passDaysLeft?: number;
  passHoursLeft?: number;
  subscriptionExpiresAt: string | null;
  googleConnected?: boolean;
  googleEmail?: string | null;
}

// Keep all tokens strictly in JS memory (never localStorage / sessionStorage)
let accessToken: string | null = null;
let refreshToken: string | null = null;
let csrfToken: string | null = null;
let sessionUser: OrgMember | null = null;
let sessionOrg: Organization | null = null;
let refreshPromise: Promise<boolean> | null = null;

type SessionListener = (snapshot: AuthSessionSnapshot) => void;
const listeners = new Set<SessionListener>();

export function getAuthSnapshot(): AuthSessionSnapshot {
  return {
    accessToken,
    refreshToken,
    csrfToken,
    user: sessionUser,
    organization: sessionOrg,
    isAuthenticated: Boolean(accessToken && sessionUser),
  };
}

function notifyListeners(): void {
  const snap = getAuthSnapshot();
  for (const listener of listeners) {
    listener(snap);
  }
}

export function subscribeAuth(listener: SessionListener): () => void {
  listeners.add(listener);
  listener(getAuthSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function setAuthSession(payload: {
  accessToken: string;
  refreshToken?: string | null;
  csrfToken: string;
  user?: OrgMember | null;
  organization?: Organization | null;
}): void {
  accessToken = payload.accessToken;
  if (payload.refreshToken !== undefined) {
    refreshToken = payload.refreshToken;
  }
  csrfToken = payload.csrfToken;
  if (payload.user !== undefined) sessionUser = payload.user;
  if (payload.organization !== undefined) sessionOrg = payload.organization;
  notifyListeners();
}

export function syncSessionOrganization(org: Organization | null | undefined): void {
  if (!org) return;
  if (!sessionOrg || sessionOrg.id === org.id) {
    sessionOrg = org;
    notifyListeners();
  }
}

export function syncSessionUser(user: OrgMember | null | undefined): void {
  if (!user) return;
  if (!sessionUser || sessionUser.id === user.id) {
    sessionUser = user;
    notifyListeners();
  }
}

export function clearAuthSession(): void {
  accessToken = null;
  refreshToken = null;
  csrfToken = null;
  sessionUser = null;
  sessionOrg = null;
  notifyListeners();
}

async function performRefresh(): Promise<boolean> {
  try {
    const res = await fetch('/api/orbit-v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
    if (!res.ok) {
      clearAuthSession();
      return false;
    }
    const data = (await res.json()) as {
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      user: OrgMember;
      organization: Organization;
    };
    setAuthSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      csrfToken: data.csrfToken,
      user: data.user,
      organization: data.organization,
    });
    return true;
  } catch {
    clearAuthSession();
    return false;
  }
}

export async function refreshSessionSingleFlight(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function secureFetch(
  input: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<Response> {
  const headers = new Headers(init.headers);
  const method = (init.method || 'GET').toUpperCase();
  const isMutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';

  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (isMutating) {
    if (csrfToken && !headers.has('x-csrf-token')) {
      headers.set('x-csrf-token', csrfToken);
    }
    headers.set('x-request-timestamp', String(Date.now()));
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  }

  const response = await fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && allowRetry) {
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      return secureFetch(input, init, false);
    }
  }

  return response;
}

function mapV1Role(role?: string): OrgMember['role'] {
  switch ((role || '').toLowerCase()) {
    case 'admin':
      return 'Owner';
    case 'operator':
      return 'Operator';
    case 'technician':
      return 'Member';
    case 'auditor':
    case 'viewer':
      return 'Viewer';
    default:
      return (role as OrgMember['role']) || 'Member';
  }
}

function normalizeV1AuthPayload(raw: Record<string, any>): {
  accessToken: string;
  refreshToken: string | null;
  csrfToken: string;
  user: OrgMember;
  organization: Organization;
  googleConnected: boolean;
  googleEmail: string | null;
} {
  const payload = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
  const rawUser = payload.user || raw.user || {};
  const tenantId = rawUser.tenantId || payload.activeTenantId || 'tenant-default';
  const orgName = rawUser.organizationName || payload.organization?.name || 'SENSORIUM Workspace';
  const tier = String(rawUser.subscriptionTier || payload.organization?.planCode || 'PRO').toUpperCase();
  const planCode: PlanCode =
    tier === 'ENTERPRISE' ? 'ENTERPRISE' : tier === 'PRO' ? 'PRO' : tier === 'SILVER' || tier === 'STARTER' || tier === 'PASS' ? 'PASS' : 'FREE';

  const user: OrgMember = rawUser.id
    ? rawUser
    : {
        id: rawUser.userId || rawUser.sub || 'usr-v1',
        tenantId,
        name: rawUser.name || rawUser.email?.split('@')[0] || 'Sensorium User',
        email: rawUser.email || '',
        role: mapV1Role(rawUser.role),
        avatarAccent: 'orange',
        isActive: true,
        hasPassword: true,
        createdAt: new Date().toISOString(),
      };

  const organization: Organization = payload.organization?.id
    ? payload.organization
    : {
        id: tenantId,
        name: orgName,
        initials: orgName.slice(0, 2).toUpperCase(),
        plan: planCode === 'ENTERPRISE' ? 'Enterprise' : planCode === 'PRO' ? 'Pro' : planCode === 'PASS' ? 'Pass' : 'Free',
        planCode,
        subscriptionStatus: 'active',
        subscriptionCycle: 'monthly',
        quotaUsed: 0,
        quotaLimit: planCode === 'ENTERPRISE' ? 100000 : planCode === 'PRO' ? 10000 : 1000,
        maxUsers: planCode === 'ENTERPRISE' ? 500 : 25,
        membersCount: 1,
        trialUsed: true,
        trialEndsAt: null,
        subscriptionExpiresAt: null,
        createdAt: new Date().toISOString(),
      };

  return {
    accessToken: payload.accessToken || raw.token || accessToken || '',
    refreshToken: payload.refreshToken ?? refreshToken ?? null,
    csrfToken: payload.csrfToken || csrfToken || '',
    user,
    organization,
    googleConnected: Boolean(payload.googleConnected),
    googleEmail: payload.googleEmail ?? null,
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string | { message?: string; code?: string };
    code?: string;
    message?: string;
  };
  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : data.error?.message || data.message || `Server error (${res.status})`;
    const errCode =
      typeof data.error === 'object' && data.error?.code ? data.error.code : data.code;
    const err = new Error(errMsg) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = errCode;
    throw err;
  }
  return data;
}

export const authApi = {
  async register(params: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    invitationToken?: string;
    planCode?: PlanCode;
    requireSubscription?: boolean;
  }): Promise<{
    user: OrgMember;
    organization: Organization;
  }> {
    const res = await fetch('/api/orbit-v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      user: OrgMember;
      organization: Organization;
    }>(res);
    setAuthSession(data);
    return { user: data.user, organization: data.organization };
  },

  async login(params: { email: string; password: string }): Promise<{
    user: OrgMember;
    organization: Organization;
    googleConnected: boolean;
    googleEmail: string | null;
  }> {
    const res = await fetch('/api/orbit-v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      user: OrgMember;
      organization: Organization;
      googleConnected?: boolean;
      googleEmail?: string | null;
    }>(res);
    setAuthSession(data);
    return {
      user: data.user,
      organization: data.organization,
      googleConnected: Boolean(data.googleConnected),
      googleEmail: data.googleEmail ?? null,
    };
  },

  async demo(): Promise<{
    user: OrgMember;
    organization: Organization;
  }> {
    const res = await fetch('/api/orbit-v1/auth/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({}),
    });
    const data = await parseJsonOrThrow<{
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      user: OrgMember;
      organization: Organization;
    }>(res);
    setAuthSession(data);
    return { user: data.user, organization: data.organization };
  },

  async me(): Promise<{
    user: OrgMember;
    organization: Organization;
    googleConnected: boolean;
    googleEmail: string | null;
  }> {
    const res = await secureFetch('/api/orbit-v1/auth/me');
    const data = await parseJsonOrThrow<{
      user: OrgMember;
      organization: Organization;
      googleConnected?: boolean;
      googleEmail?: string | null;
    }>(res);
    syncSessionUser(data.user);
    syncSessionOrganization(data.organization);
    return {
      user: data.user,
      organization: data.organization,
      googleConnected: Boolean(data.googleConnected),
      googleEmail: data.googleEmail ?? null,
    };
  },

  async updateProfile(params: {
    name?: string;
    email?: string;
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
  }): Promise<{ user: OrgMember; accessToken: string }> {
    const res = await secureFetch('/api/orbit-v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{ user: OrgMember; accessToken: string }>(res);
    setAuthSession({
      accessToken: data.accessToken,
      csrfToken: csrfToken || '',
      user: data.user,
    });
    return data;
  },

  async changePassword(params: {
    currentPassword?: string;
    newPassword: string;
  }): Promise<{ ok: boolean; hasPassword: boolean }> {
    const res = await secureFetch('/api/orbit-v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; hasPassword: boolean }>(res);
    if (sessionUser) {
      syncSessionUser({ ...sessionUser, hasPassword: data.hasPassword });
    }
    return data;
  },

  async logout(): Promise<void> {
    const tokenToRevoke = refreshToken;
    clearAuthSession();
    try {
      await fetch('/api/orbit-v1/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ refreshToken: tokenToRevoke }),
      });
    } catch {
      // session already cleared locally
    }
  },

  async googleLink(params: {
    connected: boolean;
    googleAccessToken?: string;
    firebaseIdToken?: string;
  }): Promise<{
    googleConnected: boolean;
    googleEmail: string | null;
  }> {
    const res = await secureFetch('/api/orbit-v1/auth/google-link', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async gmailTrial(params: {
    googleAccessToken?: string;
    firebaseIdToken?: string;
    organizationName?: string;
  }): Promise<{
    user: OrgMember;
    organization: Organization;
    googleConnected: boolean;
    googleEmail: string;
    trialActivatedNow: boolean;
    trialAlreadyUsed: boolean;
    trialDurationHours: number;
  }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const res = await fetch('/api/orbit-v1/auth/gmail-trial', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      user: OrgMember;
      organization: Organization;
      googleConnected: boolean;
      googleEmail: string;
      trialActivatedNow: boolean;
      trialAlreadyUsed: boolean;
      trialDurationHours: number;
    }>(res);
    setAuthSession(data);
    return {
      user: data.user,
      organization: data.organization,
      googleConnected: Boolean(data.googleConnected),
      googleEmail: data.googleEmail,
      trialActivatedNow: Boolean(data.trialActivatedNow),
      trialAlreadyUsed: Boolean(data.trialAlreadyUsed),
      trialDurationHours: data.trialDurationHours ?? 24,
    };
  },
};

export const iamApi = {
  async listMembers(): Promise<{
    members: OrgMember[];
    pendingInvitations: PendingInvitationSummary[];
    maxUsers: number;
    planCode: PlanCode;
  }> {
    const res = await secureFetch('/api/orbit-v1/iam/members');
    return parseJsonOrThrow(res);
  },

  async inviteMember(params: {
    name: string;
    email: string;
    role: OrgMember['role'];
  }): Promise<{
    invitation: PendingInvitationSummary;
    invitationToken: string;
  }> {
    const res = await secureFetch('/api/orbit-v1/iam/invitations', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async revokeInvitation(invitationId: string): Promise<{ ok: boolean; revokedId: string }> {
    const res = await secureFetch(
      `/api/orbit-v1/iam/invitations/${encodeURIComponent(invitationId)}`,
      {
        method: 'DELETE',
      }
    );
    return parseJsonOrThrow(res);
  },

  async updateMemberRole(
    userId: string,
    role: OrgMember['role']
  ): Promise<{ member: OrgMember }> {
    const res = await secureFetch(`/api/orbit-v1/iam/members/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    return parseJsonOrThrow(res);
  },

  async removeMember(userId: string): Promise<{ ok: boolean; removedId: string }> {
    const res = await secureFetch(`/api/orbit-v1/iam/members/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async updateOnboarding(params: {
    organizationName?: string;
    zeroTrustEnforced?: boolean;
    mfaRequired?: boolean;
  }): Promise<{ organization: Organization }> {
    const res = await secureFetch('/api/orbit-v1/iam/onboarding', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{ organization: Organization }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async listUsersDatabase(params?: {
    scope?: 'tenant' | 'all';
    search?: string;
    role?: string;
    status?: 'all' | 'active' | 'inactive';
  }): Promise<{
    scope: 'tenant' | 'all';
    stats: { total: number; active: number; inactive: number; totalTokens: number };
    users: UserDatabaseRecord[];
  }> {
    const qs = new URLSearchParams();
    if (params?.scope) qs.set('scope', params.scope);
    if (params?.search) qs.set('search', params.search);
    if (params?.role && params.role !== 'all') qs.set('role', params.role);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await secureFetch(`/api/v1/iam/users${suffix}`);
    const raw = await parseJsonOrThrow<Record<string, any>>(res);
    return raw.data ?? raw;
  },

  async createUserDatabase(params: {
    name: string;
    email: string;
    password: string;
    role: string;
    tokens?: number;
    isActive?: boolean;
  }): Promise<{ user: UserDatabaseRecord }> {
    const res = await secureFetch('/api/v1/iam/users', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const raw = await parseJsonOrThrow<Record<string, any>>(res);
    return raw.data ?? raw;
  },

  async updateUserDatabase(
    userId: string,
    params: {
      name?: string;
      email?: string;
      role?: string;
      tokens?: number;
      isActive?: boolean;
      newPassword?: string;
    }
  ): Promise<{ user: UserDatabaseRecord }> {
    const res = await secureFetch(`/api/v1/iam/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(params),
    });
    const raw = await parseJsonOrThrow<Record<string, any>>(res);
    return raw.data ?? raw;
  },

  async deleteUserDatabase(userId: string): Promise<{ deletedId: string }> {
    const res = await secureFetch(`/api/v1/iam/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    const raw = await parseJsonOrThrow<Record<string, any>>(res);
    return raw.data ?? { deletedId: userId };
  },
};

export interface UserDatabaseRecord {
  id: string;
  email: string;
  name: string | null;
  role: string;
  tokens: number;
  isActive: boolean;
  tenantId: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  organization?: {
    id: string;
    name: string;
    plan: string;
    subscriptionStatus: string;
  } | null;
}

function buildUpdatedOrgFromV1Bridge(
  planCode: PlanCode,
  subscriptionStatus: Organization['subscriptionStatus'],
  extra?: Partial<Organization>
): Organization {
  const base: Organization = sessionOrg ?? {
    id: sessionUser?.tenantId || 'tenant-default',
    name: 'SENSORIUM Workspace',
    initials: 'SW',
    plan: 'Pro',
    planCode: 'PRO',
    subscriptionStatus: 'active',
    subscriptionCycle: 'monthly',
    quotaUsed: 0,
    quotaLimit: 10000,
    membersCount: 1,
    trialEndsAt: null,
    subscriptionExpiresAt: null,
  };
  return {
    ...base,
    planCode,
    plan:
      planCode === 'ENTERPRISE'
        ? 'Enterprise'
        : planCode === 'PRO'
          ? 'Pro'
          : planCode === 'PASS'
            ? 'Active Pass'
            : 'Free',
    subscriptionStatus,
    ...extra,
  };
}

export const bridgeApi = {
  async getPlans(): Promise<{ plans: PlanDefinition[] }> {
    const res = await fetch('/api/orbit-v1/bridge/plans');
    return parseJsonOrThrow(res);
  },

  async getSubscriptionStatus(): Promise<SubscriptionStatusResponse> {
    const res = await secureFetch('/api/orbit-v1/bridge/subscription-status');
    return parseJsonOrThrow(res);
  },

  async activateTrial(): Promise<{ ok: boolean; organization: Organization }> {
    const res = await secureFetch('/api/orbit-v1/bridge/activate-trial', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; organization: Organization }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async activateFree(): Promise<{ ok: boolean; organization: Organization }> {
    const res = await secureFetch('/api/orbit-v1/bridge/activate-free', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; organization: Organization }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async activateFreeMonthly(): Promise<{ ok: boolean; organization: Organization }> {
    const res = await secureFetch('/api/orbit-v1/bridge/activate-free-monthly', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; organization: Organization }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async activateGmailTrial(params?: {
    googleAccessToken?: string;
    firebaseIdToken?: string;
  }): Promise<{
    ok: boolean;
    organization: Organization;
    googleConnected: boolean;
    googleEmail: string;
    trialDurationHours: number;
  }> {
    const res = await secureFetch('/api/orbit-v1/bridge/activate-gmail-trial', {
      method: 'POST',
      body: JSON.stringify(params ?? {}),
    });
    const data = await parseJsonOrThrow<{
      ok: boolean;
      organization: Organization;
      googleConnected: boolean;
      googleEmail: string;
      trialDurationHours: number;
    }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async cancelSubscription(): Promise<{ ok: boolean; organization: Organization }> {
    const res = await secureFetch('/api/orbit-v1/bridge/cancel-subscription', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; organization: Organization }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },
};

export interface WorkspaceSecurityPolicy {
  tenantId: string;
  zeroTrustEnforced: boolean;
  mfaRequired: boolean;
  wafMode: 'blocking' | 'monitoring';
  updatedAt: string;
}

export interface WorkspaceStatePayload {
  organization: Organization;
  organizations: Organization[];
  members: OrgMember[];
  googleConnected: boolean;
  googleEmail: string | null;
  groups: Group[];
  runHistory: RunRecord[];
  workflows: WorkflowItem[];
  approvals: ApprovalItem[];
  claims?: CafmClaim[];
  cafmSettings?: CafmSettings;
  inventory?: InventoryItem[];
  inventoryMovements?: InventoryMovement[];
  inventorySettings?: InventorySettings;
  securityPolicy?: WorkspaceSecurityPolicy;
  serviceTelemetry?: Record<string, ServiceTelemetrySnapshot>;
  aiConfigured?: boolean;
  model?: string;
}

export const workspaceApi = {
  async getState(): Promise<WorkspaceStatePayload> {
    const res = await secureFetch('/api/orbit-v1/state');
    const data = await parseJsonOrThrow<WorkspaceStatePayload>(res);
    if (data.organization) {
      syncSessionOrganization(data.organization);
    }
    return data;
  },

  async listOpenSourceModels(): Promise<{
    ollamaAvailable: boolean;
    ollamaBaseUrl: string;
    openAiCompatConfigured: boolean;
    models: Array<{
      id: string;
      name: string;
      provider: 'ollama' | 'openai-compatible';
      sizeBytes?: number;
    }>;
  }> {
    const res = await secureFetch('/api/orbit-v1/ai/models');
    return parseJsonOrThrow(res);
  },
};

export const paypalApi = {
  async getConfig(): Promise<{
    mode: 'sandbox' | 'live';
    restConfigured: boolean;
    clientId: string | null;
    currency: 'EUR';
  }> {
    const res = await fetch('/api/orbit-v1/paypal/config');
    return parseJsonOrThrow(res);
  },

  async createOrder(params: {
    planCode: PlanCode;
    cycle: BillingCycle;
  }): Promise<{
    orderId: string;
    planCode: PlanCode;
    cycle: BillingCycle;
    amountEur: number;
    currency: 'EUR';
    mode: string;
    requiresApproval?: boolean;
    approveUrl?: string | null;
  }> {
    const res = await secureFetch('/api/orbit-v1/paypal/create-order', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async captureOrder(orderId: string): Promise<{
    ok: boolean;
    organization: Organization;
  }> {
    const res = await secureFetch('/api/orbit-v1/paypal/capture-order', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; organization: Organization }>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async getBillingSummary(): Promise<{
    organization: Organization;
    invoices: InvoiceRecord[];
  }> {
    const res = await secureFetch('/api/orbit-v1/manage/billing/summary');
    return parseJsonOrThrow(res);
  },
};

export const orgsApi = {
  async createOrganization(params: {
    name: string;
    plan: string;
  }): Promise<{ organization: Organization }> {
    const res = await secureFetch('/api/orbit-v1/orgs', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<{
      organization: Organization;
      accessToken: string;
      refreshToken?: string;
      csrfToken: string;
    }>(res);
    setAuthSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      csrfToken: data.csrfToken,
      organization: data.organization,
    });
    return { organization: data.organization };
  },
};

export interface ServicesRemediationResponse {
  telemetry: Record<string, ServiceTelemetrySnapshot>;
  lastRefreshedAt: string;
  plan: OperationalActionPlan;
  groups: Group[];
  workflows: WorkflowItem[];
  runHistory: RunRecord[];
  securityPolicy: WorkspaceSecurityPolicy;
  aiConfigured: boolean;
  executedCount: number;
  blockedCount: number;
}

export const servicesApi = {
  async getTelemetry(): Promise<{
    telemetry: Record<string, ServiceTelemetrySnapshot>;
    lastRefreshedAt: string;
    plan?: OperationalActionPlan;
    aiConfigured?: boolean;
    securityPolicy?: WorkspaceSecurityPolicy | null;
  }> {
    const res = await secureFetch('/api/orbit-v1/services/telemetry');
    return parseJsonOrThrow(res);
  },

  async refreshTelemetry(params?: {
    rubriqueId?: string | null;
  }): Promise<{
    telemetry: Record<string, ServiceTelemetrySnapshot>;
    lastRefreshedAt: string;
    plan?: OperationalActionPlan;
    aiConfigured?: boolean;
    securityPolicy?: WorkspaceSecurityPolicy | null;
  }> {
    const res = await secureFetch('/api/orbit-v1/services/refresh', {
      method: 'POST',
      body: JSON.stringify(params ?? {}),
    });
    return parseJsonOrThrow(res);
  },

  async getOperationalPlan(): Promise<{
    plan: OperationalActionPlan;
    telemetry: Record<string, ServiceTelemetrySnapshot>;
    lastRefreshedAt: string;
    aiConfigured: boolean;
    securityPolicy: WorkspaceSecurityPolicy | null;
  }> {
    const res = await secureFetch('/api/orbit-v1/services/operational-plan');
    return parseJsonOrThrow(res);
  },

  async generateAiActionPlan(): Promise<{ aiBrief: OperationalAiBrief }> {
    const res = await secureFetch('/api/orbit-v1/services/operational-plan/ai', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return parseJsonOrThrow(res);
  },

  async remediate(params: {
    scope: 'all' | 'step' | 'service' | 'rubrique';
    targetId?: string;
    stepId?: string;
  }): Promise<ServicesRemediationResponse> {
    const res = await secureFetch('/api/orbit-v1/services/remediate', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async diagnose(params: {
    scope: 'service' | 'rubrique' | 'cluster';
    targetId?: string;
  }): Promise<{ diagnostic: GeminiServiceDiagnostic }> {
    const res = await secureFetch('/api/orbit-v1/services/diagnose', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },
};

export interface AgentRunResponse {
  run: RunRecord;
  groups: Group[];
  runHistory: RunRecord[];
  approvals?: ApprovalItem[];
  organization?: Organization | null;
  serviceTelemetry?: Record<string, ServiceTelemetrySnapshot>;
}

export const agentsApi = {
  async runAgent(
    agentId: string,
    params: {
      prompt?: string;
      attachments?: StudioAttachment[];
    }
  ): Promise<AgentRunResponse> {
    const res = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agentId)}/run`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<AgentRunResponse>(res);
    syncSessionOrganization(data.organization);
    return data;
  },

  async studioChat(
    agentId: string,
    params: {
      runId?: string;
      message: string;
      attachments?: StudioAttachment[];
      conversationHistory?: Array<{ role: 'user' | 'agent'; content: string }>;
      existingArtifacts?: StudioArtifactDocument[];
    }
  ): Promise<AgentRunResponse> {
    const res = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agentId)}/studio-chat`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = await parseJsonOrThrow<AgentRunResponse>(res);
    syncSessionOrganization(data.organization);
    return data;
  },
};

export const claimsApi = {
  async list(): Promise<{ claims: CafmClaim[]; kpis: ClaimsKpiSummary }> {
    const res = await secureFetch('/api/orbit-v1/claims');
    return parseJsonOrThrow(res);
  },

  async create(params: {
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
    requesterName?: string;
    requesterEmail?: string;
    assigneeName?: string | null;
    assigneeTeam?: string | null;
    estimatedCostEur?: number;
  }): Promise<{ claim: CafmClaim; claims: CafmClaim[]; kpis: ClaimsKpiSummary }> {
    const res = await secureFetch('/api/orbit-v1/claims', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async update(
    id: string,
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
    }>
  ): Promise<{ claim: CafmClaim; claims: CafmClaim[]; kpis: ClaimsKpiSummary }> {
    const res = await secureFetch(`/api/orbit-v1/claims/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return parseJsonOrThrow(res);
  },

  async transition(
    id: string,
    params: {
      status: ClaimStatus;
      note?: string;
      rootCause?: string;
      resolutionNotes?: string;
      actualCostEur?: number;
    }
  ): Promise<{ claim: CafmClaim; claims: CafmClaim[]; kpis: ClaimsKpiSummary }> {
    const res = await secureFetch(`/api/orbit-v1/claims/${encodeURIComponent(id)}/transition`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async addComment(
    id: string,
    message: string
  ): Promise<{ claim: CafmClaim; claims: CafmClaim[] }> {
    const res = await secureFetch(`/api/orbit-v1/claims/${encodeURIComponent(id)}/comments`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    return parseJsonOrThrow(res);
  },

  async createWorkOrder(
    id: string,
    params?: {
      assigneeName?: string;
      assigneeTeam?: string;
      estimatedCostEur?: number;
    }
  ): Promise<{
    claim: CafmClaim;
    claims: CafmClaim[];
    approvals: ApprovalItem[];
    workOrderId: string;
    kpis: ClaimsKpiSummary;
  }> {
    const res = await secureFetch(`/api/orbit-v1/claims/${encodeURIComponent(id)}/work-order`, {
      method: 'POST',
      body: JSON.stringify(params ?? {}),
    });
    return parseJsonOrThrow(res);
  },

  async runAiTriage(
    id: string
  ): Promise<{ claim: CafmClaim; claims: CafmClaim[]; triage: ClaimAiTriage }> {
    const res = await secureFetch(`/api/orbit-v1/claims/${encodeURIComponent(id)}/ai-triage`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return parseJsonOrThrow(res);
  },

  async remove(
    id: string
  ): Promise<{ ok: boolean; claims: CafmClaim[]; kpis: ClaimsKpiSummary }> {
    const res = await secureFetch(`/api/orbit-v1/claims/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async getSettings(): Promise<{
    settings: CafmSettings;
    isSuperadmin: boolean;
    role: string;
  }> {
    const res = await secureFetch('/api/orbit-v1/claims/settings');
    return parseJsonOrThrow(res);
  },

  async updateSettings(params: {
    rubriques: CafmRubriqueConfig[];
    sites: CafmSiteConfig[];
    teams: CafmTeamConfig[];
    slaRules: Record<ClaimPriority, CafmSlaRule>;
    defaults?: CafmDefaultParams;
    approvalThresholdEur: number;
    autoEscalateP1: boolean;
    allowManualPriorityOverride: boolean;
    renames?: Array<{ from: string; to: string }>;
  }): Promise<{
    settings: CafmSettings;
    claims: CafmClaim[];
    kpis: ClaimsKpiSummary;
  }> {
    const res = await secureFetch('/api/orbit-v1/claims/settings', {
      method: 'PUT',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async resetSettings(): Promise<{
    settings: CafmSettings;
    claims: CafmClaim[];
    kpis: ClaimsKpiSummary;
  }> {
    const res = await secureFetch('/api/orbit-v1/claims/settings/reset', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return parseJsonOrThrow(res);
  },
};

export const inventoryApi = {
  async list(): Promise<{
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch('/api/orbit-v1/inventory');
    return parseJsonOrThrow(res);
  },

  async create(params: {
    sku?: string;
    name: string;
    category: InventoryCategory;
    quantity: number;
    minThreshold: number;
    unitCostEur: number;
    location: string;
    supplier: string;
  }): Promise<{
    item: InventoryItem;
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch('/api/orbit-v1/inventory', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async update(
    id: string,
    updates: Partial<{
      sku: string;
      name: string;
      category: InventoryCategory;
      quantity: number;
      minThreshold: number;
      unitCostEur: number;
      location: string;
      supplier: string;
    }>
  ): Promise<{
    item: InventoryItem;
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch(`/api/orbit-v1/inventory/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return parseJsonOrThrow(res);
  },

  async adjust(
    id: string,
    params: {
      delta: number;
      kind?: InventoryMovementKind;
      reason?: string;
      workOrderRef?: string | null;
    }
  ): Promise<{
    item: InventoryItem;
    movement: InventoryMovement;
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch(`/api/orbit-v1/inventory/${encodeURIComponent(id)}/adjust`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async remove(id: string): Promise<{
    ok: boolean;
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch(`/api/orbit-v1/inventory/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async getSettings(): Promise<{
    settings: InventorySettings;
    isSuperadmin: boolean;
    role: string;
  }> {
    const res = await secureFetch('/api/orbit-v1/inventory/settings');
    return parseJsonOrThrow(res);
  },

  async updateSettings(params: {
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
  }): Promise<{
    settings: InventorySettings;
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch('/api/orbit-v1/inventory/settings', {
      method: 'PUT',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async resetSettings(): Promise<{
    settings: InventorySettings;
    items: InventoryItem[];
    movements: InventoryMovement[];
    kpis: InventoryKpis;
  }> {
    const res = await secureFetch('/api/orbit-v1/inventory/settings/reset', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return parseJsonOrThrow(res);
  },
};




export interface IngestPreviewRow {
  rowIndex: number;
  action: 'create' | 'update' | 'skip' | 'error';
  summary: string;
  refId?: string;
  warnings: string[];
  errors: Array<{ field: string; message: string }>;
}

export interface IngestBatchResponse {
  ok: boolean;
  dryRun: boolean;
  batch: IngestionBatch;
  preview: IngestPreviewRow[];
  touchedClaims?: boolean;
  touchedInventory?: boolean;
}

export interface IngestExtractResponse {
  ok: true;
  model: string;
  summary: string;
  fields: Record<string, string | number | boolean | null>;
  confidence: Record<string, 'high' | 'review'>;
  warnings: string[];
}

export const ingestApi = {
  async listRecords(filters?: {
    targetId?: string;
    serviceId?: string;
    rubriqueId?: string;
    channel?: string;
    q?: string;
    limit?: number;
  }): Promise<{ records: ServiceRecord[] }> {
    const qs = new URLSearchParams();
    if (filters?.targetId) qs.set('targetId', filters.targetId);
    if (filters?.serviceId) qs.set('serviceId', filters.serviceId);
    if (filters?.rubriqueId) qs.set('rubriqueId', filters.rubriqueId);
    if (filters?.channel) qs.set('channel', filters.channel);
    if (filters?.q) qs.set('q', filters.q);
    if (typeof filters?.limit === 'number') qs.set('limit', String(filters.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await secureFetch(`/api/orbit-v1/ingest/records${suffix}`);
    return parseJsonOrThrow(res);
  },

  async listBatches(limit = 100): Promise<{ batches: IngestionBatch[] }> {
    const res = await secureFetch(`/api/orbit-v1/ingest/batches?limit=${encodeURIComponent(String(limit))}`);
    return parseJsonOrThrow(res);
  },

  async submitField(params: {
    targetId: string;
    payload: Record<string, unknown>;
    attachments?: IngestionAttachment[];
    location?: IngestionLocation | null;
    idempotencyKey?: string;
    channel?: 'field_mobile' | 'ai_extract';
    duplicatePolicy?: DuplicatePolicy;
  }): Promise<{
    ok: boolean;
    batch: IngestionBatch;
    record: ServiceRecord | null;
    refId: string | null;
    touchedClaims: boolean;
    touchedInventory: boolean;
  }> {
    const res = await secureFetch('/api/orbit-v1/ingest/submit', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async runBatch(params: {
    targetId: string;
    rows: Array<Record<string, unknown>>;
    duplicatePolicy?: DuplicatePolicy;
    dryRun?: boolean;
    fileName?: string | null;
  }): Promise<IngestBatchResponse> {
    const res = await secureFetch('/api/orbit-v1/ingest/batch', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async extractDocument(params: {
    targetId: string;
    mimeType: string;
    base64Data: string;
    fileName?: string;
    hint?: string;
  }): Promise<IngestExtractResponse> {
    const res = await secureFetch('/api/orbit-v1/ingest/extract', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async deleteRecord(id: string): Promise<{ ok: boolean }> {
    const res = await secureFetch(`/api/orbit-v1/ingest/records/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async listApiKeys(): Promise<{ keys: IngestionApiKeySummary[] }> {
    const res = await secureFetch('/api/orbit-v1/ingest/api-keys');
    return parseJsonOrThrow(res);
  },

  async createApiKey(params: {
    label: string;
    allowedTargets: string[];
    expiresInDays?: number | null;
  }): Promise<{ key: IngestionApiKeySummary; plainKey: string }> {
    const res = await secureFetch('/api/orbit-v1/ingest/api-keys', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow(res);
  },

  async revokeApiKey(id: string): Promise<{ ok: boolean }> {
    const res = await secureFetch(`/api/orbit-v1/ingest/api-keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async callWebhookTest(
    apiKey: string,
    body: Record<string, unknown>,
    idempotencyKey?: string
  ): Promise<{ status: number; ok: boolean; data: unknown }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    };
    if (idempotencyKey?.trim()) {
      headers['x-idempotency-key'] = idempotencyKey.trim();
    }
    const res = await fetch('/api/orbit-v1/ingest/webhook', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  },
};

export const fleetApi = {
  async getState(): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/state');
    return parseJsonOrThrow(res);
  },

  async getLiveTick(): Promise<{
    vehicles: import('../data/geoFlotte').FleetVehicle[];
    lastTickAt: string;
    simulationEnabled?: boolean;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/live');
    return parseJsonOrThrow(res);
  },

  async checkinTelemetry(payload: {
    vehicleId?: string;
    plate?: string;
    trackerSerial?: string;
    deviceImei?: string;
    simIccid?: string;
    simPhoneNumber?: string;
    lat: number;
    lng: number;
    speedKmh?: number | null;
    headingDeg?: number | null;
    accuracyM?: number | null;
    ignitionOn?: boolean | null;
    iButtonSerial?: string | null;
    batteryPct?: number | null;
    fuelPct?: number | null;
    gsmSignalPct?: number | null;
    satellites?: number | null;
    networkType?: string | null;
    note?: string | null;
    source?: 'mobile_gps' | 'gps_hardware' | 'api_webhook' | 'gps_import';
  }): Promise<{
    ok: boolean;
    vehicle: import('../data/geoFlotte').FleetVehicle;
    generatedAlerts: import('../data/geoFlotte').FleetAlert[];
    fleet: import('../data/geoFlotte').FleetTenantState;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/telemetry/checkin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateSettings(payload: {
    simulationEnabled: boolean;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async createVehicle(payload: {
    plate: string;
    brand: string;
    model: string;
    type: import('../data/geoFlotte').FleetVehicleType;
    entityId: string;
    trackerSerial: string;
    deviceImei?: string;
    deviceProtocol?: import('../data/geoFlotte').FleetDeviceProtocol;
    simIccid?: string;
    simPhoneNumber?: string;
    simCarrier?: string;
    simApn?: string;
    simStatus?: import('../data/geoFlotte').FleetSimStatus;
    hasCanbus: boolean;
    odometerKm?: number;
    lat?: number;
    lng?: number;
  }): Promise<{
    vehicle: import('../data/geoFlotte').FleetVehicle;
    fleet: import('../data/geoFlotte').FleetTenantState;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateVehicleHardware(
    vehicleId: string,
    payload: {
      trackerSerial?: string;
      deviceImei?: string | null;
      deviceProtocol?: import('../data/geoFlotte').FleetDeviceProtocol;
      simIccid?: string | null;
      simPhoneNumber?: string | null;
      simCarrier?: string | null;
      simApn?: string | null;
      simStatus?: import('../data/geoFlotte').FleetSimStatus;
      networkType?: string | null;
      hasCanbus?: boolean;
    }
  ): Promise<{
    vehicle: import('../data/geoFlotte').FleetVehicle;
    fleet: import('../data/geoFlotte').FleetTenantState;
  }> {
    const res = await secureFetch(
      `/api/orbit-v1/fleet/vehicles/${encodeURIComponent(vehicleId)}/hardware`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    return parseJsonOrThrow(res);
  },

  async importTelemetry(payload: {
    vehicleId?: string;
    plate?: string;
    trackerSerial?: string;
    deviceImei?: string;
    simIccid?: string;
    simPhoneNumber?: string;
    format?: import('../data/geoFlotte').FleetImportFormat | 'auto';
    rawText?: string;
    frames?: Array<Record<string, unknown>>;
    lat?: number;
    lng?: number;
    speedKmh?: number | null;
    headingDeg?: number | null;
    batteryPct?: number | null;
    gsmSignalPct?: number | null;
    satellites?: number | null;
    networkType?: string | null;
    note?: string | null;
    timestamp?: string | null;
    source?: 'mobile_gps' | 'gps_hardware' | 'api_webhook' | 'gps_import';
  }): Promise<{
    ok: boolean;
    importedCount: number;
    detectedFormat: import('../data/geoFlotte').FleetImportFormat;
    warnings: string[];
    vehicle: import('../data/geoFlotte').FleetVehicle;
    vehicles: import('../data/geoFlotte').FleetVehicle[];
    generatedAlerts: import('../data/geoFlotte').FleetAlert[];
    fleet: import('../data/geoFlotte').FleetTenantState;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async listDeviceKeys(): Promise<{
    keys: import('../data/geoFlotte').FleetDeviceApiKeySummary[];
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/device-keys');
    return parseJsonOrThrow(res);
  },

  async createDeviceKey(payload: {
    label: string;
    allowedVehicleIds?: string[];
  }): Promise<{
    key: import('../data/geoFlotte').FleetDeviceApiKeySummary;
    plainKey: string;
    fleet: import('../data/geoFlotte').FleetTenantState;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/device-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async revokeDeviceKey(
    keyId: string
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(`/api/orbit-v1/fleet/device-keys/${encodeURIComponent(keyId)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async getVehicleHistory(
    vehicleId: string,
    period: '24h' | '7d' | '30d'
  ): Promise<{ history: import('../data/geoFlotte').FleetVehicleHistoryPayload }> {
    const res = await secureFetch(
      `/api/orbit-v1/fleet/vehicles/${encodeURIComponent(vehicleId)}/history?period=${encodeURIComponent(period)}`
    );
    return parseJsonOrThrow(res);
  },

  async immobilizeVehicle(
    vehicleId: string,
    payload: { action: 'lock' | 'unlock'; confirmed: boolean; reason: string }
  ): Promise<{
    vehicle: import('../data/geoFlotte').FleetVehicle;
    fleet: import('../data/geoFlotte').FleetTenantState;
  }> {
    const res = await secureFetch(
      `/api/orbit-v1/fleet/vehicles/${encodeURIComponent(vehicleId)}/immobilize`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
    return parseJsonOrThrow(res);
  },

  async recalibrateOdometer(
    vehicleId: string,
    odometerKm: number
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(
      `/api/orbit-v1/fleet/vehicles/${encodeURIComponent(vehicleId)}/odometer`,
      { method: 'POST', body: JSON.stringify({ odometerKm }) }
    );
    return parseJsonOrThrow(res);
  },

  async setAlertStatus(
    alertId: string,
    status: 'open' | 'acknowledged' | 'resolved'
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(
      `/api/orbit-v1/fleet/alerts/${encodeURIComponent(alertId)}/status`,
      { method: 'POST', body: JSON.stringify({ status }) }
    );
    return parseJsonOrThrow(res);
  },

  async createAlertRule(payload: {
    name: string;
    type: import('../data/geoFlotte').FleetAlertType;
    severity: import('../data/geoFlotte').FleetAlertSeverity;
    thresholdLabel: string;
    thresholdValue?: number | null;
    channels: import('../data/geoFlotte').FleetAlertChannel[];
    recipients: string;
    messageTemplate: string;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/alert-rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async toggleAlertRule(
    ruleId: string,
    enabled: boolean
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(`/api/orbit-v1/fleet/alert-rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
    return parseJsonOrThrow(res);
  },

  async createZone(payload: {
    name: string;
    kind: import('../data/geoFlotte').FleetZoneKind;
    category: import('../data/geoFlotte').FleetZoneCategory;
    speedLimitKmh: number;
    centerLat: number;
    centerLng: number;
    radiusKm: number;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/zones', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async deleteZone(zoneId: string): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(`/api/orbit-v1/fleet/zones/${encodeURIComponent(zoneId)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async assignIButton(
    serial: string,
    driverId: string
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/ibuttons/assign', {
      method: 'POST',
      body: JSON.stringify({ serial, driverId }),
    });
    return parseJsonOrThrow(res);
  },

  async revokeIButton(
    serial: string,
    note: string
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/ibuttons/revoke', {
      method: 'POST',
      body: JSON.stringify({ serial, note }),
    });
    return parseJsonOrThrow(res);
  },

  async createReservation(payload: {
    vehicleId: string;
    requesterName: string;
    purpose: string;
    startDate: string;
    endDate: string;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async decideReservation(
    reservationId: string,
    status: 'approved' | 'rejected',
    note?: string
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(
      `/api/orbit-v1/fleet/reservations/${encodeURIComponent(reservationId)}`,
      { method: 'PATCH', body: JSON.stringify({ status, note }) }
    );
    return parseJsonOrThrow(res);
  },

  async createMission(payload: {
    vehicleId: string;
    driverName: string;
    destination: string;
    departureDate: string;
    returnDate: string;
    objective: string;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/missions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async createTicket(payload: {
    vehiclePlate: string;
    category: import('../data/geoFlotte').FleetSupportTicket['category'];
    summary: string;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateTicketStatus(
    ticketId: string,
    status: 'open' | 'in_progress' | 'resolved'
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(`/api/orbit-v1/fleet/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return parseJsonOrThrow(res);
  },

  async createInstallation(payload: {
    vehiclePlate: string;
    trackerSerial: string;
    simIccid: string;
    technicianName: string;
    iButtonReaderInstalled: boolean;
    notes: string;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/installations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async createAccount(payload: {
    name: string;
    email: string;
    role: import('../data/geoFlotte').FleetRole;
    entityId: string | null;
    temporaryUntil: string | null;
    hierarchyPath?: string;
  }): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch('/api/orbit-v1/fleet/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateAccount(
    accountId: string,
    payload: {
      status?: 'active' | 'suspended';
      role?: import('../data/geoFlotte').FleetRole;
      temporaryUntil?: string | null;
    }
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(`/api/orbit-v1/fleet/accounts/${encodeURIComponent(accountId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async deleteAccount(
    accountId: string
  ): Promise<{ fleet: import('../data/geoFlotte').FleetTenantState }> {
    const res = await secureFetch(`/api/orbit-v1/fleet/accounts/${encodeURIComponent(accountId)}`, {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async getDatabase(params?: {
    q?: string;
    snapshotId?: string;
    vehicleId?: string;
    entityId?: string;
    status?: string;
    trigger?: string;
    source?: string;
    limit?: number;
  }): Promise<import('../utils/fleetDatabase').FleetDatabaseQueryResponse> {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.snapshotId) search.set('snapshotId', params.snapshotId);
    if (params?.vehicleId) search.set('vehicleId', params.vehicleId);
    if (params?.entityId) search.set('entityId', params.entityId);
    if (params?.status && params.status !== 'all') search.set('status', params.status);
    if (params?.trigger && params.trigger !== 'all') search.set('trigger', params.trigger);
    if (params?.source && params.source !== 'all') search.set('source', params.source);
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    const res = await secureFetch(`/api/orbit-v1/fleet/database${qs ? `?${qs}` : ''}`);
    return parseJsonOrThrow(res);
  },

  async captureDatabaseSnapshot(): Promise<{
    ok: boolean;
    snapshotId: string;
    recordedAt: string;
    database: import('../utils/fleetDatabase').FleetDatabaseQueryResponse;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/database/capture', {
      method: 'POST',
    });
    return parseJsonOrThrow(res);
  },

  async updateDatabaseSettings(autoCaptureEnabled: boolean): Promise<{
    ok: boolean;
    database: import('../utils/fleetDatabase').FleetDatabaseQueryResponse;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/database/settings', {
      method: 'PATCH',
      body: JSON.stringify({ autoCaptureEnabled }),
    });
    return parseJsonOrThrow(res);
  },

  async clearDatabase(): Promise<{
    ok: boolean;
    database: import('../utils/fleetDatabase').FleetDatabaseQueryResponse;
  }> {
    const res = await secureFetch('/api/orbit-v1/fleet/database', {
      method: 'DELETE',
    });
    return parseJsonOrThrow(res);
  },

  async exportDatabaseCsv(params?: {
    q?: string;
    snapshotId?: string;
    vehicleId?: string;
    entityId?: string;
    status?: string;
    trigger?: string;
    source?: string;
  }): Promise<string> {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.snapshotId) search.set('snapshotId', params.snapshotId);
    if (params?.vehicleId) search.set('vehicleId', params.vehicleId);
    if (params?.entityId) search.set('entityId', params.entityId);
    if (params?.status && params.status !== 'all') search.set('status', params.status);
    if (params?.trigger && params.trigger !== 'all') search.set('trigger', params.trigger);
    if (params?.source && params.source !== 'all') search.set('source', params.source);
    const qs = search.toString();
    const res = await secureFetch(`/api/orbit-v1/fleet/database/export${qs ? `?${qs}` : ''}`);
    if (!res.ok) {
      throw new Error('Failed to export fleet database CSV.');
    }
    return res.text();
  },
};

