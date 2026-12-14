import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Bot,
  X,
  ChevronsDownUp,
  ChevronsUpDown,
  Server,
  RefreshCw,
  Brain,
  Activity,
  AlertTriangle,
  Gauge,
  CheckCircle2,
  Clock,
  Play,
  ShieldCheck,
  Sparkles,
  Wrench,
  LayoutGrid,
  Table,
  ArrowUpDown,
  BarChart3,
  Box,
} from 'lucide-react';
import { ThreeBimTwinViewer } from './ThreeBimTwinViewer';
import type { EnrichedSensoriumService } from '../../utils/servicesAnalytics';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  SENSORIUM_MODE_PILLS,
  SENSORIUM_RUBRIQUES,
  SENSORIUM_TOTAL_SERVICES,
} from '../../data/sensoriumCatalog';
import { filterSensoriumRubriques } from '../../utils/orchestrator';
import {
  servicesApi,
  type LiveServiceProbe,
  type ServiceStatsSummary,
} from '../../services/orbitApiClient';
import type {
  Group,
  OperationalActionPlan,
  SensoriumRubrique,
  ServiceReflection,
} from '../../types/agent';
import { RubriqueIcon } from './RubriqueIcon';

interface ServicesCatalogViewProps {
  organizationName?: string;
  groups: Group[];
  selectedRubriqueId: string | null;
  selectedPillar: SensoriumRubrique['pillar'] | null;
  onSelectRubrique: (rubriqueId: string | null) => void;
  onSelectPillar: (pillar: SensoriumRubrique['pillar'] | null) => void;
  onOpenOrbit: () => void;
  onInspectAgent: (agentId: string) => void;
  onDegradedStatusChange?: (hasDegraded: boolean) => void;
}

const PHASE_LABELS: Record<string, string> = {
  observation: '1. Observation',
  correlation: '2. Corrélation',
  risk: '3. Évaluation du risque',
  recommendation: '4. Recommandation',
};

export function ServicesCatalogView({
  organizationName,
  groups,
  selectedRubriqueId,
  selectedPillar,
  onSelectRubrique,
  onSelectPillar,
  onOpenOrbit,
  onInspectAgent,
  onDegradedStatusChange,
}: ServicesCatalogViewProps) {
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    if (selectedRubriqueId) return new Set([selectedRubriqueId]);
    return new Set([SENSORIUM_RUBRIQUES[0].id, SENSORIUM_RUBRIQUES[1].id]);
  });

  // Live telemetry, refresh & statistics state
  const [probesById, setProbesById] = useState<Record<string, LiveServiceProbe>>({});
  const [stats, setStats] = useState<ServiceStatsSummary | null>(null);
  const [statsWindow, setStatsWindow] = useState<'1h' | '24h' | '7d'>('24h');
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshingServiceId, setRefreshingServiceId] = useState<string | null>(null);
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState<0 | 15 | 30 | 60>(30);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [onlyDegraded, setOnlyDegraded] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);

  // Reflection state
  const [activeReflection, setActiveReflection] = useState<ServiceReflection | null>(null);
  const [reflectingId, setReflectingId] = useState<string | null>(null);

  // View mode (Categories vs All 128 Roles), Recharts toggle, Cluster Diagnostic & Sorting
  const [viewMode, setViewMode] = useState<'categories' | 'roles' | 'twin'>('categories');
  const [showCharts, setShowCharts] = useState(true);
  const [selectedClusterDiag, setSelectedClusterDiag] = useState('');
  const [sortKey, setSortKey] = useState<
    'name' | 'rubrique' | 'pillar' | 'agent' | 'latency' | 'status'
  >('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Operational Action Plan & Remediation state
  const [operationalPlan, setOperationalPlan] = useState<OperationalActionPlan | null>(null);
  const [isRemediating, setIsRemediating] = useState(false);
  const [remediatingStepId, setRemediatingStepId] = useState<string | null>(null);
  const [isGeneratingAiPlan, setIsGeneratingAiPlan] = useState(false);
  const [remediationBanner, setRemediationBanner] = useState<{
    tone: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (selectedRubriqueId) {
      setExpandedIds((prev) => new Set([...prev, selectedRubriqueId]));
    }
  }, [selectedRubriqueId]);

  const applyProbeList = useCallback(
    (services: LiveServiceProbe[], nextStats: ServiceStatsSummary) => {
      const map: Record<string, LiveServiceProbe> = {};
      for (const probe of services) {
        map[probe.id] = probe;
      }
      setProbesById(map);
      setStats(nextStats);
      setLastCheckedAt(nextStats.lastUpdatedAt);
      onDegradedStatusChange?.(nextStats.degradedCount > 0);
    },
    [onDegradedStatusChange]
  );

  const loadTelemetry = useCallback(
    async (win: '1h' | '24h' | '7d' = statsWindow) => {
      setRefreshingAll(true);
      setProbeError(null);
      try {
        const [statsRes, planRes] = await Promise.all([
          servicesApi.getStats(win),
          servicesApi.getOperationalPlan(false),
        ]);
        applyProbeList(statsRes.services, statsRes.stats);
        setOperationalPlan(planRes.plan);
      } catch (err) {
        setProbeError(
          err instanceof Error
            ? err.message
            : 'Impossible de rafraîchir les sondes de télémétrie.'
        );
      } finally {
        setRefreshingAll(false);
      }
    },
    [applyProbeList, statsWindow]
  );

  const handleGenerateAiPlan = async () => {
    setIsGeneratingAiPlan(true);
    setProbeError(null);
    try {
      const res = await servicesApi.getOperationalPlan(true);
      setOperationalPlan(res.plan);
    } catch (err) {
      setProbeError(
        err instanceof Error ? err.message : 'Failed to generate AI action plan.'
      );
    } finally {
      setIsGeneratingAiPlan(false);
    }
  };

  const handleBringAllOperational = async () => {
    setIsRemediating(true);
    setRemediationBanner(null);
    setProbeError(null);
    try {
      const outcome = await servicesApi.remediateServices({ scope: 'all' });
      applyProbeList(outcome.services, outcome.stats);
      setOperationalPlan(outcome.plan);
      setRemediationBanner({
        tone:
          outcome.blockedStepIds.length > 0 && outcome.executedStepIds.length === 0
            ? 'warning'
            : 'success',
        message: outcome.message,
      });
    } catch (err) {
      setRemediationBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Bulk remediation failed.',
      });
    } finally {
      setIsRemediating(false);
    }
  };

  const handleExecuteStep = async (stepId: string) => {
    setRemediatingStepId(stepId);
    setRemediationBanner(null);
    setProbeError(null);
    try {
      const outcome = await servicesApi.remediateServices({
        scope: 'step',
        targetId: stepId,
      });
      applyProbeList(outcome.services, outcome.stats);
      setOperationalPlan(outcome.plan);
      setRemediationBanner({
        tone: outcome.blockedStepIds.length > 0 ? 'warning' : 'success',
        message: outcome.message,
      });
    } catch (err) {
      setRemediationBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Step execution failed.',
      });
    } finally {
      setRemediatingStepId(null);
    }
  };

  const handleRemediateService = async (serviceId: string) => {
    setRemediatingStepId(serviceId);
    setRemediationBanner(null);
    setProbeError(null);
    try {
      const outcome = await servicesApi.remediateServices({
        scope: 'service',
        targetId: serviceId,
      });
      applyProbeList(outcome.services, outcome.stats);
      setOperationalPlan(outcome.plan);
      setRemediationBanner({
        tone: outcome.blockedStepIds.length > 0 ? 'warning' : 'success',
        message: outcome.message,
      });
    } catch (err) {
      setRemediationBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Service remediation failed.',
      });
    } finally {
      setRemediatingStepId(null);
    }
  };

  useEffect(() => {
    void loadTelemetry(statsWindow);
  }, [loadTelemetry, statsWindow]);

  useEffect(() => {
    if (autoRefreshSeconds <= 0) return;
    const timer = window.setInterval(() => {
      void loadTelemetry(statsWindow);
    }, autoRefreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefreshSeconds, loadTelemetry, statsWindow]);

  const handleRefreshSingleService = async (serviceId: string) => {
    setRefreshingServiceId(serviceId);
    setProbeError(null);
    try {
      const res = await servicesApi.refreshService(serviceId);
      setProbesById((prev) => {
        const next = { ...prev, [serviceId]: res.service };
        const hasAnyDegraded = Object.values(next).some((p) => p.status === 'degraded');
        onDegradedStatusChange?.(hasAnyDegraded);
        return next;
      });
      setLastCheckedAt(res.checkedAt);
    } catch (err) {
      setProbeError(
        err instanceof Error ? err.message : 'Échec du rafraîchissement du service.'
      );
    } finally {
      setRefreshingServiceId(null);
    }
  };

  const handleReflectService = async (serviceId: string) => {
    setReflectingId(serviceId);
    setProbeError(null);
    try {
      const res = await servicesApi.reflectService(serviceId);
      setActiveReflection(res.reflection);
    } catch (err) {
      setProbeError(
        err instanceof Error ? err.message : 'Échec du diagnostic de réflexion.'
      );
    } finally {
      setReflectingId(null);
    }
  };

  const handleReflectAll = async () => {
    setReflectingId('__all__');
    setProbeError(null);
    try {
      const res = await servicesApi.reflectAll();
      setActiveReflection(res.reflection);
    } catch (err) {
      setProbeError(
        err instanceof Error ? err.message : 'Échec de la réflexion globale.'
      );
    } finally {
      setReflectingId(null);
    }
  };

  const handleReflectScope = async (
    scopeType: 'rubrique' | 'cluster',
    targetId: string
  ) => {
    setReflectingId(`${scopeType}:${targetId}`);
    setProbeError(null);
    try {
      const res = await servicesApi.reflectScope(scopeType, targetId);
      setActiveReflection(res.reflection);
    } catch (err) {
      setProbeError(
        err instanceof Error ? err.message : 'Échec du diagnostic ciblé.'
      );
    } finally {
      setReflectingId(null);
    }
  };

  const agentById = useMemo(() => {
    const map = new Map<string, { name: string; role: string; status: string }>();
    for (const g of groups) {
      for (const a of g.agents) {
        map.set(a.id, { name: a.name, role: a.description, status: a.status });
      }
    }
    return map;
  }, [groups]);

  const uniqueClusters = useMemo(
    () => Array.from(new Set(SENSORIUM_RUBRIQUES.map((r) => r.cluster))),
    []
  );

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      for (const a of g.agents) {
        map.set(a.id, a.name);
      }
    }
    return map;
  }, [groups]);

  const rubriqueStatsById = useMemo(() => {
    const map = new Map<
      string,
      ServiceStatsSummary['byRubrique'][number]
    >();
    if (stats?.byRubrique) {
      for (const item of stats.byRubrique) {
        map.set(item.rubriqueId, item);
      }
    }
    return map;
  }, [stats]);

  const filteredRubriques = useMemo(() => {
    const base = filterSensoriumRubriques(SENSORIUM_RUBRIQUES, {
      query,
      rubriqueId: selectedRubriqueId,
      pillar: selectedPillar,
    });
    if (!onlyDegraded) return base;
    return base
      .map((r) => ({
        ...r,
        services: r.services.filter((s) => {
          const liveStatus = probesById[s.id]?.status ?? s.status;
          return liveStatus === 'degraded';
        }),
      }))
      .filter((r) => r.services.length > 0);
  }, [query, selectedRubriqueId, selectedPillar, onlyDegraded, probesById]);

  const visibleServicesCount = useMemo(
    () => filteredRubriques.reduce((sum, r) => sum + r.services.length, 0),
    [filteredRubriques]
  );

  const roleMatrixRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = SENSORIUM_RUBRIQUES.flatMap((rubrique) => {
      if (selectedRubriqueId && rubrique.id !== selectedRubriqueId) return [];
      if (selectedPillar && rubrique.pillar !== selectedPillar) return [];

      return rubrique.services
        .map((svc) => {
          const live = probesById[svc.id];
          const status = live?.status ?? svc.status;
          const latencyMs = live?.latencyMs ?? svc.latencyMs;
          const agentMeta = agentById.get(svc.linkedAgentId);
          const agentName = agentMeta?.name || 'Multi-Agent Router';
          const agentRole =
            agentMeta?.role || `Orchestrateur ${rubrique.pillar}`;

          return {
            id: svc.id,
            name: svc.name,
            endpoint: svc.endpoint,
            rubriqueId: rubrique.id,
            rubriqueTitle: rubrique.title,
            pillar: rubrique.pillar,
            cluster: rubrique.cluster,
            linkedAgentId: svc.linkedAgentId,
            agentName,
            agentRole,
            status,
            latencyMs,
            uptimePct: live?.uptimePct ?? 100,
          };
        })
        .filter((row) => {
          if (onlyDegraded && row.status !== 'degraded') return false;
          if (!q) return true;
          return (
            row.name.toLowerCase().includes(q) ||
            row.endpoint.toLowerCase().includes(q) ||
            row.rubriqueTitle.toLowerCase().includes(q) ||
            row.cluster.toLowerCase().includes(q) ||
            row.agentName.toLowerCase().includes(q) ||
            row.agentRole.toLowerCase().includes(q)
          );
        });
    });

    rows.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'latency') cmp = a.latencyMs - b.latencyMs;
      else if (sortKey === 'status') cmp = a.status.localeCompare(b.status);
      else if (sortKey === 'rubrique')
        cmp = a.rubriqueTitle.localeCompare(b.rubriqueTitle);
      else if (sortKey === 'pillar') cmp = a.pillar.localeCompare(b.pillar);
      else if (sortKey === 'agent') cmp = a.agentName.localeCompare(b.agentName);
      else cmp = a.name.localeCompare(b.name);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return rows;
  }, [
    agentById,
    onlyDegraded,
    probesById,
    query,
    selectedPillar,
    selectedRubriqueId,
    sortDir,
    sortKey,
  ]);

  const toggleSort = (
    key: 'name' | 'rubrique' | 'pillar' | 'agent' | 'latency' | 'status'
  ) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // Fallback local stats before API completes
  const fallbackDegradedCount = useMemo(
    () =>
      SENSORIUM_RUBRIQUES.reduce(
        (sum, r) =>
          sum +
          r.services.filter((s) => (probesById[s.id]?.status ?? s.status) === 'degraded')
            .length,
        0
      ),
    [probesById]
  );

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedIds(new Set(filteredRubriques.map((r) => r.id)));
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const formattedLastChecked = lastCheckedAt
    ? new Date(lastCheckedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  return (
    <div className="space-y-3">
      {/* Unified Operational Pillar Strip + Tenant Context */}
      <section
        aria-label="SENSORIUM operational pillars"
        className="bg-white dark:bg-[#1e2023] rounded-[20px] p-3.5 sm:p-4 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-[#8E929C]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#111317] dark:text-white">
              <Server className="w-3.5 h-3.5 text-[#D96B43]" />
              {organizationName || 'SENSORIUM'}
            </span>
            <span>›</span>
            <span>Frankfurt Datacenter (EU-1 Cluster)</span>
            <span>›</span>
            <span>Rack #FRA-1</span>
            <span>›</span>
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#4edea3] font-medium">
              <Activity className="w-3 h-3" />
              Live Telemetry
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-[#282a2d] text-[#8E929C]">
              <Clock className="w-3 h-3" />
              Sonde : {formattedLastChecked}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-[#4edea3]/10 text-emerald-700 dark:text-[#4edea3] font-medium">
              Security ZT 100%
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#E5FA52] text-[#111317] font-semibold">
              {SENSORIUM_TOTAL_SERVICES} services
            </span>
          </div>
        </div>

        {/* 4-KPI Statistics Strip + Time Window */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
              Statistiques &amp; SLA en temps réel
            </div>
            <div className="flex items-center gap-1 bg-[#F2F4F7] dark:bg-[#282a2d] p-0.5 rounded-lg text-[11px]">
              {(['1h', '24h', '7d'] as const).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setStatsWindow(win)}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                    statsWindow === win
                      ? 'bg-white dark:bg-[#141518] text-[#111317] dark:text-white shadow-sm'
                      : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                  }`}
                >
                  {win}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center justify-between text-[11px] text-[#8E929C]">
                <span>Disponibilité</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-[#4edea3]" />
              </div>
              <div className="mt-1 text-lg font-bold text-[#111317] dark:text-white tabular-nums">
                {stats ? `${stats.availabilityPct.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[10px] text-[#8E929C] tabular-nums">
                {stats
                  ? `${stats.onlineCount}/${stats.totalServices} en ligne · ${stats.standbyCount} veille`
                  : 'Chargement des sondes…'}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center justify-between text-[11px] text-[#8E929C]">
                <span>Latence Moy. / P95</span>
                <Gauge className="w-3.5 h-3.5 text-[#D96B43]" />
              </div>
              <div className="mt-1 text-lg font-bold text-[#111317] dark:text-white tabular-nums">
                {stats ? `${stats.avgLatencyMs} ms` : '—'}
              </div>
              <div className="text-[10px] text-[#8E929C] tabular-nums">
                {stats
                  ? `P50 ${stats.p50LatencyMs} ms · P95 ${stats.p95LatencyMs} ms`
                  : 'Calcul percentiles…'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOnlyDegraded((v) => !v)}
              className={`p-3 rounded-2xl border text-left transition-colors ${
                onlyDegraded
                  ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/40'
                  : 'bg-[#F8F9FA] dark:bg-[#1a1c1f] border-slate-100 dark:border-white/[0.06] hover:border-amber-300/60'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-[#8E929C]">
                <span>Services dégradés</span>
                <AlertTriangle
                  className={`w-3.5 h-3.5 ${
                    (stats?.degradedCount ?? fallbackDegradedCount) > 0
                      ? 'text-amber-500'
                      : 'text-emerald-500'
                  }`}
                />
              </div>
              <div className="mt-1 text-lg font-bold text-[#111317] dark:text-white tabular-nums">
                {stats ? stats.degradedCount : fallbackDegradedCount}
              </div>
              <div className="text-[10px] text-[#8E929C]">
                {onlyDegraded ? 'Filtre actif (cliquer pour tout voir)' : 'Cliquer pour filtrer'}
              </div>
            </button>

            <div className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center justify-between text-[11px] text-[#8E929C]">
                <span>Exécutions Agents</span>
                <Bot className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
              </div>
              <div className="mt-1 text-lg font-bold text-[#111317] dark:text-white tabular-nums">
                {stats ? stats.agentRunsTotal : '—'}
              </div>
              <div className="text-[10px] text-[#8E929C] tabular-nums">
                {stats
                  ? `${stats.agentSuccessRate}% taux de succès`
                  : 'Historique Orbit'}
              </div>
            </div>
          </div>

          {/* Interactive Recharts Analytics */}
          {showCharts && stats && stats.byPillar.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-[#111317] dark:text-white">
                    Latence moyenne (ms) &amp; Disponibilité (%) par pilier
                  </span>
                  <span className="text-[10px] font-mono text-[#8E929C] tabular-nums">
                    P50 {stats.p50LatencyMs}ms · P95 {stats.p95LatencyMs}ms
                  </span>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stats.byPillar.map((p) => ({
                        name: p.pillar.split(' ')[0],
                        fullPillar: p.pillar,
                        avgLatencyMs: p.avgLatencyMs,
                        availabilityPct: p.availabilityPct,
                      }))}
                      margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(142,146,156,0.18)" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8E929C' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#8E929C' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141518',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '12px',
                          fontSize: '11px',
                          color: '#fff',
                        }}
                      />
                      <Bar dataKey="avgLatencyMs" name="Latence moy (ms)" fill="#D96B43" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="availabilityPct" name="Disponibilité (%)" fill="#4edea3" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-[#111317] dark:text-white">
                    Répartition Online / Degraded / Standby par pilier
                  </span>
                  <span className="text-[10px] font-mono text-[#8E929C] tabular-nums">
                    {stats.onlineCount}/{stats.totalServices} Online
                  </span>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stats.byPillar.map((p) => ({
                        name: p.pillar.split(' ')[0],
                        online: p.online,
                        degraded: p.degraded,
                        standby: p.standby,
                      }))}
                      margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(142,146,156,0.18)" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8E929C' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#8E929C' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#141518',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '12px',
                          fontSize: '11px',
                          color: '#fff',
                        }}
                      />
                      <Bar dataKey="online" stackId="a" name="Online" fill="#4edea3" />
                      <Bar dataKey="degraded" stackId="a" name="Degraded" fill="#f59e0b" />
                      <Bar dataKey="standby" stackId="a" name="Standby" fill="#64748b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Mode Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectPillar(null);
              onSelectRubrique(null);
              setOnlyDegraded(false);
            }}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
              !selectedPillar && !selectedRubriqueId && !onlyDegraded
                ? 'bg-[#141518] dark:bg-white text-white dark:text-[#111317]'
                : 'bg-[#F2F4F7] dark:bg-[#282a2d] text-[#8E929C] hover:text-black dark:hover:text-white'
            }`}
          >
            All categories (20)
          </button>

          {SENSORIUM_MODE_PILLS.map((pill) => {
            const isActive =
              pill.targetView === 'services' && selectedPillar === pill.pillarFilter;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  if (pill.targetView === 'orbit') {
                    onOpenOrbit();
                  } else if (pill.pillarFilter) {
                    onSelectRubrique(null);
                    onSelectPillar(
                      selectedPillar === pill.pillarFilter ? null : pill.pillarFilter
                    );
                  }
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                  pill.targetView === 'orbit'
                    ? 'bg-[#FDF0EA] dark:bg-[#D96B43]/15 text-[#B84A24] dark:text-[#ffb69d] border border-[#D96B43]/30 hover:opacity-90'
                    : isActive
                    ? 'bg-[#141518] dark:bg-white text-white dark:text-[#111317]'
                    : 'bg-[#F2F4F7] dark:bg-[#282a2d] text-slate-700 dark:text-[#c4c7c9] hover:text-black dark:hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Search, Refresh, Reflection & Expand/Collapse Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#8E929C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer les services, rubriques, clusters..."
              aria-label="Filter services"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] border border-transparent dark:border-white/[0.06] text-xs text-slate-900 dark:text-white placeholder:text-[#8E929C] focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white/30"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear service search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E929C] hover:text-black dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(selectedRubriqueId || selectedPillar) && (
              <button
                type="button"
                onClick={() => {
                  onSelectRubrique(null);
                  onSelectPillar(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E5FA52] text-[#111317] text-xs font-semibold"
              >
                <span>
                  {selectedRubriqueId
                    ? SENSORIUM_RUBRIQUES.find((r) => r.id === selectedRubriqueId)?.title
                    : selectedPillar}
                </span>
                <X className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadTelemetry(statsWindow)}
              disabled={refreshingAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin' : ''}`}
              />
              <span>Rafraîchir</span>
            </button>

            <select
              aria-label="Intervalle de rafraîchissement automatique"
              value={autoRefreshSeconds}
              onChange={(e) =>
                setAutoRefreshSeconds(Number(e.target.value) as 0 | 15 | 30 | 60)
              }
              className="px-2.5 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] border border-transparent dark:border-white/[0.06] text-xs font-medium text-slate-700 dark:text-[#e2e2e6]"
            >
              <option value={0}>Auto: Off</option>
              <option value={15}>Auto: 15s</option>
              <option value={30}>Auto: 30s</option>
              <option value={60}>Auto: 60s</option>
            </select>

            <button
              type="button"
              onClick={() => void handleReflectAll()}
              disabled={reflectingId === '__all__'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60 transition-colors"
            >
              <Brain
                className={`w-3.5 h-3.5 ${
                  reflectingId === '__all__' ? 'animate-pulse' : ''
                }`}
              />
              <span>
                {reflectingId === '__all__' ? 'Analyse…' : 'Réflexion Globale'}
              </span>
            </button>

            <select
              aria-label="Cluster Diagnostic"
              value={selectedClusterDiag}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedClusterDiag(val);
                if (val) {
                  void handleReflectScope('cluster', val);
                }
              }}
              className="px-2.5 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] border border-transparent dark:border-white/[0.06] text-xs font-medium text-slate-700 dark:text-[#e2e2e6]"
            >
              <option value="">Cluster Diagnostic…</option>
              {uniqueClusters.map((cl) => (
                <option key={cl} value={cl}>
                  {cl}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowCharts((v) => !v)}
              title="Afficher/masquer les graphiques Recharts"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                showCharts
                  ? 'bg-[#141518] dark:bg-white text-white dark:text-[#111317]'
                  : 'bg-[#F2F4F7] dark:bg-[#282a2d] text-slate-700 dark:text-[#e2e2e6]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Charts</span>
            </button>

            <div className="inline-flex items-center rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('categories')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  viewMode === 'categories'
                    ? 'bg-white dark:bg-[#141518] text-[#111317] dark:text-white shadow-sm'
                    : 'text-[#8E929C]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Categories (20)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('roles')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  viewMode === 'roles'
                    ? 'bg-white dark:bg-[#141518] text-[#111317] dark:text-white shadow-sm'
                    : 'text-[#8E929C]'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>All 128 Roles</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('twin')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  viewMode === 'twin'
                    ? 'bg-white dark:bg-[#141518] text-[#111317] dark:text-white shadow-sm'
                    : 'text-[#8E929C]'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>Jumeau BIM 3D</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleExpandAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] transition-colors"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tout ouvrir</span>
            </button>
            <button
              type="button"
              onClick={handleCollapseAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] transition-colors"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tout réduire</span>
            </button>
          </div>
        </div>

        {probeError && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
            <span>{probeError}</span>
            <button
              type="button"
              onClick={() => void loadTelemetry(statsWindow)}
              className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[11px] font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        )}
      </section>

      {/* Operational Action Plan Panel */}
      {operationalPlan && (
        <section
          aria-label="Operational Action Plan"
          className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#111317] dark:text-white">
                  <Wrench className="w-3.5 h-3.5 text-[#D96B43]" />
                  Operational Action Plan
                </span>
                <span className="text-xs font-mono tabular-nums text-[#8E929C]">
                  ·{' '}
                  {operationalPlan.steps.length === 0
                    ? `${operationalPlan.onlineServices}/${operationalPlan.totalServices} Operational · 100% SLA`
                    : `${operationalPlan.onlineServices}/${operationalPlan.totalServices} Online · ${operationalPlan.steps.length} action${operationalPlan.steps.length > 1 ? 's' : ''} pending`}
                </span>
              </div>
              {operationalPlan.aiSummary && (
                <p className="text-xs text-[#8E929C] leading-relaxed">
                  {operationalPlan.aiSummary}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleGenerateAiPlan()}
                disabled={isGeneratingAiPlan}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-medium text-slate-800 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
              >
                <Sparkles
                  className={`w-3.5 h-3.5 text-[#D96B43] ${
                    isGeneratingAiPlan ? 'animate-pulse' : ''
                  }`}
                />
                <span>
                  {isGeneratingAiPlan ? 'Generating…' : 'Generate AI Action Plan'}
                </span>
              </button>

              {operationalPlan.steps.some((s) => s.autoExecutable) ? (
                <button
                  type="button"
                  onClick={() => void handleBringAllOperational()}
                  disabled={isRemediating}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D96B43] hover:opacity-95 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60 transition-opacity"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    {isRemediating ? 'Remediating…' : 'Bring All Operational'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadTelemetry(statsWindow)}
                  disabled={refreshingAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin' : ''}`}
                  />
                  <span>Re-verify All Probes</span>
                </button>
              )}
            </div>
          </div>

          {/* 4 Real Validation Checks Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] tabular-nums">
            <div className="px-3 py-2 rounded-xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[#8E929C]">Server Probes</span>
              <span
                className={`font-mono font-semibold ${
                  operationalPlan.checks.serverProbes.ok
                    ? 'text-emerald-600 dark:text-[#4edea3]'
                    : 'text-amber-500'
                }`}
              >
                {operationalPlan.checks.serverProbes.healthy}/
                {operationalPlan.checks.serverProbes.total}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[#8E929C]">Linked Agents</span>
              <span
                className={`font-mono font-semibold ${
                  operationalPlan.checks.linkedAgents.ok
                    ? 'text-emerald-600 dark:text-[#4edea3]'
                    : 'text-amber-500'
                }`}
              >
                {operationalPlan.checks.linkedAgents.healthy}/
                {operationalPlan.checks.linkedAgents.total}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[#8E929C]">AI Copilot Key</span>
              <span
                className={`font-semibold ${
                  operationalPlan.checks.aiCopilotReady.ok
                    ? 'text-emerald-600 dark:text-[#4edea3]'
                    : 'text-amber-500'
                }`}
              >
                {operationalPlan.checks.aiCopilotReady.ok ? 'Verified' : 'Missing'}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[#8E929C] inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                Zero-Trust
              </span>
              <span
                className={`font-semibold ${
                  operationalPlan.checks.zeroTrustReady.ok
                    ? 'text-emerald-600 dark:text-[#4edea3]'
                    : 'text-amber-500'
                }`}
              >
                {operationalPlan.checks.zeroTrustReady.ok ? 'Enforced' : 'Disabled'}
              </span>
            </div>
          </div>

          {isRemediating && (
            <div className="w-full h-1.5 rounded-full bg-[#F2F4F7] dark:bg-[#282a2d] overflow-hidden">
              <div className="h-full w-2/3 bg-[#D96B43] animate-pulse rounded-full" />
            </div>
          )}

          {remediationBanner && (
            <div
              className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                remediationBanner.tone === 'error'
                  ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : remediationBanner.tone === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-50 dark:bg-[#4edea3]/10 border-emerald-200 dark:border-[#4edea3]/30 text-emerald-700 dark:text-[#4edea3]'
              }`}
            >
              <span>{remediationBanner.message}</span>
              <button
                type="button"
                onClick={() => setRemediationBanner(null)}
                aria-label="Close remediation notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {operationalPlan.steps.length > 0 && (
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {operationalPlan.steps.map((step) => {
                const isRunningThis = remediatingStepId === step.id;
                return (
                  <div
                    key={step.id}
                    className="p-2.5 rounded-xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            step.priority === 'P1'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {step.priority}
                        </span>
                        <span className="font-semibold text-[#111317] dark:text-white truncate">
                          {step.title}
                        </span>
                        {step.rubriqueTitle && (
                          <span className="text-[11px] text-[#8E929C]">
                            · {step.rubriqueTitle}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#8E929C]">
                        {step.diagnosis} · Check: {step.requiredCheck}
                      </div>
                    </div>

                    {step.autoExecutable ? (
                      <button
                        type="button"
                        onClick={() => void handleExecuteStep(step.id)}
                        disabled={isRunningThis || isRemediating}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-[11px] font-semibold whitespace-nowrap shrink-0 hover:opacity-90 disabled:opacity-50"
                      >
                        <Play className="w-3 h-3" />
                        <span>{isRunningThis ? 'Running…' : 'Execute'}</span>
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold whitespace-nowrap shrink-0">
                        Action Required
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Active Reflection Diagnostic Panel */}
      {activeReflection && (
        <section
          aria-label="Diagnostic de réflexion"
          className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.06)] border border-indigo-200 dark:border-indigo-500/30 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold">
                  <Brain className="w-3.5 h-3.5" />
                  Réflexion SRE ·{' '}
                  {activeReflection.serviceName ||
                    activeReflection.serviceId ||
                    'Catalogue complet'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-[#282a2d] text-[10px] font-mono text-[#8E929C]">
                  moteur: {activeReflection.engine} · confiance{' '}
                  {activeReflection.confidenceScore}%
                </span>
                {typeof activeReflection.criticalityScore === 'number' && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                      activeReflection.criticalityScore >= 60
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : activeReflection.criticalityScore >= 30
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-[#4edea3]'
                    }`}
                  >
                    Criticité {activeReflection.criticalityScore}/100
                  </span>
                )}
              </div>
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                {activeReflection.summary}
              </h3>
              {activeReflection.rootCause && (
                <p className="text-xs text-[#8E929C]">
                  Cause racine probable : {activeReflection.rootCause}
                </p>
              )}
              {activeReflection.impactedWorkflows &&
                activeReflection.impactedWorkflows.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-semibold text-[#8E929C]">
                      Workflows impactés :
                    </span>
                    {activeReflection.impactedWorkflows.map((wf) => (
                      <span
                        key={wf}
                        className="px-2 py-0.5 rounded-md bg-[#F2F4F7] dark:bg-[#282a2d] text-[10px] text-slate-700 dark:text-slate-300"
                      >
                        {wf}
                      </span>
                    ))}
                  </div>
                )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {activeReflection.serviceId &&
                activeReflection.serviceId !== 'catalog-global' &&
                probesById[activeReflection.serviceId]?.status !== 'online' && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleRemediateService(activeReflection.serviceId!)
                    }
                    disabled={remediatingStepId === activeReflection.serviceId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D96B43] hover:opacity-95 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>
                      {remediatingStepId === activeReflection.serviceId
                        ? 'Remediating…'
                        : 'Remediate & Bring Online'}
                    </span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => setActiveReflection(null)}
                aria-label="Fermer le panneau de réflexion"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[#8E929C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {activeReflection.steps.map((step, idx) => (
              <div
                key={`${step.phase}-${idx}`}
                className={`p-3 rounded-2xl border text-xs ${
                  step.phase === 'risk'
                    ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/30'
                    : 'bg-[#F8F9FA] dark:bg-[#1a1c1f] border-slate-100 dark:border-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold uppercase tracking-wider text-[10px] text-indigo-600 dark:text-indigo-400">
                    {PHASE_LABELS[step.phase] ?? step.phase}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {step.title}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {step.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* View Content: 3D BIM Twin OR All 128 Roles Matrix OR Rubriques & Services Accordion Cards */}
      {viewMode === 'twin' ? (
        <ThreeBimTwinViewer
          services={filteredRubriques.flatMap((r) =>
            r.services.map(
              (svc): EnrichedSensoriumService => ({
                ...svc,
                rubriqueId: r.id,
                rubriqueTitle: r.title,
                rubriqueCluster: r.cluster,
                pillar: r.pillar,
                previousLatencyMs: svc.latencyMs,
                latencyDeltaMs: 0,
                uptimePct: svc.status === 'online' ? 99.98 : svc.status === 'degraded' ? 97.4 : 99.1,
                errorRatePct: svc.status === 'degraded' ? 1.8 : 0.05,
                lastCheckedAt: new Date().toISOString(),
              })
            )
          )}
          onSelectService={(svcId) => {
            for (const rub of filteredRubriques) {
              const found = rub.services.find((s) => s.id === svcId);
              if (found) {
                setViewMode('categories');
                setExpandedIds((prev) => new Set(prev).add(rub.id));
                break;
              }
            }
          }}
        />
      ) : viewMode === 'roles' ? (
        <section
          aria-label="All 128 Roles Matrix"
          className="bg-white dark:bg-[#1e2023] rounded-[18px] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[11px] uppercase tracking-wider text-[#8E929C] bg-[#F8F9FA] dark:bg-[#1a1c1f]">
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[#111317] dark:hover:text-white"
                    >
                      <span>Service</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('rubrique')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[#111317] dark:hover:text-white"
                    >
                      <span>Category · Cluster</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('pillar')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[#111317] dark:hover:text-white"
                    >
                      <span>Pillar</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('agent')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[#111317] dark:hover:text-white"
                    >
                      <span>AI Agent &amp; Exact Role</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[#111317] dark:hover:text-white"
                    >
                      <span>Status</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('latency')}
                      className="inline-flex items-center gap-1 font-semibold hover:text-[#111317] dark:hover:text-white"
                    >
                      <span>Latency</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {roleMatrixRows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#111317] dark:text-white">
                        {row.name}
                      </div>
                      <div className="text-[10px] font-mono text-[#8E929C]">
                        {row.endpoint}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#8E929C]">
                      <div className="text-slate-700 dark:text-slate-200 font-medium">
                        {row.rubriqueTitle}
                      </div>
                      <div className="text-[10px] font-mono">{row.cluster}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[#8E929C]">
                      {row.pillar}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#111317] dark:text-white">
                        {row.agentName}
                      </div>
                      <div className="text-[11px] text-[#8E929C]">
                        {row.agentRole}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                          row.status === 'degraded'
                            ? 'text-amber-500'
                            : row.status === 'standby'
                            ? 'text-slate-400'
                            : 'text-emerald-600 dark:text-[#4edea3]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            row.status === 'degraded'
                              ? 'bg-amber-400'
                              : row.status === 'standby'
                              ? 'bg-slate-400'
                              : 'bg-emerald-500 dark:bg-[#4edea3]'
                          }`}
                        />
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8E929C]">
                      {row.latencyMs}ms
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleRefreshSingleService(row.id)}
                          title="Rafraîchir"
                          className="p-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-slate-600 dark:text-slate-300"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${
                              refreshingServiceId === row.id ? 'animate-spin' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReflectService(row.id)}
                          title="Réflexion SRE"
                          className="p-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-indigo-50 dark:hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400"
                        >
                          <Brain className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectAgent(row.linkedAgentId)}
                          title={`Inspecter ${row.agentName}`}
                          className="p-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-[#D96B43]"
                        >
                          <Bot className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {roleMatrixRows.length === 0 && (
            <div className="p-8 text-center text-xs text-[#8E929C]">
              Aucun rôle/service ne correspond à vos filtres.
            </div>
          )}
        </section>
      ) : (
      <div className="space-y-2.5">
        {filteredRubriques.length === 0 ? (
          <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-8 text-center text-xs text-[#8E929C] border border-white dark:border-white/[0.06]">
            Aucun service ne correspond à vos filtres.
          </div>
        ) : (
          filteredRubriques.map((rubrique) => {
            const isOpen =
              expandedIds.has(rubrique.id) ||
              query.trim().length > 0 ||
              onlyDegraded;
            const rStats = rubriqueStatsById.get(rubrique.id);

            return (
              <section
                key={rubrique.id}
                aria-label={rubrique.title}
                className="bg-white dark:bg-[#1e2023] rounded-[18px] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleExpanded(rubrique.id)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] border border-transparent dark:border-white/[0.06] flex items-center justify-center text-slate-700 dark:text-[#e2e2e6] shrink-0">
                      <RubriqueIcon icon={rubrique.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xs sm:text-sm font-bold tracking-wide text-[#111317] dark:text-white truncate">
                          {rubrique.title}
                        </h2>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-[#282a2d] text-[#8E929C]">
                          {rubrique.pillar}
                        </span>
                      </div>
                      <p className="text-xs text-[#8E929C] truncate mt-0.5">
                        {rubrique.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleReflectScope('rubrique', rubrique.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleReflectScope('rubrique', rubrique.id);
                        }
                      }}
                      title={`Analyser la rubrique ${rubrique.title}`}
                      className="p-1.5 rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-indigo-50 dark:hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 transition-colors"
                    >
                      <Brain
                        className={`w-3.5 h-3.5 ${
                          reflectingId === `rubrique:${rubrique.id}`
                            ? 'animate-pulse'
                            : ''
                        }`}
                      />
                    </span>
                    {rStats && (
                      <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-[#282a2d] text-[10px] font-mono text-[#8E929C]">
                        <span>{rStats.avgLatencyMs}ms</span>
                        <span>·</span>
                        <span
                          className={
                            rStats.degraded > 0
                              ? 'text-amber-500 font-semibold'
                              : 'text-emerald-600 dark:text-[#4edea3]'
                          }
                        >
                          {rStats.availabilityPct.toFixed(0)}%
                        </span>
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F2F4F7] dark:bg-[#282a2d] text-xs font-semibold text-slate-800 dark:text-[#e2e2e6]">
                      {rubrique.services.length}
                    </span>
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-[#8E929C]" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#8E929C]" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-3.5 pt-2 border-t border-slate-100 dark:border-white/[0.06] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {rubrique.services.map((svc) => {
                      const agentName =
                        agentNameById.get(svc.linkedAgentId) || 'Multi-Agent Router';
                      const live = probesById[svc.id];
                      const status = live?.status ?? svc.status;
                      const latencyMs = live?.latencyMs ?? svc.latencyMs;
                      const isRefreshingThis = refreshingServiceId === svc.id;
                      const isReflectingThis = reflectingId === svc.id;

                      return (
                        <div
                          key={svc.id}
                          title={live?.probeReason ?? `${svc.name} · ${rubrique.cluster}`}
                          className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  status === 'degraded'
                                    ? 'bg-amber-400'
                                    : status === 'standby'
                                    ? 'bg-slate-400'
                                    : 'bg-emerald-500 dark:bg-[#4edea3]'
                                }`}
                              />
                              <span className="text-xs font-semibold text-[#111317] dark:text-white truncate">
                                {svc.name}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[#8E929C] mt-0.5 truncate tabular-nums">
                              {latencyMs}ms
                              {live ? ` · ${live.uptimePct.toFixed(1)}%` : ''} ·{' '}
                              {rubrique.cluster}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleRefreshSingleService(svc.id)}
                              disabled={isRefreshingThis}
                              title="Rafraîchir la sonde de ce service"
                              aria-label={`Rafraîchir ${svc.name}`}
                              className="p-1.5 rounded-lg bg-white dark:bg-[#282a2d] hover:bg-slate-100 dark:hover:bg-[#333538] border border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${
                                  isRefreshingThis ? 'animate-spin' : ''
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleReflectService(svc.id)}
                              disabled={isReflectingThis}
                              title="Lancer une réflexion SRE sur ce service"
                              aria-label={`Réflexion sur ${svc.name}`}
                              className="p-1.5 rounded-lg bg-white dark:bg-[#282a2d] hover:bg-indigo-50 dark:hover:bg-indigo-500/20 border border-slate-200/80 dark:border-white/[0.08] text-indigo-600 dark:text-indigo-400 transition-colors disabled:opacity-50"
                            >
                              <Brain
                                className={`w-3 h-3 ${
                                  isReflectingThis ? 'animate-pulse' : ''
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => onInspectAgent(svc.linkedAgentId)}
                              title={`Orchestrated by ${agentName}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#282a2d] hover:bg-slate-100 dark:hover:bg-[#333538] border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-medium text-slate-800 dark:text-[#e2e2e6] transition-colors"
                            >
                              <Bot className="w-3 h-3 text-[#D96B43]" />
                              <span className="hidden sm:inline">{agentName}</span>
                              <span className="sm:hidden">Agent</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
      )}

      <div className="text-[11px] text-[#8E929C] text-right font-mono tabular-nums px-1">
        {viewMode === 'roles' ? roleMatrixRows.length : visibleServicesCount} / {SENSORIUM_TOTAL_SERVICES} service
        {visibleServicesCount === 1 ? '' : 's'} affichés · {filteredRubriques.length}{' '}
        {filteredRubriques.length === 1 ? 'rubrique' : 'rubriques'}
      </div>
    </div>
  );
}
