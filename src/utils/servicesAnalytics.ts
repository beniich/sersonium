import type {
  Agent,
  Group,
  RunRecord,
  SensoriumRubrique,
  SensoriumServiceItem,
  WorkflowItem,
} from '../types/agent';

export type ServiceStatusFilter = 'all' | 'online' | 'degraded' | 'standby';
export type AutoRefreshInterval = 'off' | '15s' | '30s' | '60s';

export interface ServiceTelemetrySnapshot {
  serviceId: string;
  status: SensoriumServiceItem['status'];
  latencyMs: number;
  previousLatencyMs: number;
  uptimePct: number;
  errorRatePct: number;
  lastCheckedAt: string;
}

export interface EnrichedSensoriumService extends SensoriumServiceItem {
  rubriqueId: string;
  rubriqueTitle: string;
  rubriqueCluster: string;
  pillar: SensoriumRubrique['pillar'];
  previousLatencyMs: number;
  latencyDeltaMs: number;
  uptimePct: number;
  errorRatePct: number;
  lastCheckedAt: string;
}

export interface EnrichedSensoriumRubrique
  extends Omit<SensoriumRubrique, 'services'> {
  services: EnrichedSensoriumService[];
}

export interface PillarHealthStat {
  pillar: SensoriumRubrique['pillar'];
  shortLabel: string;
  total: number;
  online: number;
  degraded: number;
  standby: number;
  availabilityPct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
}

export interface RubriqueHealthStat {
  rubriqueId: string;
  title: string;
  shortTitle: string;
  pillar: SensoriumRubrique['pillar'];
  total: number;
  online: number;
  degraded: number;
  standby: number;
  availabilityPct: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
}

export interface ServiceStatisticsReport {
  totalServices: number;
  onlineCount: number;
  degradedCount: number;
  standbyCount: number;
  availabilityPct: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgLatencyDeltaMs: number;
  lastCheckedAt: string | null;
  pillarBreakdown: PillarHealthStat[];
  rubriqueBreakdown: RubriqueHealthStat[];
  topSlowServices: EnrichedSensoriumService[];
}

export interface ImpactedAgentInfo {
  id: string;
  name: string;
  status: Agent['status'];
  groupTitle: string;
  platform: string;
  description: string;
}

export interface ImpactedWorkflowInfo {
  id: string;
  name: string;
  status: WorkflowItem['status'];
  runsCount: number;
}

export interface ServiceReflectionAnalysis {
  scope: 'service' | 'rubrique' | 'cluster';
  targetId: string;
  targetName: string;
  subtitle: string;
  targetRole: string;
  targetEndpoint?: string;
  targetPillar?: string;
  targetCluster?: string;
  criticalityScore: number;
  severity: 'nominal' | 'attention' | 'critical';
  impactedAgents: ImpactedAgentInfo[];
  impactedWorkflows: ImpactedWorkflowInfo[];
  recentErrorRuns: number;
  detectedSignals: string[];
  ruleRecommendations: string[];
  defaultOrbitOrder: string;
}

export interface GeminiServiceDiagnostic {
  rootCauseHypothesis: string;
  severityLevel: 'nominal' | 'warning' | 'critical';
  operationalImpact: string;
  remediationSteps: string[];
  suggestedOrbitCommand: string;
  analyzedAt: string;
  model: string;
}

export interface OperationalCheckPillars {
  serverProbes: {
    healthyCount: number;
    totalCount: number;
    passed: boolean;
  };
  linkedAgents: {
    healthyCount: number;
    errorCount: number;
    totalLinked: number;
    passed: boolean;
  };
  aiCopilotReady: boolean;
  zeroTrustReady: boolean;
}

export type OperationalActionCategory =
  | 'activate_standby'
  | 'recover_agent'
  | 'enforce_zero_trust'
  | 'configure_ai_secret'
  | 'latency_probe';

export interface OperationalActionStep {
  id: string;
  priority: 'P1' | 'P2' | 'P3';
  category: OperationalActionCategory;
  title: string;
  description: string;
  targetType: 'service' | 'rubrique' | 'agent' | 'policy' | 'secret';
  targetId: string;
  serviceIds: string[];
  linkedAgentId?: string;
  status: 'pending' | 'completed' | 'blocked';
  autoExecutable: boolean;
  verificationCheck: string;
}

export interface OperationalAiBrief {
  summary: string;
  strategyNote: string;
  generatedAt: string;
  model: string;
}

export interface OperationalActionPlan {
  generatedAt: string;
  totalServices: number;
  onlineServices: number;
  nonOperationalCount: number;
  readinessPct: number;
  isAllOperational: boolean;
  checks: OperationalCheckPillars;
  steps: OperationalActionStep[];
  aiBrief?: OperationalAiBrief | null;
}

const PILLAR_SHORT_LABELS: Record<SensoriumRubrique['pillar'], string> = {
  'Showcase & Solutions': 'Showcase',
  'Global ERP View': 'Global ERP',
  'Vision Dashboard': 'Vision',
  '360° Asset Profile': 'Asset 360°',
  '3D Digital Twin': 'BIM 3D',
  'AI Copilot': 'AI Copilot',
};

export function computePercentile(values: number[], percentile: number): number {
  const valid = values
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  if (valid.length === 1) return Math.round(valid[0]);

  const clampedP = Math.max(0, Math.min(100, percentile));
  const rank = (clampedP / 100) * (valid.length - 1);
  const lowerIdx = Math.floor(rank);
  const upperIdx = Math.ceil(rank);
  if (lowerIdx === upperIdx) {
    return Math.round(valid[lowerIdx]);
  }
  const weight = rank - lowerIdx;
  return Math.round(valid[lowerIdx] * (1 - weight) + valid[upperIdx] * weight);
}

export function enrichRubriquesWithTelemetry(
  rubriques: SensoriumRubrique[],
  telemetryById: Record<string, ServiceTelemetrySnapshot> = {}
): {
  rubriques: EnrichedSensoriumRubrique[];
  services: EnrichedSensoriumService[];
} {
  const allServices: EnrichedSensoriumService[] = [];

  const enrichedRubriques: EnrichedSensoriumRubrique[] = rubriques.map((rubrique) => {
    const services: EnrichedSensoriumService[] = rubrique.services.map((svc) => {
      const snap = telemetryById[svc.id];
      const latencyMs = snap ? snap.latencyMs : svc.latencyMs;
      const previousLatencyMs = snap ? snap.previousLatencyMs : svc.latencyMs;
      const status = snap ? snap.status : svc.status;
      const uptimePct =
        snap?.uptimePct ??
        (status === 'online' ? 99.95 : status === 'degraded' ? 97.4 : 92.0);
      const errorRatePct =
        snap?.errorRatePct ??
        (status === 'online' ? 0.1 : status === 'degraded' ? 3.8 : 0.0);

      const enriched: EnrichedSensoriumService = {
        ...svc,
        status,
        latencyMs,
        previousLatencyMs,
        latencyDeltaMs: Math.round(latencyMs - previousLatencyMs),
        uptimePct,
        errorRatePct,
        lastCheckedAt: snap?.lastCheckedAt ?? '',
        rubriqueId: rubrique.id,
        rubriqueTitle: rubrique.title,
        rubriqueCluster: rubrique.cluster,
        pillar: rubrique.pillar,
      };
      allServices.push(enriched);
      return enriched;
    });

    return {
      ...rubrique,
      services,
    };
  });

  return { rubriques: enrichedRubriques, services: allServices };
}

export function filterEnrichedRubriques(
  rubriques: EnrichedSensoriumRubrique[],
  options: {
    query?: string;
    rubriqueId?: string | null;
    pillar?: SensoriumRubrique['pillar'] | null;
    statusFilter?: ServiceStatusFilter;
  }
): EnrichedSensoriumRubrique[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const statusFilter = options.statusFilter ?? 'all';

  return rubriques
    .filter((r) => {
      if (options.rubriqueId && r.id !== options.rubriqueId) return false;
      if (options.pillar && r.pillar !== options.pillar) return false;
      return true;
    })
    .map((r) => {
      const matchingServices = r.services.filter((s) => {
        if (statusFilter !== 'all' && s.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.summary.toLowerCase().includes(q) ||
          s.endpoint.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.cluster.toLowerCase().includes(q) ||
          r.pillar.toLowerCase().includes(q)
        );
      });

      return {
        ...r,
        services: matchingServices,
      };
    })
    .filter((r) => r.services.length > 0);
}

export function computeServiceStatistics(
  services: EnrichedSensoriumService[],
  rubriques: EnrichedSensoriumRubrique[]
): ServiceStatisticsReport {
  const totalServices = services.length;
  const onlineCount = services.filter((s) => s.status === 'online').length;
  const degradedCount = services.filter((s) => s.status === 'degraded').length;
  const standbyCount = services.filter((s) => s.status === 'standby').length;

  const availabilityPct =
    totalServices > 0 ? Math.round((onlineCount / totalServices) * 1000) / 10 : 0;

  const latencies = services.map((s) => s.latencyMs);
  const avgLatencyMs =
    totalServices > 0
      ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / totalServices)
      : 0;
  const p50LatencyMs = computePercentile(latencies, 50);
  const p95LatencyMs = computePercentile(latencies, 95);

  const avgLatencyDeltaMs =
    totalServices > 0
      ? Math.round(
          (services.reduce((acc, s) => acc + s.latencyDeltaMs, 0) / totalServices) * 10
        ) / 10
      : 0;

  let lastCheckedAt: string | null = null;
  for (const s of services) {
    if (s.lastCheckedAt && (!lastCheckedAt || s.lastCheckedAt > lastCheckedAt)) {
      lastCheckedAt = s.lastCheckedAt;
    }
  }

  const pillarOrder: SensoriumRubrique['pillar'][] = [
    'Showcase & Solutions',
    'Global ERP View',
    'Vision Dashboard',
    '360° Asset Profile',
    '3D Digital Twin',
    'AI Copilot',
  ];

  const pillarBreakdown: PillarHealthStat[] = pillarOrder.map((pillar) => {
    const subset = services.filter((s) => s.pillar === pillar);
    const total = subset.length;
    const online = subset.filter((s) => s.status === 'online').length;
    const degraded = subset.filter((s) => s.status === 'degraded').length;
    const standby = subset.filter((s) => s.status === 'standby').length;
    const subsetLatencies = subset.map((s) => s.latencyMs);
    const avg =
      total > 0
        ? Math.round(subsetLatencies.reduce((a, b) => a + b, 0) / total)
        : 0;
    return {
      pillar,
      shortLabel: PILLAR_SHORT_LABELS[pillar] ?? pillar,
      total,
      online,
      degraded,
      standby,
      availabilityPct: total > 0 ? Math.round((online / total) * 1000) / 10 : 0,
      avgLatencyMs: avg,
      p95LatencyMs: computePercentile(subsetLatencies, 95),
    };
  });

  const rubriqueBreakdown: RubriqueHealthStat[] = rubriques.map((r) => {
    const subset = r.services;
    const total = subset.length;
    const online = subset.filter((s) => s.status === 'online').length;
    const degraded = subset.filter((s) => s.status === 'degraded').length;
    const standby = subset.filter((s) => s.status === 'standby').length;
    const subsetLatencies = subset.map((s) => s.latencyMs);
    const avg =
      total > 0
        ? Math.round(subsetLatencies.reduce((a, b) => a + b, 0) / total)
        : 0;

    const shortTitle =
      r.title.length > 16 ? `${r.title.slice(0, 15).trim()}…` : r.title;

    return {
      rubriqueId: r.id,
      title: r.title,
      shortTitle,
      pillar: r.pillar,
      total,
      online,
      degraded,
      standby,
      availabilityPct: total > 0 ? Math.round((online / total) * 1000) / 10 : 0,
      avgLatencyMs: avg,
      p50LatencyMs: computePercentile(subsetLatencies, 50),
      p95LatencyMs: computePercentile(subsetLatencies, 95),
    };
  });

  const topSlowServices = [...services]
    .sort((a, b) => b.latencyMs - a.latencyMs)
    .slice(0, 5);

  return {
    totalServices,
    onlineCount,
    degradedCount,
    standbyCount,
    availabilityPct,
    avgLatencyMs,
    p50LatencyMs,
    p95LatencyMs,
    avgLatencyDeltaMs,
    lastCheckedAt,
    pillarBreakdown,
    rubriqueBreakdown,
    topSlowServices,
  };
}

export function analyzeServiceReflection(params: {
  scope: 'service' | 'rubrique' | 'cluster';
  service?: EnrichedSensoriumService | null;
  rubrique?: EnrichedSensoriumRubrique | null;
  allServices: EnrichedSensoriumService[];
  stats: ServiceStatisticsReport;
  groups: Group[];
  workflows: WorkflowItem[];
  runHistory: RunRecord[];
}): ServiceReflectionAnalysis {
  const { scope, service, rubrique, allServices, stats, groups, workflows, runHistory } =
    params;

  let targetServices: EnrichedSensoriumService[] = allServices;
  let targetId = 'sensorium-cluster';
  let targetName = 'SENSORIUM Cluster (128 services)';
  let subtitle = 'Global view across 20 categories and 6 operational pillars';
  let targetRole =
    'Orchestrates all 128 modular smart-building, IoT telemetry, BIM 3D, Zero-Trust security, financial ERP, and AI Copilot services across the tenant.';
  let targetEndpoint: string | undefined;
  let targetPillar: string | undefined;
  let targetCluster: string | undefined;

  if (scope === 'service' && service) {
    targetServices = [service];
    targetId = service.id;
    targetName = service.name;
    subtitle = `${service.rubriqueTitle} · ${service.endpoint}`;
    targetRole = service.summary;
    targetEndpoint = service.endpoint;
    targetPillar = service.pillar;
    targetCluster = service.rubriqueCluster;
  } else if (scope === 'rubrique' && rubrique) {
    targetServices = rubrique.services;
    targetId = rubrique.id;
    targetName = rubrique.title;
    subtitle = `${rubrique.pillar} · ${rubrique.services.length} services`;
    targetRole = rubrique.description;
    targetPillar = rubrique.pillar;
    targetCluster = rubrique.cluster;
  }

  const linkedAgentIds = new Set(targetServices.map((s) => s.linkedAgentId));

  const impactedAgents: ImpactedAgentInfo[] = [];
  for (const g of groups) {
    for (const a of g.agents) {
      if (linkedAgentIds.has(a.id)) {
        impactedAgents.push({
          id: a.id,
          name: a.name,
          status: a.status,
          groupTitle: g.title,
          platform: a.platform || g.title,
          description:
            a.description ||
            `Autonomous ${a.platform || g.title} agent in the ${g.title} pillar.`,
        });
      }
    }
  }

  const impactedWorkflows: ImpactedWorkflowInfo[] = workflows
    .filter((w) => linkedAgentIds.has(w.linkedAgentId))
    .map((w) => ({
      id: w.id,
      name: w.name,
      status: w.status,
      runsCount: w.runsCount,
    }));

  const recentErrorRuns = runHistory.filter(
    (r) => linkedAgentIds.has(r.agentId) && r.status === 'error'
  ).length;

  const degradedInScope = targetServices.filter((s) => s.status === 'degraded');
  const standbyInScope = targetServices.filter((s) => s.status === 'standby');
  const errorAgents = impactedAgents.filter((a) => a.status === 'error');
  const maxLatency = targetServices.reduce((m, s) => Math.max(m, s.latencyMs), 0);
  const maxDelta = targetServices.reduce(
    (m, s) => Math.max(m, s.latencyDeltaMs),
    0
  );

  // Compute deterministic criticality score (0-100)
  let score = 12;
  score += Math.min(40, degradedInScope.length * 18);
  score += Math.min(20, standbyInScope.length * 10);
  score += Math.min(20, errorAgents.length * 12);
  score += Math.min(15, recentErrorRuns * 6);
  if (stats.p95LatencyMs > 0 && maxLatency >= stats.p95LatencyMs) {
    score += 14;
  } else if (stats.p50LatencyMs > 0 && maxLatency > stats.p50LatencyMs * 1.4) {
    score += 7;
  }
  if (impactedWorkflows.some((w) => w.status === 'active')) {
    score += 5;
  }
  const criticalityScore = Math.max(0, Math.min(100, score));

  const severity: ServiceReflectionAnalysis['severity'] =
    criticalityScore >= 60
      ? 'critical'
      : criticalityScore >= 30
        ? 'attention'
        : 'nominal';

  const detectedSignals: string[] = [];
  if (degradedInScope.length > 0) {
    detectedSignals.push(
      `${degradedInScope.length} service(s) in degraded state (${degradedInScope
        .slice(0, 2)
        .map((s) => s.name)
        .join(', ')}).`
    );
  }
  if (standbyInScope.length > 0) {
    detectedSignals.push(
      `${standbyInScope.length} service(s) in standby (${standbyInScope
        .slice(0, 2)
        .map((s) => s.name)
        .join(', ')}).`
    );
  }
  if (stats.p95LatencyMs > 0 && maxLatency >= stats.p95LatencyMs) {
    detectedSignals.push(
      `Peak latency at ${maxLatency} ms (above cluster p95 of ${stats.p95LatencyMs} ms).`
    );
  }
  if (maxDelta >= 10) {
    detectedSignals.push(
      `Latency spike of +${maxDelta} ms detected since the last telemetry refresh.`
    );
  }
  if (errorAgents.length > 0 || recentErrorRuns > 0) {
    detectedSignals.push(
      `${errorAgents.length} agent(s) in error and ${recentErrorRuns} recent failed run(s) on linked nodes.`
    );
  }
  if (detectedSignals.length === 0) {
    detectedSignals.push(
      `Nominal behavior: latency within SLA thresholds (${maxLatency} ms, cluster p95 ${stats.p95LatencyMs} ms).`
    );
  }

  const ruleRecommendations: string[] = [];
  if (degradedInScope.length > 0 || maxLatency >= Math.max(50, stats.p95LatencyMs)) {
    ruleRecommendations.push(
      'Enable 15s auto-refresh and check worker pool saturation on this node.'
    );
  }
  if (standbyInScope.length > 0) {
    ruleRecommendations.push(
      'Switch the standby service to active health probing before the next workflow cycle.'
    );
  }
  if (impactedWorkflows.length > 0) {
    ruleRecommendations.push(
      `Monitor ${impactedWorkflows.length} dependent workflow(s) (${impactedWorkflows
        .slice(0, 2)
        .map((w) => w.name)
        .join(', ')}).`
    );
  }
  if (ruleRecommendations.length === 0) {
    ruleRecommendations.push(
      'No urgent remediation required; maintain periodic telemetry checks every 30s.'
    );
  }

  const leadAgent = impactedAgents[0];
  const defaultOrbitOrder = leadAgent
    ? `run @${leadAgent.name}`
    : 'status';

  return {
    scope,
    targetId,
    targetName,
    subtitle,
    targetRole,
    targetEndpoint,
    targetPillar,
    targetCluster,
    criticalityScore,
    severity,
    impactedAgents,
    impactedWorkflows,
    recentErrorRuns,
    detectedSignals,
    ruleRecommendations,
    defaultOrbitOrder,
  };
}

function getLatestAgentRunStatus(
  runHistory: RunRecord[]
): Map<string, 'success' | 'error'> {
  const latestByAgent = new Map<string, { status: 'success' | 'error'; ts: number }>();
  for (const run of runHistory) {
    const parsed = Date.parse(run.timestamp);
    const ts = Number.isNaN(parsed) ? 0 : parsed;
    const prev = latestByAgent.get(run.agentId);
    if (!prev || ts > prev.ts) {
      latestByAgent.set(run.agentId, { status: run.status, ts });
    }
  }
  const out = new Map<string, 'success' | 'error'>();
  for (const [agentId, entry] of latestByAgent.entries()) {
    out.set(agentId, entry.status);
  }
  return out;
}

export function buildOperationalActionPlan(params: {
  services: EnrichedSensoriumService[];
  groups: Group[];
  runHistory: RunRecord[];
  aiConfigured: boolean;
  securityPolicy?: {
    zeroTrustEnforced: boolean;
    wafMode?: 'blocking' | 'monitoring';
  } | null;
  nowIso?: string;
}): OperationalActionPlan {
  const {
    services,
    groups,
    runHistory,
    aiConfigured,
    securityPolicy,
    nowIso = new Date().toISOString(),
  } = params;

  const totalServices = services.length;
  const onlineServices = services.filter((s) => s.status === 'online').length;
  const nonOperationalCount = Math.max(0, totalServices - onlineServices);
  const readinessPct =
    totalServices > 0 ? Math.round((onlineServices / totalServices) * 1000) / 10 : 100;

  const agentById = new Map<string, Agent>();
  for (const g of groups) {
    for (const a of g.agents) {
      agentById.set(a.id, a);
    }
  }

  const latestRunStatusByAgent = getLatestAgentRunStatus(runHistory);
  const uniqueLinkedAgentIds = new Set(services.map((s) => s.linkedAgentId));

  let healthyLinkedAgents = 0;
  const errorLinkedAgents: Agent[] = [];
  for (const agentId of uniqueLinkedAgentIds) {
    const agent = agentById.get(agentId);
    const latestStatus = latestRunStatusByAgent.get(agentId);
    const hasError = agent?.status === 'error' || latestStatus === 'error';
    if (hasError && agent) {
      errorLinkedAgents.push(agent);
    } else {
      healthyLinkedAgents += 1;
    }
  }

  const zeroTrustReady = securityPolicy ? Boolean(securityPolicy.zeroTrustEnforced) : true;
  const steps: OperationalActionStep[] = [];
  const handledServiceIds = new Set<string>();

  // 1. P1: Zero-Trust policy enforcement if disabled
  if (!zeroTrustReady) {
    const ztServices = services.filter((s) => s.rubriqueId === 'zero-trust-ztna');
    for (const s of ztServices) handledServiceIds.add(s.id);
    steps.push({
      id: 'step-zt:zero-trust-ztna',
      priority: 'P1',
      category: 'enforce_zero_trust',
      title: 'Enforce Zero-Trust ZTNA & WAF Blocking Policy',
      description: `Re-enable strict tenant Zero-Trust enforcement across ${ztServices.length} identity & perimeter gateway services.`,
      targetType: 'policy',
      targetId: 'zero-trust-ztna',
      serviceIds: ztServices.map((s) => s.id),
      status: 'pending',
      autoExecutable: true,
      verificationCheck: 'Tenant Zero-Trust 100% + WAF Blocking',
    });
  }

  // 2. P1: Server Gemini AI Key missing (blocks AI Copilot nodes)
  if (!aiConfigured) {
    const aiServices = services.filter((s) => s.pillar === 'AI Copilot');
    for (const s of aiServices) handledServiceIds.add(s.id);
    steps.push({
      id: 'step-ai:gemini-key',
      priority: 'P1',
      category: 'configure_ai_secret',
      title: 'Configure Server GEMINI_API_KEY in Secrets',
      description: `${aiServices.length} AI Copilot endpoints are degraded until a valid GEMINI_API_KEY is configured in Settings > Secrets.`,
      targetType: 'secret',
      targetId: 'GEMINI_API_KEY',
      serviceIds: aiServices.map((s) => s.id),
      status: 'blocked',
      autoExecutable: false,
      verificationCheck: 'Server GEMINI_API_KEY health check',
    });
  }

  // 3. P1: Linked agents currently in error or failed latest run
  for (const agent of errorLinkedAgents) {
    const impactedSvcs = services.filter((s) => s.linkedAgentId === agent.id);
    for (const s of impactedSvcs) handledServiceIds.add(s.id);
    steps.push({
      id: `step-agent:${agent.id}`,
      priority: 'P1',
      category: 'recover_agent',
      title: `Recover & Verify Agent @${agent.name}`,
      description: `Run a live recovery probe on @${agent.name} to restore ${impactedSvcs.length} linked service node${impactedSvcs.length === 1 ? '' : 's'}.`,
      targetType: 'agent',
      targetId: agent.id,
      serviceIds: impactedSvcs.map((s) => s.id),
      linkedAgentId: agent.id,
      status: 'pending',
      autoExecutable: true,
      verificationCheck: 'Linked agent recovery probe + RunRecord success',
    });
  }

  // 4. P2: Standby services awaiting activation
  const standbyServices = services.filter(
    (s) => s.status === 'standby' && !handledServiceIds.has(s.id)
  );
  for (const svc of standbyServices) {
    handledServiceIds.add(svc.id);
    steps.push({
      id: `step-standby:${svc.id}`,
      priority: 'P2',
      category: 'activate_standby',
      title: `Activate Standby Service: ${svc.name}`,
      description: `Promote ${svc.endpoint} (${svc.rubriqueTitle}) from standby to active routing and run a live latency check.`,
      targetType: 'service',
      targetId: svc.id,
      serviceIds: [svc.id],
      linkedAgentId: svc.linkedAgentId,
      status: 'pending',
      autoExecutable: true,
      verificationCheck: `Endpoint probe (${svc.latencyMs}ms baseline)`,
    });
  }

  // 5. P2: Any remaining degraded services not explained by above blockers
  const otherDegraded = services.filter(
    (s) => s.status === 'degraded' && !handledServiceIds.has(s.id)
  );
  for (const svc of otherDegraded) {
    handledServiceIds.add(svc.id);
    steps.push({
      id: `step-probe:${svc.id}`,
      priority: 'P2',
      category: 'latency_probe',
      title: `Re-probe & Restore ${svc.name}`,
      description: `Reset degraded telemetry state on ${svc.endpoint} (${svc.rubriqueTitle}) and validate nominal SLA latency.`,
      targetType: 'service',
      targetId: svc.id,
      serviceIds: [svc.id],
      linkedAgentId: svc.linkedAgentId,
      status: 'pending',
      autoExecutable: true,
      verificationCheck: 'Server probe + SLA uptime reset',
    });
  }

  const priorityRank: Record<OperationalActionStep['priority'], number> = {
    P1: 1,
    P2: 2,
    P3: 3,
  };
  steps.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  const isAllOperational =
    totalServices > 0 &&
    onlineServices === totalServices &&
    errorLinkedAgents.length === 0 &&
    zeroTrustReady &&
    aiConfigured;

  return {
    generatedAt: nowIso,
    totalServices,
    onlineServices,
    nonOperationalCount,
    readinessPct,
    isAllOperational,
    checks: {
      serverProbes: {
        healthyCount: onlineServices,
        totalCount: totalServices,
        passed: onlineServices === totalServices && totalServices > 0,
      },
      linkedAgents: {
        healthyCount: healthyLinkedAgents,
        errorCount: errorLinkedAgents.length,
        totalLinked: uniqueLinkedAgentIds.size,
        passed: errorLinkedAgents.length === 0,
      },
      aiCopilotReady: aiConfigured,
      zeroTrustReady,
    },
    steps,
    aiBrief: null,
  };
}
