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
} from 'lucide-react';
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
import type { Group, SensoriumRubrique, ServiceReflection } from '../../types/agent';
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

  useEffect(() => {
    if (selectedRubriqueId) {
      setExpandedIds((prev) => new Set([...prev, selectedRubriqueId]));
    }
  }, [selectedRubriqueId]);

  const loadTelemetry = useCallback(
    async (win: '1h' | '24h' | '7d' = statsWindow) => {
      setRefreshingAll(true);
      setProbeError(null);
      try {
        const res = await servicesApi.getStats(win);
        const map: Record<string, LiveServiceProbe> = {};
        for (const probe of res.services) {
          map[probe.id] = probe;
        }
        setProbesById(map);
        setStats(res.stats);
        setLastCheckedAt(res.stats.lastUpdatedAt);
        onDegradedStatusChange?.(res.stats.degradedCount > 0);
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
    [onDegradedStatusChange, statsWindow]
  );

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
              onClick={() => setProbeError(null)}
              className="text-amber-600 dark:text-amber-200 hover:opacity-80"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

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
              </div>
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                {activeReflection.summary}
              </h3>
              {activeReflection.rootCause && (
                <p className="text-xs text-[#8E929C]">
                  Cause racine probable : {activeReflection.rootCause}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveReflection(null)}
              aria-label="Fermer le panneau de réflexion"
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[#8E929C]"
            >
              <X className="w-4 h-4" />
            </button>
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

      {/* Rubriques & Services Accordion Cards */}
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

      <div className="text-[11px] text-[#8E929C] text-right font-mono tabular-nums px-1">
        {visibleServicesCount} / {SENSORIUM_TOTAL_SERVICES} service
        {visibleServicesCount === 1 ? '' : 's'} affichés · {filteredRubriques.length}{' '}
        {filteredRubriques.length === 1 ? 'rubrique' : 'rubriques'}
      </div>
    </div>
  );
}
