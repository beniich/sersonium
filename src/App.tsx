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
  Globe,
  Calculator,
  Columns2,
  ClipboardList,
  SlidersHorizontal,
  Warehouse,
  QrCode,
  HelpCircle,
  Smartphone,
  UploadCloud,
  Snowflake,
  Navigation,
  Shield,
} from 'lucide-react';
import {
  SENSORIUM_RUBRIQUES,
  SENSORIUM_TOTAL_SERVICES,
} from './data/sensoriumCatalog';
import type {
  Agent,
  AgentIconKey,
  ApprovalItem,
  Group,
  RunRecord,
  SensoriumRubrique,
  StatusFilter,
  StudioAttachment,
  TimeframeOption,
  WorkflowItem,
  WorkflowStatus,
  WorkspaceView,
} from './types/agent';
import {
  computeOrchestratorStats,
  filterGroups,
  updateAgentInGroups,
} from './utils/orchestrator';
import {
  computeLiveTelemetrySummary,
  computeZeroTrustScore,
} from './utils/dashboardMetrics';
import type { ServiceTelemetrySnapshot } from './utils/servicesAnalytics';
import { buildStatusSummary, parseOrbitOrder, resolveLiveOrderTarget } from './utils/commandParser';
import { OrbitDiagram } from './components/OrbitDiagram';
import { OrbitCommandBar, type CommandFeedbackState } from './components/OrbitCommandBar';
import { AgentSidePanel } from './components/AgentSidePanel';
import { AgentResultModal } from './components/AgentResultModal';
import { AgentPreviewModal } from './components/AgentPreviewModal';
import { AgentWorkspaceStudio } from './components/AgentWorkspaceStudio';
import { CreateAgentModal } from './components/CreateAgentModal';
import { CreateWorkflowModal } from './components/CreateWorkflowModal';
import { RunHistoryView } from './components/RunHistoryView';
import { FieldnoteOverview } from './components/FieldnoteOverview';
import { WorkflowsView } from './components/WorkflowsView';
import { ApprovalsView } from './components/ApprovalsView';
import { ServicesCatalogView } from './components/ServicesCatalogView';
import { RubriqueIcon } from './components/RubriqueIcon';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { TopNavBar, type TopBarModalType } from './components/TopNavBar';
import { TelemetryStripBar } from './components/TelemetryStripBar';
import { TopBarModals } from './components/TopBarModals';
import { MultiUsersView } from './components/MultiUsersView';
import { WorkspaceAccessGate } from './components/WorkspaceAccessGate';
import { ShowcaseVitrineView } from './components/ShowcaseVitrineView';
import { QuotaCalculatorView } from './components/QuotaCalculatorView';
import { DesktopAppActionPlanModal } from './components/DesktopAppActionPlanModal';
import { ProfileView } from './components/ProfileView';
import { CafmClaimsView } from './components/CafmClaimsView';
import { CafmSettingsView } from './components/CafmSettingsView';
import { InventoryManagerView } from './components/InventoryManagerView';
import { InventorySettingsView } from './components/InventorySettingsView';
import { DataIngestionHubView, type IngestionHubTab } from './components/DataIngestionHubView';
import { FieldCaptureView } from './components/FieldCaptureView';
import { GeoFlotteView } from './components/fleet/GeoFlotteView';
import { FleetMobileBeacon } from './components/fleet/FleetMobileBeacon';
import { IceOrbitView } from './components/IceOrbitView';
import { useOfflineSync } from './utils/useOfflineSync';
import type { OfflineQueueItem } from './utils/offlineIngestQueue';

const LazyErpShell = React.lazy(() => import('./erp/ErpShell'));
import { ServicePlacard } from './components/ServicePlacard';
import { ServiceDiagramModal } from './components/ServiceDiagramModal';
import {
  type ServicePlacardActionId,
  type ServicePlacardPrefs,
  type ServicePlacardSubService,
  loadPlacardPrefs,
  resolvePlacardViewKey,
  resolveServicePlacardGuide,
  savePlacardPrefs,
  setPlacardExpandedForKey,
  setPlacardHiddenForKey,
} from './data/servicePlacards';
import {
  type ServiceDiagramSpec,
  resolveServiceDiagramSpec,
} from './data/serviceDiagrams';
import {
  type CafmClaim,
  type CafmSettings,
  buildDefaultCafmSettings,
  isClaimClosed,
  normalizeCafmSettings,
} from './data/cafmClaims';
import {
  type InventoryItem,
  type InventoryMovement,
  type InventorySettings,
  buildDefaultInventorySettings,
  computeInventoryStatus,
  normalizeInventorySettings,
} from './data/inventoryStock';
import type { OrgMember, OrgPlan, Organization } from './data/organizations';
import {
  type AuthSessionSnapshot,
  type WorkspaceSecurityPolicy,
  agentsApi,
  authApi,
  getAuthSnapshot,
  orgsApi,
  refreshSessionSingleFlight,
  secureFetch,
  subscribeAuth,
  syncSessionOrganization,
  workspaceApi,
} from './services/apiClient';
import { signInWithGoogleForGmailTrial, signOutGoogle } from './services/googleAuth';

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
  services: { crumb: 'SERVICES · 128', title: 'Services & Categories' },
  claims: { crumb: 'CAFM · IBM WORK CENTER', title: 'CAFM Claims' },
  'cafm-settings': { crumb: 'CAFM · SUPERADMIN', title: 'CAFM Settings' },
  workflows: { crumb: 'WORKFLOWS', title: 'Workflows' },
  approvals: { crumb: 'APPROVALS', title: 'Needs you' },
  history: { crumb: 'RUN HISTORY', title: 'Run history' },
  users: { crumb: 'MULTI-USERS', title: 'Multi-User Manager' },
  profile: { crumb: 'USER PROFILE', title: 'My Profile' },
  vitrine: { crumb: 'SHOWCASE', title: 'SENSORIUM CAFM PRO Showcase' },
  calculator: { crumb: 'QUOTA CALCULATOR', title: 'Token & API Quota Calculator' },
  inventory: { crumb: 'INVENTORY · LOGISTICS', title: 'Spare Parts & Stock Manager' },
  'inventory-settings': { crumb: 'STOCK · QR & SETTINGS', title: 'Stock & QR Settings' },
  field: { crumb: 'FIELD · MOBILE & OFFLINE', title: 'Field Mode' },
  fleet: { crumb: 'GEOFLEET · FLEET & GPS', title: 'GeoFleet' },
  ingest: { crumb: 'INGESTION · 128 SERVICES', title: 'Import & Data' },
  erp: { crumb: 'ERP GLOBAL · UEM · WAF · S3', title: 'SENSORIUM ERP Global' },
};

export default function App() {
  const [isFleetBeacon] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('fleetBeacon') === '1';
    } catch {
      return false;
    }
  });

  if (isFleetBeacon) {
    return <FleetMobileBeacon />;
  }

  return <WorkspaceApp />;
}

function WorkspaceApp() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [isPublicVitrineOpen, setIsPublicVitrineOpen] = useState<boolean>(false);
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
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [servicesCatalogMode, setServicesCatalogMode] = useState<
    'categories' | 'directory' | 'twin'
  >('categories');

  const [groups, setGroups] = useState<Group[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [claims, setClaims] = useState<CafmClaim[]>([]);
  const [cafmSettings, setCafmSettings] = useState<CafmSettings>(() =>
    buildDefaultCafmSettings()
  );
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [inventorySettings, setInventorySettings] = useState<InventorySettings>(() =>
    buildDefaultInventorySettings()
  );
  const [pendingStockSku, setPendingStockSku] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('stockSku')?.trim() || null;
    } catch {
      return null;
    }
  });
  const [pendingInventoryAction, setPendingInventoryAction] = useState<
    'scanner' | 'print-sheet' | null
  >(null);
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
  const [orbitMode, setOrbitMode] = useState<'constellation' | 'studio' | 'ice'>('constellation');
  const [studioAgentId, setStudioAgentId] = useState<string | null>(null);
  const [studioActiveRun, setStudioActiveRun] = useState<RunRecord | null>(null);
  const [studioBusy, setStudioBusy] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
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
  const [isDesktopAppModalOpen, setIsDesktopAppModalOpen] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionSnapshot>(() => getAuthSnapshot());
  const [isGoogleConnected, setIsGoogleConnected] = useState<boolean>(false);
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean>(false);
  const [securityPolicy, setSecurityPolicy] = useState<WorkspaceSecurityPolicy | null>(null);
  const [serviceTelemetry, setServiceTelemetry] = useState<
    Record<string, ServiceTelemetrySnapshot>
  >({});
  const [operatorProfile, setOperatorProfile] = useState<{
    name: string;
    initials: string;
    role: string;
  }>({ name: 'Guest', initials: '?', role: 'Locked' });

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterContainerRef = useRef<HTMLDivElement | null>(null);
  const [placardPrefs, setPlacardPrefs] = useState<ServicePlacardPrefs>(() => loadPlacardPrefs());
  const [zoomedDiagramSpec, setZoomedDiagramSpec] = useState<ServiceDiagramSpec | null>(null);

  useEffect(() => {
    savePlacardPrefs(placardPrefs);
  }, [placardPrefs]);

  useEffect(() => {
    const unsub = subscribeAuth((snap) => {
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

    if (!getAuthSnapshot().isAuthenticated) {
      void refreshSessionSingleFlight();
    }

    return unsub;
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

  const [pendingIngestTab, setPendingIngestTab] = useState<IngestionHubTab | null>(null);
  const [pendingIngestTargetId, setPendingIngestTargetId] = useState<string | null>(null);
  const [pendingIngestAiDraft, setPendingIngestAiDraft] = useState<OfflineQueueItem | null>(null);
  const [pendingFieldTargetId, setPendingFieldTargetId] = useState<string | null>(null);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

  const hydrateStateRef = useRef<(measureLatency?: boolean) => Promise<void>>(async () => {});
  const offlineSync = useOfflineSync({
    tenantId: activeOrg?.id,
    userId: authSession.user?.id,
    isAuthenticated: isWorkspaceUnlocked,
    onSynced: () => {
      void hydrateStateRef.current(false);
    },
    onNotify: (tone, message) => setActionBanner({ tone, message }),
  });

  const handleOpenIngestion = (
    targetId?: string,
    mode: 'import' | 'field' | 'ai' | 'api' | 'journal' = 'import',
    aiDraft?: OfflineQueueItem
  ) => {
    if (mode === 'field') {
      if (targetId) setPendingFieldTargetId(targetId);
      setActiveView('field');
      setIsMobileSidebarOpen(false);
      return;
    }
    setPendingIngestTab(mode);
    if (targetId) setPendingIngestTargetId(targetId);
    if (aiDraft) setPendingIngestAiDraft(aiDraft);
    setActiveView('ingest');
    setIsMobileSidebarOpen(false);
  };

  const wasWorkspaceUnlockedRef = useRef(isWorkspaceUnlocked);
  useEffect(() => {
    const wasUnlocked = wasWorkspaceUnlockedRef.current;
    wasWorkspaceUnlockedRef.current = isWorkspaceUnlocked;
    if (!wasUnlocked && isWorkspaceUnlocked) {
      setAuthPromptReason(null);
      setTopBarModal((prev) =>
        prev === 'signin' || prev === 'signup' || prev === 'subscription' ? null : prev
      );
      setActiveView((prev) =>
        prev === 'vitrine' || prev === 'calculator'
          ? pendingStockSku
            ? 'inventory'
            : 'overview'
          : prev
      );
    }
  }, [isWorkspaceUnlocked, pendingStockSku]);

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

  const hydrateState = async (measureLatency = true) => {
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
      if (Array.isArray(data.claims)) setClaims(data.claims);
      if (data.cafmSettings) setCafmSettings(normalizeCafmSettings(data.cafmSettings));
      if (Array.isArray(data.inventory)) setInventory(data.inventory);
      if (Array.isArray(data.inventoryMovements)) setInventoryMovements(data.inventoryMovements);
      if (data.inventorySettings) {
        setInventorySettings(normalizeInventorySettings(data.inventorySettings));
      }
      if (typeof data.aiConfigured === 'boolean') setAiConfigured(data.aiConfigured);
      if (data.securityPolicy) setSecurityPolicy(data.securityPolicy);
      if (data.serviceTelemetry) setServiceTelemetry(data.serviceTelemetry);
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
        setClaims([]);
        setCafmSettings(buildDefaultCafmSettings());
        setInventory([]);
        setInventoryMovements([]);
        setInventorySettings(buildDefaultInventorySettings());
        setRunHistory([]);
        setServiceTelemetry({});
        setSecurityPolicy(null);
        setAiConfigured(false);
        handleProtectedHttpFailure(errObj.status, errObj.message || 'Workspace access locked.');
      }
    } finally {
      setIsRefreshing(false);
    }
  };
  hydrateStateRef.current = hydrateState;

  useEffect(() => {
    if (isWorkspaceUnlocked) {
      void hydrateState(true);
    } else {
      setGroups([]);
      setWorkflows([]);
      setApprovals([]);
      setClaims([]);
      setCafmSettings(buildDefaultCafmSettings());
      setInventory([]);
      setInventoryMovements([]);
      setInventorySettings(buildDefaultInventorySettings());
      setRunHistory([]);
      setServiceTelemetry({});
      setSecurityPolicy(null);
      setAiConfigured(false);
      setSelectedAgentId(null);
    }
  }, [isWorkspaceUnlocked, activeOrgId]);

  useEffect(() => {
    if (!isWorkspaceUnlocked || !pendingStockSku || inventory.length === 0) return;
    setActiveView('inventory');
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('stockSku')) {
        url.searchParams.delete('stockSku');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // ignore history API errors
    }
  }, [isWorkspaceUnlocked, pendingStockSku, inventory.length]);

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

  const isOrbitWorking =
    isRunning ||
    isProcessingCommand ||
    studioBusy ||
    Boolean(runningWorkflowId) ||
    stats.runningCount > 0;

  const [electricHold, setElectricHold] = useState(false);

  useEffect(() => {
    if (isOrbitWorking) {
      setElectricHold(true);
      return;
    }
    const timer = window.setTimeout(() => setElectricHold(false), 3000);
    return () => window.clearTimeout(timer);
  }, [isOrbitWorking]);

  const showElectric = isOrbitWorking || electricHold;

  const activeFilterOption = useMemo(
    () => FILTER_OPTIONS.find((opt) => opt.value === statusFilter) ?? FILTER_OPTIONS[0],
    [statusFilter]
  );

  const liveSummary = useMemo(
    () =>
      computeLiveTelemetrySummary({
        groups,
        runHistory,
        approvals,
        workflows,
      }),
    [groups, runHistory, approvals, workflows]
  );

  const pendingApprovalsCount = liveSummary.pendingApprovalsCount;
  const openClaimsCount = useMemo(
    () => claims.filter((c) => !isClaimClosed(c.status)).length,
    [claims]
  );
  const inventoryAlertCount = useMemo(
    () =>
      inventory.filter(
        (item) => computeInventoryStatus(item.quantity, item.minThreshold) !== 'In Stock'
      ).length,
    [inventory]
  );

  const hasDegradedServices = useMemo(
    () =>
      Object.values(serviceTelemetry).some((snap) => snap.status === 'degraded'),
    [serviceTelemetry]
  );

  const zeroTrustPct = useMemo(
    () => computeZeroTrustScore(securityPolicy),
    [securityPolicy]
  );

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

  const handleDemoLogin = async () => {
    const res = await authApi.demo();
    setMembers([res.user]);
    setIsGoogleConnected(false);
    setConnectedEmail(null);
    setAuthPromptReason(null);
    setActionBanner({
      tone: 'success',
      message: `Session Démo activée (${res.organization.name}) · Pass 10 jours déverrouillé.`,
    });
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
    if (topBarModal === 'signin' || topBarModal === 'signup') {
      setTopBarModal(unlocked ? null : 'subscription');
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
    if (topBarModal === 'signin' || topBarModal === 'signup') {
      setTopBarModal(unlocked ? null : 'subscription');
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
        ? `24h trial activated with Gmail (${res.googleEmail}) · Workspace unlocked.`
        : unlocked
          ? `Signed in with ${res.googleEmail} (${res.organization.name}).`
          : `Signed in with ${res.googleEmail}. The 24h trial has already been used; choose a plan to unlock.`,
    });
    if (
      unlocked &&
      (topBarModal === 'signin' || topBarModal === 'signup' || topBarModal === 'subscription')
    ) {
      setTopBarModal(null);
    } else if (res.trialAlreadyUsed && !unlocked) {
      setTopBarModal('subscription');
    }
  };

  const performLogoutUser = async () => {
    setIsLogoutConfirmOpen(false);
    await Promise.all([authApi.logout(), signOutGoogle()]);
    setOrganizations([]);
    setActiveOrgId('');
    setMembers([]);
    setGroups([]);
    setWorkflows([]);
    setApprovals([]);
    setClaims([]);
    setCafmSettings(buildDefaultCafmSettings());
    setRunHistory([]);
    setSelectedAgentId(null);
    setIsGoogleConnected(false);
    setConnectedEmail(null);
    setLatencyMs(null);
    setServiceTelemetry({});
    setSecurityPolicy(null);
    setAiConfigured(false);
    setOperatorProfile({ name: 'Guest', initials: '?', role: 'Locked' });
    setActionBanner({
      tone: 'success',
      message: 'Signed out cleanly. Workspace locked.',
    });
  };

  const handleLogoutUser = async () => {
    if (offlineSync.totalPendingCount > 0) {
      setIsLogoutConfirmOpen(true);
      return;
    }
    await performLogoutUser();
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
    setRunLogs([`[${ts}] Calling POST /api/agents/${agent.id}/run...`]);

    setGroups((prev) =>
      updateAgentInGroups(prev, agent.id, (a) => ({ ...a, status: 'running' }))
    );

    const progressTimer = window.setInterval(() => {
      setProgress((prev) => (prev >= 90 ? prev : Math.min(90, prev + 8)));
    }, 220);

    const reqStart = performance.now();
    try {
      const response = await secureFetch(`/api/orbit-v1/agents/${encodeURIComponent(agent.id)}/run`, {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });

      setLatencyMs(Math.max(1, Math.round(performance.now() - reqStart)));

      const data = (await response.json()) as {
        error?: string;
        run?: RunRecord;
        groups?: Group[];
        runHistory?: RunRecord[];
        approvals?: ApprovalItem[];
        organization?: Organization | null;
        serviceTelemetry?: Record<string, ServiceTelemetrySnapshot>;
      };

      window.clearInterval(progressTimer);
      setProgress(100);

      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      if (Array.isArray(data.approvals)) setApprovals(data.approvals);
      if (data.serviceTelemetry) setServiceTelemetry(data.serviceTelemetry);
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
    updates: {
      name: string;
      description: string;
      highlighted: boolean;
    }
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
    const reqStart = performance.now();
    try {
      const res = await secureFetch(`/api/orbit-v1/workflows/${encodeURIComponent(workflow.id)}/run`, {
        method: 'POST',
      });
      setLatencyMs(Math.max(1, Math.round(performance.now() - reqStart)));
      const data = (await res.json()) as {
        error?: string;
        run?: RunRecord;
        workflows?: WorkflowItem[];
        groups?: Group[];
        runHistory?: RunRecord[];
        organization?: Organization | null;
        serviceTelemetry?: Record<string, ServiceTelemetrySnapshot>;
      };
      if (Array.isArray(data.workflows)) setWorkflows(data.workflows);
      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      if (data.serviceTelemetry) setServiceTelemetry(data.serviceTelemetry);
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
      setSelectedServiceId(null);
    }
  };

  const handleSelectRubrique = (rubriqueId: string | null) => {
    setSelectedRubriqueId(rubriqueId);
    setSelectedPillar(null);
    setSelectedServiceId(null);
    setServicesCatalogMode('categories');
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

  const handleRunPlacardAction = (actionId: ServicePlacardActionId) => {
    switch (actionId) {
      case 'new-workflow':
        setIsCreateWorkflowOpen(true);
        break;
      case 'new-agent':
        setIsCreateAgentOpen(true);
        break;
      case 'open-orbit':
        handleNavigateView('orbit');
        break;
      case 'open-orbit-studio':
        setOrbitMode('studio');
        if (!studioAgentId && selectedAgentId) {
          setStudioAgentId(selectedAgentId);
        }
        handleNavigateView('orbit');
        break;
      case 'open-orbit-constellation':
        setOrbitMode('constellation');
        handleNavigateView('orbit');
        break;
      case 'open-services':
        handleNavigateView('services');
        break;
      case 'open-services-categories':
        setSelectedServiceId(null);
        setServicesCatalogMode('categories');
        handleNavigateView('services');
        break;
      case 'open-services-directory':
        setSelectedServiceId(null);
        setServicesCatalogMode('directory');
        handleNavigateView('services');
        break;
      case 'open-services-twin':
        setSelectedServiceId(null);
        setServicesCatalogMode('twin');
        handleNavigateView('services');
        break;
      case 'open-inventory-scanner':
        setPendingInventoryAction('scanner');
        handleNavigateView('inventory');
        break;
      case 'open-inventory':
        handleNavigateView('inventory');
        break;
      case 'open-inventory-settings':
        handleNavigateView('inventory-settings');
        break;
      case 'open-ingest':
        handleNavigateView('ingest');
        break;
      case 'open-field':
        handleNavigateView('field');
        break;
      case 'open-fleet':
        handleNavigateView('fleet');
        break;
      case 'open-claims':
        handleNavigateView('claims');
        break;
      case 'open-cafm-settings':
        handleNavigateView('cafm-settings');
        break;
      case 'open-approvals':
        handleNavigateView('approvals');
        break;
      case 'open-history':
        handleNavigateView('history');
        break;
      case 'open-users':
        handleNavigateView('users');
        break;
      case 'open-calculator':
        handleNavigateView('calculator');
        break;
      case 'open-vitrine':
        handleNavigateView('vitrine');
        break;
      case 'open-signup':
        setAuthPromptReason(null);
        setTopBarModal(authSession.user ? 'subscription' : 'signup');
        break;
      case 'clear-rubrique-filter':
        setSelectedRubriqueId(null);
        setSelectedPillar(null);
        setSelectedServiceId(null);
        break;
      case 'clear-service-selection':
        setSelectedServiceId(null);
        break;
    }
  };

  const handleSelectPlacardSubService = (sub: ServicePlacardSubService) => {
    if (sub.actionId) {
      handleRunPlacardAction(sub.actionId);
      return;
    }
    if (sub.serviceId) {
      if (!isWorkspaceUnlocked) {
        setAuthPromptReason('Connectez-vous ou activez un pass pour inspecter ce service.');
        setTopBarModal(authSession.user ? 'subscription' : 'signup');
        return;
      }
      if (sub.rubriqueId) {
        setSelectedRubriqueId(sub.rubriqueId);
      }
      setSelectedPillar(null);
      setServicesCatalogMode('categories');
      setSelectedServiceId(sub.serviceId);
      setActiveView('services');
      setIsMobileSidebarOpen(false);
      return;
    }
    if (sub.rubriqueId) {
      if (!isWorkspaceUnlocked) {
        setAuthPromptReason('Connectez-vous ou activez un pass pour inspecter ce service.');
        setTopBarModal(authSession.user ? 'subscription' : 'signup');
        return;
      }
      handleSelectRubrique(sub.rubriqueId);
      return;
    }
    if (sub.targetView) {
      if (
        !isWorkspaceUnlocked &&
        sub.targetView !== 'vitrine' &&
        sub.targetView !== 'calculator'
      ) {
        setAuthPromptReason('Connectez-vous ou activez un pass pour accéder à ce module.');
        setTopBarModal(authSession.user ? 'subscription' : 'signup');
        return;
      }
      handleNavigateView(sub.targetView);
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
      model: 'gemini-4-hydrogen',
      prompt: `Live global analysis for ${activeOrg.name} (${stats.totalAgents} agents, ${workflows.length} workflows).`,
      summary: `SENSORIUM operational summary for "${activeOrg.name}" (${activeOrg.plan}): ${liveSummary.runningNowCount} running agents out of ${stats.totalAgents}, ${workflows.filter((w) => w.status === 'active').length} workflows active, and Zero-Trust ZT ${zeroTrustPct}% compliance.`,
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
        `[${new Date().toLocaleTimeString()}] Zero-Trust security posture: ZT ${zeroTrustPct}%`,
      ],
    };
    setSelectedRunForPreview(snapshotRun);
  };

  const handleOpenRunInStudio = (run: RunRecord) => {
    setSelectedAgentId(null);
    setSelectedRunForConclusion(null);
    setSelectedRunForPreview(null);
    setStudioAgentId(run.agentId);
    setStudioActiveRun(run);
    setStudioError(null);
    setActiveView('orbit');
    setOrbitMode('studio');
  };

  const handleOpenAgentInStudio = (agent: Agent, run: RunRecord | null) => {
    setSelectedAgentId(null);
    setSelectedRunForConclusion(null);
    setSelectedRunForPreview(null);
    setStudioAgentId(agent.id);
    setStudioActiveRun(run);
    setStudioError(null);
    setActiveView('orbit');
    setOrbitMode('studio');
  };

  const handleExecuteStudioRun = async (params: {
    agent: Agent;
    prompt: string;
    attachments: StudioAttachment[];
  }): Promise<RunRecord | null> => {
    if (studioBusy) return null;
    setStudioBusy(true);
    setStudioError(null);
    const reqStart = performance.now();
    setGroups((prev) =>
      updateAgentInGroups(prev, params.agent.id, (a) => ({ ...a, status: 'running' }))
    );

    try {
      const data = await agentsApi.runAgent(params.agent.id, {
        prompt: params.prompt,
        attachments: params.attachments,
      });
      setLatencyMs(Math.max(1, Math.round(performance.now() - reqStart)));
      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      if (Array.isArray(data.approvals)) setApprovals(data.approvals);
      if (data.serviceTelemetry) setServiceTelemetry(data.serviceTelemetry);
      applyOrgSnapshot(data.organization);
      setLastRun(data.run);
      setStudioActiveRun(data.run);
      return data.run;
    } catch (err) {
      const errObj = err as { status?: number; message?: string };
      const message = errObj?.message || 'Error executing Studio run.';
      if (errObj?.status) {
        handleProtectedHttpFailure(errObj.status, message);
      }
      setStudioError(message);
      setGroups((prev) =>
        updateAgentInGroups(prev, params.agent.id, (a) => ({ ...a, status: 'error' }))
      );
      return null;
    } finally {
      setStudioBusy(false);
    }
  };

  const handleSendStudioFollowUp = async (params: {
    agent: Agent;
    run: RunRecord | null;
    message: string;
    attachments: StudioAttachment[];
  }): Promise<RunRecord | null> => {
    if (studioBusy) return null;
    setStudioBusy(true);
    setStudioError(null);
    const reqStart = performance.now();

    try {
      const data = await agentsApi.studioChat(params.agent.id, {
        runId: params.run?.id,
        message: params.message,
        attachments: params.attachments,
        conversationHistory: params.run?.conversation?.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        existingArtifacts: params.run?.artifacts,
      });
      setLatencyMs(Math.max(1, Math.round(performance.now() - reqStart)));
      if (Array.isArray(data.groups)) setGroups(data.groups);
      if (Array.isArray(data.runHistory)) setRunHistory(data.runHistory);
      if (data.serviceTelemetry) setServiceTelemetry(data.serviceTelemetry);
      applyOrgSnapshot(data.organization);
      setLastRun(data.run);
      setStudioActiveRun(data.run);
      return data.run;
    } catch (err) {
      const errObj = err as { status?: number; message?: string };
      const message = errObj?.message || 'Error sending Studio follow-up.';
      if (errObj?.status) {
        handleProtectedHttpFailure(errObj.status, message);
      }
      setStudioError(message);
      return null;
    } finally {
      setStudioBusy(false);
    }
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
              data-orbit-active={isOrbitWorking ? 'true' : 'false'}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'orbit'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              } ${
                isOrbitWorking
                  ? 'ring-1 ring-amber-400/85 dark:ring-yellow-400/80 shadow-[0_0_16px_-4px_rgba(245,158,11,0.58)]'
                  : ''
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Bot className={`w-4 h-4 ${isOrbitWorking ? 'text-amber-600 dark:text-yellow-300' : ''}`} />
                <span>Agent Orbit</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[11px] tabular-nums ${
                  isOrbitWorking
                    ? 'font-semibold text-amber-700 dark:text-yellow-300'
                    : 'text-[#8E929C] font-normal'
                }`}
              >
                {isOrbitWorking && (
                  <Zap className="w-3 h-3 fill-current orbit-zap-flicker" aria-hidden="true" />
                )}
                <span>{stats.totalAgents}</span>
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
              onClick={() => handleNavigateView('claims')}
              data-testid="sidebar-claims-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'claims'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ClipboardList className="w-4 h-4 text-[#EA580C]" />
                <span>CAFM Claims</span>
              </span>
              {openClaimsCount > 0 && (
                <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                  {openClaimsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('cafm-settings')}
              data-testid="sidebar-cafm-settings-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'cafm-settings'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-[#EA580C]" />
                <span>CAFM Settings</span>
              </span>
              <span className="text-[10px] text-[#8E929C] font-mono tabular-nums">
                {cafmSettings.rubriques.filter((r) => r.active).length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('inventory')}
              data-testid="sidebar-inventory-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'inventory'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Warehouse className="w-4 h-4 text-[#EA580C]" />
                <span>Stock &amp; Inventory</span>
              </span>
              {inventoryAlertCount > 0 ? (
                <span
                  title={`${inventoryAlertCount} low/out-of-stock alerts`}
                  className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 font-semibold text-[10px] tabular-nums"
                >
                  {inventoryAlertCount}
                </span>
              ) : (
                inventory.length > 0 && (
                  <span className="text-[11px] text-[#8E929C] font-normal tabular-nums">
                    {inventory.length}
                  </span>
                )
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('inventory-settings')}
              data-testid="sidebar-inventory-settings-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'inventory-settings'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <QrCode className="w-4 h-4 text-[#EA580C]" />
                <span>Stock &amp; QR Settings</span>
              </span>
              <span className="text-[10px] text-[#8E929C] font-mono uppercase tabular-nums">
                {inventorySettings.qrConfig.payloadMode}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('field')}
              data-testid="sidebar-field-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'field'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-[#EA580C]" />
                <span>Field Mode</span>
              </span>
              {offlineSync.totalPendingCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 font-semibold text-[10px] tabular-nums">
                  {offlineSync.totalPendingCount}
                </span>
              ) : (
                !offlineSync.isOnline && (
                  <span className="text-[10px] text-amber-600 dark:text-amber-300 font-medium">
                    Offline
                  </span>
                )
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('fleet')}
              data-testid="sidebar-fleet-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'fleet'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Navigation className="w-4 h-4 text-[#EA580C]" />
                <span>GeoFleet</span>
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-tight">
                Live
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('ingest')}
              data-testid="sidebar-ingest-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'ingest'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <UploadCloud className="w-4 h-4 text-[#EA580C]" />
                <span>Import &amp; Data</span>
              </span>
              <span className="text-[10px] text-[#8E929C] font-mono">128</span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigateView('erp')}
              data-testid="sidebar-erp-button"
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                activeView === 'erp'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                  : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Shield className="w-4 h-4 text-[#EA580C]" />
                <span>ERP Global</span>
              </span>
              <span className="text-[10px] text-[#8E929C] font-mono">UEM/S3</span>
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
                <Globe className="w-4 h-4 text-[#EA580C]" />
                <span>Showcase</span>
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
                <Calculator className="w-4 h-4 text-[#EA580C]" />
                <span>Quota Calculator</span>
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
                {liveSummary.runningNowCount}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-[#8E929C] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Queued
              </span>
              <span className="font-medium text-[11px] text-slate-800 dark:text-[#e2e2e6]">
                {liveSummary.pendingApprovalsCount + liveSummary.pausedWorkflowsCount}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="flex items-center gap-2 text-[#8E929C] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                Failed today
              </span>
              <span className="font-medium text-[11px] text-slate-800 dark:text-[#e2e2e6]">
                {liveSummary.failedTodayCount}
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
      <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => handleNavigateView('profile')}
          data-testid="sidebar-profile-button"
          title="Edit my profile"
          className={`flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl p-1 -m-1 transition cursor-pointer ${
            activeView === 'profile'
              ? 'bg-white dark:bg-[#282a2d] shadow-2xs'
              : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
          }`}
        >
          {authSession.user?.avatarDataUrl ? (
            <img
              src={authSession.user.avatarDataUrl}
              alt={operatorProfile.name}
              className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-white/10"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#DCE2EA] dark:bg-[#282a2d] border border-transparent dark:border-white/10 flex items-center justify-center text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] shrink-0">
              {operatorProfile.initials}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-[#e2e2e6] leading-tight truncate">
              {operatorProfile.name}
            </div>
            <div className="text-[10px] text-[#8E929C] truncate">
              {authSession.user?.jobTitle || operatorProfile.role}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsDark((d) => !d)}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-1.5 rounded-lg text-[#8E929C] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition shrink-0"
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
              id: 'claims' as WorkspaceView,
              label: `CAFM Claims (${openClaimsCount})`,
              icon: ClipboardList,
              badge: openClaimsCount,
            },
            {
              id: 'cafm-settings' as WorkspaceView,
              label: 'CAFM Settings (Superadmin)',
              icon: SlidersHorizontal,
            },
            {
              id: 'inventory' as WorkspaceView,
              label: `Stock & Inventory (${inventory.length})`,
              icon: Warehouse,
              badge: inventoryAlertCount,
            },
            {
              id: 'inventory-settings' as WorkspaceView,
              label: 'Stock & QR Settings',
              icon: QrCode,
            },
            {
              id: 'field' as WorkspaceView,
              label: 'Field Mode',
              icon: Smartphone,
              badge: offlineSync.totalPendingCount,
            },
            {
              id: 'fleet' as WorkspaceView,
              label: 'GeoFleet',
              icon: Navigation,
            },
            {
              id: 'ingest' as WorkspaceView,
              label: 'Import & Data',
              icon: UploadCloud,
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
              id: 'vitrine' as WorkspaceView,
              label: 'Showcase',
              icon: Globe,
            },
            {
              id: 'calculator' as WorkspaceView,
              label: 'Quota Calculator',
              icon: Calculator,
            },
          ].map((item) => {
            const Icon = item.icon;
            const isActive =
              item.id === 'services'
                ? activeView === 'services' && !selectedRubriqueId
                : activeView === item.id;
            const isOrbitEnergized = item.id === 'orbit' && isOrbitWorking;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateView(item.id)}
                aria-label={item.label}
                title={item.label}
                data-orbit-active={item.id === 'orbit' ? (isOrbitWorking ? 'true' : 'false') : undefined}
                className={`w-10 h-8 shrink-0 rounded-xl flex items-center justify-center relative transition ${
                  isActive
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-none border border-black/[0.04] dark:border-white/[0.08]'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                } ${
                  isOrbitEnergized
                    ? 'ring-1 ring-amber-400/85 dark:ring-yellow-400/80 text-amber-600 dark:text-yellow-300 shadow-[0_0_14px_-3px_rgba(245,158,11,0.6)]'
                    : ''
                }`}
              >
                <Icon className="w-4 h-4" />
                {isOrbitEnergized && (
                  <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-amber-400 dark:bg-yellow-300 animate-ping" />
                )}
                {!isOrbitEnergized && item.badge !== undefined && item.badge > 0 && (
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
        <button
          type="button"
          onClick={() => handleNavigateView('profile')}
          title={`${operatorProfile.name} · Mon profil`}
          aria-label="Mon profil"
          className={`w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-[11px] font-semibold transition cursor-pointer ${
            activeView === 'profile'
              ? 'ring-2 ring-slate-900 dark:ring-white'
              : 'bg-[#DCE2EA] dark:bg-[#282a2d] border border-transparent dark:border-white/10 text-slate-700 dark:text-[#e2e2e6]'
          }`}
        >
          {authSession.user?.avatarDataUrl ? (
            <img
              src={authSession.user.avatarDataUrl}
              alt={operatorProfile.name}
              className="w-full h-full object-cover"
            />
          ) : (
            operatorProfile.initials
          )}
        </button>
        <button
          type="button"
          onClick={() => setIsDark((d) => !d)}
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
    <div className="min-h-screen bg-[#E7E9ED] dark:bg-[#0c0e11] text-[#1B1D21] dark:text-[#e2e2e6] p-0 sm:p-2 flex items-stretch transition-colors duration-200">
      {/* Application Shell Frame */}
      <div className="w-full min-w-0 min-h-screen sm:h-[calc(100vh-1rem)] lg:min-h-[640px] bg-[#E9EBEF] dark:bg-[#111317] rounded-none sm:rounded-[18px] p-1.5 sm:p-2.5 shadow-[0_18px_45px_-15px_rgba(0,0,0,0.12),0_0_0_1px_rgba(255,255,255,0.7)] dark:shadow-[0_18px_45px_-15px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.08)] flex flex-col overflow-x-clip relative border border-white/60 dark:border-white/[0.08] gap-2">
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
            setSelectedRubriqueId(null);
            setSelectedPillar(null);
            setActiveView('vitrine');
          }}
          onNavigateView={handleNavigateView}
          activeView={activeView}
          isGoogleConnected={isGoogleConnected}
          connectedEmail={connectedEmail}
          totalAgents={stats.totalAgents}
          totalServices={SENSORIUM_TOTAL_SERVICES}
          workflowsCount={workflows.length}
          pendingApprovalsCount={pendingApprovalsCount}
          openClaimsCount={openClaimsCount}
          inventoryAlertCount={inventoryAlertCount}
          membersCount={members.length}
          onOpenPreview={handleOpenFreePreview}
          authUser={authSession.user}
          onOpenDesktopAppModal={() => setIsDesktopAppModalOpen(true)}
        />

        {/* Main Workspace Container */}
        <div className="flex-1 flex gap-2 min-w-0 overflow-hidden p-0.5">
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
                  src="/assets/aistudio/ico_sensorium_1813a14b.png"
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
                  label: `CAFM Claims (${openClaimsCount})`,
                  icon: ClipboardList,
                },
                {
                  id: 'inventory' as WorkspaceView,
                  label: `Stock & Inventory (${inventory.length})`,
                  icon: Warehouse,
                },
                {
                  id: 'inventory-settings' as WorkspaceView,
                  label: 'Stock & QR Settings',
                  icon: QrCode,
                },
                {
                  id: 'field' as WorkspaceView,
                  label: 'Field Mode',
                  icon: Smartphone,
                },
                {
                  id: 'fleet' as WorkspaceView,
                  label: 'GeoFleet',
                  icon: Navigation,
                },
                {
                  id: 'ingest' as WorkspaceView,
                  label: 'Import & Data',
                  icon: UploadCloud,
                },
                { id: 'history' as WorkspaceView, label: 'Run History', icon: BarChart3 },
              ].map((dockItem) => {
                const Icon = dockItem.icon;
                const isActive = isWorkspaceUnlocked && activeView === dockItem.id;
                const isDockOrbitEnergized = dockItem.id === 'orbit' && isOrbitWorking;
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
                      isDockOrbitEnergized
                        ? 'bg-amber-400/20 text-yellow-300 ring-1 ring-yellow-400/85 shadow-[0_0_14px_-2px_rgba(250,204,21,0.75)]'
                        : isActive
                        ? 'bg-white/20 text-white'
                        : 'text-white/55 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {isActive && (
                      <span className="absolute -left-1 top-1.5 w-1.5 h-1.5 rounded-full bg-[#E5FA52]" />
                    )}
                    {isDockOrbitEnergized && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-yellow-300 animate-pulse shadow-[0_0_6px_rgba(250,204,21,0.95)]" />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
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
                aiConfigured={aiConfigured}
                zeroTrustPct={zeroTrustPct}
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
                    aiConfigured={aiConfigured}
                    zeroTrustPct={zeroTrustPct}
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
          <main className="flex-1 flex flex-col gap-3 overflow-y-auto overflow-x-hidden px-0.5 pb-1.5 min-w-0">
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
                    SENSORIUM / {activeView === 'vitrine' ? 'SITE VITRINE' : activeView === 'calculator' ? 'CALCULATEUR DE QUOTAS' : 'ACCESS GATE'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleNavigateView('overview')}
                      className={`px-3 py-1.5 rounded-full border text-[11px] font-semibold transition cursor-pointer ${
                        activeView === 'overview'
                          ? 'bg-[#EA580C] text-white border-transparent'
                          : 'bg-white dark:bg-[#1e2023] border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigateView('vitrine')}
                      className={`px-3 py-1.5 rounded-full border text-[11px] font-semibold transition cursor-pointer ${
                        activeView === 'vitrine'
                          ? 'bg-[#EA580C] text-white border-transparent'
                          : 'bg-white dark:bg-[#1e2023] border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-white'
                      }`}
                    >
                      Showcase
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigateView('calculator')}
                      className={`px-3 py-1.5 rounded-full border text-[11px] font-semibold transition cursor-pointer ${
                        activeView === 'calculator'
                          ? 'bg-[#EA580C] text-white border-transparent'
                          : 'bg-white dark:bg-[#1e2023] border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-white'
                      }`}
                    >
                      Calculator
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const viewKey = resolvePlacardViewKey(activeView, false);
                        setPlacardPrefs((prev) =>
                          setPlacardHiddenForKey(prev, viewKey, !prev.hiddenByKey[viewKey])
                        );
                      }}
                      data-testid="service-placard-help-button"
                      aria-pressed={!placardPrefs.hiddenByKey[resolvePlacardViewKey(activeView, false)]}
                      title="Afficher ou masquer le guide de la page"
                      className={`px-3 py-1.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        !placardPrefs.hiddenByKey[resolvePlacardViewKey(activeView, false)]
                          ? 'bg-[#FDF0EA] dark:bg-orange-500/20 border-[#EA580C]/40 text-[#C2410C] dark:text-orange-200'
                          : 'bg-white dark:bg-[#1e2023] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-white'
                      }`}
                    >
                      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Aide</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDark((d) => !d)}
                      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                      className="w-9 h-9 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] shadow-xs flex items-center justify-center text-[#8E929C] hover:text-black dark:hover:text-white transition cursor-pointer"
                    >
                      {isDark ? (
                        <Sun className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Moon className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                {(() => {
                  const lockedKey = resolvePlacardViewKey(activeView, false);
                  if (placardPrefs.hiddenByKey[lockedKey]) return null;
                  const lockedInput = {
                    activeView,
                    isWorkspaceUnlocked: false,
                  };
                  const lockedGuide = resolveServicePlacardGuide(lockedInput);
                  const lockedDiagram = resolveServiceDiagramSpec(lockedInput);
                  return (
                    <ServicePlacard
                      guide={lockedGuide}
                      diagramSpec={lockedDiagram}
                      isDark={isDark}
                      isExpanded={Boolean(placardPrefs.expandedByKey[lockedKey])}
                      onToggleExpanded={() =>
                        setPlacardPrefs((prev) =>
                          setPlacardExpandedForKey(prev, lockedKey, !prev.expandedByKey[lockedKey])
                        )
                      }
                      onHide={() =>
                        setPlacardPrefs((prev) => setPlacardHiddenForKey(prev, lockedKey, true))
                      }
                      onOpenDiagram={() => setZoomedDiagramSpec(lockedDiagram)}
                      onRunAction={handleRunPlacardAction}
                      onSelectSubService={handleSelectPlacardSubService}
                    />
                  );
                })()}
                {activeView === 'vitrine' ? (
                  <ShowcaseVitrineView
                    isWorkspaceUnlocked={false}
                    onBackToGate={() => handleNavigateView('overview')}
                    onAccessPlatform={() => {
                      setTopBarModal(authSession.user ? 'subscription' : 'signup');
                    }}
                    onStartEmailDemo={() => {
                      setAuthPromptReason(null);
                      handleNavigateView('overview');
                    }}
                    onStartGmailTrial={() => {
                      setTopBarModal('signup');
                    }}
                  />
                ) : activeView === 'calculator' ? (
                  <QuotaCalculatorView
                    onOpenSubscription={() => setTopBarModal('subscription')}
                    onNavigateOrbit={() => handleNavigateView('overview')}
                  />
                ) : (
                  <WorkspaceAccessGate
                    authUser={authSession.user}
                    activeOrg={activeOrg}
                    onRegisterUser={handleRegisterUser}
                    onLoginUser={handleLoginUser}
                    onDemoLogin={handleDemoLogin}
                    onSyncOrganization={(org) => applyOrgSnapshot(org)}
                    onLogoutUser={handleLogoutUser}
                    onGmailTrial={handleGmailTrial}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                    onOpenVitrine={() => handleNavigateView('vitrine')}
                  />
                )}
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
                        {/* Segmented Switcher: Constellation (36) vs Studio Documentaire */}
                        <div
                          role="group"
                          aria-label="Mode Agent Orbit"
                          className="bg-[#E2E4E9] dark:bg-[#1e2023] p-1 rounded-full flex items-center text-xs font-medium border border-transparent dark:border-white/[0.06] shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => setOrbitMode('constellation')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition whitespace-nowrap ${
                              orbitMode === 'constellation'
                                ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-xs border border-transparent dark:border-white/[0.08]'
                                : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6]'
                            }`}
                          >
                            <Bot className="w-3.5 h-3.5" />
                            <span>Constellation</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOrbitMode('studio');
                              if (!studioAgentId && selectedAgentId) {
                                setStudioAgentId(selectedAgentId);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition whitespace-nowrap ${
                              orbitMode === 'studio'
                                ? 'bg-[#0066FF] text-white shadow-xs'
                                : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6]'
                            }`}
                          >
                            <Columns2 className="w-3.5 h-3.5" />
                            <span>Studio</span>
                          </button>
                          <button
                            type="button"
                            data-testid="orbit-mode-ice"
                            onClick={() => {
                              setOrbitMode('ice');
                              if (!studioAgentId && selectedAgentId) {
                                setStudioAgentId(selectedAgentId);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition whitespace-nowrap ${
                              orbitMode === 'ice'
                                ? 'bg-sky-500 text-white shadow-xs'
                                : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-[#e2e2e6]'
                            }`}
                          >
                            <Snowflake className="w-3.5 h-3.5" />
                            <span>Ice Orbit</span>
                          </button>
                        </div>

                        {orbitMode === 'constellation' && (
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
                        )}

                        <button
                          type="button"
                          onClick={() => handleNavigateView('history')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#1e2023] border border-white dark:border-white/[0.08] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] hover:opacity-90 transition tabular-nums whitespace-nowrap"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>History{runHistory.length > 0 ? ` (${runHistory.length})` : ''}</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const viewKey = resolvePlacardViewKey(activeView, true);
                        setPlacardPrefs((prev) =>
                          setPlacardHiddenForKey(prev, viewKey, !prev.hiddenByKey[viewKey])
                        );
                      }}
                      data-testid="service-placard-help-button"
                      aria-pressed={!placardPrefs.hiddenByKey[resolvePlacardViewKey(activeView, true)]}
                      aria-label="Afficher ou masquer le guide du service"
                      title="Afficher ou masquer le guide du service"
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                        !placardPrefs.hiddenByKey[resolvePlacardViewKey(activeView, true)]
                          ? 'bg-[#FDF0EA] dark:bg-orange-500/20 border-[#EA580C]/40 text-[#C2410C] dark:text-orange-200'
                          : 'bg-white dark:bg-[#1e2023] border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] hover:opacity-90'
                      }`}
                    >
                      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Aide</span>
                    </button>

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
                      onClick={() => setIsDark((d) => !d)}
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

                {/* Minimalist Contextual Service Placard */}
                {(() => {
                  const unlockedKey = resolvePlacardViewKey(activeView, true);
                  if (placardPrefs.hiddenByKey[unlockedKey]) return null;
                  const unlockedInput = {
                    activeView,
                    isWorkspaceUnlocked: true,
                    orbitMode,
                    servicesCatalogMode,
                    selectedRubriqueId,
                    selectedPillar,
                    selectedServiceId,
                  };
                  const guide = resolveServicePlacardGuide(unlockedInput);
                  const diagramSpec = resolveServiceDiagramSpec(unlockedInput);
                  return (
                    <ServicePlacard
                      guide={guide}
                      diagramSpec={diagramSpec}
                      isDark={isDark}
                      isExpanded={Boolean(placardPrefs.expandedByKey[unlockedKey])}
                      onToggleExpanded={() =>
                        setPlacardPrefs((prev) =>
                          setPlacardExpandedForKey(
                            prev,
                            unlockedKey,
                            !prev.expandedByKey[unlockedKey]
                          )
                        )
                      }
                      onHide={() =>
                        setPlacardPrefs((prev) => setPlacardHiddenForKey(prev, unlockedKey, true))
                      }
                      onOpenDiagram={() => setZoomedDiagramSpec(diagramSpec)}
                      onRunAction={handleRunPlacardAction}
                      onSelectSubService={handleSelectPlacardSubService}
                    />
                  );
                })()}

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
                  orbitMode === 'studio' ? (
                    <AgentWorkspaceStudio
                      groups={groups}
                      selectedAgentId={studioAgentId ?? selectedAgentId}
                      onSelectAgentId={(agentId) => {
                        setStudioAgentId(agentId);
                        setStudioActiveRun(null);
                        setStudioError(null);
                      }}
                      activeRun={studioActiveRun}
                      runHistory={runHistory}
                      onSelectRun={(run) => setStudioActiveRun(run)}
                      onExecuteStudioRun={handleExecuteStudioRun}
                      onSendStudioFollowUp={handleSendStudioFollowUp}
                      isBusy={studioBusy}
                      errorMessage={studioError}
                      variant="embedded"
                    />
                  ) : orbitMode === 'ice' ? (
                    <IceOrbitView
                      groups={groups}
                      selectedAgentId={studioAgentId ?? selectedAgentId}
                      onSelectAgentId={(agentId) => {
                        setStudioAgentId(agentId);
                        setStudioActiveRun(null);
                        setStudioError(null);
                      }}
                      activeRun={studioActiveRun}
                      isBusy={studioBusy}
                      errorMessage={studioError}
                      aiConfigured={aiConfigured}
                      onSendMessage={handleSendStudioFollowUp}
                      onResetConversation={() => {
                        setStudioActiveRun(null);
                        setStudioError(null);
                      }}
                      onOpenInStudio={(run, agentId) => {
                        setStudioAgentId(agentId);
                        setStudioActiveRun(run);
                        setStudioError(null);
                        setOrbitMode('studio');
                      }}
                    />
                  ) : (
                    <div className="pt-0.5 pb-1 space-y-2.5">
                      <OrbitDiagram
                        groups={groups}
                        selectedAgentId={selectedAgentId}
                        matchingAgentIds={filterResult.matchingAgentIds}
                        targetedAgentIds={new Set(liveTarget.agentIds)}
                        hasActiveFilter={filterResult.hasActiveFilter}
                        isBusy={showElectric}
                        onSelectAgent={handleSelectAgent}
                      />
                      <OrbitCommandBar
                        groups={groups}
                        commandDraft={commandDraft}
                        onChangeDraft={setCommandDraft}
                        pinnedAgentId={pinnedAgentId}
                        onSelectPinnedAgent={setPinnedAgentId}
                        liveTarget={liveTarget}
                        isBusy={showElectric}
                        feedback={commandFeedback}
                        commandHistory={commandHistory}
                        onDismissFeedback={() => setCommandFeedback(null)}
                        onSubmitOrder={handleSubmitOrbitOrder}
                      />
                    </div>
                  )
                )}

                {activeView === 'services' && (
                  <ServicesCatalogView
                    groups={groups}
                    workflows={workflows}
                    runHistory={runHistory}
                    organizationName={activeOrg?.name}
                    zeroTrustPct={zeroTrustPct}
                    aiConfigured={aiConfigured}
                    securityPolicy={securityPolicy}
                    selectedRubriqueId={selectedRubriqueId}
                    selectedPillar={selectedPillar}
                    catalogViewMode={servicesCatalogMode}
                    onCatalogViewModeChange={(mode) => {
                      setServicesCatalogMode(mode);
                      if (mode !== 'categories') {
                        setSelectedServiceId(null);
                      }
                    }}
                    inspectedServiceId={selectedServiceId}
                    onInspectedServiceChange={setSelectedServiceId}
                    onSelectRubrique={(id) => {
                      setSelectedRubriqueId(id);
                      if (!id) setSelectedServiceId(null);
                    }}
                    onSelectPillar={(pillar) => {
                      setSelectedPillar(pillar);
                      setSelectedServiceId(null);
                    }}
                    onTelemetryChange={setServiceTelemetry}
                    onWorkspaceSync={(res) => {
                      setServiceTelemetry(res.telemetry || {});
                      setGroups(res.groups);
                      setWorkflows(res.workflows);
                      setRunHistory(res.runHistory);
                      setSecurityPolicy(res.securityPolicy);
                      setAiConfigured(res.aiConfigured);
                      setActionBanner({
                        tone: res.plan.isAllOperational ? 'success' : 'error',
                        message: res.plan.isAllOperational
                          ? `All ${res.plan.totalServices} services are operational (100% SLA verified).`
                          : `${res.plan.onlineServices}/${res.plan.totalServices} services online after remediation.`,
                      });
                    }}
                    onOpenOrbit={() => handleNavigateView('orbit')}
                    onOpenOrbitWithOrder={(order) => {
                      setCommandDraft(order);
                      handleNavigateView('orbit');
                    }}
                    onInspectAgent={handleInspectAgentById}
                    onInjectForService={(targetId) => handleOpenIngestion(targetId, 'import')}
                  />
                )}

                {activeView === 'claims' && (
                  <CafmClaimsView
                    claims={claims}
                    cafmSettings={cafmSettings}
                    currentUser={authSession.user}
                    aiConfigured={aiConfigured}
                    onClaimsChange={setClaims}
                    onApprovalsChange={setApprovals}
                    onOpenSettings={() => handleNavigateView('cafm-settings')}
                    onOpenInventory={() => handleNavigateView('inventory')}
                    onOpenIngestion={(targetId, mode) => handleOpenIngestion(targetId, mode)}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                    onAuthError={handleProtectedHttpFailure}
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
                    onAuthError={handleProtectedHttpFailure}
                  />
                )}

                {activeView === 'inventory' && (
                  <InventoryManagerView
                    items={inventory}
                    movements={inventoryMovements}
                    settings={inventorySettings}
                    currentUser={authSession.user}
                    organizationName={activeOrg?.name}
                    initialScannedSku={pendingStockSku}
                    onConsumeInitialScannedSku={() => setPendingStockSku(null)}
                    initialOpenScanner={pendingInventoryAction === 'scanner'}
                    onConsumeInitialOpenScanner={() => setPendingInventoryAction(null)}
                    initialOpenPrintSheet={pendingInventoryAction === 'print-sheet'}
                    onConsumeInitialOpenPrintSheet={() => setPendingInventoryAction(null)}
                    onOpenSettings={() => handleNavigateView('inventory-settings')}
                    onOpenIngestion={(targetId, mode) => handleOpenIngestion(targetId, mode)}
                    onItemsChange={setInventory}
                    onMovementsChange={setInventoryMovements}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                    onAuthError={handleProtectedHttpFailure}
                  />
                )}

                {activeView === 'field' && (
                  <FieldCaptureView
                    currentUser={authSession.user}
                    knownSkus={inventory.map((i) => i.sku)}
                    offlineSync={offlineSync}
                    initialTargetId={pendingFieldTargetId}
                    onConsumeInitialTarget={() => setPendingFieldTargetId(null)}
                    onOpenAiExtract={(targetId, draft) => handleOpenIngestion(targetId, 'ai', draft)}
                    onOpenHub={(targetId) => handleOpenIngestion(targetId, 'import')}
                    onDataMutated={(info) => {
                      if (info.touchedClaims || info.touchedInventory) {
                        void hydrateState(false);
                      }
                    }}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'fleet' && (
                  <GeoFlotteView
                    isDark={isDark}
                    isWorkspaceAdmin={
                      authSession.user?.role === 'Owner' || authSession.user?.role === 'Admin'
                    }
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'ingest' && (
                  <DataIngestionHubView
                    currentUser={authSession.user}
                    aiConfigured={aiConfigured}
                    offlineSync={offlineSync}
                    initialTab={pendingIngestTab}
                    initialTargetId={pendingIngestTargetId}
                    initialAiDraft={pendingIngestAiDraft}
                    onConsumeInitialParams={() => {
                      setPendingIngestTab(null);
                      setPendingIngestTargetId(null);
                      setPendingIngestAiDraft(null);
                    }}
                    onOpenFieldMode={(targetId) => handleOpenIngestion(targetId, 'field')}
                    onDataMutated={(info) => {
                      if (info.touchedClaims || info.touchedInventory) {
                        void hydrateState(false);
                      }
                    }}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'erp' && (
                  <React.Suspense
                    fallback={
                      <div className="p-10 text-center text-xs text-slate-500">
                        Chargement de SENSORIUM ERP Global…
                      </div>
                    }
                  >
                    <LazyErpShell onBackToOrbit={() => handleNavigateView('overview')} />
                  </React.Suspense>
                )}

                {activeView === 'inventory-settings' && (
                  <InventorySettingsView
                    settings={inventorySettings}
                    items={inventory}
                    currentUser={authSession.user}
                    organizationName={activeOrg?.name}
                    onSettingsChange={setInventorySettings}
                    onItemsChange={setInventory}
                    onMovementsChange={setInventoryMovements}
                    onBackToInventory={() => handleNavigateView('inventory')}
                    onOpenScanner={() => {
                      setPendingInventoryAction('scanner');
                      handleNavigateView('inventory');
                    }}
                    onOpenPrintSheet={() => {
                      setPendingInventoryAction('print-sheet');
                      handleNavigateView('inventory');
                    }}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                    onAuthError={handleProtectedHttpFailure}
                  />
                )}

                {activeView === 'workflows' && (
                  <WorkflowsView
                    workflows={workflows}
                    runHistory={runHistory}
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
                    onOpenStudio={handleOpenRunInStudio}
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

                {activeView === 'profile' && authSession.user && (
                  <ProfileView
                    user={authSession.user}
                    activeOrg={activeOrg}
                    isGoogleConnected={isGoogleConnected}
                    connectedEmail={connectedEmail}
                    isDark={isDark}
                    onToggleDark={() => setIsDark((d) => !d)}
                    onUserUpdated={(updatedUser) => {
                      setMembers((prev) =>
                        prev.map((m) => (m.id === updatedUser.id ? updatedUser : m))
                      );
                    }}
                    onOpenGoogleModal={() => setTopBarModal('google')}
                    onOpenSubscriptionModal={() => setTopBarModal('subscription')}
                    onLogout={handleLogoutUser}
                    onNotify={(tone, message) => setActionBanner({ tone, message })}
                  />
                )}

                {activeView === 'vitrine' && (
                  <ShowcaseVitrineView
                    isWorkspaceUnlocked={true}
                    onAccessPlatform={() => handleNavigateView('orbit')}
                    onExplorePillar={(pillar) => {
                      setSelectedRubriqueId(null);
                      setSelectedPillar(pillar);
                      setActiveView('services');
                    }}
                  />
                )}

                {activeView === 'calculator' && (
                  <QuotaCalculatorView
                    onOpenSubscription={() => setTopBarModal('subscription')}
                    onNavigateOrbit={() => handleNavigateView('orbit')}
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
        isRunning={isRunning || selectedContext?.agent.status === 'running'}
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
        onOpenStudio={handleOpenAgentInStudio}
      />

      {/* Agent Result Conclusion Modal (Google AI Studio style) */}
      <AgentResultModal
        run={selectedRunForConclusion}
        onClose={() => setSelectedRunForConclusion(null)}
        onOpenPreview={(run) => setSelectedRunForPreview(run)}
        onOpenStudio={handleOpenRunInStudio}
      />

      {/* Agent Result Preview Modal (Google AI Studio Preview style) */}
      <AgentPreviewModal
        run={selectedRunForPreview}
        availableRuns={runHistory}
        onSelectRun={(run) => setSelectedRunForPreview(run)}
        onClose={() => setSelectedRunForPreview(null)}
        onOpenStudio={handleOpenRunInStudio}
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
        onDemoLogin={handleDemoLogin}
        onLogoutUser={handleLogoutUser}
        onCreateOrganization={async (name, plan: OrgPlan) => {
          const res = await orgsApi.createOrganization({ name, plan });
          applyOrgSnapshot(res.organization);
          setActiveOrgId(res.organization.id);
          if (res.organization.subscriptionStatus === 'pending') {
            setActionBanner({
              tone: 'success',
              message: `Organization "${res.organization.name}" created. Complete checkout or activate a trial to unlock it.`,
            });
            setTopBarModal('subscription');
          } else {
            setActionBanner({
              tone: 'success',
              message: `Organization "${res.organization.name}" created and activated.`,
            });
            setTopBarModal(null);
          }
        }}
        onSyncOrganization={(org) => {
          applyOrgSnapshot(org);
        }}
        onSyncMembers={(nextMembers) => {
          setMembers(nextMembers);
        }}
        onToggleGoogleConnection={async () => {
          const next = !isGoogleConnected;
          if (!next) {
            await signOutGoogle();
            if (authSession.isAuthenticated) {
              const res = await authApi.googleLink({ connected: false });
              setIsGoogleConnected(res.googleConnected);
              setConnectedEmail(res.googleEmail);
            } else {
              setIsGoogleConnected(false);
              setConnectedEmail(null);
            }
            setActionBanner({
              tone: 'success',
              message: 'Google account disconnected.',
            });
            return;
          }

          const googleIdentity = await signInWithGoogleForGmailTrial();
          if (authSession.isAuthenticated) {
            const res = await authApi.googleLink({
              connected: true,
              googleAccessToken: googleIdentity.googleAccessToken,
              firebaseIdToken: googleIdentity.firebaseIdToken,
            });
            setIsGoogleConnected(res.googleConnected);
            setConnectedEmail(res.googleEmail);
          } else {
            setIsGoogleConnected(true);
            setConnectedEmail(googleIdentity.email);
          }
          setActionBanner({
            tone: 'success',
            message: `Google Workspace connected (${googleIdentity.email}).`,
          });
        }}
        onGmailTrial={handleGmailTrial}
        onNotify={(tone, message) => {
          setActionBanner({ tone, message });
        }}
      />

      <DesktopAppActionPlanModal
        isOpen={isDesktopAppModalOpen}
        onClose={() => setIsDesktopAppModalOpen(false)}
      />

      <ServiceDiagramModal
        spec={zoomedDiagramSpec}
        isDark={isDark}
        onClose={() => setZoomedDiagramSpec(null)}
      />

      {isLogoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm sign out"
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#16181d] p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
                Pending offline entries ({offlineSync.totalPendingCount})
              </h2>
              <p className="text-xs text-[#8E929C] leading-relaxed">
                Some field entries have not been synced yet. They will remain saved locally on this device for your account, and will only be sent after you sign back in.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(false)}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#111317] dark:text-white cursor-pointer"
              >
                Stay signed in
              </button>
              <button
                type="button"
                onClick={() => void performLogoutUser()}
                className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
