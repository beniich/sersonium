import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Box,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  LayoutGrid,
  List,
  Loader2,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import {
  SENSORIUM_MODE_PILLS,
  SENSORIUM_RUBRIQUES,
  SENSORIUM_TOTAL_SERVICES,
} from '../data/sensoriumCatalog';
import {
  servicesApi,
  type ServicesRemediationResponse,
  type WorkspaceSecurityPolicy,
} from '../services/apiClient';
import type {
  Agent,
  Group,
  RunRecord,
  SensoriumRubrique,
  WorkflowItem,
} from '../types/agent';
import {
  analyzeServiceReflection,
  buildOperationalActionPlan,
  computeServiceStatistics,
  enrichRubriquesWithTelemetry,
  filterEnrichedRubriques,
  type AutoRefreshInterval,
  type EnrichedSensoriumRubrique,
  type EnrichedSensoriumService,
  type GeminiServiceDiagnostic,
  type OperationalActionStep,
  type OperationalAiBrief,
  type ServiceStatusFilter,
  type ServiceTelemetrySnapshot,
} from '../utils/servicesAnalytics';
import { OperationalActionPlanPanel } from './OperationalActionPlanPanel';
import { ServiceReflectionDrawer } from './ServiceReflectionDrawer';
import { mapServiceIdToPreferredTarget } from '../data/ingestionSchemas';
import { ServicesRoleDirectoryTable } from './ServicesRoleDirectoryTable';
import { ServicesStatisticsPanel } from './ServicesStatisticsPanel';
import { ThreeBimTwinViewer } from './ThreeBimTwinViewer';
import { resolveRubriqueImage, resolveServiceItemImage } from '../data/serviceImages';
import { exportServicesPdf, exportServicesDocx } from '../utils/documentExport';

interface ServicesCatalogViewProps {
  organizationName?: string;
  zeroTrustPct?: number;
  aiConfigured?: boolean;
  securityPolicy?: WorkspaceSecurityPolicy | null;
  groups: Group[];
  workflows: WorkflowItem[];
  runHistory: RunRecord[];
  selectedRubriqueId: string | null;
  selectedPillar: SensoriumRubrique['pillar'] | null;
  catalogViewMode?: 'categories' | 'directory' | 'twin';
  onCatalogViewModeChange?: (mode: 'categories' | 'directory' | 'twin') => void;
  inspectedServiceId?: string | null;
  onInspectedServiceChange?: (serviceId: string | null) => void;
  onSelectRubrique: (rubriqueId: string | null) => void;
  onSelectPillar: (pillar: SensoriumRubrique['pillar'] | null) => void;
  onTelemetryChange?: (telemetry: Record<string, ServiceTelemetrySnapshot>) => void;
  onWorkspaceSync?: (payload: ServicesRemediationResponse) => void;
  onOpenOrbit: () => void;
  onOpenOrbitWithOrder?: (order: string) => void;
  onInspectAgent: (agentId: string) => void;
  onInjectForService?: (targetId: string) => void;
}

type ReflectionTarget =
  | { scope: 'cluster' }
  | { scope: 'rubrique'; rubriqueId: string }
  | { scope: 'service'; serviceId: string };

const AUTO_REFRESH_SECONDS: Record<AutoRefreshInterval, number> = {
  off: 0,
  '15s': 15,
  '30s': 30,
  '60s': 60,
};

const AUTO_REFRESH_OPTIONS: { value: AutoRefreshInterval; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: '15s', label: '15s' },
  { value: '30s', label: '30s' },
  { value: '60s', label: '60s' },
];

export function ServicesCatalogView({
  organizationName,
  zeroTrustPct = 100,
  aiConfigured: propAiConfigured = true,
  securityPolicy: propSecurityPolicy = null,
  groups,
  workflows,
  runHistory,
  selectedRubriqueId,
  selectedPillar,
  catalogViewMode: controlledCatalogViewMode,
  onCatalogViewModeChange,
  inspectedServiceId,
  onInspectedServiceChange,
  onSelectRubrique,
  onSelectPillar,
  onTelemetryChange,
  onWorkspaceSync,
  onOpenOrbit,
  onOpenOrbitWithOrder,
  onInspectAgent,
  onInjectForService,
}: ServicesCatalogViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ServiceStatusFilter>('all');
  const [internalCatalogViewMode, setInternalCatalogViewMode] = useState<
    'categories' | 'directory' | 'twin'
  >('categories');
  const catalogViewMode = controlledCatalogViewMode ?? internalCatalogViewMode;
  const setCatalogViewMode = useCallback(
    (mode: 'categories' | 'directory' | 'twin') => {
      setInternalCatalogViewMode(mode);
      onCatalogViewModeChange?.(mode);
    },
    [onCatalogViewModeChange]
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    if (selectedRubriqueId) return new Set([selectedRubriqueId]);
    return new Set([SENSORIUM_RUBRIQUES[0].id, SENSORIUM_RUBRIQUES[1].id]);
  });

  const [telemetryById, setTelemetryById] = useState<
    Record<string, ServiceTelemetrySnapshot>
  >({});
  const [serverAiConfigured, setServerAiConfigured] = useState<boolean>(propAiConfigured);
  const [serverSecurityPolicy, setServerSecurityPolicy] =
    useState<WorkspaceSecurityPolicy | null>(propSecurityPolicy);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [isLoadingTelemetry, setIsLoadingTelemetry] = useState(true);
  const [isRefreshingTelemetry, setIsRefreshingTelemetry] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  const [autoRefreshInterval, setAutoRefreshInterval] =
    useState<AutoRefreshInterval>('off');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);

  const [reflectionTarget, setReflectionTarget] =
    useState<ReflectionTarget | null>(null);
  const [diagnosticsByKey, setDiagnosticsByKey] = useState<
    Record<string, GeminiServiceDiagnostic>
  >({});
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagnoseError, setDiagnoseError] = useState<string | null>(null);

  const [isRemediatingAll, setIsRemediatingAll] = useState(false);
  const [executingStepId, setExecutingStepId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastExecutionSummary, setLastExecutionSummary] = useState<string | null>(null);
  const [aiBrief, setAiBrief] = useState<OperationalAiBrief | null>(null);
  const [isGeneratingAiBrief, setIsGeneratingAiBrief] = useState(false);

  useEffect(() => {
    setServerAiConfigured(propAiConfigured);
  }, [propAiConfigured]);

  useEffect(() => {
    if (propSecurityPolicy !== undefined) {
      setServerSecurityPolicy(propSecurityPolicy);
    }
  }, [propSecurityPolicy]);

  useEffect(() => {
    if (selectedRubriqueId) {
      setExpandedIds((prev) => new Set([...prev, selectedRubriqueId]));
    }
  }, [selectedRubriqueId]);

  useEffect(() => {
    if (inspectedServiceId) {
      setDiagnoseError(null);
      setReflectionTarget({ scope: 'service', serviceId: inspectedServiceId });
    } else if (inspectedServiceId === null) {
      setReflectionTarget((prev) =>
        prev?.scope === 'service' ? null : prev
      );
    }
  }, [inspectedServiceId]);

  // Initial telemetry fetch
  useEffect(() => {
    let active = true;
    setIsLoadingTelemetry(true);
    servicesApi
      .getTelemetry()
      .then((res) => {
        if (!active) return;
        const nextTelemetry = res.telemetry || {};
        setTelemetryById(nextTelemetry);
        if (typeof res.aiConfigured === 'boolean') {
          setServerAiConfigured(res.aiConfigured);
        }
        if (res.securityPolicy !== undefined) {
          setServerSecurityPolicy(res.securityPolicy ?? null);
        }
        onTelemetryChange?.(nextTelemetry);
        setLastRefreshedAt(res.lastRefreshedAt || null);
        setTelemetryError(null);
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load service telemetry.';
        setTelemetryError(msg);
      })
      .finally(() => {
        if (active) setIsLoadingTelemetry(false);
      });

    return () => {
      active = false;
    };
  }, [onTelemetryChange]);

  const handleRefreshTelemetry = useCallback(
    async (scopeRubriqueId?: string | null) => {
      if (isRefreshingTelemetry) return;
      setIsRefreshingTelemetry(true);
      try {
        const res = await servicesApi.refreshTelemetry({
          rubriqueId: scopeRubriqueId ?? selectedRubriqueId ?? null,
        });
        const nextTelemetry = res.telemetry || {};
        setTelemetryById(nextTelemetry);
        if (typeof res.aiConfigured === 'boolean') {
          setServerAiConfigured(res.aiConfigured);
        }
        if (res.securityPolicy !== undefined) {
          setServerSecurityPolicy(res.securityPolicy ?? null);
        }
        onTelemetryChange?.(nextTelemetry);
        setLastRefreshedAt(res.lastRefreshedAt || new Date().toISOString());
        setTelemetryError(null);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to refresh service telemetry.';
        setTelemetryError(msg);
      } finally {
        setIsRefreshingTelemetry(false);
        if (autoRefreshInterval !== 'off') {
          setCountdownSeconds(AUTO_REFRESH_SECONDS[autoRefreshInterval]);
        }
      }
    },
    [isRefreshingTelemetry, selectedRubriqueId, autoRefreshInterval, onTelemetryChange]
  );

  // Configurable auto-refresh countdown & trigger
  useEffect(() => {
    if (autoRefreshInterval === 'off') {
      setCountdownSeconds(0);
      return;
    }

    const period = AUTO_REFRESH_SECONDS[autoRefreshInterval];
    setCountdownSeconds(period);

    const timer = window.setInterval(() => {
      setCountdownSeconds((prev) => {
        if (prev <= 1) {
          void handleRefreshTelemetry(selectedRubriqueId);
          return period;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [autoRefreshInterval, handleRefreshTelemetry, selectedRubriqueId]);

  const agentById = useMemo(() => {
    const map = new Map<string, Agent & { groupTitle: string }>();
    for (const g of groups) {
      for (const a of g.agents) {
        map.set(a.id, { ...a, groupTitle: g.title });
      }
    }
    return map;
  }, [groups]);

  const enrichedData = useMemo(
    () => enrichRubriquesWithTelemetry(SENSORIUM_RUBRIQUES, telemetryById),
    [telemetryById]
  );

  const stats = useMemo(
    () => computeServiceStatistics(enrichedData.services, enrichedData.rubriques),
    [enrichedData]
  );

  const rubriqueStatById = useMemo(() => {
    const map = new Map<string, (typeof stats.rubriqueBreakdown)[number]>();
    for (const row of stats.rubriqueBreakdown) {
      map.set(row.rubriqueId, row);
    }
    return map;
  }, [stats.rubriqueBreakdown]);

  const filteredRubriques = useMemo(
    () =>
      filterEnrichedRubriques(enrichedData.rubriques, {
        query,
        rubriqueId: selectedRubriqueId,
        pillar: selectedPillar,
        statusFilter,
      }),
    [enrichedData.rubriques, query, selectedRubriqueId, selectedPillar, statusFilter]
  );

  const filteredServices = useMemo(
    () => filteredRubriques.flatMap((r) => r.services),
    [filteredRubriques]
  );

  const visibleServicesCount = filteredServices.length;

  const activeReflection = useMemo(() => {
    if (!reflectionTarget) return null;

    let service: EnrichedSensoriumService | null = null;
    let rubrique: EnrichedSensoriumRubrique | null = null;

    if (reflectionTarget.scope === 'service') {
      service =
        enrichedData.services.find((s) => s.id === reflectionTarget.serviceId) ??
        null;
      if (!service) return null;
    } else if (reflectionTarget.scope === 'rubrique') {
      rubrique =
        enrichedData.rubriques.find(
          (r) => r.id === reflectionTarget.rubriqueId
        ) ?? null;
      if (!rubrique) return null;
    }

    return analyzeServiceReflection({
      scope: reflectionTarget.scope,
      service,
      rubrique,
      allServices: enrichedData.services,
      stats,
      groups,
      workflows,
      runHistory,
    });
  }, [
    reflectionTarget,
    enrichedData.services,
    enrichedData.rubriques,
    stats,
    groups,
    workflows,
    runHistory,
  ]);

  const operationalPlan = useMemo(
    () =>
      buildOperationalActionPlan({
        services: enrichedData.services,
        groups,
        runHistory,
        aiConfigured: serverAiConfigured,
        securityPolicy: serverSecurityPolicy,
        nowIso: lastRefreshedAt || undefined,
      }),
    [
      enrichedData.services,
      groups,
      runHistory,
      serverAiConfigured,
      serverSecurityPolicy,
      lastRefreshedAt,
    ]
  );

  const canRemediateActiveReflection = useMemo(() => {
    if (!reflectionTarget) return false;
    if (reflectionTarget.scope === 'cluster') {
      return !operationalPlan.isAllOperational;
    }
    if (reflectionTarget.scope === 'service') {
      const svc = enrichedData.services.find((s) => s.id === reflectionTarget.serviceId);
      return Boolean(svc && svc.status !== 'online');
    }
    if (reflectionTarget.scope === 'rubrique') {
      const rub = enrichedData.rubriques.find((r) => r.id === reflectionTarget.rubriqueId);
      return Boolean(rub && rub.services.some((s) => s.status !== 'online'));
    }
    return false;
  }, [reflectionTarget, operationalPlan.isAllOperational, enrichedData]);

  const applyRemediationResult = (res: ServicesRemediationResponse, label: string) => {
    setTelemetryById(res.telemetry || {});
    setLastRefreshedAt(res.lastRefreshedAt || new Date().toISOString());
    setServerAiConfigured(res.aiConfigured);
    setServerSecurityPolicy(res.securityPolicy);
    onTelemetryChange?.(res.telemetry || {});
    onWorkspaceSync?.(res);
    setActionError(null);
    if (res.plan.isAllOperational) {
      setLastExecutionSummary(
        `${label}: All ${res.plan.totalServices} services are now operational (100% SLA verified).`
      );
    } else if (res.blockedCount > 0) {
      setLastExecutionSummary(
        `${label}: Executed ${res.executedCount} step(s). ${res.blockedCount} item(s) still require Settings > Secrets configuration.`
      );
    } else {
      setLastExecutionSummary(
        `${label}: ${res.plan.onlineServices}/${res.plan.totalServices} services online (${res.plan.readinessPct}% SLA).`
      );
    }
  };

  const handleExecuteAllRemediation = async () => {
    if (isRemediatingAll || executingStepId) return;
    setIsRemediatingAll(true);
    setActionError(null);
    try {
      const res = await servicesApi.remediate({ scope: 'all' });
      applyRemediationResult(res, 'Global Operationalization');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to execute operationalization plan.'
      );
    } finally {
      setIsRemediatingAll(false);
    }
  };

  const handleExecuteActionStep = async (step: OperationalActionStep) => {
    if (isRemediatingAll || executingStepId) return;
    setExecutingStepId(step.id);
    setActionError(null);
    try {
      const res = await servicesApi.remediate({
        scope: 'step',
        stepId: step.id,
      });
      applyRemediationResult(res, step.title);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to execute remediation step.'
      );
    } finally {
      setExecutingStepId(null);
    }
  };

  const handleRemediateReflectionScope = async () => {
    if (!reflectionTarget || isRemediatingAll || executingStepId) return;
    const scopeKey =
      reflectionTarget.scope === 'cluster' ? 'cluster' : reflectionTarget.scope;
    setExecutingStepId(`drawer-${scopeKey}`);
    setActionError(null);
    try {
      const res = await servicesApi.remediate(
        reflectionTarget.scope === 'cluster'
          ? { scope: 'all' }
          : reflectionTarget.scope === 'service'
            ? { scope: 'service', targetId: reflectionTarget.serviceId }
            : { scope: 'rubrique', targetId: reflectionTarget.rubriqueId }
      );
      applyRemediationResult(res, activeReflection?.targetName || 'Scope Remediation');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to remediate target scope.'
      );
    } finally {
      setExecutingStepId(null);
    }
  };

  const handleGenerateAiBrief = async () => {
    if (isGeneratingAiBrief) return;
    setIsGeneratingAiBrief(true);
    setActionError(null);
    try {
      const res = await servicesApi.generateAiActionPlan();
      setAiBrief(res.aiBrief);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to generate AI action brief.'
      );
    } finally {
      setIsGeneratingAiBrief(false);
    }
  };

  const activeDiagnosticKey = activeReflection
    ? `${activeReflection.scope}:${activeReflection.targetId}`
    : null;

  const handleOpenReflection = (target: ReflectionTarget) => {
    setDiagnoseError(null);
    setReflectionTarget(target);
    if (target.scope === 'service') {
      onInspectedServiceChange?.(target.serviceId);
    } else {
      onInspectedServiceChange?.(null);
    }
  };

  const handleRunGeminiDiagnostic = async () => {
    if (!activeReflection || isDiagnosing) return;
    const key = `${activeReflection.scope}:${activeReflection.targetId}`;
    setIsDiagnosing(true);
    setDiagnoseError(null);
    try {
      const res = await servicesApi.diagnose({
        scope: activeReflection.scope,
        targetId:
          activeReflection.scope === 'cluster'
            ? undefined
            : activeReflection.targetId,
      });
      setDiagnosticsByKey((prev) => ({
        ...prev,
        [key]: res.diagnostic,
      }));
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to generate Gemini diagnostic at this time.';
      setDiagnoseError(msg);
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handleOpenOrbitFromDrawer = (order: string) => {
    setReflectionTarget(null);
    onInspectedServiceChange?.(null);
    if (onOpenOrbitWithOrder) {
      onOpenOrbitWithOrder(order);
    } else {
      onOpenOrbit();
    }
  };

  const handleInspectAgentFromDrawer = (agentId: string) => {
    setReflectionTarget(null);
    onInspectedServiceChange?.(null);
    onInspectAgent(agentId);
  };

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

  const handleResetFilters = () => {
    setQuery('');
    setStatusFilter('all');
    onSelectRubrique(null);
    onSelectPillar(null);
  };

  const formattedLastSync = useMemo(() => {
    const ts = lastRefreshedAt || stats.lastCheckedAt;
    if (!ts) return 'Initial sync';
    try {
      return new Date(ts).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return ts;
    }
  }, [lastRefreshedAt, stats.lastCheckedAt]);

  return (
    <div className="space-y-3">
      {/* Unified Operational Pillar Strip + Refresh & Auto-Refresh Telemetry Bar */}
      <section
        aria-label="SENSORIUM operational pillars"
        className="bg-white dark:bg-[#1e2023] rounded-[20px] p-3.5 sm:p-4 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-[#8E929C]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#111317] dark:text-white">
              <Server className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
              {organizationName || 'SENSORIUM'}
            </span>
            <span aria-hidden="true">›</span>
            <span>Frankfurt Datacenter (EU-1 Cluster)</span>
            <span aria-hidden="true">›</span>
            <span className="font-mono">
              {stats.totalServices} services · Zero-Trust {zeroTrustPct}%
            </span>
            <span aria-hidden="true">·</span>
            <span
              className="text-emerald-600 dark:text-[#4edea3] font-medium font-mono tabular-nums"
              data-testid="services-last-sync"
            >
              {isLoadingTelemetry
                ? 'Loading telemetry…'
                : `Synced ${formattedLastSync}`}
            </span>
          </div>

          {/* Manual Refresh + Auto-Refresh + Cluster Reflection */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Automatic refresh interval"
              className="inline-flex items-center bg-[#F2F4F7] dark:bg-[#282a2d] rounded-xl p-0.5 border border-slate-200/60 dark:border-white/[0.06]"
            >
              <span className="px-2 text-[11px] text-[#8E929C] font-medium whitespace-nowrap">
                Auto
              </span>
              {AUTO_REFRESH_OPTIONS.map((opt) => {
                const active = autoRefreshInterval === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setAutoRefreshInterval(opt.value)}
                    data-testid={`services-autorefresh-${opt.value}`}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-white dark:bg-[#16181b] text-[#111317] dark:text-white shadow-xs'
                        : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              {autoRefreshInterval !== 'off' && (
                <span
                  data-testid="services-autorefresh-countdown"
                  className="px-2 text-[11px] font-mono tabular-nums text-[#D96B43] font-semibold whitespace-nowrap"
                >
                  {countdownSeconds}s
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshTelemetry(selectedRubriqueId)}
              disabled={isRefreshingTelemetry}
              data-testid="services-refresh-button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-semibold text-[#111317] dark:text-white disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              {isRefreshingTelemetry ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D96B43]" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-[#D96B43]" />
              )}
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenReflection({ scope: 'cluster' })}
              data-testid="services-cluster-diagnostic-button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#E5FA52] dark:text-[#D96B43]" />
              <span>Cluster Diagnostic</span>
            </button>
          </div>
        </div>

        {telemetryError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{telemetryError}</span>
            </span>
            <button
              type="button"
              onClick={() => void handleRefreshTelemetry(selectedRubriqueId)}
              className="font-semibold underline hover:no-underline whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {/* Mode / Pillar Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectPillar(null);
              onSelectRubrique(null);
            }}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              !selectedPillar && !selectedRubriqueId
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
                className={`px-3 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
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

        {/* Search, Status Filter & Expand/Collapse Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-3.5 h-3.5 text-[#8E929C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by service, role, endpoint, cluster..."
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

            {/* Health Status Segmented Filter */}
            <div
              role="group"
              aria-label="Filter by health status"
              className="inline-flex items-center bg-[#F2F4F7] dark:bg-[#282a2d] rounded-xl p-0.5 border border-slate-200/60 dark:border-white/[0.06] tabular-nums"
            >
              {(
                [
                  { id: 'all', label: `All (${stats.totalServices})` },
                  { id: 'online', label: `Online (${stats.onlineCount})` },
                  { id: 'degraded', label: `Degraded (${stats.degradedCount})` },
                  { id: 'standby', label: `Standby (${stats.standbyCount})` },
                ] as const
              ).map((item) => {
                const active = statusFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    data-testid={`services-status-filter-${item.id}`}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-white dark:bg-[#16181b] text-[#111317] dark:text-white shadow-xs'
                        : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(selectedRubriqueId || selectedPillar || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E5FA52] text-[#111317] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>
                  {selectedRubriqueId
                    ? SENSORIUM_RUBRIQUES.find((r) => r.id === selectedRubriqueId)?.title
                    : selectedPillar || `Status: ${statusFilter}`}
                </span>
                <X className="w-3 h-3" />
              </button>
            )}

            {/* Catalog View Switch: Categories | All 128 Roles | 3D Twin */}
            <div
              role="group"
              aria-label="Service catalog display mode"
              className="inline-flex items-center bg-[#F2F4F7] dark:bg-[#282a2d] rounded-xl p-0.5 border border-slate-200/60 dark:border-white/[0.06]"
            >
              <button
                type="button"
                onClick={() => setCatalogViewMode('categories')}
                data-testid="services-view-categories"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  catalogViewMode === 'categories'
                    ? 'bg-white dark:bg-[#16181b] text-[#111317] dark:text-white shadow-xs'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Categories</span>
              </button>
              <button
                type="button"
                onClick={() => setCatalogViewMode('directory')}
                data-testid="services-view-directory"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  catalogViewMode === 'directory'
                    ? 'bg-white dark:bg-[#16181b] text-[#111317] dark:text-white shadow-xs'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                <List className="w-3 h-3" />
                <span>All {SENSORIUM_TOTAL_SERVICES} Roles</span>
              </button>
              <button
                type="button"
                onClick={() => setCatalogViewMode('twin')}
                data-testid="services-view-twin"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  catalogViewMode === 'twin'
                    ? 'bg-white dark:bg-[#16181b] text-[#111317] dark:text-white shadow-xs'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                <Box className="w-3 h-3 text-[#D96B43]" />
                <span>3D Twin</span>
              </button>
            </div>

            {/* Export PDF / Word buttons */}
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => exportServicesPdf(stats, filteredServices)}
                title="Export audit report as PDF"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-[11px] font-semibold text-slate-700 dark:text-white whitespace-nowrap shrink-0 transition"
              >
                <Download className="w-3 h-3 text-[#D96B43]" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => void exportServicesDocx(stats, filteredServices)}
                title="Export audit report as Word DOCX"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-[11px] font-semibold text-slate-700 dark:text-white whitespace-nowrap shrink-0 transition"
              >
                <Download className="w-3 h-3 text-[#D96B43]" />
                <span>DOCX</span>
              </button>
            </div>

            {catalogViewMode === 'categories' && (
              <>
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                >
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                  <span>Expand all</span>
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                >
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                  <span>Collapse all</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {catalogViewMode === 'categories' && (
        <>
          {/* Interactive Operational Action Plan Panel */}
          <OperationalActionPlanPanel
            plan={operationalPlan}
            aiBrief={aiBrief}
            isLoading={isLoadingTelemetry}
            isRemediatingAll={isRemediatingAll}
            executingStepId={executingStepId}
            isGeneratingAiBrief={isGeneratingAiBrief}
            actionError={actionError}
            lastExecutionSummary={lastExecutionSummary}
            onExecuteAll={() => void handleExecuteAllRemediation()}
            onExecuteStep={(step) => void handleExecuteActionStep(step)}
            onGenerateAiBrief={() => void handleGenerateAiBrief()}
            onReverifyProbes={() => void handleRefreshTelemetry(null)}
          />

          {/* KPI Cards + Recharts Statistics */}
          <ServicesStatisticsPanel
            stats={stats}
            selectedPillar={selectedPillar}
            statusFilter={statusFilter}
            onSelectPillar={(pillar) => {
              onSelectRubrique(null);
              onSelectPillar(pillar);
            }}
            onSelectStatusFilter={setStatusFilter}
            onSelectRubrique={(rubriqueId) => {
              onSelectPillar(null);
              onSelectRubrique(
                selectedRubriqueId === rubriqueId ? null : rubriqueId
              );
            }}
          />
        </>
      )}

      {/* Rubriques & Services Accordion Cards OR Full 128-Role Matrix OR 3D Twin Viewer */}
      {filteredRubriques.length === 0 ? (
        <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-8 text-center text-xs text-[#8E929C] border border-white dark:border-white/[0.06] space-y-3">
          <p>No services match your current filters.</p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3.5 py-1.5 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] font-semibold"
          >
            Reset filters
          </button>
        </div>
      ) : catalogViewMode === 'directory' ? (
        <ServicesRoleDirectoryTable
          services={filteredServices}
          agentById={agentById}
          onInspectService={(serviceId) =>
            handleOpenReflection({ scope: 'service', serviceId })
          }
          onInspectAgent={onInspectAgent}
          onSelectRubrique={(rubriqueId) => {
            onSelectPillar(null);
            onSelectRubrique(rubriqueId);
            setCatalogViewMode('categories');
          }}
        />
      ) : catalogViewMode === 'twin' ? (
        <ThreeBimTwinViewer
          services={filteredServices}
          onSelectService={(serviceId) =>
            handleOpenReflection({ scope: 'service', serviceId })
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filteredRubriques.map((rubrique) => {
            const isOpen =
              expandedIds.has(rubrique.id) ||
              query.trim().length > 0 ||
              statusFilter !== 'all';
            const rubStat = rubriqueStatById.get(rubrique.id);
            const rubriqueVisual = resolveRubriqueImage(rubrique.id);

            return (
              <section
                key={rubrique.id}
                aria-label={rubrique.title}
                className="bg-white dark:bg-[#1e2023] rounded-[18px] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(rubrique.id)}
                    aria-expanded={isOpen}
                    className="flex-1 flex items-center justify-between gap-3 text-left min-w-0"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-9 sm:w-16 sm:h-10 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] border border-slate-200/80 dark:border-white/[0.08] overflow-hidden shrink-0">
                        <img
                          src={rubriqueVisual.src}
                          alt={rubriqueVisual.alt}
                          referrerPolicy="no-referrer"
                          data-testid={`rubrique-image-${rubrique.id}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h2 className="text-xs sm:text-sm font-bold tracking-wide text-[#111317] dark:text-white truncate">
                            {rubrique.title}
                          </h2>
                          <span className="text-[11px] font-medium text-[#8E929C]">
                            · {rubrique.pillar}
                          </span>
                          {rubStat && (
                            <span className="text-[11px] font-mono tabular-nums text-[#8E929C]">
                              · {rubStat.availabilityPct.toFixed(0)}% SLA · p95{' '}
                              {rubStat.p95LatencyMs}ms
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#8E929C] truncate mt-0.5">
                          {rubrique.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono font-semibold text-slate-700 dark:text-[#e2e2e6] tabular-nums">
                        {rubrique.services.length}
                      </span>
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-[#8E929C]" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#8E929C]" />
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleOpenReflection({
                        scope: 'rubrique',
                        rubriqueId: rubrique.id,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-[11px] font-semibold text-slate-700 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Activity className="w-3 h-3 text-[#D96B43]" />
                    <span>Analyze</span>
                  </button>
                </div>

                {isOpen && (
                  <div className="px-4 pb-3.5 pt-2 border-t border-slate-100 dark:border-white/[0.06] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {rubrique.services.map((svc) => {
                      const linkedAgent = agentById.get(svc.linkedAgentId);
                      const agentName = linkedAgent?.name || 'Multi-Agent Router';
                      const statusLabel =
                        svc.status === 'degraded'
                          ? 'Degraded'
                          : svc.status === 'standby'
                            ? 'Standby'
                            : 'Online';
                      const deltaSuffix =
                        svc.latencyDeltaMs !== 0
                          ? ` (${svc.latencyDeltaMs > 0 ? '+' : ''}${svc.latencyDeltaMs}ms)`
                          : '';
                      const serviceVisual = resolveServiceItemImage(
                        rubrique.id,
                        svc.id,
                        svc.name
                      );

                      return (
                        <div
                          key={svc.id}
                          className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1a1c1f] border border-slate-100 dark:border-white/[0.06] flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-11 h-7 rounded-md overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-200 dark:bg-[#282a2d] shrink-0">
                                  <img
                                    src={serviceVisual.src}
                                    alt={serviceVisual.alt}
                                    referrerPolicy="no-referrer"
                                    data-testid={`service-card-image-${svc.id}`}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    svc.status === 'degraded'
                                      ? 'bg-amber-400'
                                      : svc.status === 'standby'
                                        ? 'bg-slate-400'
                                        : 'bg-emerald-500 dark:bg-[#4edea3]'
                                  }`}
                                  title={statusLabel}
                                />
                                <span className="text-xs font-semibold text-[#111317] dark:text-white truncate">
                                  {svc.name}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenReflection({
                                    scope: 'service',
                                    serviceId: svc.id,
                                  })
                                }
                                title={`Reflection & diagnostics for ${svc.name}`}
                                data-testid={`service-reflect-${svc.id}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#282a2d] hover:bg-slate-100 dark:hover:bg-[#333538] border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-medium text-slate-700 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                              >
                                <Activity className="w-3 h-3 text-[#D96B43]" />
                                <span>Inspect</span>
                              </button>
                            </div>

                            <p
                              data-testid={`service-role-${svc.id}`}
                              className="text-[11px] text-slate-600 dark:text-[#c4c7c9] leading-relaxed line-clamp-2"
                            >
                              {svc.summary}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div className="text-[11px] font-mono text-[#8E929C] truncate tabular-nums">
                              {statusLabel} · {svc.latencyMs}ms{deltaSuffix} ·{' '}
                              {rubrique.cluster}
                            </div>

                            <button
                              type="button"
                              onClick={() => onInspectAgent(svc.linkedAgentId)}
                              title={
                                linkedAgent
                                  ? `${linkedAgent.name}: ${linkedAgent.description}`
                                  : 'Multi-Agent Router'
                              }
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-[#282a2d] hover:bg-slate-100 dark:hover:bg-[#333538] border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-medium text-slate-800 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                            >
                              <Bot className="w-3 h-3 text-[#D96B43]" />
                              <span>{agentName}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <div className="text-[11px] text-[#8E929C] text-right font-mono tabular-nums px-1">
        {visibleServicesCount} / {SENSORIUM_TOTAL_SERVICES} service
        {visibleServicesCount === 1 ? '' : 's'} displayed · {filteredRubriques.length}{' '}
        {filteredRubriques.length === 1 ? 'category' : 'categories'}
      </div>

      <ServiceReflectionDrawer
        reflection={activeReflection}
        diagnostic={
          activeDiagnosticKey ? (diagnosticsByKey[activeDiagnosticKey] ?? null) : null
        }
        isDiagnosing={isDiagnosing}
        diagnoseError={diagnoseError}
        canRemediateScope={canRemediateActiveReflection}
        isRemediatingScope={executingStepId !== null}
        onRemediateScope={() => void handleRemediateReflectionScope()}
        onClose={() => {
          setReflectionTarget(null);
          onInspectedServiceChange?.(null);
        }}
        onRunGeminiDiagnostic={() => void handleRunGeminiDiagnostic()}
        onInspectAgent={handleInspectAgentFromDrawer}
        onOpenOrbitWithOrder={handleOpenOrbitFromDrawer}
        onInjectForScope={
          onInjectForService
            ? (scope, id) => {
                setReflectionTarget(null);
                onInspectedServiceChange?.(null);
                if (scope === 'service') {
                  onInjectForService(mapServiceIdToPreferredTarget(id));
                } else {
                  const rub = enrichedData.rubriques.find((r) => r.id === id);
                  const firstSvc = rub?.services[0];
                  onInjectForService(
                    firstSvc ? mapServiceIdToPreferredTarget(firstSvc.id) : `service:${id}`
                  );
                }
              }
            : undefined
        }
      />
    </div>
  );
}
