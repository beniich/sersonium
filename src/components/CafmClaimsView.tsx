import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  Filter,
  Flame,
  Hammer,
  Layers,
  MapPin,
  MessageSquare,
  Plus,
  Save,
  Search,
  Settings,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
  UserCheck,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CLAIM_STATUS_META,
  type CafmClaim,
  type CafmSettings,
  type ClaimCategory,
  type ClaimImpact,
  type ClaimPriority,
  type ClaimStatus,
  type ClaimUrgency,
  computeClaimsKpis,
  computePriorityFromMatrix,
  formatSlaRemaining,
  isClaimClosed,
  normalizeCafmSettings,
} from '../data/cafmClaims';
import type { OrgMember } from '../data/organizations';
import type { ApprovalItem } from '../types/agent';
import { claimsApi } from '../services/apiClient';

interface CafmClaimsViewProps {
  claims: CafmClaim[];
  cafmSettings?: CafmSettings;
  currentUser: OrgMember | null;
  aiConfigured: boolean;
  onClaimsChange: (claims: CafmClaim[]) => void;
  onApprovalsChange: (approvals: ApprovalItem[]) => void;
  onOpenSettings?: () => void;
  onOpenInventory?: () => void;
  onOpenIngestion?: (targetId: string, mode?: 'import' | 'field') => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
  onAuthError?: (status: number, message: string) => boolean;
}

type SubTab = 'console' | 'kanban' | 'analytics';

const PRIORITY_STYLES: Record<ClaimPriority, string> = {
  P1: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
  P2: 'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/30',
  P3: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
  P4: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/30',
};

const STATUS_STYLES: Record<ClaimStatus, string> = {
  NEW: 'bg-slate-900 text-white dark:bg-white dark:text-[#111317] border-transparent',
  TRIAGED: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  ASSIGNED: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
  IN_PROGRESS: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  ON_HOLD: 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30',
  RESOLVED: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  CLOSED: 'bg-slate-500/12 text-slate-600 dark:text-slate-400 border-slate-400/25',
};

const SLA_STATE_STYLES: Record<'ok' | 'warning' | 'breached' | 'met', string> = {
  ok: 'text-slate-600 dark:text-[#c4c7c9]',
  warning: 'text-amber-700 dark:text-amber-300 font-semibold',
  breached: 'text-rose-600 dark:text-rose-400 font-semibold',
  met: 'text-emerald-600 dark:text-emerald-400 font-medium',
};

const IMPACT_OPTIONS: Array<{ value: ClaimImpact; label: string }> = [
  { value: 'critical', label: 'Critical (Operations halt / Safety)' },
  { value: 'high', label: 'High (Major zone / Multi-occupant)' },
  { value: 'medium', label: 'Medium (Localized asset)' },
  { value: 'low', label: 'Low (Comfort / Cosmetic)' },
];

const URGENCY_OPTIONS: Array<{ value: ClaimUrgency; label: string }> = [
  { value: 'immediate', label: 'Immediate (Response < 15 min)' },
  { value: 'urgent', label: 'Urgent (Within 1 hour)' },
  { value: 'normal', label: 'Normal (Within 24h)' },
  { value: 'planned', label: 'Planned (Scheduled maintenance)' },
];

const WORKFLOW_STAGES: ClaimStatus[] = [
  'NEW',
  'TRIAGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
];

const NEXT_STAGE_MAP: Partial<Record<ClaimStatus, ClaimStatus>> = {
  NEW: 'TRIAGED',
  TRIAGED: 'ASSIGNED',
  ASSIGNED: 'IN_PROGRESS',
  IN_PROGRESS: 'RESOLVED',
  ON_HOLD: 'IN_PROGRESS',
  RESOLVED: 'CLOSED',
};

const CHART_COLORS = ['#EA580C', '#0284C7', '#10B981', '#F59E0B', '#6366F1', '#64748B'];

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CafmClaimsView({
  claims,
  cafmSettings,
  currentUser,
  aiConfigured,
  onClaimsChange,
  onApprovalsChange,
  onOpenSettings,
  onOpenInventory,
  onOpenIngestion,
  onNotify,
  onAuthError,
}: CafmClaimsViewProps) {
  const effectiveSettings = useMemo(
    () => normalizeCafmSettings(cafmSettings),
    [cafmSettings]
  );
  const defaultParams = effectiveSettings.defaults;

  const activeRubriques = useMemo(() => {
    const sorted = [...effectiveSettings.rubriques].sort((a, b) => a.order - b.order);
    const active = sorted.filter((r) => r.active);
    return active.length > 0 ? active : sorted;
  }, [effectiveSettings.rubriques]);

  const activeSites = useMemo(() => {
    const active = effectiveSettings.sites.filter((s) => s.active);
    return active.length > 0 ? active : effectiveSettings.sites;
  }, [effectiveSettings.sites]);

  const activeTeams = useMemo(() => {
    const active = effectiveSettings.teams.filter((t) => t.active);
    return active.length > 0 ? active : effectiveSettings.teams;
  }, [effectiveSettings.teams]);

  const activeSlaRules = effectiveSettings.slaRules;

  const filterCategoryOptions = useMemo(() => {
    const set = new Set<string>(activeRubriques.map((r) => r.name));
    for (const c of claims) set.add(c.category);
    return Array.from(set);
  }, [activeRubriques, claims]);

  const filterSiteOptions = useMemo(() => {
    const set = new Set<string>(activeSites.map((s) => s.siteName));
    for (const c of claims) set.add(c.siteName);
    return Array.from(set);
  }, [activeSites, claims]);

  const [subTab, setSubTab] = useState<SubTab>('console');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | ClaimStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | ClaimPriority>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ClaimCategory>('ALL');
  const [siteFilter, setSiteFilter] = useState<string>('ALL');

  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(
    () => claims[0]?.id ?? null
  );
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Busy flags
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inspector editable draft
  const [draftPriority, setDraftPriority] = useState<ClaimPriority>('P3');
  const [draftTeam, setDraftTeam] = useState<string>('');
  const [draftAssignee, setDraftAssignee] = useState<string>('');
  const [draftEstCost, setDraftEstCost] = useState<string>('0');
  const [draftActCost, setDraftActCost] = useState<string>('0');
  const [draftRootCause, setDraftRootCause] = useState<string>('');
  const [draftResolutionNotes, setDraftResolutionNotes] = useState<string>('');
  const [commentText, setCommentText] = useState<string>('');

  // Create modal state initialized from CAFM defaults
  const defaultSiteConfig = useMemo(
    () =>
      activeSites.find((s) => s.siteName === defaultParams.defaultSite) ?? activeSites[0],
    [activeSites, defaultParams.defaultSite]
  );
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<ClaimCategory>(
    () => defaultParams.defaultCategory || activeRubriques[0]?.name || 'HVAC & Climate Control'
  );
  const [newImpact, setNewImpact] = useState<ClaimImpact>(
    () => defaultParams.defaultImpact
  );
  const [newUrgency, setNewUrgency] = useState<ClaimUrgency>(
    () => defaultParams.defaultUrgency
  );
  const [newSite, setNewSite] = useState<string>(
    () => defaultSiteConfig?.siteName ?? 'Paris-La Défense Campus'
  );
  const [newBuilding, setNewBuilding] = useState<string>(
    () => defaultSiteConfig?.buildings[0] ?? 'Horizon Tower A'
  );
  const [newFloor, setNewFloor] = useState<string>(
    () =>
      defaultSiteConfig?.floors.includes('GF')
        ? 'GF'
        : (defaultSiteConfig?.floors[0] ?? 'GF')
  );
  const [newZone, setNewZone] = useState('');
  const [newAssetTag, setNewAssetTag] = useState('');
  const [newAssetName, setNewAssetName] = useState('');
  const [newTeam, setNewTeam] = useState('');
  const [newEstCost, setNewEstCost] = useState('0');
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (isCreateOpen) return;
    setNewCategory(
      defaultParams.defaultCategory || activeRubriques[0]?.name || 'HVAC & Climate Control'
    );
    setNewImpact(defaultParams.defaultImpact);
    setNewUrgency(defaultParams.defaultUrgency);
    if (defaultParams.defaultSite) {
      setNewSite(defaultParams.defaultSite);
    }
    if (defaultSiteConfig) {
      setNewBuilding(defaultSiteConfig.buildings[0] ?? '');
      setNewFloor(
        defaultSiteConfig.floors.includes('GF')
          ? 'GF'
          : (defaultSiteConfig.floors[0] ?? 'GF')
      );
    }
  }, [
    isCreateOpen,
    activeRubriques,
    defaultParams.defaultCategory,
    defaultParams.defaultSite,
    defaultParams.defaultImpact,
    defaultParams.defaultUrgency,
    defaultSiteConfig,
  ]);

  const kpis = useMemo(() => computeClaimsKpis(claims), [claims]);

  const filteredClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return claims.filter((c) => {
      if (statusFilter === 'OPEN' && isClaimClosed(c.status)) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'OPEN' && c.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'ALL' && c.priority !== priorityFilter) return false;
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      if (siteFilter !== 'ALL' && c.siteName !== siteFilter) return false;
      if (q) {
        const hay = [
          c.reference,
          c.workOrderId ?? '',
          c.title,
          c.description,
          c.building,
          c.siteName,
          c.assetTag,
          c.assetName,
          c.assigneeName ?? '',
          c.assigneeTeam ?? '',
          c.requesterName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [claims, searchQuery, statusFilter, priorityFilter, categoryFilter, siteFilter]);

  const selectedClaim = useMemo(() => {
    if (!claims.length) return null;
    if (selectedClaimId) {
      const exact = claims.find((c) => c.id === selectedClaimId);
      if (exact) return exact;
    }
    return filteredClaims[0] ?? claims[0] ?? null;
  }, [claims, filteredClaims, selectedClaimId]);

  useEffect(() => {
    if (!selectedClaim) return;
    setDraftPriority(selectedClaim.priority);
    setDraftTeam(selectedClaim.assigneeTeam ?? '');
    setDraftAssignee(selectedClaim.assigneeName ?? '');
    setDraftEstCost(String(selectedClaim.estimatedCostEur ?? 0));
    setDraftActCost(String(selectedClaim.actualCostEur ?? 0));
    setDraftRootCause(selectedClaim.rootCause ?? '');
    setDraftResolutionNotes(selectedClaim.resolutionNotes ?? '');
    setConfirmDeleteId(null);
  }, [selectedClaim?.id, selectedClaim?.updatedAt]);

  const selectedSiteMeta = useMemo(
    () => activeSites.find((s) => s.siteName === newSite) ?? activeSites[0],
    [activeSites, newSite]
  );

  const selectedRubriqueMeta = useMemo(
    () => activeRubriques.find((r) => r.name === newCategory) ?? null,
    [activeRubriques, newCategory]
  );

  const computedMatrixPriority = useMemo(
    () => computePriorityFromMatrix(newImpact, newUrgency),
    [newImpact, newUrgency]
  );

  const canDelete = currentUser?.role === 'Owner' || currentUser?.role === 'Admin';

  const handleApiError = (err: unknown, fallback: string) => {
    const errObj = err as { status?: number; message?: string };
    const message = errObj?.message || fallback;
    if (errObj?.status && onAuthError?.(errObj.status, message)) {
      return;
    }
    onNotify('error', message);
  };

  const handleCreateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!newTitle.trim()) {
      setCreateError('Please enter a subject for the claim.');
      return;
    }
    const matchedTeam = activeTeams.find((t) => t.team === newTeam);
    setBusyAction('create');
    try {
      const res = await claimsApi.create({
        title: newTitle.trim(),
        description: newDescription.trim(),
        category: newCategory,
        impact: newImpact,
        urgency: newUrgency,
        priority: computedMatrixPriority,
        siteName: newSite,
        building: newBuilding,
        floor: newFloor,
        zone: newZone.trim() || 'General Zone',
        assetTag: newAssetTag.trim() || 'AST-CAFM-NEW',
        assetName: newAssetName.trim() || 'Building Equipment',
        assigneeTeam: matchedTeam ? matchedTeam.team : null,
        assigneeName: matchedTeam ? matchedTeam.lead : null,
        estimatedCostEur: Math.max(0, Number(newEstCost) || 0),
      });
      onClaimsChange(res.claims);
      setSelectedClaimId(res.claim.id);
      setIsCreateOpen(false);
      setNewTitle('');
      setNewDescription('');
      setNewZone('');
      setNewAssetTag('');
      setNewAssetName('');
      setNewTeam('');
      setNewEstCost('0');
      onNotify(
        'success',
        `Claim ${res.claim.reference} recorded (${res.claim.priority}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error creating claim.';
      setCreateError(msg);
      handleApiError(err, msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleTransition = async (claim: CafmClaim, nextStatus: ClaimStatus) => {
    if (busyAction) return;
    setBusyAction(`transition-${claim.id}`);
    try {
      const res = await claimsApi.transition(claim.id, {
        status: nextStatus,
        rootCause: selectedClaim?.id === claim.id ? draftRootCause : undefined,
        resolutionNotes: selectedClaim?.id === claim.id ? draftResolutionNotes : undefined,
        actualCostEur:
          selectedClaim?.id === claim.id
            ? Math.max(0, Number(draftActCost) || 0)
            : undefined,
      });
      onClaimsChange(res.claims);
      onNotify(
        'success',
        `${claim.reference} -> ${CLAIM_STATUS_META[nextStatus].label}`
      );
    } catch (err) {
      handleApiError(err, 'Unable to update status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveInspector = async () => {
    if (!selectedClaim || busyAction) return;
    setBusyAction('save');
    try {
      const res = await claimsApi.update(selectedClaim.id, {
        priority: draftPriority,
        assigneeTeam: draftTeam.trim() || null,
        assigneeName: draftAssignee.trim() || null,
        estimatedCostEur: Math.max(0, Number(draftEstCost) || 0),
        actualCostEur: Math.max(0, Number(draftActCost) || 0),
        rootCause: draftRootCause,
        resolutionNotes: draftResolutionNotes,
      });
      onClaimsChange(res.claims);
      onNotify('success', `Record ${selectedClaim.reference} updated.`);
    } catch (err) {
      handleApiError(err, 'Failed to update record.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateWorkOrder = async (claim: CafmClaim) => {
    if (busyAction) return;
    setBusyAction(`wo-${claim.id}`);
    try {
      const res = await claimsApi.createWorkOrder(claim.id, {
        assigneeTeam: draftTeam || claim.assigneeTeam || undefined,
        assigneeName: draftAssignee || claim.assigneeName || undefined,
        estimatedCostEur: Math.max(0, Number(draftEstCost) || claim.estimatedCostEur || 0),
      });
      onClaimsChange(res.claims);
      onApprovalsChange(res.approvals);
      onNotify(
        'success',
        `Work order ${res.workOrderId} generated for ${claim.reference}.`
      );
    } catch (err) {
      handleApiError(err, 'Failed to generate Work Order.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleEscalation = async (claim: CafmClaim) => {
    if (busyAction) return;
    setBusyAction('escalate');
    try {
      const res = await claimsApi.update(claim.id, {
        escalated: !claim.escalated,
      });
      onClaimsChange(res.claims);
      onNotify(
        'success',
        !claim.escalated
          ? `${claim.reference} escalated to management on-call.`
          : `Escalation cleared on ${claim.reference}.`
      );
    } catch (err) {
      handleApiError(err, 'Failed to update escalation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSetCsat = async (claim: CafmClaim, rating: number) => {
    if (busyAction) return;
    setBusyAction('csat');
    try {
      const res = await claimsApi.update(claim.id, { csatRating: rating });
      onClaimsChange(res.claims);
      onNotify('success', `CSAT rating ${rating}/5 saved.`);
    } catch (err) {
      handleApiError(err, 'Failed to save CSAT rating.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunAiTriage = async (claim: CafmClaim) => {
    if (busyAction) return;
    setBusyAction('ai-triage');
    try {
      const res = await claimsApi.runAiTriage(claim.id);
      onClaimsChange(res.claims);
      onNotify(
        'success',
        `AI triage completed for ${claim.reference} (${res.triage.recommendedPriority}).`
      );
    } catch (err) {
      handleApiError(err, 'AI triage unavailable.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClaim || !commentText.trim() || busyAction) return;
    setBusyAction('comment');
    try {
      const res = await claimsApi.addComment(selectedClaim.id, commentText.trim());
      onClaimsChange(res.claims);
      setCommentText('');
    } catch (err) {
      handleApiError(err, 'Unable to add comment.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteClaim = async (claim: CafmClaim) => {
    if (busyAction) return;
    setBusyAction('delete');
    try {
      const res = await claimsApi.remove(claim.id);
      onClaimsChange(res.claims);
      setSelectedClaimId(res.claims[0]?.id ?? null);
      setConfirmDeleteId(null);
      onNotify('success', `Claim ${claim.reference} deleted.`);
    } catch (err) {
      handleApiError(err, 'Unable to delete claim.');
    } finally {
      setBusyAction(null);
    }
  };

  // Analytics datasets
  const categoryChartData = useMemo(() => {
    const counts = new Map<string, { name: string; total: number; open: number }>();
    for (const c of claims) {
      const short = c.category.split('&')[0].trim();
      const row = counts.get(short) ?? { name: short, total: 0, open: 0 };
      row.total += 1;
      if (!isClaimClosed(c.status)) row.open += 1;
      counts.set(short, row);
    }
    return Array.from(counts.values()).sort((a, b) => b.total - a.total);
  }, [claims]);

  const statusChartData = useMemo(() => {
    return WORKFLOW_STAGES.map((st, index) => ({
      name: CLAIM_STATUS_META[st].label,
      value: claims.filter((c) => c.status === st).length,
      color: CHART_COLORS[index % CHART_COLORS.length],
    })).filter((d) => d.value > 0);
  }, [claims]);

  const siteBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { siteName: string; total: number; open: number; workOrders: number; costEur: number }
    >();
    for (const c of claims) {
      const cur = map.get(c.siteName) ?? {
        siteName: c.siteName,
        total: 0,
        open: 0,
        workOrders: 0,
        costEur: 0,
      };
      cur.total += 1;
      if (!isClaimClosed(c.status)) cur.open += 1;
      if (c.workOrderId) cur.workOrders += 1;
      cur.costEur += c.actualCostEur > 0 ? c.actualCostEur : c.estimatedCostEur;
      map.set(c.siteName, cur);
    }
    return Array.from(map.values());
  }, [claims]);

  const kanbanColumns: Array<{
    id: string;
    title: string;
    statuses: ClaimStatus[];
  }> = [
    { id: 'new', title: 'New (Intake)', statuses: ['NEW'] },
    { id: 'assigned', title: 'Triaged & Assigned', statuses: ['TRIAGED', 'ASSIGNED'] },
    { id: 'progress', title: 'In Progress', statuses: ['IN_PROGRESS'] },
    { id: 'hold', title: 'On Hold (Parts / Vendor)', statuses: ['ON_HOLD'] },
    { id: 'done', title: 'Resolved & Closed', statuses: ['RESOLVED', 'CLOSED'] },
  ];

  return (
    <div className="space-y-4 pb-6" data-testid="cafm-claims-view">
      {/* Top KPI Strip (IBM Maximo Work Center KPIs) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
            <span>Open Claims</span>
            <ClipboardList className="w-4 h-4 text-[#EA580C]" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {kpis.openCount}
            </span>
            <span className="text-[11px] text-[#8E929C] font-mono tabular-nums">
              {kpis.p1OpenCount} Critical P1 · /{kpis.totalCount}
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
            <span>SLA Compliance</span>
            <Clock className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {kpis.slaCompliancePct}%
            </span>
            <span
              className={`text-[11px] font-mono tabular-nums ${
                kpis.slaBreachedCount > 0
                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {kpis.slaBreachedCount > 0
                ? `${kpis.slaBreachedCount} overdue`
                : '0 breaches'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
            <span>Average MTTR</span>
            <CheckCircle2 className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {kpis.avgResolutionHours > 0 ? `${kpis.avgResolutionHours}h` : '—'}
            </span>
            <span className="text-[11px] text-[#8E929C] font-mono">
              Mean time to resolve
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
            <span>Work Orders (WO)</span>
            <Wrench className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {kpis.workOrdersCount}
            </span>
            <span className="text-[11px] text-[#8E929C] font-mono tabular-nums">
              €{(kpis.totalActualCostEur || kpis.totalEstimatedCostEur).toLocaleString('en-US')} committed
            </span>
          </div>
        </div>
      </div>

      {/* Sub-navigation & IBM Filter Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="CAFM Claims Manager views"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06]"
          >
            {(
              [
                { id: 'console', label: 'Claims Console' },
                { id: 'kanban', label: 'SLA Kanban Board' },
                { id: 'analytics', label: 'Analytics & SLA' },
              ] as Array<{ id: SubTab; label: string }>
            ).map((tab) => {
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSubTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    active
                      ? 'bg-white dark:bg-[#282a2d] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-[#8E929C] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenInventory && (
              <button
                type="button"
                onClick={onOpenInventory}
                data-testid="open-inventory-from-claims-button"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-[#e2e2e6] text-xs font-semibold transition cursor-pointer"
              >
                <Warehouse className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Stock &amp; Inventory</span>
              </button>
            )}
            {onOpenIngestion && (
              <button
                type="button"
                onClick={() => onOpenIngestion('native:cafm-claims', 'import')}
                data-testid="open-ingestion-from-claims-button"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-[#e2e2e6] text-xs font-semibold transition cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Import</span>
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                data-testid="open-cafm-settings-button"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-[#e2e2e6] text-xs font-semibold transition cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>CAFM Settings</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              data-testid="new-claim-button"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Claim</span>
            </button>
          </div>
        </div>

        {subTab !== 'analytics' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            <div className="relative lg:col-span-4">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#8E929C]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search SR-, WO-, asset AST-, building..."
                aria-label="Search claims"
                className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-[#8E929C] focus:outline-none focus:border-slate-400 dark:focus:border-white/25"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | 'OPEN' | ClaimStatus)
                }
                aria-label="Filter by status"
                className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6] focus:outline-none"
              >
                <option value="ALL">All statuses ({claims.length})</option>
                <option value="OPEN">Open ({kpis.openCount})</option>
                {WORKFLOW_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {CLAIM_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={priorityFilter}
                onChange={(e) =>
                  setPriorityFilter(e.target.value as 'ALL' | ClaimPriority)
                }
                aria-label="Filter by priority"
                className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6] focus:outline-none"
              >
                <option value="ALL">All priorities</option>
                {(['P1', 'P2', 'P3', 'P4'] as ClaimPriority[]).map((prio) => (
                  <option key={prio} value={prio}>
                    {activeSlaRules[prio].label} ({activeSlaRules[prio].resolutionHours}h)
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'ALL' | ClaimCategory)
                }
                aria-label="Filter by category / trade"
                className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6] focus:outline-none"
              >
                <option value="ALL">All categories</option>
                {filterCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                aria-label="Filter by site"
                className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6] focus:outline-none"
              >
                <option value="ALL">All sites</option>
                {filterSiteOptions.map((siteName) => (
                  <option key={siteName} value={siteName}>
                    {siteName}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* TAB 1: CLAIMS CONSOLE (IBM Work Center Master-Detail) */}
      {subTab === 'console' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Master Claims Grid */}
          <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>Service Requests Queue ({filteredClaims.length})</span>
              </span>
              {(searchQuery ||
                statusFilter !== 'ALL' ||
                priorityFilter !== 'ALL' ||
                categoryFilter !== 'ALL' ||
                siteFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                    setPriorityFilter('ALL');
                    setCategoryFilter('ALL');
                    setSiteFilter('ALL');
                  }}
                  className="text-[11px] font-medium text-[#EA580C] hover:underline"
                >
                  Reset filters
                </button>
              )}
            </div>

            {filteredClaims.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Filter className="w-8 h-8 mx-auto text-[#8E929C]/60" />
                <div className="text-sm font-semibold text-slate-800 dark:text-white">
                  No claims match the active filters
                </div>
                <p className="text-xs text-[#8E929C]">
                  Create a new CAFM ticket or reset your search criteria.
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="px-3.5 py-1.5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold"
                  >
                    Create Claim
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] bg-slate-50/70 dark:bg-[#16181d]/70">
                      <th className="py-2.5 pl-4 pr-2">Ref / WO</th>
                      <th className="py-2.5 px-2">Subject &amp; Location</th>
                      <th className="py-2.5 px-2">Priority</th>
                      <th className="py-2.5 px-2">SLA Due</th>
                      <th className="py-2.5 pl-2 pr-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                    {filteredClaims.map((claim) => {
                      const isSelected = selectedClaim?.id === claim.id;
                      const sla = formatSlaRemaining(claim);
                      return (
                        <tr
                          key={claim.id}
                          onClick={() => setSelectedClaimId(claim.id)}
                          data-testid={`claim-row-${claim.reference}`}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-orange-50/70 dark:bg-white/[0.06]'
                              : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="py-3 pl-4 pr-2 align-top whitespace-nowrap">
                            <div className="font-mono font-semibold text-[11px] text-slate-900 dark:text-white flex items-center gap-1">
                              <span>{claim.reference}</span>
                              {claim.escalated && (
                                <Flame
                                  className="w-3 h-3 text-rose-500 shrink-0"
                                  aria-label="Escalated"
                                />
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-[#8E929C] mt-0.5">
                              {claim.workOrderId ? claim.workOrderId : 'No WO'}
                            </div>
                          </td>

                          <td className="py-3 px-2 align-top min-w-[200px]">
                            <div className="font-medium text-slate-900 dark:text-white line-clamp-1">
                              {claim.title}
                            </div>
                            <div className="text-[11px] text-[#8E929C] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                {claim.building} · {claim.floor}
                              </span>
                              <span className="font-mono text-[10px]">
                                {claim.assetTag}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-2 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${PRIORITY_STYLES[claim.priority]}`}
                            >
                              {claim.priority}
                            </span>
                            <div className="text-[10px] text-[#8E929C] mt-0.5 truncate max-w-[115px]">
                              {claim.category}
                            </div>
                          </td>

                          <td className="py-3 px-2 align-top whitespace-nowrap">
                            <span className={`font-mono text-[11px] tabular-nums ${SLA_STATE_STYLES[sla.state]}`}>
                              {sla.label}
                            </span>
                            <div className="text-[10px] text-[#8E929C] mt-0.5 truncate max-w-[110px]">
                              {claim.assigneeName || 'Unassigned'}
                            </div>
                          </td>

                          <td className="py-3 pl-2 pr-4 align-top text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${STATUS_STYLES[claim.status]}`}
                            >
                              {CLAIM_STATUS_META[claim.status].label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right IBM Record Inspector Drawer */}
          <div className="xl:col-span-5 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-4">
            {!selectedClaim ? (
              <div className="py-12 text-center text-xs text-[#8E929C]">
                Select a claim from the list to open the IBM CAFM technical record.
              </div>
            ) : (
              <>
                {/* Inspector Header */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {selectedClaim.reference}
                      </span>
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${PRIORITY_STYLES[selectedClaim.priority]}`}
                      >
                        {selectedClaim.priority}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold ${STATUS_STYLES[selectedClaim.status]}`}
                      >
                        {CLAIM_STATUS_META[selectedClaim.status].label}
                      </span>
                      {selectedClaim.workOrderId && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] border border-slate-200 dark:border-white/[0.08] font-mono text-[10px] font-semibold text-slate-800 dark:text-white">
                          <Wrench className="w-3 h-3 text-[#EA580C]" />
                          {selectedClaim.workOrderId}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {selectedClaim.title}
                    </h3>
                    <div className="text-[11px] text-[#8E929C] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {selectedClaim.siteName} · {selectedClaim.building} ({selectedClaim.floor})
                      </span>
                      <span className="font-mono text-[10px] text-slate-600 dark:text-[#c4c7c9]">
                        {selectedClaim.assetTag} · {selectedClaim.assetName}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleEscalation(selectedClaim)}
                      disabled={Boolean(busyAction)}
                      title="Toggle management escalation"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                        selectedClaim.escalated
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                          : 'bg-slate-50 dark:bg-[#16181d] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-[#c4c7c9] hover:border-slate-300'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>{selectedClaim.escalated ? 'Escalated' : 'Escalate'}</span>
                    </button>

                    {!selectedClaim.workOrderId && (
                      <button
                        type="button"
                        onClick={() => handleGenerateWorkOrder(selectedClaim)}
                        disabled={Boolean(busyAction)}
                        data-testid="generate-wo-button"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#DC4E07] text-white text-[11px] font-semibold transition cursor-pointer disabled:opacity-60"
                      >
                        <Hammer className="w-3.5 h-3.5" />
                        <span>Generate WO</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Workflow Lifecycle Stepper */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E929C]">
                    CAFM Workflow Lifecycle
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {WORKFLOW_STAGES.map((st) => {
                      const isCurrent = selectedClaim.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={Boolean(busyAction) || isCurrent}
                          onClick={() => handleTransition(selectedClaim, st)}
                          data-testid={`transition-${st}`}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition ${
                            isCurrent
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-[#111317] border-transparent font-semibold'
                              : 'bg-slate-50 dark:bg-[#16181d] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#c4c7c9] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer'
                          }`}
                        >
                          {CLAIM_STATUS_META[st].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Description & Requester */}
                <div className="rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] p-3 space-y-1.5">
                  <p className="text-xs text-slate-700 dark:text-[#d6d8dd] leading-relaxed">
                    {selectedClaim.description || 'No detailed description provided.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-[#8E929C] font-mono">
                    <span>
                      Requester: {selectedClaim.requesterName} ({selectedClaim.zone})
                    </span>
                    <span>Created {formatShortDate(selectedClaim.createdAt)}</span>
                  </div>
                </div>

                {/* IBM / Gemini AI Triage Card */}
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#16181d] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      <Cpu className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>CMMS AI Diagnostics &amp; Triage</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRunAiTriage(selectedClaim)}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#23252a] text-[11px] font-semibold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3 text-[#EA580C]" />
                      <span>
                        {busyAction === 'ai-triage'
                          ? 'Analyzing...'
                          : selectedClaim.aiTriage
                            ? 'Re-run AI'
                            : 'Analyze with AI'}
                      </span>
                    </button>
                  </div>

                  {selectedClaim.aiTriage ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-mono font-bold ${PRIORITY_STYLES[selectedClaim.aiTriage.recommendedPriority]}`}
                        >
                          Rec {selectedClaim.aiTriage.recommendedPriority}
                        </span>
                        <span className="font-medium text-slate-700 dark:text-[#e2e2e6]">
                          {selectedClaim.aiTriage.recommendedTrade}
                        </span>
                        <span className="font-mono text-[#8E929C]">
                          · ~{selectedClaim.aiTriage.estimatedHours}h est.
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-[#c4c7c9]">
                        <strong className="text-slate-800 dark:text-white">Probable Cause:</strong>{' '}
                        {selectedClaim.aiTriage.probableCause}
                      </p>
                      <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-[#c4c7c9]">
                        {selectedClaim.aiTriage.checklist.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="font-mono text-[#EA580C]">✓</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#8E929C]">
                      {aiConfigured
                        ? 'Run Gemini AI triage to identify probable root cause, recommended trade, and safety checklist.'
                        : 'Manual mode active (GEMINI_API_KEY not configured on server).'}
                    </p>
                  )}
                </div>

                {/* Editable Dispatch, Costs & Root Cause */}
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                        Technical Team
                      </label>
                      <select
                        value={draftTeam}
                        onChange={(e) => {
                          const nextTeam = e.target.value;
                          setDraftTeam(nextTeam);
                          const matched = activeTeams.find((t) => t.team === nextTeam);
                          if (matched) setDraftAssignee(matched.lead);
                        }}
                        className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                      >
                        <option value="">Unassigned</option>
                        {draftTeam && !activeTeams.some((t) => t.team === draftTeam) && (
                          <option value={draftTeam}>{draftTeam} (archived)</option>
                        )}
                        {activeTeams.map((t) => (
                          <option key={t.id} value={t.team}>
                            {t.team}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                        Lead Technician
                      </label>
                      <input
                        type="text"
                        value={draftAssignee}
                        onChange={(e) => setDraftAssignee(e.target.value)}
                        placeholder="Technician name"
                        className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                        SLA Priority
                      </label>
                      <select
                        value={draftPriority}
                        disabled={!effectiveSettings.allowManualPriorityOverride}
                        title={
                          effectiveSettings.allowManualPriorityOverride
                            ? 'Change SLA priority'
                            : 'Manual priority override locked by Superadmin'
                        }
                        onChange={(e) => setDraftPriority(e.target.value as ClaimPriority)}
                        className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none disabled:opacity-60"
                      >
                        {(['P1', 'P2', 'P3', 'P4'] as ClaimPriority[]).map((prio) => (
                          <option key={prio} value={prio}>
                            {prio} ({activeSlaRules[prio].resolutionHours}h)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                        Est. Cost (€)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draftEstCost}
                        onChange={(e) => setDraftEstCost(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                        Actual Cost (€)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draftActCost}
                        onChange={(e) => setDraftActCost(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                      Identified Root Cause
                    </label>
                    <input
                      type="text"
                      value={draftRootCause}
                      onChange={(e) => setDraftRootCause(e.target.value)}
                      placeholder="e.g., Seized 3-way valve, RCD circuit breaker..."
                      className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                      Intervention &amp; Resolution Notes
                    </label>
                    <textarea
                      rows={2}
                      value={draftResolutionNotes}
                      onChange={(e) => setDraftResolutionNotes(e.target.value)}
                      placeholder="Work performed, commissioning & service restoration tests..."
                      className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none resize-none"
                    />
                  </div>

                  {isClaimClosed(selectedClaim.status) && (
                    <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] px-3 py-2">
                      <span className="text-[11px] font-medium text-slate-700 dark:text-[#c4c7c9]">
                        Occupant Satisfaction (CSAT)
                      </span>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((score) => {
                          const filled = (selectedClaim.csatRating ?? 0) >= score;
                          return (
                            <button
                              key={score}
                              type="button"
                              onClick={() => handleSetCsat(selectedClaim, score)}
                              aria-label={`Rate ${score} out of 5`}
                              className="p-0.5 hover:scale-110 transition"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  filled
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300 dark:text-white/20'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {canDelete ? (
                      confirmDeleteId === selectedClaim.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteClaim(selectedClaim)}
                            disabled={Boolean(busyAction)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg text-[11px] text-[#8E929C] hover:text-slate-900 dark:hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(selectedClaim.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={handleSaveInspector}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{busyAction === 'save' ? 'Saving...' : 'Save'}</span>
                    </button>
                  </div>
                </div>

                {/* Activity Log & Comments */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Activity Log &amp; Audit ({selectedClaim.history.length})</span>
                  </div>

                  <form onSubmit={handleAddComment} className="flex gap-2">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Add technician or occupant follow-up note..."
                      className="flex-1 bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!commentText.trim() || Boolean(busyAction)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-[#111317] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Post
                    </button>
                  </form>

                  <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                    {selectedClaim.history.map((evt) => (
                      <div
                        key={evt.id}
                        className="rounded-xl bg-slate-50/80 dark:bg-[#16181d] border border-slate-100 dark:border-white/[0.05] px-3 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#8E929C] font-mono">
                          <span className="font-sans font-semibold text-slate-700 dark:text-[#e2e2e6]">
                            {evt.actor}
                          </span>
                          <span>{formatShortDate(evt.at)}</span>
                        </div>
                        <p className="mt-0.5 text-slate-700 dark:text-[#c4c7c9] leading-snug">
                          {evt.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: KANBAN SLA */}
      {subTab === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-start">
          {kanbanColumns.map((col) => {
            const colClaims = filteredClaims.filter((c) => col.statuses.includes(c.status));
            return (
              <div
                key={col.id}
                className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-white/[0.06]">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {col.title}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#8E929C] tabular-nums">
                    {colClaims.length}
                  </span>
                </div>

                <div className="space-y-2">
                  {colClaims.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-[#8E929C]">
                      No tickets
                    </div>
                  ) : (
                    colClaims.map((claim) => {
                      const sla = formatSlaRemaining(claim);
                      const nextStage = NEXT_STAGE_MAP[claim.status];
                      return (
                        <div
                          key={claim.id}
                          className="rounded-xl bg-slate-50/80 dark:bg-[#16181d] border border-slate-200/80 dark:border-white/[0.06] p-2.5 space-y-2 hover:border-slate-300 dark:hover:border-white/20 transition"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-slate-700 dark:text-[#e2e2e6]">
                              {claim.reference}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${PRIORITY_STYLES[claim.priority]}`}
                            >
                              {claim.priority}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClaimId(claim.id);
                              setSubTab('console');
                            }}
                            className="text-left text-xs font-semibold text-slate-900 dark:text-white hover:text-[#EA580C] line-clamp-2 transition"
                          >
                            {claim.title}
                          </button>

                          <div className="text-[10px] text-[#8E929C] flex items-center justify-between gap-1">
                            <span className="truncate">
                              {claim.building} · {claim.floor}
                            </span>
                            <span className={`font-mono shrink-0 ${SLA_STATE_STYLES[sla.state]}`}>
                              {sla.label}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-200/60 dark:border-white/[0.05]">
                            <span className="text-[10px] font-mono text-[#8E929C] truncate">
                              {claim.workOrderId || claim.assigneeName || 'Pending'}
                            </span>
                            {nextStage && (
                              <button
                                type="button"
                                onClick={() => handleTransition(claim, nextStage)}
                                disabled={Boolean(busyAction)}
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#EA580C] hover:underline shrink-0 cursor-pointer"
                              >
                                <span>{CLAIM_STATUS_META[nextStage].shortLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: ANALYTICS & SLA */}
      {subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E929C]">
                  Volume by Trade Category (Total vs Open)
                </h3>
                <Building2 className="w-4 h-4 text-[#EA580C]" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8E929C' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#8E929C' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#16181d',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '10px',
                        fontSize: '11px',
                        color: '#fff',
                      }}
                    />
                    <Bar dataKey="total" name="Total" fill="#0284C7" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="open" name="Open" fill="#EA580C" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E929C]">
                  Breakdown by Workflow Status
                </h3>
                <UserCheck className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {statusChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#16181d',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '10px',
                        fontSize: '11px',
                        color: '#fff',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Site Breakdown + SLA Policy Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E929C]">
                Breakdown by Property Site
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[10px] uppercase text-[#8E929C]">
                      <th className="py-2">Site</th>
                      <th className="py-2 text-right">Total</th>
                      <th className="py-2 text-right">Open</th>
                      <th className="py-2 text-right">WO Issued</th>
                      <th className="py-2 text-right">Budget (€)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                    {siteBreakdown.map((row) => (
                      <tr key={row.siteName}>
                        <td className="py-2 font-medium text-slate-900 dark:text-white">
                          {row.siteName}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">{row.total}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{row.open}</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {row.workOrders}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          €{row.costEur.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E929C]">
                  Contractual SLA Matrix (Superadmin Configured)
                </h3>
                <span className="text-[11px] font-mono text-[#8E929C]">
                  WO Threshold: €{effectiveSettings.approvalThresholdEur.toLocaleString('en-US')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {(['P1', 'P2', 'P3', 'P4'] as ClaimPriority[]).map((prio) => {
                  const cfg = activeSlaRules[prio];
                  const count = claims.filter((c) => c.priority === prio).length;
                  return (
                    <div
                      key={prio}
                      className="rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${PRIORITY_STYLES[prio]}`}
                        >
                          {cfg.label}
                        </span>
                        <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                          {count}
                        </span>
                      </div>
                      <div className="mt-2 text-[11px] text-[#8E929C] font-mono">
                        Response: {cfg.responseMinutes} min · Resolution:{' '}
                        {cfg.resolutionHours}h
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATE CLAIM MODAL (IBM Service Request Wizard) */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setIsCreateOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="New CAFM Claim"
            className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#EA580C]">
                  IBM TRIRIGA / MAXIMO WORK CENTER
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  New Service Request / CAFM Claim
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg text-[#8E929C] hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateClaim} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                  Claim Subject *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Chiller unit AHU-02 failure in North wing"
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#EA580C]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                  Technical Description &amp; Symptoms
                </label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Describe the observed issue, occupant impact, or BMS fault code..."
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#EA580C] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Site
                  </label>
                  <select
                    value={newSite}
                    onChange={(e) => {
                      const next = e.target.value;
                      setNewSite(next);
                      const found = activeSites.find((s) => s.siteName === next);
                      if (found) {
                        setNewBuilding(found.buildings[0] ?? '');
                        setNewFloor(found.floors[0] ?? 'GF');
                      }
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {defaultParams.defaultSite &&
                      !activeSites.some((s) => s.siteName === defaultParams.defaultSite) && (
                        <option value={defaultParams.defaultSite}>
                          {defaultParams.defaultSite}
                        </option>
                      )}
                    {activeSites.map((s) => (
                      <option key={s.id} value={s.siteName}>
                        {s.siteName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Building
                  </label>
                  <select
                    value={newBuilding}
                    onChange={(e) => setNewBuilding(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {(selectedSiteMeta?.buildings ?? []).map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Level / Floor
                  </label>
                  <select
                    value={newFloor}
                    onChange={(e) => setNewFloor(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {(selectedSiteMeta?.floors ?? []).map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Zone / Room
                  </label>
                  <input
                    type="text"
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    placeholder="e.g., North Server Room"
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Asset Tag
                  </label>
                  <input
                    type="text"
                    value={newAssetTag}
                    onChange={(e) => setNewAssetTag(e.target.value)}
                    placeholder="e.g., AST-HVAC-CTA-02"
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Category / Trade
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as ClaimCategory)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {defaultParams.defaultCategory &&
                      !activeRubriques.some((r) => r.name === defaultParams.defaultCategory) && (
                        <option value={defaultParams.defaultCategory}>
                          {defaultParams.defaultCategory}
                        </option>
                      )}
                    {activeRubriques.map((rub) => (
                      <option key={rub.id} value={rub.name}>
                        {rub.code ? `[${rub.code}] ` : ''}
                        {rub.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Interactive Impact x Urgency Priority Matrix */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-800 dark:text-white">
                    SLA Priority Matrix (Impact × Urgency)
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border text-xs font-mono font-bold ${PRIORITY_STYLES[computedMatrixPriority]}`}
                    >
                      {activeSlaRules[computedMatrixPriority].label}
                    </span>
                    <span className="text-[11px] font-mono text-[#8E929C]">
                      Resp. {activeSlaRules[computedMatrixPriority].responseMinutes}m · Resol.{' '}
                      {selectedRubriqueMeta?.slaOverrideHours ??
                        defaultParams.defaultSlaHours ??
                        activeSlaRules[computedMatrixPriority].resolutionHours}
                      h
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                      Operational Impact
                    </label>
                    <select
                      value={newImpact}
                      onChange={(e) => setNewImpact(e.target.value as ClaimImpact)}
                      className="w-full bg-white dark:bg-[#23252a] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    >
                      {IMPACT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                      Urgency
                    </label>
                    <select
                      value={newUrgency}
                      onChange={(e) => setNewUrgency(e.target.value as ClaimUrgency)}
                      className="w-full bg-white dark:bg-[#23252a] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    >
                      {URGENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Immediate Assignment (optional)
                  </label>
                  <select
                    value={newTeam}
                    onChange={(e) => setNewTeam(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="">
                      {selectedRubriqueMeta?.defaultTeam
                        ? `Auto by category (${selectedRubriqueMeta.defaultTeam})`
                        : defaultParams.defaultTeam
                          ? `Auto by default (${defaultParams.defaultTeam})`
                          : 'Leave pending triage'}
                    </option>
                    {activeTeams.map((t) => (
                      <option key={t.id} value={t.team}>
                        {t.team} ({t.lead})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] mb-1">
                    Estimated Cost (€)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newEstCost}
                    onChange={(e) => setNewEstCost(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-[#c4c7c9] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction === 'create'}
                  data-testid="submit-create-claim"
                  className="px-5 py-2 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'create' ? 'Creating...' : 'Create Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
