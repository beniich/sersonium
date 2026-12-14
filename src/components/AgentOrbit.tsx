import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  History,
  Sun,
  Moon,
  Filter,
  Check,
  LayoutGrid,
  Zap,
  Puzzle,
  BarChart3,
  Settings,
  Home,
  CheckCircle2,
  Clock,
  Folder,
  ChevronDown,
  ChevronRight,
  Search,
  RefreshCw,
  Menu,
  X,
  Bot,
  ChevronsUpDown,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  Sparkles,
  ClipboardList,
  SlidersHorizontal,
  Warehouse,
  QrCode,
  Calculator,
  Globe,
  User,
} from 'lucide-react';
import {
  SENSORIUM_RUBRIQUES,
  SENSORIUM_TOTAL_SERVICES,
} from '../data/sensoriumCatalog';
import type {
  Agent,
  AgentIconKey,
  ApprovalItem,
  Group,
  RunRecord,
  SensoriumRubrique,
  StatusFilter,
  TimeframeOption,
  WorkflowItem,
  WorkflowStatus,
  WorkspaceView,
} from '../types/agent';
import {
  computeOrchestratorStats,
  filterGroups,
  updateAgentInGroups,
} from '../utils/orchestrator';
import { buildStatusSummary, parseOrbitOrder, resolveLiveOrderTarget } from '../utils/commandParser';
import { OrbitDiagram } from './orbit/OrbitDiagram';
import { OrbitCommandBar, type CommandFeedbackState } from './orbit/OrbitCommandBar';
import { AgentSidePanel } from './orbit/AgentSidePanel';
import { AgentResultModal } from './orbit/AgentResultModal';
import { AgentStudioView } from './orbit/AgentStudioView';
import { AgentPreviewModal } from './orbit/AgentPreviewModal';
import { CreateAgentModal } from './orbit/CreateAgentModal';
import { CreateWorkflowModal } from './orbit/CreateWorkflowModal';
import { RunHistoryView } from './orbit/RunHistoryView';
import { FieldnoteOverview } from './orbit/FieldnoteOverview';
import { WorkflowsView } from './orbit/WorkflowsView';
import { ApprovalsView } from './orbit/ApprovalsView';
import { ServicesCatalogView } from './orbit/ServicesCatalogView';
import { RubriqueIcon } from './orbit/RubriqueIcon';
import { CommandPaletteModal } from './orbit/CommandPaletteModal';
import { TopNavBar, type TopBarModalType } from './orbit/TopNavBar';
import { TelemetryStripBar } from './orbit/TelemetryStripBar';
import { TopBarModals } from './orbit/TopBarModals';
import { MultiUsersView } from './orbit/MultiUsersView';
import { WorkspaceAccessGate } from './orbit/WorkspaceAccessGate';
import { CafmClaimsView } from './orbit/CafmClaimsView';
import { CafmSettingsView } from './orbit/CafmSettingsView';
import { InventoryManagerView } from './orbit/InventoryManagerView';
import { InventorySettingsView } from './orbit/InventorySettingsView';
import { ProfileView } from './orbit/ProfileView';
import { QuotaCalculatorView } from './orbit/QuotaCalculatorView';
import { ShowcaseVitrineView } from './orbit/ShowcaseVitrineView';
import { ServicePlacard } from './orbit/ServicePlacard';
import { ServiceDiagramModal } from './orbit/ServiceDiagramModal';
import {
  type CafmClaim,
  type CafmSettings,
  buildDefaultCafmSettings,
} from '../data/cafmClaims';
import {
  type InventoryItem,
  type InventoryMovement,
  type InventorySettings,
  buildDefaultInventorySettings,
} from '../data/inventoryStock';
import {
  type ServicePlacardPrefs,
  loadPlacardPrefs,
  resolvePlacardViewKey,
  resolveServicePlacardGuide,
  savePlacardPrefs,
  setPlacardExpandedForKey,
  setPlacardHiddenForKey,
} from '../data/servicePlacards';
import {
  type ServiceDiagramSpec,
  resolveServiceDiagramSpec,
} from '../data/serviceDiagrams';
import type { OrgMember, OrgPlan, Organization } from '../data/organizations';
import {
  type AuthSessionSnapshot,
  authApi,
  claimsApi,
  getAuthSnapshot,
  inventoryApi,
  orgsApi,
  secureFetch,
  servicesApi,
  subscribeAuth,
  syncSessionOrganization,
  workspaceApi,
} from '../services/orbitApiClient';
import { signOutGoogle } from '../services/googleAuth';
import { useTheme } from '../App';
import { authService } from '../services/auth.service';

export interface AgentOrbitProps {
  isDark?: boolean;
  onToggleTheme?: () => void;
  onNavigateToERP?: () => void;
  user?: any;
}

const FILTER_OPTIONS: { value: StatusFilter; label: string; dotClass: string }[] = [
  { value: 'all', label: 'All Agents', dotClass: 'bg-slate-400' },
  { value: 'highlighted', label: 'Priority', dotClass: 'bg-[#D96B43]' },
  { value: 'active', label: 'Active', dotClass: 'bg-sky-500' },
  { value: 'idle', label: 'Idle', dotClass: 'bg-slate-300 dark:bg-slate-600' },
  { value: 'running', label: 'Running', dotClass: 'bg-amber-500' },
  { value: 'success', label: 'Succeeded', dotClass: 'bg-emerald-500' },
  { value: 'error', label: 'Failed', dotClass: 'bg-red-500' },
];

const VIEW_LABELS: Record<WorkspaceView, { crumb: string; title: string }> = {
  overview: { crumb: 'OVERVIEW', title: 'Overview' },
  orbit: { crumb: 'AGENT ORBIT', title: 'Agent Orbit' },
  studio: { crumb: 'STUDIO DOCUMENTAIRE', title: 'Agent Studio' },
  services: { crumb: 'SERVICES · 128', title: 'Services & Categories' },
  claims: { crumb: 'CAFM · WORK CENTER', title: 'CAFM Claims' },
  'cafm-settings': { crumb: 'CAFM · SUPERADMIN', title: 'CAFM Settings' },
  inventory: { crumb: 'INVENTORY · LOGISTICS', title: 'Spare Parts & Stock Manager' },
  'inventory-settings': { crumb: 'STOCK · QR & SETTINGS', title: 'Stock & QR Settings' },
  workflows: { crumb: 'WORKFLOWS', title: 'Workflows' },
  approvals: { crumb: 'APPROVALS', title: 'Needs you' },
  history: { crumb: 'RUN HISTORY', title: 'Run history' },
  users: { crumb: 'MULTI-USERS', title: 'Multi-User Manager' },
  profile: { crumb: 'USER PROFILE', title: 'My Profile' },
  vitrine: { crumb: 'SHOWCASE', title: 'SENSORIUM CAFM PRO Showcase' },
  calculator: { crumb: 'QUOTA CALCULATOR', title: 'Token & API Quota Calculator' },
};

export default function AgentOrbit({
  isDark: isDarkProp,
  onToggleTheme,
  onNavigateToERP,
  user,
}: AgentOrbitProps) {
  const themeContext = useTheme();
  const syncedFirebaseUidRef = useRef<string | null>(null);

  const [localIsDark, setLocalIsDark] = useState<boolean>(() => {
    if (isDarkProp !== undefined) return isDarkProp;
    try {
      const saved = localStorage.getItem('theme') || localStorage.getItem('cafm_theme');
      return saved === 'dark';
    } catch {
      return true;
    }
  });

  const isDark = isDarkProp !== undefined
    ? isDarkProp
    : (themeContext?.isDark !== undefined ? themeContext.isDark : localIsDark);

  const handleToggleTheme = () => {
    if (onToggleTheme) onToggleTheme();
    else if (themeContext?.toggleTheme) themeContext.toggleTheme();
    else setLocalIsDark(d => !d);
  };

  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [timeframe, setTimeframe] = useState<TimeframeOption>('today');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fieldnote_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [isFinanceExpanded, setIsFinanceExpanded] = useState(true);
  const [isRubriquesExpanded, setIsRubriquesExpanded] = useState(true);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedSubfolder, setSelectedSubfolder] = useState<string | null>(null);
  const [selectedRubriqueId, setSelectedRubriqueId] = useState<string | null>(null);
  const [selectedPillar, setSelectedPillar] = useState<SensoriumRubrique['pillar'] | null>(null);

  const [groups, setGroups] = useState<Group[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [runHistory, setRunHistory] = useState<RunRecord[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [runLogs, setRunLogs] = useState<string[]>([]);
  const [lastResult, setLastResult] = useState<'success' | 'error' | null>(null);
  const [lastRun, setLastRun] = useState<RunRecord | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [runningWorkflowId, setRunningWorkflowId] = useState<string | null>(null);
  const [decidingApprovalId, setDecidingApprovalId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const [isCreateAgentOpen, setIsCreateAgentOpen] = useState(false);
  const [isCreateWorkflowOpen, setIsCreateWorkflowOpen] = useState(false);
  const [selectedRunForConclusion, setSelectedRunForConclusion] = useState<RunRecord | null>(null);
  const [selectedRunForPreview, setSelectedRunForPreview] = useState<RunRecord | null>(null);
  const [claims, setClaims] = useState<CafmClaim[]>([]);
  const [cafmSettings, setCafmSettings] = useState<CafmSettings>(() =>
    buildDefaultCafmSettings()
  );
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [inventorySettings, setInventorySettings] = useState<InventorySettings>(() =>
    buildDefaultInventorySettings()
  );
  const [initialScannedSku, setInitialScannedSku] = useState<string | null>(null);
  const [initialOpenScanner, setInitialOpenScanner] = useState(false);
  const [initialOpenPrintSheet, setInitialOpenPrintSheet] = useState(false);
  const [placardPrefs, setPlacardPrefs] = useState<ServicePlacardPrefs>(() =>
    loadPlacardPrefs()
  );
  const [activeDiagramSpec, setActiveDiagramSpec] = useState<ServiceDiagramSpec | null>(null);
  const [studioContext, setStudioContext] = useState<{
    agentId?: string | null;
    sessionId?: string | null;
    run?: RunRecord | null;
  }>({});

  const handleOpenInStudio = (params?: {
    agentId?: string | null;
    sessionId?: string | null;
    run?: RunRecord | null;
  }) => {
    setStudioContext({
      agentId: params?.agentId ?? params?.run?.agentId ?? selectedAgentId ?? null,
      sessionId: params?.sessionId ?? params?.run?.studioSessionId ?? null,
      run: params?.run ?? null,
    });
    setSelectedAgentId(null);
    handleNavigateView('studio');
  };
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [commandFeedback, setCommandFeedback] = useState<CommandFeedbackState | null>(null);
  const [isProcessingCommand, setIsProcessingCommand] = useState(false);
  const [commandDraft, setCommandDraft] = useState('');
  const [pinnedAgentId, setPinnedAgentId] = useState<string | null>(null);
  const liveTarget = useMemo(
    () => resolveLiveOrderTarget(commandDraft, groups, workflows, pinnedAgentId),
    [commandDraft, groups, workflows, pinnedAgentId]
  );

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>('');
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [topBarModal, setTopBarModal] = useState<TopBarModalType>(null);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionSnapshot>(() => getAuthSnapshot());
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean>(false);
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [operatorProfile, setOperatorProfile] = useState<{
    name: string;
    initials: string;
    role: string;
  }>({ name: 'Guest', initials: '?', role: 'Locked' });

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeAuth((snap) => {
      setAuthSession(snap);
      if (snap.user) {
        setOperatorProfile({
          name: snap.user.name,
          initials: snap.user.initials,
          role: snap.user.role,
        });
      } else {
        setOperatorProfile({ name: 'Guest', initials: '?', role: 'Locked' });
      }
      if (snap.organization) {
        const syncedOrg = snap.organization;
        setOrganizations((prev) => {
          const exists = prev.some((o) => o.id === syncedOrg.id);
          return exists
            ? prev.map((o) => (o.id === syncedOrg.id ? syncedOrg : o))
            : [syncedOrg, ...prev];
        });
        setActiveOrgId(syncedOrg.id);
      }
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      try {
        localStorage.setItem('theme', 'dark');
      } catch {
        // ignore storage restrictions
      }
    } else {
      root.classList.remove('dark');
      try {
        localStorage.setItem('theme', 'light');
      } catch {
        // ignore storage restrictions
      }
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem('fieldnote_sidebar_collapsed', String(isSidebarCollapsed));
    } catch {
      // ignore storage restrictions
    }
  }, [isSidebarCollapsed]);

  const activeOrg = useMemo(
    () => organizations.find((o) => o.id === activeOrgId) ?? organizations[0] ?? null,
    [organizations, activeOrgId]
  );

  const isWorkspaceUnlocked = useMemo(
    () =>
      Boolean(
        authSession.isAuthenticated &&
          authSession.user &&
          activeOrg &&
          (activeOrg.subscriptionStatus === 'active' ||
            activeOrg.subscriptionStatus === 'trialing')
      ),
    [authSession.isAuthenticated, authSession.user, activeOrg]
  );

  // Global Cmd+K / Ctrl+K shortcut for Command Palette (only when unlocked)
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!isWorkspaceUnlocked) return;
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [isWorkspaceUnlocked]);

  const applyOrgSnapshot = (org: Organization | null | undefined) => {
    if (!org) return;
    setOrganizations((prev) => {
      const exists = prev.some((o) => o.id === org.id);
      return exists ? prev.map((o) => (o.id === org.id ? org : o)) : [org, ...prev];
    });
    syncSessionOrganization(org);
  };

  const handleProtectedHttpFailure = (status: number, message: string): boolean => {
    if (status === 401) {
      setAuthPromptReason(
        message || 'Sign in or create an account to execute and modify the workspace.'
      );
      setTopBarModal('signup');
      setActionBanner({ tone: 'error', message });
      return true;
    }
    if (status === 402) {
      setAuthPromptReason(message);
      setTopBarModal('subscription');
      setActionBanner({ tone: 'error', message });
      return true;
    }
    return false;
  };

  const hydrateState = async (measureLatency = false) => {
    if (!isWorkspaceUnlocked) {
      return;
    }
    setIsRefreshing(true);
    const start = performance.now();
    try {
      const data = await workspaceApi.getState();
      if (measureLatency) {
        setLatencyMs(Math.max(1, Math.round(performance.now() - start)));
      }
      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      if (Array.isArray(data.workflows)) setWorkflows(data.workflows);
      if (Array.isArray(data.approvals)) setApprovals(data.approvals);
      if (Array.isArray(data.organizations) && data.organizations.length > 0) {
        setOrganizations(data.organizations);
        if (!data.organizations.some((o) => o.id === activeOrgId)) {
          setActiveOrgId(data.organization?.id ?? data.organizations[0].id);
        }
      } else if (data.organization) {
        applyOrgSnapshot(data.organization);
      }
      if (Array.isArray(data.members)) setMembers(data.members);
      setIsGoogleConnected(Boolean(data.googleConnected));
      setConnectedEmail(data.googleEmail ?? null);
    } catch (err) {
      const errObj = err as { status?: number; message?: string };
      if (errObj?.status === 401 || errObj?.status === 402) {
        setGroups([]);
        setWorkflows([]);
        setApprovals([]);
        setRunHistory([]);
        handleProtectedHttpFailure(errObj.status, errObj.message || 'Workspace access locked.');
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (
      user &&
      typeof user.getIdToken === 'function' &&
      !authSession.isAuthenticated &&
      syncedFirebaseUidRef.current !== user.uid
    ) {
      syncedFirebaseUidRef.current = user.uid;
      void user
        .getIdToken()
        .then((firebaseIdToken: string) => handleGmailTrial({ firebaseIdToken }))
        .catch(() => {
          // User can still sign in or start trial manually from WorkspaceAccessGate
        });
    }
  }, [user, authSession.isAuthenticated]);

  useEffect(() => {
    if (isWorkspaceUnlocked) {
      void hydrateState();
    } else {
      setGroups([]);
      setWorkflows([]);
      setApprovals([]);
      setRunHistory([]);
      setSelectedAgentId(null);
    }
  }, [isWorkspaceUnlocked, activeOrgId]);

  useEffect(() => {
    if (!actionBanner) return;
    const timer = window.setTimeout(() => setActionBanner(null), 5000);
    return () => window.clearTimeout(timer);
  }, [actionBanner]);

  const selectedContext = useMemo(() => {
    if (!selectedAgentId) return null;
    for (const group of groups) {
      const found = group.agents.find((a) => a.id === selectedAgentId);
      if (found) return { agent: found, group };
    }
    return null;
  }, [groups, selectedAgentId]);

  useEffect(() => {
    if (groups.length === 0) return;
    let cancelled = false;
    Promise.all([
      claimsApi.list().catch(() => null),
      inventoryApi.list().catch(() => null),
    ]).then(([claimsRes, invRes]) => {
      if (cancelled) return;
      if (claimsRes) {
        setClaims(claimsRes.claims);
        if (claimsRes.settings) setCafmSettings(claimsRes.settings);
      }
      if (invRes) {
        setInventoryItems(invRes.items);
        setInventoryMovements(invRes.movements);
        if (invRes.settings) setInventorySettings(invRes.settings);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [groups.length, activeOrg?.id]);

  const placardKey = useMemo(
    () => resolvePlacardViewKey(activeView, isWorkspaceUnlocked),
    [activeView, isWorkspaceUnlocked]
  );

  const placardGuide = useMemo(
    () =>
      resolveServicePlacardGuide({
        activeView,
        isWorkspaceUnlocked,
        orbitMode: 'constellation',
        selectedRubriqueId,
        selectedPillar,
      }),
    [activeView, isWorkspaceUnlocked, selectedRubriqueId, selectedPillar]
  );

  const placardDiagramSpec = useMemo(
    () =>
      resolveServiceDiagramSpec({
        activeView,
        isWorkspaceUnlocked,
        orbitMode: 'constellation',
        selectedRubriqueId,
        selectedPillar,
      }),
    [activeView, isWorkspaceUnlocked, selectedRubriqueId, selectedPillar]
  );

  const stats = useMemo(
    () => computeOrchestratorStats(groups, runHistory),
    [groups, runHistory]
  );

  const filterResult = useMemo(
    () => filterGroups(groups, '', statusFilter),
    [groups, statusFilter]
  );

  const statusCounts = useMemo<Record<StatusFilter, number>>(() => {
    const idleCount =
      stats.totalAgents -
      stats.activeCount -
      stats.runningCount -
      stats.successCount -
      stats.errorCount;
    return {
      all: stats.totalAgents,
      highlighted: stats.highlightedCount,
      active: stats.activeCount,
      idle: Math.max(0, idleCount),
      running: stats.runningCount,
      success: stats.successCount,
      error: stats.errorCount,
    };
  }, [stats]);

  const activeFilterOption = useMemo(
    () => FILTER_OPTIONS.find((opt) => opt.value === statusFilter) ?? FILTER_OPTIONS[0],
    [statusFilter]
  );

  const pendingApprovalsCount = useMemo(
    () => approvals.filter((a) => a.status === 'pending').length,
    [approvals]
  );

  const [hasDegradedServices, setHasDegradedServices] = useState<boolean>(() =>
    SENSORIUM_RUBRIQUES.some((r) =>
      r.services.some((s) => s.status === 'degraded')
    )
  );

  useEffect(() => {
    if (groups.length === 0) return;
    let cancelled = false;
    servicesApi
      .getStatus()
      .then((res) => {
        if (!cancelled) {
          setHasDegradedServices(res.stats.degradedCount > 0);
        }
      })
      .catch(() => {
        // Keep fallback status when telemetry endpoint is unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [groups.length]);

  const folderCounts = useMemo(() => {
    const finance = workflows.filter((w) => w.folder === 'Finance');
    return {
      financeTotal: finance.length,
      monthEnd: finance.filter((w) => w.subfolder === 'Month-end close').length,
      invoiceRecon: finance.filter((w) => w.subfolder === 'Invoice recon').length,
      vendors: finance.filter((w) => w.subfolder === 'Vendors').length,
      peopleOps: workflows.filter((w) => w.folder === 'People ops').length,
      itAccess: workflows.filter((w) => w.folder === 'IT & access').length,
    };
  }, [workflows]);

  useEffect(() => {
    if (!isFilterOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        filterContainerRef.current &&
        !filterContainerRef.current.contains(event.target as Node)
      ) {
        setIsFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFilterOpen]);

  const handleSelectAgent = (agent: Agent) => {
    setSelectedAgentId(agent.id);
    setIsRunning(false);
    setProgress(0);
    setRunLogs([]);
    setLastResult(null);
    setLastRun(null);
    setRunError(null);
  };

  const handleClosePanel = () => {
    setSelectedAgentId(null);
    setIsRunning(false);
    setProgress(0);
    setRunLogs([]);
    setLastResult(null);
    setLastRun(null);
    setRunError(null);
  };

  const handleRegisterUser = async (params: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    invitationToken?: string;
    requireSubscription?: boolean;
  }) => {
    const res = await authApi.register({
      ...params,
      requireSubscription: params.requireSubscription ?? true,
    });
    setMembers([res.user]);
    setIsGoogleConnected(false);
    setConnectedEmail(null);
    setAuthPromptReason(null);
    const unlocked =
      res.organization.subscriptionStatus === 'active' ||
      res.organization.subscriptionStatus === 'trialing';
    setActionBanner({
      tone: 'success',
      message: unlocked
        ? `Account created for ${res.user.name} · Organization "${res.organization.name}" unlocked.`
        : `Account created for ${res.user.name}. Activate a plan or Discovery Pass to unlock workspace data.`,
    });
    if (!unlocked && topBarModal === 'signup') {
      setTopBarModal('subscription');
    }
  };

  const handleLoginUser = async (params: { email: string; password: string }) => {
    const res = await authApi.login(params);
    setMembers([res.user]);
    setIsGoogleConnected(res.googleConnected);
    setConnectedEmail(res.googleEmail);
    setAuthPromptReason(null);
    const unlocked =
      res.organization.subscriptionStatus === 'active' ||
      res.organization.subscriptionStatus === 'trialing';
    setActionBanner({
      tone: 'success',
      message: unlocked
        ? `Welcome ${res.user.name} (${res.organization.name}).`
        : `Welcome ${res.user.name}. Activate a plan or Discovery Pass to unlock workspace data.`,
    });
    if (!unlocked && topBarModal === 'signup') {
      setTopBarModal('subscription');
    }
  };

  const handleGmailTrial = async (params: {
    googleAccessToken?: string;
    firebaseIdToken: string;
  }) => {
    const res = await authApi.gmailTrial(params);
    setMembers([res.user]);
    setIsGoogleConnected(res.googleConnected);
    setConnectedEmail(res.googleEmail);
    setAuthPromptReason(null);
    const unlocked =
      res.organization.subscriptionStatus === 'active' ||
      res.organization.subscriptionStatus === 'trialing';
    setActionBanner({
      tone: 'success',
      message: res.trialActivatedNow
        ? `Essai 24h activé avec Gmail (${res.googleEmail}) · Espace de travail déverrouillé.`
        : unlocked
          ? `Connecté avec ${res.googleEmail} (${res.organization.name}).`
          : `Connecté avec ${res.googleEmail}. L'essai 24h a déjà été utilisé ; choisissez un forfait pour déverrouiller.`,
    });
    if (res.trialAlreadyUsed && !unlocked) {
      setTopBarModal('subscription');
    }
  };

  const handleLogoutUser = async () => {
    syncedFirebaseUidRef.current = user?.uid ?? '__logged_out__';
    await Promise.all([authApi.logout(), signOutGoogle()]);
    authService.logout();
    setOrganizations([]);
    setActiveOrgId('');
    setMembers([]);
    setGroups([]);
    setWorkflows([]);
    setApprovals([]);
    setRunHistory([]);
    setSelectedAgentId(null);
    setIsGoogleConnected(false);
    setConnectedEmail(null);
    setLatencyMs(null);
    setOperatorProfile({ name: 'Guest', initials: '?', role: 'Locked' });
    setActionBanner({
      tone: 'success',
      message: 'Signed out cleanly. Workspace locked.',
    });
  };

  const executeAgentById = async (agent: Agent, prompt: string) => {
    if (isRunning) return false;

    setSelectedAgentId(agent.id);
    setIsRunning(true);
    setProgress(15);
    setLastResult(null);
    setLastRun(null);
    setRunError(null);
    const ts = new Date().toLocaleTimeString();
    setRunLogs([`[${ts}] Calling POST /api/orbit-v1/agents/${agent.id}/run...`]);

    setGroups((prev) =>
      updateAgentInGroups(prev, agent.id, (a) => ({ ...a, status: 'running' }))
    );

    const progressTimer = window.setInterval(() => {
      setProgress((prev) => (prev >= 90 ? prev : Math.min(90, prev + 8)));
    }, 220);

    try {
      const response = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agent.id)}/run`, {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });

      const data = (await response.json()) as {
        error?: string;
        run?: RunRecord;
        groups?: Group[];
        runHistory?: RunRecord[];
        organization?: Organization | null;
      };

      window.clearInterval(progressTimer);
      setProgress(100);

      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      applyOrgSnapshot(data.organization);
      if (data.run) {
        setLastRun(data.run);
        setRunLogs(data.run.logs);
      }

      if (response.ok && data.run?.status === 'success') {
        setLastResult('success');
        if (data.run) {
          setSelectedRunForPreview(data.run);
        }
        return true;
      } else {
        const message = data.error || `Request failed with status ${response.status}`;
        handleProtectedHttpFailure(response.status, message);
        setRunError(message);
        setLastResult('error');
        if (!data.run) {
          setRunLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Error: ${message}`]);
          setGroups((prev) =>
            updateAgentInGroups(prev, agent.id, (a) => ({ ...a, status: 'idle' }))
          );
        }
        return false;
      }
    } catch (err) {
      window.clearInterval(progressTimer);
      setProgress(100);
      const message =
        err instanceof Error ? err.message : 'Network error connecting to backend service.';
      setRunError(message);
      setLastResult('error');
      setRunLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Error: ${message}`]);
      setGroups((prev) =>
        updateAgentInGroups(prev, agent.id, (a) => ({ ...a, status: 'error' }))
      );
      return false;
    } finally {
      setIsRunning(false);
    }
  };

  const handleRunAgent = async (prompt: string) => {
    if (!selectedContext || isRunning) return;
    await executeAgentById(selectedContext.agent, prompt);
  };

  const resetAgentById = async (agentId: string): Promise<boolean> => {
    if (selectedAgentId === agentId) {
      setProgress(0);
      setRunLogs([]);
      setLastResult(null);
      setLastRun(null);
      setRunError(null);
    }

    try {
      const res = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agentId)}/reset`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as { groups?: Group[] };
        if (Array.isArray(data.groups)) {
          setGroups(data.groups);
          return true;
        }
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        handleProtectedHttpFailure(res.status, errData.error || 'Authentication required.');
        return false;
      }
    } catch {
      // Fallback local reset
    }

    setGroups((prev) =>
      updateAgentInGroups(prev, agentId, (a) => ({
        ...a,
        status: 'idle',
      }))
    );
    return true;
  };

  const handleResetAgent = async () => {
    if (!selectedContext || isRunning) return;
    await resetAgentById(selectedContext.agent.id);
  };

  const handleResetAllAgents = async (): Promise<boolean> => {
    try {
      const res = await secureFetch('/api/orbit-v1/agents/reset-all', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { groups?: Group[] };
        if (Array.isArray(data.groups)) {
          setGroups(data.groups);
          return true;
        }
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        handleProtectedHttpFailure(res.status, errData.error || 'Authentication required.');
        return false;
      }
    } catch {
      // Fallback local reset when offline
    }
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        agents: g.agents.map((a) => ({ ...a, status: 'idle' })),
      }))
    );
    return true;
  };

  const handleUpdateAgent = async (
    agentId: string,
    updates: { name: string; description: string; highlighted: boolean }
  ) => {
    const res = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      const data = (await res.json()) as { groups?: Group[] };
      if (Array.isArray(data.groups)) setGroups(data.groups);
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Update failed.');
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    const res = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agentId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = (await res.json()) as { groups?: Group[] };
      if (Array.isArray(data.groups)) setGroups(data.groups);
      handleClosePanel();
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Deletion failed.');
    }
  };

  const handleCreateAgent = async (params: {
    groupId: string;
    name: string;
    description: string;
    icon: AgentIconKey;
    highlighted: boolean;
    platform: string;
  }) => {
    const res = await secureFetch('/api/orbit-v1/agents', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = (await res.json()) as { agent?: Agent; groups?: Group[] };
      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (data.agent) {
        setSelectedAgentId(data.agent.id);
      }
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Agent creation rejected.');
    }
  };

  const handleCreateWorkflow = async (params: {
    name: string;
    integrations: string;
    folder: WorkflowItem['folder'];
    subfolder?: string;
    status: WorkflowStatus;
    linkedAgentId: string;
    description: string;
  }) => {
    const res = await secureFetch('/api/orbit-v1/workflows', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = (await res.json()) as { workflows?: WorkflowItem[]; workflow?: WorkflowItem };
      if (Array.isArray(data.workflows)) setWorkflows(data.workflows);
      if (data.workflow) {
        setActionBanner({
          tone: 'success',
          message: `Workflow "${data.workflow.name}" created in ${data.workflow.folder}.`,
        });
      }
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Workflow creation rejected.');
    }
  };

  const handleToggleWorkflowStatus = async (workflowId: string, nextStatus: WorkflowStatus) => {
    const res = await secureFetch(`/api/orbit-v1/workflows/${encodeURIComponent(workflowId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const data = (await res.json()) as { workflows?: WorkflowItem[] };
      if (Array.isArray(data.workflows)) setWorkflows(data.workflows);
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Update rejected.');
    }
  };

  const handleRunWorkflow = async (workflow: WorkflowItem) => {
    if (runningWorkflowId) return;
    setRunningWorkflowId(workflow.id);
    try {
      const res = await secureFetch(`/api/orbit-v1/workflows/${encodeURIComponent(workflow.id)}/run`, {
        method: 'POST',
      });
      const data = (await res.json()) as {
        error?: string;
        run?: RunRecord;
        workflows?: WorkflowItem[];
        groups?: Group[];
        runHistory?: RunRecord[];
        organization?: Organization | null;
      };
      if (Array.isArray(data.workflows)) setWorkflows(data.workflows);
      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      applyOrgSnapshot(data.organization);

      if (res.ok && data.run?.status === 'success') {
        if (data.run) {
          setSelectedRunForPreview(data.run);
        }
        setActionBanner({
          tone: 'success',
          message: `${workflow.name}: ${data.run.summary}`,
        });
      } else {
        const errMsg = data.error || `Workflow "${workflow.name}" failed.`;
        if (!handleProtectedHttpFailure(res.status, errMsg)) {
          setActionBanner({ tone: 'error', message: errMsg });
        }
      }
    } catch (err) {
      setActionBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to run workflow.',
      });
    } finally {
      setRunningWorkflowId(null);
    }
  };

  const handleDecideApproval = async (
    approvalId: string,
    decision: 'approved' | 'declined'
  ) => {
    setDecidingApprovalId(approvalId);
    try {
      const res = await secureFetch(`/api/orbit-v1/approvals/${encodeURIComponent(approvalId)}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        const data = (await res.json()) as { approvals?: ApprovalItem[] };
        if (Array.isArray(data.approvals)) setApprovals(data.approvals);
        setActionBanner({
          tone: 'success',
          message: `${approvalId} marked as ${decision}.`,
        });
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        handleProtectedHttpFailure(res.status, errData.error || 'Decision rejected.');
      }
    } finally {
      setDecidingApprovalId(null);
    }
  };

  const handleBatchDecideApprovals = async (decision: 'approved' | 'declined') => {
    const res = await secureFetch('/api/orbit-v1/approvals/batch', {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    if (res.ok) {
      const data = (await res.json()) as { approvals?: ApprovalItem[] };
      if (Array.isArray(data.approvals)) setApprovals(data.approvals);
      setActionBanner({
        tone: 'success',
        message: `All pending approvals marked as ${decision}.`,
      });
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Action rejected.');
    }
  };

  const handleClearHistory = async () => {
    const res = await secureFetch('/api/orbit-v1/runs', { method: 'DELETE' });
    if (res.ok) {
      setRunHistory([]);
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      handleProtectedHttpFailure(res.status, errData.error || 'Action rejected.');
    }
  };

  const handleNavigateView = (view: WorkspaceView) => {
    setActiveView(view);
    setIsMobileSidebarOpen(false);
    if (view !== 'workflows') {
      setSelectedFolder(null);
      setSelectedSubfolder(null);
    }
    if (view !== 'services') {
      setSelectedRubriqueId(null);
      setSelectedPillar(null);
    }
  };

  const handleSelectRubrique = (rubriqueId: string | null) => {
    setSelectedRubriqueId(rubriqueId);
    setSelectedPillar(null);
    setActiveView('services');
    setIsMobileSidebarOpen(false);
  };

  const handleSelectFolder = (folder: string, subfolder?: string) => {
    setSelectedFolder(folder);
    setSelectedSubfolder(subfolder ?? null);
    setActiveView('workflows');
    setIsMobileSidebarOpen(false);
  };

  const handleInspectAgentById = (agentId: string) => {
    for (const g of groups) {
      const found = g.agents.find((a) => a.id === agentId);
      if (found) {
        setActiveView('orbit');
        handleSelectAgent(found);
        return;
      }
    }
  };

  const handleOpenFreePreview = () => {
    if (!isWorkspaceUnlocked || !activeOrg) {
      setAuthPromptReason('Sign in and activate a subscription to open workspace previews.');
      setTopBarModal(authSession.user ? 'subscription' : 'signup');
      return;
    }
    if (lastRun) {
      setSelectedRunForPreview(lastRun);
      return;
    }
    if (runHistory.length > 0) {
      setSelectedRunForPreview(runHistory[0]);
      return;
    }
    const primaryGroup = groups[0];
    const primaryAgent = primaryGroup?.agents[0];
    const snapshotRun: RunRecord = {
      id: `preview-snapshot-${activeOrg.id}`,
      agentId: primaryAgent?.id ?? 'r2',
      agentName: primaryAgent?.name ?? 'Audience Listener',
      groupId: primaryGroup?.id ?? 'research',
      groupTitle: primaryGroup?.title ?? 'Research',
      status: 'success',
      durationMs: latencyMs ?? 240,
      timestamp: new Date().toISOString(),
      model: 'gemini-3.5-flash-lite',
      prompt: `Live global analysis for ${activeOrg.name} (${stats.totalAgents} agents, ${workflows.length} workflows).`,
      summary: `SENSORIUM operational summary for "${activeOrg.name}" (${activeOrg.plan}): ${stats.activeCount} active agents out of ${stats.totalAgents}, ${workflows.filter((w) => w.status === 'active').length} workflows in production, and Zero-Trust ZT 100% compliance.`,
      deliverables: [
        `Coverage of ${stats.totalAgents} agents across ${groups.length} domains`,
        `${SENSORIUM_TOTAL_SERVICES} monitored API services (${hasDegradedServices ? 'minor SLA alert' : 'Nominal SLA'})`,
        `${members.length} users configured in workspace ${activeOrg.name}`,
      ],
      nextActions: [
        'Select any agent in Agent Orbit to trigger a targeted analysis',
        'Download this report in TXT, Markdown, or JSON format below',
      ],
      logs: [
        `[${new Date().toLocaleTimeString()}] Preview snapshot generated for ${activeOrg.name}`,
        `[${new Date().toLocaleTimeString()}] ${stats.totalAgents} AI Agents indexed`,
        `[${new Date().toLocaleTimeString()}] Zero-Trust security posture: ZT 100%`,
      ],
    };
    setSelectedRunForPreview(snapshotRun);
  };

  const handleSubmitOrbitOrder = async (rawOrder: string) => {
    const trimmed = rawOrder.trim();
    if (!trimmed || isProcessingCommand) return;

    setIsProcessingCommand(true);
    setCommandHistory((prev) => [trimmed, ...prev.filter((item) => item !== trimmed)].slice(0, 20));

    try {
      const parsed = parseOrbitOrder(trimmed, groups, workflows);
      switch (parsed.type) {
        case 'empty':
          return;
        case 'help':
          setCommandFeedback({
            tone: 'info',
            message:
              'Orders: "run Trend Scout", "run Audience Listener: <brief>", "run group Research", "run workflow Viral Content", "status", "preview", "reset all"',
          });
          return;
        case 'status':
          setCommandFeedback({
            tone: 'info',
            message: buildStatusSummary(groups),
          });
          return;
        case 'open_preview':
          handleOpenFreePreview();
          setCommandFeedback({
            tone: 'success',
            message: 'Opened Results Preview window.',
          });
          return;
        case 'navigate':
          handleNavigateView(parsed.view);
          setCommandFeedback({
            tone: 'success',
            message: `Switched view to ${parsed.label}.`,
          });
          return;
        case 'reset_all': {
          const ok = await handleResetAllAgents();
          setCommandFeedback(
            ok
              ? { tone: 'success', message: 'All 36 AI agents reset to idle.' }
              : { tone: 'error', message: 'Sign in required to reset workspace agents.' }
          );
          return;
        }
        case 'reset_agent': {
          const ok = await resetAgentById(parsed.agent.id);
          setCommandFeedback(
            ok
              ? { tone: 'success', message: `${parsed.agent.name} reset to idle.` }
              : { tone: 'error', message: 'Sign in required to reset this agent.' }
          );
          return;
        }
        case 'run_workflow':
          setCommandFeedback({
            tone: 'info',
            message: `Dispatching workflow "${parsed.workflow.name}"...`,
          });
          await handleRunWorkflow(parsed.workflow);
          return;
        case 'run_group': {
          setCommandFeedback({
            tone: 'info',
            message: `Launching ${parsed.group.title} priority agent (${parsed.priorityAgent.name})...`,
          });
          const ok = await executeAgentById(parsed.priorityAgent, parsed.prompt);
          setCommandFeedback(
            ok
              ? {
                  tone: 'success',
                  message: `${parsed.group.title} (${parsed.priorityAgent.name}) completed order.`,
                }
              : {
                  tone: 'error',
                  message: `Could not complete order on ${parsed.priorityAgent.name}. Check auth or logs.`,
                }
          );
          return;
        }
        case 'run_agent': {
          const routeNote =
            parsed.matchedVia === 'keyword'
              ? ` (routed via topic)`
              : parsed.matchedVia === 'fallback'
                ? ` (orchestrator default)`
                : '';
          setCommandFeedback({
            tone: 'info',
            message: `Injecting order to ${parsed.agent.name}${routeNote}...`,
          });
          const ok = await executeAgentById(parsed.agent, parsed.prompt);
          setCommandFeedback(
            ok
              ? { tone: 'success', message: `${parsed.agent.name} executed order successfully.` }
              : {
                  tone: 'error',
                  message: `Execution halted on ${parsed.agent.name} — sign in or inspect side panel.`,
                }
          );
          return;
        }
        case 'unknown':
          setCommandFeedback({
            tone: 'error',
            message: `Unrecognized order "${parsed.raw}". Type "help" to see supported commands.`,
          });
          return;
      }
    } finally {
      setIsProcessingCommand(false);
    }
  };

  const currentHeader = VIEW_LABELS[activeView];

  const renderSidebarContent = (showCollapseButton = true) => (
    <div className="flex flex-col justify-between h-full">
      <div className="flex flex-col gap-3.5 overflow-y-auto pr-0.5">
        {/* Workspace Header Pill */}
        <div className="flex items-center justify-between p-1.5 bg-white dark:bg-[#282a2d] rounded-2xl shadow-xs border border-black/[0.04] dark:border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#1A1C20] dark:bg-white flex items-center justify-center text-white dark:text-[#111317] text-xs font-semibold shrink-0">
              F
            </div>
            <div className="leading-tight min-w-0">
              <div className="text-[13px] font-semibold text-[#181A1F] dark:text-[#e2e2e6]">
                Fieldnote
              </div>
              <div className="text-[10px] text-[#8E929C] truncate max-w-[96px]">
                {activeOrg?.name ?? 'Locked'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigateView('orbit')}
              aria-label="Switch to 36 AI Agents Orbit"
              title="Switch to 36 AI Agents Orbit"
              className="p-1 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-[#8E929C] hover:text-slate-900 dark:hover:text-white transition"
            >
              <ChevronsUpDown className="w-4 h-4" />
            </button>
            {showCollapseButton && (
              <button
                type="button"
                onClick={() => setIsSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="p-1 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-[#8E929C] hover:text-slate-900 dark:hover:text-white transition"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick Search / Command Palette Trigger */}
        <button
          type="button"
          onClick={() => {
            setIsCommandOpen(true);
            setIsMobileSidebarOpen(false);
          }}
          className="w-full relative flex items-center bg-[#E8EAEF]/70 dark:bg-[#282a2d] hover:bg-white dark:hover:bg-[#333538] text-xs rounded-xl pl-3 pr-2.5 py-2 border border-transparent dark:border-white/[0.06] text-[#8E929C] transition text-left"
        >
          <Search className="w-3.5 h-3.5 mr-2 shrink-0" />
          <span className="flex-1">Search...</span>
          <span className="text-[10px] font-mono">⌘K</span>
        </button>

        {/* WORKSPACE Nav */}
        <div>
          <div className="text-[10px] font-semibold tracking-wider text-[#8E929C]/80 uppercase px-2 mb-1.5">
            Workspace
          </div>
          <nav className="space-y-0.5" aria-label="Workspace navigation">
            <button
              type="button"
              onClick={() => handleNavigateView('overview')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'overview'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Home className="w-4 h-4" />
                <span>Overview</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('orbit')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'orbit'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Bot className="w-4 h-4" />
                <span>Agent Orbit</span>
              </span>
              <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                {stats.totalAgents}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('services')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'services'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Layers className="w-4 h-4" />
                <span>Services</span>
              </span>
              <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                {SENSORIUM_TOTAL_SERVICES}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('workflows')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'workflows'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Zap className="w-4 h-4" />
                <span>Workflows</span>
              </span>
              <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                {workflows.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('approvals')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'approvals'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Approvals</span>
              </span>
              <span className="w-4 h-4 rounded-full bg-[#E5FA52] text-[#111317] font-semibold text-[10px] flex items-center justify-center tabular-nums">
                {pendingApprovalsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('claims')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'claims'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ClipboardList className="w-4 h-4" />
                <span>CAFM Claims</span>
              </span>
              <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                {claims.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('cafm-settings')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'cafm-settings'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4" />
                <span>CAFM Settings</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('inventory')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'inventory'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Warehouse className="w-4 h-4" />
                <span>Stock &amp; QR</span>
              </span>
              <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                {inventoryItems.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('inventory-settings')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'inventory-settings'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <QrCode className="w-4 h-4" />
                <span>Stock &amp; QR Settings</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('vitrine')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'vitrine'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Globe className="w-4 h-4" />
                <span>Showcase Vitrine</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('calculator')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'calculator'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Calculator className="w-4 h-4" />
                <span>Quota Calc</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('profile')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'profile'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <User className="w-4 h-4" />
                <span>My Profile</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('history')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'history'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Clock className="w-4 h-4" />
                <span>Run history</span>
              </span>
              {runHistory.length > 0 && (
                <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                  {runHistory.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('users')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'users'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-4 h-4" />
                <span>Multi-users</span>
              </span>
              <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                {members.length}
              </span>
            </button>
          </nav>
        </div>

        {/* LIVE Section */}
        <div>
          <div className="text-[10px] font-semibold tracking-wider text-[#8E929C]/80 uppercase px-2 mb-1.5 flex items-center gap-1.5">
            <span>Live</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-[#4edea3] animate-pulse" />
          </div>
          <div className="space-y-1 px-2 text-xs tabular-nums">
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-[#8E929C] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-[#4edea3]" />
                Running
              </span>
              <span className="font-medium text-[11px] text-slate-800 dark:text-[#e2e2e6]">
                {stats.activeCount + stats.runningCount}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-[#8E929C] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Queued
              </span>
              <span className="font-medium text-[11px] text-slate-800 dark:text-[#e2e2e6]">
                {pendingApprovalsCount + workflows.filter((w) => w.status === 'paused').length}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-[#8E929C] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                Failed today
              </span>
              <span className="font-medium text-[11px] text-slate-800 dark:text-[#e2e2e6]">
                {stats.errorCount}
              </span>
            </div>
          </div>
        </div>

        {/* FOLDERS Section */}
        <div>
          <div className="text-[10px] font-semibold tracking-wider text-[#8E929C]/80 uppercase px-2 mb-1.5">
            Folders
          </div>
          <div className="space-y-1">
            <div className="bg-black/[0.02] dark:bg-white/[0.03] rounded-xl p-1.5 border border-transparent dark:border-white/[0.04]">
              <button
                type="button"
                onClick={() => setIsFinanceExpanded((v) => !v)}
                className="w-full flex items-center justify-between px-2 py-1 text-xs font-medium text-slate-800 dark:text-[#e2e2e6]"
              >
                <span className="flex items-center gap-2">
                  {isFinanceExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#8E929C]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#8E929C]" />
                  )}
                  <Folder className="w-3.5 h-3.5 text-[#8E929C]" />
                  <span>Finance</span>
                </span>
                <span className="text-[10px] text-[#8E929C] tabular-nums">
                  {folderCounts.financeTotal}
                </span>
              </button>

              {isFinanceExpanded && (
                <div className="ml-5 mt-1 space-y-1 border-l border-slate-200 dark:border-[#444749]/60 pl-2">
                  <button
                    type="button"
                    onClick={() => handleSelectFolder('Finance', 'Month-end close')}
                    className={`w-full text-[11px] py-1 px-2 rounded-lg flex items-center justify-between transition ${
                      selectedSubfolder === 'Month-end close'
                        ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white font-medium shadow-xs'
                        : 'text-[#8E929C] hover:text-black dark:hover:text-[#e2e2e6]'
                    }`}
                  >
                    <span>Month-end close</span>
                    <span className="text-[10px] tabular-nums">{folderCounts.monthEnd}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectFolder('Finance', 'Invoice recon')}
                    className={`w-full text-[11px] py-1 px-2 rounded-lg flex items-center justify-between transition ${
                      selectedSubfolder === 'Invoice recon' ||
                      (!selectedFolder && !selectedSubfolder && activeView === 'overview')
                        ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white font-medium shadow-xs border border-transparent dark:border-white/[0.06]'
                        : 'text-[#8E929C] hover:text-black dark:hover:text-[#e2e2e6]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="w-1 h-1 rounded-full bg-black dark:bg-white" />
                      Invoice recon
                    </span>
                    <span className="text-[10px] bg-slate-100 dark:bg-[#333538] text-slate-600 dark:text-[#c4c7c9] px-1 rounded tabular-nums">
                      {folderCounts.invoiceRecon}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectFolder('Finance', 'Vendors')}
                    className={`w-full text-[11px] py-1 px-2 rounded-lg flex items-center justify-between transition ${
                      selectedSubfolder === 'Vendors'
                        ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white font-medium shadow-xs'
                        : 'text-[#8E929C] hover:text-black dark:hover:text-[#e2e2e6]'
                    }`}
                  >
                    <span>Vendors</span>
                    <span className="text-[10px] tabular-nums">{folderCounts.vendors}</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSelectFolder('People ops')}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs transition ${
                selectedFolder === 'People ops'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white font-medium shadow-xs'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6]'
              }`}
            >
              <span className="flex items-center gap-2">
                <ChevronRight className="w-3.5 h-3.5 text-[#8E929C]" />
                <Folder className="w-3.5 h-3.5 text-[#8E929C]" />
                <span>People ops</span>
              </span>
              <span className="text-[10px] tabular-nums">{folderCounts.peopleOps}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectFolder('IT & access')}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs transition ${
                selectedFolder === 'IT & access'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white font-medium shadow-xs'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6]'
              }`}
            >
              <span className="flex items-center gap-2">
                <ChevronRight className="w-3.5 h-3.5 text-[#8E929C]" />
                <Folder className="w-3.5 h-3.5 text-[#8E929C]" />
                <span>IT &amp; access</span>
              </span>
              <span className="text-[10px] tabular-nums">{folderCounts.itAccess}</span>
            </button>
          </div>
        </div>

        {/* SENSORIUM CATEGORIES (128 services) */}
        <div>
          <button
            type="button"
            onClick={() => setIsRubriquesExpanded((v) => !v)}
            aria-expanded={isRubriquesExpanded}
            className="w-full flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#8E929C]/80 uppercase px-2 mb-1.5 hover:text-[#111317] dark:hover:text-[#e2e2e6] transition-colors"
          >
            <span>Services · {SENSORIUM_TOTAL_SERVICES}</span>
            {isRubriquesExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          {isRubriquesExpanded && (
            <div className="space-y-0.5" role="list" aria-label="SENSORIUM Categories">
              {SENSORIUM_RUBRIQUES.map((rubrique) => {
                const isSelected =
                  activeView === 'services' && selectedRubriqueId === rubrique.id;
                return (
                  <button
                    key={rubrique.id}
                    type="button"
                    onClick={() => handleSelectRubrique(rubrique.id)}
                    title={rubrique.title}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] transition text-left ${
                      isSelected
                        ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white font-semibold shadow-xs border border-black/[0.04] dark:border-white/[0.08]'
                        : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <RubriqueIcon
                        icon={rubrique.icon}
                        className="w-3.5 h-3.5 shrink-0 opacity-85"
                      />
                      <span className="truncate font-medium tracking-tight">
                        {rubrique.title}
                      </span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-black/[0.04] dark:bg-white/[0.06] text-[10px] tabular-nums shrink-0">
                      {rubrique.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sidebar User Footer */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#DCE2EA] dark:bg-[#282a2d] border border-transparent dark:border-white/10 flex items-center justify-center text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6]">
            {operatorProfile.initials}
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-[#e2e2e6] leading-tight">
              {operatorProfile.name}
            </div>
            <div className="text-[10px] text-[#8E929C]">{operatorProfile.role}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleToggleTheme()}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-1.5 rounded-lg text-[#8E929C] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  const renderCollapsedSidebarContent = () => (
    <div className="flex flex-col items-center justify-between h-full gap-2">
      {/* Expand Toggle & Quick Search */}
      <div className="flex flex-col items-center gap-1.5 w-full shrink-0">
        <button
          type="button"
          onClick={() => setIsSidebarCollapsed(false)}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="w-10 h-9 rounded-xl bg-white dark:bg-[#282a2d] border border-black/[0.04] dark:border-white/[0.06] shadow-xs flex items-center justify-center text-[#181A1F] dark:text-[#e2e2e6] hover:bg-slate-50 dark:hover:bg-[#333538] transition"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setIsCommandOpen(true);
            setIsMobileSidebarOpen(false);
          }}
          aria-label="Search (⌘K)"
          title="Search (⌘K)"
          className="w-10 h-8 rounded-xl bg-[#E8EAEF]/70 dark:bg-[#282a2d] hover:bg-white dark:hover:bg-[#333538] text-[#8E929C] flex items-center justify-center border border-transparent dark:border-white/[0.06] transition"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scrollable Workspace & Service Icons Rail */}
      <div className="flex-1 min-h-0 w-full overflow-y-auto flex flex-col items-center gap-1 py-0.5">
        <nav
          className="flex flex-col items-center gap-1 w-full shrink-0"
          aria-label="Workspace navigation"
        >
          {[
            { id: 'overview' as WorkspaceView, label: 'Overview', icon: Home },
            {
              id: 'orbit' as WorkspaceView,
              label: `Agent Orbit (${stats.totalAgents})`,
              icon: Bot,
            },
            {
              id: 'services' as WorkspaceView,
              label: `Services (${SENSORIUM_TOTAL_SERVICES})`,
              icon: Layers,
            },
            {
              id: 'workflows' as WorkspaceView,
              label: `Workflows (${workflows.length})`,
              icon: Zap,
            },
            {
              id: 'approvals' as WorkspaceView,
              label: `Approvals (${pendingApprovalsCount})`,
              icon: CheckCircle2,
              badge: pendingApprovalsCount,
            },
            {
              id: 'history' as WorkspaceView,
              label: `Run history (${runHistory.length})`,
              icon: Clock,
            },
            {
              id: 'users' as WorkspaceView,
              label: `Multi-users (${members.length})`,
              icon: Users,
            },
            {
              id: 'claims' as WorkspaceView,
              label: `CAFM Claims (${claims.length})`,
              icon: ClipboardList,
            },
            {
              id: 'cafm-settings' as WorkspaceView,
              label: 'CAFM Settings (Superadmin)',
              icon: SlidersHorizontal,
            },
            {
              id: 'inventory' as WorkspaceView,
              label: `Stock & Inventory (${inventoryItems.length})`,
              icon: Warehouse,
            },
            {
              id: 'inventory-settings' as WorkspaceView,
              label: 'Stock & QR Settings',
              icon: QrCode,
            },
            {
              id: 'calculator' as WorkspaceView,
              label: 'Quota Calculator',
              icon: Calculator,
            },
            {
              id: 'vitrine' as WorkspaceView,
              label: 'Showcase Vitrine',
              icon: Globe,
            },
            {
              id: 'profile' as WorkspaceView,
              label: 'My Profile',
              icon: User,
            },
          ].map((item) => {
            const Icon = item.icon;
            const isActive =
              item.id === 'services'
                ? activeView === 'services' && !selectedRubriqueId
                : activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateView(item.id)}
                aria-label={item.label}
                title={item.label}
                className={`w-10 h-8 shrink-0 rounded-xl flex items-center justify-center relative transition ${
                  isActive
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-[#E5FA52] ring-1 ring-[#111317]/20" />
                )}
              </button>
            );
          })}
        </nav>

        <div
          className="w-6 h-px bg-slate-200/80 dark:bg-white/[0.08] my-1 shrink-0"
          aria-hidden="true"
        />

        <div
          className="text-[9px] font-semibold tracking-wider text-[#8E929C]/80 uppercase mb-0.5 shrink-0"
          title={`Services · ${SENSORIUM_TOTAL_SERVICES}`}
        >
          Services
        </div>

        <div
          className="flex flex-col items-center gap-1 w-full pb-1"
          role="list"
          aria-label="SENSORIUM service icons"
        >
          {SENSORIUM_RUBRIQUES.map((rubrique) => {
            const isSelected =
              activeView === 'services' && selectedRubriqueId === rubrique.id;
            return (
              <button
                key={rubrique.id}
                type="button"
                onClick={() => handleSelectRubrique(rubrique.id)}
                aria-label={`${rubrique.title} (${rubrique.count})`}
                title={`${rubrique.title} · ${rubrique.count} services`}
                className={`w-10 h-8 shrink-0 rounded-xl flex items-center justify-center transition ${
                  isSelected
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-xs border border-black/[0.04] dark:border-white/[0.08]'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <RubriqueIcon icon={rubrique.icon} className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsed Footer */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.08] w-full flex flex-col items-center gap-1.5 shrink-0">
        <div
          title={`${operatorProfile.name} · ${operatorProfile.role}`}
          className="w-8 h-8 rounded-full bg-[#DCE2EA] dark:bg-[#282a2d] border border-transparent dark:border-white/10 flex items-center justify-center text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6]"
        >
          {operatorProfile.initials}
        </div>
        <button
          type="button"
          onClick={() => handleToggleTheme()}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8E929C] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#E7E9ED] dark:bg-[#0c0e11] text-[#1B1D21] dark:text-[#e2e2e6] p-0 md:p-2 flex items-stretch transition-colors duration-200">
      {/* Application Shell Frame */}
      <div className="w-full min-h-screen md:h-[calc(100vh-1rem)] lg:min-h-[640px] bg-[#E9EBEF] dark:bg-[#111317] rounded-none md:rounded-[18px] p-1.5 sm:p-2.5 shadow-[0_18px_45px_-15px_rgba(0,0,0,0.12),0_0_0_1px_rgba(255,255,255,0.7)] dark:shadow-[0_18px_45px_-15px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.08)] flex flex-col overflow-visible relative border border-white/60 dark:border-white/[0.08] gap-2">
        {/* Integrated Top Navigation Bar */}
        <TopNavBar
          organizations={organizations}
          activeOrg={activeOrg}
          isWorkspaceUnlocked={isWorkspaceUnlocked}
          onSelectOrg={(orgId) => {
            setActiveOrgId(orgId);
            const found = organizations.find((o) => o.id === orgId);
            if (found) {
              setActionBanner({
                tone: 'success',
                message: `Workspace switched to "${found.name}" (${found.plan}).`,
              });
            }
          }}
          onOpenModal={(modal) => {
            setAuthPromptReason(null);
            setTopBarModal(modal);
          }}
          onOpenVitrine={() => {
            if (!isWorkspaceUnlocked) {
              setTopBarModal(authSession.user ? 'subscription' : 'signup');
              return;
            }
            setSelectedRubriqueId(null);
            setSelectedPillar('Showcase & Solutions');
            setActiveView('services');
          }}
          onNavigateView={handleNavigateView}
          activeView={activeView}
          isGoogleConnected={isGoogleConnected}
          connectedEmail={connectedEmail}
          totalAgents={stats.totalAgents}
          totalServices={SENSORIUM_TOTAL_SERVICES}
          workflowsCount={workflows.length}
          pendingApprovalsCount={pendingApprovalsCount}
          membersCount={members.length}
          onOpenPreview={handleOpenFreePreview}
          onNavigateToERP={onNavigateToERP}
          authUser={authSession.user}
        />

        {/* Main Workspace Container */}
        <div className="flex-1 flex gap-2 overflow-hidden p-0.5">
          {/* Leftmost Icon Dock (Desktop/Tablet) */}
          <aside
            className="hidden md:flex w-16 flex-col justify-between items-center py-0.5 gap-1.5 overflow-x-hidden overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0"
            aria-label="Primary icon dock"
          >
            <div className="w-10 bg-[#1C1E22] dark:bg-[#1a1c1f] rounded-full py-2 flex flex-col items-center gap-1.5 shadow-[0_16px_30px_-10px_rgba(0,0,0,0.35)] border border-white/10 shrink-0">
              {/* Uploaded Brand Logo Mark */}
              <button
                type="button"
                onClick={() => handleNavigateView('overview')}
                aria-label="Fieldnote Home"
                className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center p-1 bg-white/10 hover:bg-white/20 transition"
              >
                <img
                  src="/logo-cafm-pro.png"
                  alt="Fieldnote Brand Mark"
                  className="w-full h-full object-contain invert opacity-95"
                />
              </button>

              {[
                { id: 'overview' as WorkspaceView, label: 'Overview', icon: LayoutGrid },
                { id: 'workflows' as WorkspaceView, label: 'Workflows', icon: Zap },
                { id: 'orbit' as WorkspaceView, label: 'Agent Orbit (36)', icon: Puzzle },
                {
                  id: 'services' as WorkspaceView,
                  label: `Services (${SENSORIUM_TOTAL_SERVICES})`,
                  icon: Layers,
                },
                {
                  id: 'claims' as WorkspaceView,
                  label: `CAFM Claims (${claims.length})`,
                  icon: ClipboardList,
                },
                {
                  id: 'inventory' as WorkspaceView,
                  label: `Stock & Inventory (${inventoryItems.length})`,
                  icon: Warehouse,
                },
                {
                  id: 'inventory-settings' as WorkspaceView,
                  label: 'Stock & QR Settings',
                  icon: QrCode,
                },
                { id: 'history' as WorkspaceView, label: 'Run History', icon: BarChart3 },
              ].map((dockItem) => {
                const Icon = dockItem.icon;
                const isActive = isWorkspaceUnlocked && activeView === dockItem.id;
                return (
                  <button
                    key={dockItem.id}
                    type="button"
                    onClick={() =>
                      isWorkspaceUnlocked
                        ? handleNavigateView(dockItem.id)
                        : setTopBarModal(authSession.user ? 'subscription' : 'signup')
                    }
                    aria-label={dockItem.label}
                    title={isWorkspaceUnlocked ? dockItem.label : 'Authenticate & subscribe to unlock'}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition relative ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'text-white/55 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {isActive && (
                      <span className="absolute -left-1 top-1.5 w-1.5 h-1.5 rounded-full bg-[#E5FA52]" />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleToggleTheme()}
                aria-label="Toggle theme"
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="w-7 h-7 rounded-lg text-white/55 hover:bg-white/10 hover:text-white flex items-center justify-center transition"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Bottom Vertical Telemetry, Pass & Quota Stack + Approval Avatar */}
            <div className="mt-auto flex flex-col items-center gap-1.5 w-full shrink-0">
              <TelemetryStripBar
                orientation="vertical"
                activeOrg={activeOrg}
                isWorkspaceUnlocked={isWorkspaceUnlocked}
                latencyMs={latencyMs}
                hasDegradedServices={hasDegradedServices}
                onNavigateView={handleNavigateView}
                onOpenModal={(modal) => {
                  setAuthPromptReason(null);
                  setTopBarModal(modal);
                }}
              />

              <button
                type="button"
                onClick={() =>
                  isWorkspaceUnlocked
                    ? handleNavigateView('approvals')
                    : setTopBarModal(authSession.user ? 'subscription' : 'signup')
                }
                aria-label="Open approval queue"
                title="Open approval queue"
                className="w-8 h-8 rounded-full bg-[#1C1E22] dark:bg-[#1a1c1f] text-white dark:text-[#e2e2e6] flex items-center justify-center shadow-lg border border-white/10 hover:opacity-90 transition relative shrink-0"
              >
                <span className="text-[10px] font-semibold">FN</span>
                {isWorkspaceUnlocked && pendingApprovalsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#E5FA52] text-[#111317] text-[9px] font-bold flex items-center justify-center">
                    {pendingApprovalsCount}
                  </span>
                )}
              </button>
            </div>
          </aside>

          {/* Secondary Sidebar (Desktop Persistent — Expanded or Compact Icon Rail) */}
          {isWorkspaceUnlocked && (
            <aside
              className={`hidden lg:flex bg-[#F2F4F7]/95 dark:bg-[#1a1c1f] rounded-[20px] flex-col border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] shrink-0 transition-[width,padding] duration-200 ${
                isSidebarCollapsed ? 'w-[60px] p-2' : 'w-60 p-3'
              }`}
              aria-label="Workspace sidebar"
            >
              {isSidebarCollapsed
                ? renderCollapsedSidebarContent()
                : renderSidebarContent(true)}
            </aside>
          )}

          {/* Mobile Sidebar Drawer */}
          {isMobileSidebarOpen && isWorkspaceUnlocked && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <div
                onClick={() => setIsMobileSidebarOpen(false)}
                className="fixed inset-0 bg-black/40"
                aria-hidden="true"
              />
              <aside className="relative w-72 max-w-[85vw] h-full bg-[#F2F4F7] dark:bg-[#1a1c1f] p-4 z-10 shadow-2xl border-r border-white/40 dark:border-white/[0.08] flex flex-col gap-2">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsMobileSidebarOpen(false)}
                    aria-label="Close navigation menu"
                    className="p-1.5 rounded-lg text-[#8E929C] hover:text-black dark:hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0">{renderSidebarContent(false)}</div>
                <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                  <TelemetryStripBar
                    orientation="horizontal"
                    activeOrg={activeOrg}
                    isWorkspaceUnlocked={isWorkspaceUnlocked}
                    latencyMs={latencyMs}
                    hasDegradedServices={hasDegradedServices}
                    onNavigateView={(v) => {
                      handleNavigateView(v);
                      setIsMobileSidebarOpen(false);
                    }}
                    onOpenModal={(modal) => {
                      setAuthPromptReason(null);
                      setTopBarModal(modal);
                      setIsMobileSidebarOpen(false);
                    }}
                  />
                </div>
              </aside>
            </div>
          )}

          {/* Main Content Area */}
          <main
            className={`flex-1 flex flex-col gap-3 md:overflow-y-auto px-0.5 min-w-0 ${
              isWorkspaceUnlocked ? 'pb-20 md:pb-1.5' : 'pb-4 md:pb-1.5'
            }`}
          >
            {/* Feedback Banner for Auth / Subscription / Workflow / Approval Actions */}
            {actionBanner && (
              <div
                role="status"
                className={`px-4 py-2.5 rounded-2xl text-xs font-medium flex items-center justify-between gap-3 border ${
                  actionBanner.tone === 'success'
                    ? 'bg-emerald-50 dark:bg-[#4edea3]/10 border-emerald-200 dark:border-[#4edea3]/25 text-emerald-800 dark:text-[#4edea3]'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                }`}
              >
                <span className="truncate">{actionBanner.message}</span>
                <button
                  type="button"
                  onClick={() => setActionBanner(null)}
                  aria-label="Dismiss notification"
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {!isWorkspaceUnlocked ? (
              <>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="text-[10px] tracking-widest font-semibold uppercase text-[#8E929C]">
                    SENSORIUM / ACCESS GATE
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleTheme()}
                    aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="w-9 h-9 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] shadow-xs flex items-center justify-center text-[#8E929C] hover:text-black dark:hover:text-white transition"
                  >
                    {isDark ? (
                      <Sun className="w-4 h-4 text-amber-300" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <WorkspaceAccessGate
                  authUser={authSession.user}
                  activeOrg={activeOrg}
                  onRegisterUser={handleRegisterUser}
                  onLoginUser={handleLoginUser}
                  onSyncOrganization={(org) => applyOrgSnapshot(org)}
                  onLogoutUser={handleLogoutUser}
                  onGmailTrial={handleGmailTrial}
                  onNotify={(tone, message) => setActionBanner({ tone, message })}
                />
                <div className="md:hidden pt-1">
                  <TelemetryStripBar
                    orientation="horizontal"
                    activeOrg={activeOrg}
                    isWorkspaceUnlocked={isWorkspaceUnlocked}
                    latencyMs={latencyMs}
                    hasDegradedServices={hasDegradedServices}
                    onNavigateView={handleNavigateView}
                    onOpenModal={(modal) => {
                      setAuthPromptReason(null);
                      setTopBarModal(modal);
                    }}
                  />
                </div>
              </>
            ) : (
              <>
                {/* Header Navigation & View Actions */}
                <header className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsMobileSidebarOpen(true)}
                      aria-label="Open workspace navigation"
                      className="lg:hidden w-9 h-9 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white shadow-xs"
                    >
                      <Menu className="w-4 h-4" />
                    </button>

                    <div>
                      <div className="text-[10px] tracking-widest font-semibold uppercase text-[#8E929C] flex items-center gap-1.5">
                        <span>FIELDNOTE</span>
                        <span>/</span>
                        <span className="text-slate-700 dark:text-[#c4c7c9]">
                          {currentHeader.crumb}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-3 mt-0.5">
                        <h1 className="text-2xl font-bold tracking-tight text-[#111317] dark:text-white">
                          {activeView === 'orbit'
                            ? `${stats.totalAgents} AI Agents`
                            : currentHeader.title}
                        </h1>
                        <span className="text-xs text-[#8E929C] font-medium hidden sm:inline">
                          {activeView === 'orbit'
                            ? 'Orchestrated by Sensorium AI · Click any agent to execute'
                            : activeView === 'services'
                            ? `${activeOrg?.name ?? 'SENSORIUM'} · ${SENSORIUM_TOTAL_SERVICES} available services across 20 categories`
                            : `${activeOrg?.name ?? 'SENSORIUM'} · Live workspace`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Contextual Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {activeView === 'overview' && (
                      <div
                        role="group"
                        aria-label="Timeframe"
                        className="bg-[#E2E4E9] dark:bg-[#1e2023] p-1 rounded-full flex items-center text-xs font-medium shadow-inner border border-transparent dark:border-white/[0.06]"
                      >
                        {([
                          { key: 'today', label: 'Today' },
                          { key: '7d', label: '7 days' },
                          { key: '30d', label: '30 days' },
                        ] as const).map((tf) => (
                          <button
                            key={tf.key}
                            type="button"
                            onClick={() => setTimeframe(tf.key)}
                            className={`px-3 py-1 rounded-full transition ${
                              timeframe === tf.key
                                ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-xs border border-transparent dark:border-white/[0.08]'
                                : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6]'
                            }`}
                          >
                            {tf.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {activeView === 'orbit' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenInStudio()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0066FF] text-white text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Studio</span>
                        </button>
                        <div ref={filterContainerRef} className="relative">
                          <button
                            type="button"
                            onClick={() => setIsFilterOpen((open) => !open)}
                            aria-expanded={isFilterOpen}
                            aria-haspopup="menu"
                            aria-label={
                              statusFilter === 'all'
                                ? 'Filter agents by status'
                                : `Filter agents: ${activeFilterOption.label}`
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                              statusFilter !== 'all'
                                ? 'bg-[#FDF0EA] dark:bg-orange-500/20 border-[#D96B43]/60 text-[#B84A24] dark:text-orange-200'
                                : 'bg-white dark:bg-[#1e2023] border-white dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6]'
                            }`}
                          >
                            <Filter className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {statusFilter === 'all'
                                ? 'Filter'
                                : `${activeFilterOption.label} (${filterResult.matchingAgentIds.size})`}
                            </span>
                          </button>

                          {isFilterOpen && (
                            <div
                              role="menu"
                              aria-label="Filter agents by status"
                              className="absolute right-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/[0.1] shadow-xl py-1.5 z-30"
                            >
                              <div className="px-3 py-1 flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
                                  Status Filter
                                </span>
                                {statusFilter !== 'all' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStatusFilter('all');
                                      setIsFilterOpen(false);
                                    }}
                                    className="text-[11px] font-medium text-[#D96B43] hover:underline"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                              {FILTER_OPTIONS.map((option) => {
                                const isSelected = statusFilter === option.value;
                                const count = statusCounts[option.value];
                                return (
                                  <button
                                    key={option.value}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={isSelected}
                                    onClick={() => {
                                      setStatusFilter(option.value);
                                      setIsFilterOpen(false);
                                    }}
                                    className={`w-full px-3 py-1.5 flex items-center justify-between text-xs transition-colors ${
                                      isSelected
                                        ? 'bg-[#FDF0EA] dark:bg-orange-500/15 text-slate-950 dark:text-white font-semibold'
                                        : 'text-slate-600 dark:text-[#c4c7c9] hover:bg-slate-100/80 dark:hover:bg-[#282a2d]'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2">
                                      <span
                                        className={`w-2 h-2 rounded-full ${option.dotClass}`}
                                        aria-hidden="true"
                                      />
                                      <span>{option.label}</span>
                                    </span>
                                    <span className="flex items-center gap-1.5 tabular-nums text-[11px] text-[#8E929C]">
                                      <span>{count}</span>
                                      {isSelected && (
                                        <Check className="w-3.5 h-3.5 text-[#D96B43]" />
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleNavigateView('history')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] hover:opacity-90 transition tabular-nums"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>History{runHistory.length > 0 ? ` (${runHistory.length})` : ''}</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => void hydrateState(true)}
                      aria-label="Refresh workspace state"
                      title="Refresh workspace state"
                      className="w-9 h-9 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] shadow-xs flex items-center justify-center text-[#8E929C] hover:text-black dark:hover:text-white transition"
                    >
                      <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleTheme()}
                      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                      className="w-9 h-9 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] shadow-xs flex items-center justify-center text-[#8E929C] hover:text-black dark:hover:text-white transition"
                    >
                      {isDark ? (
                        <Sun className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Moon className="w-4 h-4" />
                      )}
                    </button>

                    {activeView === 'orbit' ? (
                      <button
                        type="button"
                        onClick={() => setIsCreateAgentOpen(true)}
                        className="px-4 py-2 bg-[#141518] dark:bg-white hover:opacity-90 text-white dark:text-[#111317] text-xs font-semibold rounded-full inline-flex items-center gap-1.5 shadow-md transition active:scale-[0.98]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New agent</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsCreateWorkflowOpen(true)}
                        className="px-4 py-2 bg-[#141518] dark:bg-white hover:opacity-90 text-white dark:text-[#111317] text-xs font-semibold rounded-full inline-flex items-center gap-1.5 shadow-md transition active:scale-[0.98]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New workflow</span>
                      </button>
                    )}
                  </div>
                </header>

                {/* Active Workspace View */}
                {activeView === 'overview' && (
                  <FieldnoteOverview
                    timeframe={timeframe}
                    runHistory={runHistory}
                    workflows={workflows}
                    approvals={approvals}
                    stats={stats}
                    runningWorkflowId={runningWorkflowId}
                    decidingApprovalId={decidingApprovalId}
                    onOpenRunLog={() => handleNavigateView('history')}
                    onOpenOrbit={() => handleNavigateView('orbit')}
                    onOpenAllWorkflows={() => handleNavigateView('workflows')}
                    onOpenApprovalsQueue={() => handleNavigateView('approvals')}
                    onRunWorkflow={handleRunWorkflow}
                    onDecideApproval={handleDecideApproval}
                    onBatchDecideApprovals={handleBatchDecideApprovals}
                  />
                )}

                {activeView === 'orbit' && (
                  <div className="pt-0.5 pb-1 space-y-2.5">
                    <OrbitDiagram
                      groups={groups}
                      selectedAgentId={selectedAgentId}
                      matchingAgentIds={filterResult.matchingAgentIds}
                      targetedAgentIds={new Set(liveTarget.agentIds)}
                      hasActiveFilter={filterResult.hasActiveFilter}
                      onSelectAgent={handleSelectAgent}
                    />
                    <OrbitCommandBar
                      groups={groups}
                      commandDraft={commandDraft}
                      onChangeDraft={setCommandDraft}
                      pinnedAgentId={pinnedAgentId}
                      onSelectPinnedAgent={setPinnedAgentId}
                      liveTarget={liveTarget}
                      isBusy={isProcessingCommand || isRunning || Boolean(runningWorkflowId)}
                      feedback={commandFeedback}
                      commandHistory={commandHistory}
                      onDismissFeedback={() => setCommandFeedback(null)}
                      onSubmitOrder={handleSubmitOrbitOrder}
                    />
                  </div>
                )}

                {placardGuide &&
                  !placardPrefs.hiddenByKey?.[placardKey] &&
                  activeView !== 'studio' &&
                  activeView !== 'vitrine' && (
                    <div className="mb-3">
                      <ServicePlacard
                        guide={placardGuide}
                        diagramSpec={placardDiagramSpec}
                        isDark={isDark}
                        isExpanded={Boolean(placardPrefs.expandedByKey?.[placardKey])}
                        onToggleExpanded={() => {
                          const next = setPlacardExpandedForKey(
                            placardPrefs,
                            placardKey,
                            !placardPrefs.expandedByKey?.[placardKey]
                          );
                          setPlacardPrefs(next);
                          savePlacardPrefs(next);
                        }}
                        onHide={() => {
                          const next = setPlacardHiddenForKey(placardPrefs, placardKey, true);
                          setPlacardPrefs(next);
                          savePlacardPrefs(next);
                        }}
                        onOpenDiagram={() => setActiveDiagramSpec(placardDiagramSpec)}
                        onRunAction={(actionId) => {
                          if (actionId === 'open-orbit') handleNavigateView('orbit');
                          else if (actionId === 'open-orbit-studio') handleNavigateView('studio');
                          else if (actionId === 'open-services') handleNavigateView('services');
                          else if (actionId === 'open-claims') handleNavigateView('claims');
                          else if (actionId === 'open-cafm-settings') handleNavigateView('cafm-settings');
                          else if (actionId === 'open-inventory') handleNavigateView('inventory');
                          else if (actionId === 'open-inventory-settings') handleNavigateView('inventory-settings');
                          else if (actionId === 'open-approvals') handleNavigateView('approvals');
                          else if (actionId === 'open-history') handleNavigateView('history');
                          else if (actionId === 'open-users') handleNavigateView('users');
                          else if (actionId === 'open-calculator') handleNavigateView('calculator');
                          else if (actionId === 'open-vitrine') handleNavigateView('vitrine');
                        }}
                        onSelectSubService={(sub) => {
                          if (sub.targetView) handleNavigateView(sub.targetView);
                          else handleNavigateView('services');
                        }}
                      />
                    </div>
                  )}

                {activeView === 'studio' && (
                  <AgentStudioView
                    groups={groups}
                    initialAgentId={studioContext.agentId}
                    initialSessionId={studioContext.sessionId}
                    initialRun={studioContext.run}
                    onBackToOrbit={() => handleNavigateView('orbit')}
                    onSessionSynced={(payload) => {
                      setGroups(payload.groups);
                      setRunHistory(payload.runHistory);
                      if (payload.organization) {
                        syncSessionOrganization(payload.organization);
                      }
                    }}
                  />
                )}

                {activeView === 'services' && (
                  <ServicesCatalogView
                    groups={groups}
                    organizationName={activeOrg?.name}
                    selectedRubriqueId={selectedRubriqueId}
                    selectedPillar={selectedPillar}
                    onSelectRubrique={setSelectedRubriqueId}
                    onSelectPillar={setSelectedPillar}
                    onOpenOrbit={() => handleNavigateView('orbit')}
                    onInspectAgent={handleInspectAgentById}
                    onDegradedStatusChange={setHasDegradedServices}
                  />
                )}

                {activeView === 'workflows' && (
                  <WorkflowsView
                    workflows={workflows}
                    groups={groups}
                    selectedFolder={selectedFolder}
                    selectedSubfolder={selectedSubfolder}
                    runningWorkflowId={runningWorkflowId}
                    onClearFolderFilter={() => {
                      setSelectedFolder(null);
                      setSelectedSubfolder(null);
                    }}
                    onRunWorkflow={handleRunWorkflow}
                    onToggleWorkflowStatus={handleToggleWorkflowStatus}
                    onInspectAgent={handleInspectAgentById}
                    onOpenNewWorkflow={() => setIsCreateWorkflowOpen(true)}
                  />
                )}

                {activeView === 'approvals' && (
                  <ApprovalsView
                    approvals={approvals}
                    decidingApprovalId={decidingApprovalId}
                    onDecideApproval={handleDecideApproval}
                    onBatchDecideApprovals={handleBatchDecideApprovals}
                  />
                )}

                {activeView === 'history' && (
                  <RunHistoryView
                    runs={runHistory}
                    stats={stats}
                    onClearHistory={handleClearHistory}
                    onBackToOrbit={() => handleNavigateView('orbit')}
                    onSelectRun={(run) => setSelectedRunForConclusion(run)}
                    onPreviewRun={(run) => setSelectedRunForPreview(run)}
                    onOpenInStudio={(run) => handleOpenInStudio({ run })}
                  />
                )}

                {activeView === 'claims' && (
                  <CafmClaimsView
                    claims={claims}
                    cafmSettings={cafmSettings}
                    currentUser={authSession.user}
                    aiConfigured={true}
                    onClaimsChange={setClaims}
                    onApprovalsChange={setApprovals}
                    onOpenSettings={() => handleNavigateView('cafm-settings')}
                    onOpenInventory={() => handleNavigateView('inventory')}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'cafm-settings' && (
                  <CafmSettingsView
                    settings={cafmSettings}
                    claims={claims}
                    currentUser={authSession.user}
                    onSettingsChange={setCafmSettings}
                    onClaimsChange={setClaims}
                    onBackToClaims={() => handleNavigateView('claims')}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'inventory' && (
                  <InventoryManagerView
                    items={inventoryItems}
                    movements={inventoryMovements}
                    settings={inventorySettings}
                    currentUser={authSession.user}
                    organizationName={activeOrg?.name}
                    initialScannedSku={initialScannedSku}
                    onConsumeInitialScannedSku={() => setInitialScannedSku(null)}
                    initialOpenScanner={initialOpenScanner}
                    onConsumeInitialOpenScanner={() => setInitialOpenScanner(false)}
                    initialOpenPrintSheet={initialOpenPrintSheet}
                    onConsumeInitialOpenPrintSheet={() => setInitialOpenPrintSheet(false)}
                    onOpenSettings={() => handleNavigateView('inventory-settings')}
                    onItemsChange={setInventoryItems}
                    onMovementsChange={setInventoryMovements}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'inventory-settings' && (
                  <InventorySettingsView
                    settings={inventorySettings}
                    items={inventoryItems}
                    currentUser={authSession.user}
                    organizationName={activeOrg?.name}
                    onSettingsChange={setInventorySettings}
                    onItemsChange={setInventoryItems}
                    onMovementsChange={setInventoryMovements}
                    onBackToInventory={() => handleNavigateView('inventory')}
                    onOpenScanner={() => {
                      setInitialOpenScanner(true);
                      handleNavigateView('inventory');
                    }}
                    onOpenPrintSheet={() => {
                      setInitialOpenPrintSheet(true);
                      handleNavigateView('inventory');
                    }}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'profile' && authSession.user && (
                  <ProfileView
                    user={authSession.user}
                    activeOrg={activeOrg}
                    isGoogleConnected={isGoogleConnected}
                    connectedEmail={connectedEmail}
                    isDark={isDark}
                    onToggleDark={handleToggleTheme}
                    onUserUpdated={() => {
                      void authApi.me().catch(() => null);
                    }}
                    onOpenGoogleModal={() => setTopBarModal('google')}
                    onOpenSubscriptionModal={() => setTopBarModal('subscription')}
                    onLogout={handleLogoutUser}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'calculator' && (
                  <QuotaCalculatorView
                    onOpenSubscription={() => setTopBarModal('subscription')}
                    onNavigateOrbit={() => handleNavigateView('orbit')}
                  />
                )}

                {activeView === 'vitrine' && (
                  <ShowcaseVitrineView
                    isWorkspaceUnlocked={isWorkspaceUnlocked}
                    onAccessPlatform={() => handleNavigateView('overview')}
                    onStartGmailTrial={() => setTopBarModal('google')}
                    onExplorePillar={(pillar) => {
                      setSelectedPillar(pillar);
                      handleNavigateView('services');
                    }}
                  />
                )}

                {activeView === 'users' && activeOrg && (
                  <MultiUsersView
                    organizations={organizations}
                    activeOrg={activeOrg}
                    members={members}
                    authUser={authSession.user}
                    onSelectOrg={(orgId) => {
                      setActiveOrgId(orgId);
                      const found = organizations.find((o) => o.id === orgId);
                      if (found) {
                        setActionBanner({
                          tone: 'success',
                          message: `Workspace switched to "${found.name}" (${found.plan}).`,
                        });
                      }
                    }}
                    onSyncMembers={setMembers}
                    onOpenAuth={() => {
                      setAuthPromptReason(null);
                      setTopBarModal('signup');
                    }}
                    onOpenSubscription={() => setTopBarModal('subscription')}
                    onOpenCreateOrg={() => setTopBarModal('create-org')}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Agent Orbit Side Panel */}
      <AgentSidePanel
        agent={selectedContext?.agent ?? null}
        group={selectedContext?.group ?? null}
        isRunning={isRunning}
        progress={progress}
        runLogs={runLogs}
        lastResult={lastResult}
        lastRun={lastRun}
        runError={runError}
        onClose={handleClosePanel}
        onRun={handleRunAgent}
        onReset={handleResetAgent}
        onUpdateAgent={handleUpdateAgent}
        onDeleteAgent={handleDeleteAgent}
        onOpenResultModal={(run) => setSelectedRunForConclusion(run)}
        onOpenPreviewModal={(run) => setSelectedRunForPreview(run)}
        onOpenInStudio={(agentId, run) => handleOpenInStudio({ agentId, run })}
      />

      {/* Agent Result Conclusion Modal (Google AI Studio style) */}
      <AgentResultModal
        run={selectedRunForConclusion}
        onClose={() => setSelectedRunForConclusion(null)}
        onOpenPreview={(run) => setSelectedRunForPreview(run)}
        onOpenInStudio={(run) => handleOpenInStudio({ run })}
      />

      {/* Agent Result Preview Modal (Google AI Studio Preview style) */}
      <AgentPreviewModal
        run={selectedRunForPreview}
        availableRuns={runHistory}
        onSelectRun={(run) => setSelectedRunForPreview(run)}
        onClose={() => setSelectedRunForPreview(null)}
      />

      {/* Modals */}
      <CreateAgentModal
        isOpen={isCreateAgentOpen}
        groups={groups}
        onClose={() => setIsCreateAgentOpen(false)}
        onCreate={handleCreateAgent}
      />

      <CreateWorkflowModal
        isOpen={isCreateWorkflowOpen}
        groups={groups}
        onClose={() => setIsCreateWorkflowOpen(false)}
        onCreate={handleCreateWorkflow}
      />

      <ServiceDiagramModal
        spec={activeDiagramSpec}
        isDark={isDark}
        onClose={() => setActiveDiagramSpec(null)}
      />

      <CommandPaletteModal
        isOpen={isCommandOpen}
        groups={groups}
        workflows={workflows}
        approvals={approvals}
        onClose={() => setIsCommandOpen(false)}
        onNavigateView={handleNavigateView}
        onSelectAgent={(agent) => {
          setActiveView('orbit');
          handleSelectAgent(agent);
        }}
        onSelectWorkflow={(wf) => {
          setActiveView('workflows');
          setSelectedFolder(wf.folder);
          setSelectedSubfolder(wf.subfolder ?? null);
        }}
        onSelectRubrique={(rubrique) => handleSelectRubrique(rubrique.id)}
      />

      <TopBarModals
        activeModal={topBarModal}
        activeOrg={activeOrg}
        members={members}
        authUser={authSession.user}
        authPromptReason={authPromptReason}
        isGoogleConnected={isGoogleConnected}
        connectedEmail={connectedEmail}
        onClose={() => {
          setAuthPromptReason(null);
          setTopBarModal(null);
        }}
        onSwitchToModal={(modal) => setTopBarModal(modal)}
        onRegisterUser={handleRegisterUser}
        onLoginUser={handleLoginUser}
        onLogoutUser={handleLogoutUser}
        onCreateOrganization={async (name, plan: OrgPlan) => {
          const res = await orgsApi.createOrganization({ name, plan });
          applyOrgSnapshot(res.organization);
          setActiveOrgId(res.organization.id);
          setActionBanner({
            tone: 'success',
            message: `Organization "${res.organization.name}" created and activated.`,
          });
        }}
        onSyncOrganization={(org) => {
          applyOrgSnapshot(org);
        }}
        onSyncMembers={(nextMembers) => {
          setMembers(nextMembers);
        }}
        onToggleGoogleConnection={async () => {
          const next = !isGoogleConnected;
          if (authSession.isAuthenticated) {
            const res = await authApi.googleLink({
              connected: next,
              email: connectedEmail ?? authSession.user?.email,
            });
            setIsGoogleConnected(res.googleConnected);
            setConnectedEmail(res.googleEmail);
          } else {
            setIsGoogleConnected(next);
          }
          setActionBanner({
            tone: 'success',
            message: next
              ? `Google Workspace reconnected (${connectedEmail ?? authSession.user?.email ?? 'google@workspace.io'}).`
              : 'Google account disconnected.',
          });
        }}
        onGmailTrial={handleGmailTrial}
        onNotify={(tone, message) => {
          setActionBanner({ tone, message });
        }}
      />

      {/* Mobile Bottom Navigation Bar (< md) */}
      {isWorkspaceUnlocked && (
        <nav
          aria-label="Mobile quick navigation"
          className="md:hidden fixed bottom-2 left-2 right-2 z-40 bg-[#1C1E22]/95 dark:bg-[#1a1c1f]/95 backdrop-blur-md border border-white/10 rounded-2xl px-2 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.35)] flex items-center justify-around"
        >
          {[
            { id: 'overview' as WorkspaceView, label: 'Overview', icon: Home },
            { id: 'orbit' as WorkspaceView, label: 'Orbit', icon: Puzzle },
            { id: 'workflows' as WorkspaceView, label: 'Workflows', icon: Zap },
            {
              id: 'approvals' as WorkspaceView,
              label: 'Approvals',
              icon: CheckCircle2,
              badge: pendingApprovalsCount,
            },
          ].map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateView(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium transition ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-0.5 right-2 w-2 h-2 rounded-full bg-[#E5FA52]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium text-white/60 hover:text-white transition"
          >
            <Menu className="w-4 h-4" />
            <span>Menu</span>
          </button>
        </nav>
      )}
    </div>
  );
}

