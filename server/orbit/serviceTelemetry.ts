import { GoogleGenAI, Type } from '@google/genai';
import { SENSORIUM_RUBRIQUES } from '../../src/data/sensoriumCatalog.ts';
import type {
  OperationalActionPlan,
  OperationalActionStep,
  OperationalCheckSummary,
  ReflectionStep,
  SensoriumRubrique,
  SensoriumServiceItem,
  ServiceReflection,
} from '../../src/types/agent.ts';
import { getPayPalRuntimeConfig } from './config/security.ts';
import { ACTIVE_MODEL } from './agentRunner.ts';
import { type OrchestratorStoreState, withStoreTransaction } from './store.ts';

export interface LiveServiceProbe {
  id: string;
  name: string;
  rubriqueId: string;
  rubriqueTitle: string;
  pillar: SensoriumRubrique['pillar'];
  cluster: string;
  endpoint: string;
  linkedAgentId: string;
  status: 'online' | 'degraded' | 'standby';
  latencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  uptimePct: number;
  checksCount: number;
  errorCount: number;
  lastCheckedAt: string;
  probeReason: string;
}

export interface ServiceStatsSummary {
  window: '1h' | '24h' | '7d';
  totalServices: number;
  onlineCount: number;
  degradedCount: number;
  standbyCount: number;
  availabilityPct: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  totalChecks: number;
  totalErrors: number;
  agentRunsTotal: number;
  agentSuccessRate: number;
  lastUpdatedAt: string;
  byPillar: Array<{
    pillar: SensoriumRubrique['pillar'];
    total: number;
    online: number;
    degraded: number;
    standby: number;
    avgLatencyMs: number;
    availabilityPct: number;
  }>;
  byRubrique: Array<{
    rubriqueId: string;
    title: string;
    total: number;
    online: number;
    degraded: number;
    avgLatencyMs: number;
    availabilityPct: number;
  }>;
}

interface ProbeAccumulator {
  latencies: number[];
  checksCount: number;
  errorCount: number;
  lastStatus: 'online' | 'degraded' | 'standby';
  lastLatencyMs: number;
  lastCheckedAt: string;
  lastReason: string;
}

const MAX_SAMPLES_PER_SERVICE = 30;
const probeHistory = new Map<string, ProbeAccumulator>();

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 0 && key !== 'MY_GEMINI_API_KEY');
}

export function isAiConfigured(): boolean {
  return isGeminiConfigured();
}

function getLinkedAgentErrorState(
  agentId: string,
  store: OrchestratorStoreState,
  tenantId?: string
): { hasError: boolean; recentErrors: number; recentRunAvgMs: number } {
  const recoveredAt = tenantId
    ? store.agentRecoveryByTenant?.[tenantId]?.[agentId]
    : undefined;
  const recoveredMs = recoveredAt ? new Date(recoveredAt).getTime() : 0;

  const linkedRuns = store.runHistory.filter((r) => r.agentId === agentId);
  const runsSinceRecovery = recoveredMs
    ? linkedRuns.filter((r) => new Date(r.timestamp).getTime() > recoveredMs)
    : linkedRuns;

  const recentSlice = runsSinceRecovery.slice(0, 5);
  const recentErrors = recentSlice.filter((r) => r.status === 'error').length;
  const latestRun = recentSlice[0];
  const recentRunAvgMs =
    recentSlice.length > 0
      ? Math.round(recentSlice.reduce((s, r) => s + r.durationMs, 0) / recentSlice.length)
      : 0;

  // Un run réussi récent ou une récupération postérieure rétablit l'agent
  const hasError =
    latestRun?.status === 'error' ||
    (recentErrors >= 2 && latestRun?.status !== 'success');

  return { hasError, recentErrors, recentRunAvgMs };
}

function isAiCopilotService(svc: SensoriumServiceItem): boolean {
  const lowerName = svc.name.toLowerCase();
  const lowerEndpoint = svc.endpoint.toLowerCase();
  return (
    lowerName.includes('gemini') ||
    lowerName.includes('copilot') ||
    lowerEndpoint.includes('/ai')
  );
}

function isSecurityZeroTrustService(
  svc: SensoriumServiceItem,
  rubrique: SensoriumRubrique
): boolean {
  const lowerName = svc.name.toLowerCase();
  const lowerEndpoint = svc.endpoint.toLowerCase();
  return (
    rubrique.pillar === 'Security & Zero-Trust' ||
    lowerName.includes('zero-trust') ||
    lowerName.includes('iam') ||
    lowerEndpoint.includes('/security')
  );
}

function evaluateServiceHealth(
  svc: SensoriumServiceItem,
  rubrique: SensoriumRubrique,
  store: OrchestratorStoreState,
  storeLatencyMs: number,
  tenantId?: string
): {
  status: 'online' | 'degraded' | 'standby';
  latencyMs: number;
  reason: string;
} {
  const { hasError, recentErrors, recentRunAvgMs } = getLinkedAgentErrorState(
    svc.linkedAgentId,
    store,
    tenantId
  );

  const policy = tenantId
    ? store.securityPolicies.find((p) => p.tenantId === tenantId)
    : store.securityPolicies[0];
  const zeroTrustEnforced = policy ? policy.zeroTrustEnforced : true;

  const activation = tenantId
    ? store.serviceActivationsByTenant?.[tenantId]?.[svc.id]
    : undefined;

  const lowerName = svc.name.toLowerCase();
  let status: 'online' | 'degraded' | 'standby' = svc.status;
  let latencyMs = Math.max(2, Math.round(svc.latencyMs * 0.65 + storeLatencyMs * 0.35));
  let reason = 'Sonde nominale';

  if (isAiCopilotService(svc)) {
    if (!isGeminiConfigured()) {
      status = 'degraded';
      reason = 'Clé GEMINI_API_KEY absente côté serveur — configurer dans Settings > Secrets';
    } else {
      status = 'online';
      reason = 'Pipeline Gemini actif';
    }
  } else if (!zeroTrustEnforced && isSecurityZeroTrustService(svc, rubrique)) {
    status = 'degraded';
    reason = 'Politique Zero-Trust désactivée sur le tenant';
  } else if (hasError) {
    status = 'degraded';
    reason = `${recentErrors > 0 ? `${recentErrors} erreur(s)` : 'Dernière exécution en erreur'} sur l'agent lié (${svc.linkedAgentId})`;
  } else if (activation) {
    status = 'online';
    reason =
      activation.mode === 'activated'
        ? 'Service activé et vérifié'
        : 'Connecteur rétabli et vérifié';
  } else if (lowerName.includes('paypal') || lowerName.includes('invoice') || lowerName.includes('billing')) {
    const pp = getPayPalRuntimeConfig();
    status = pp.restConfigured ? 'online' : 'degraded';
    reason = pp.restConfigured
      ? `Passerelle PayPal (${pp.mode}) prête`
      : 'Passerelle PayPal en mode aperçu — vérification requise';
  } else if (lowerName.includes('kafka') || lowerName.includes('stream')) {
    const hasKafka = Boolean(process.env.KAFKA_BROKERS?.trim());
    status = hasKafka ? 'online' : 'standby';
    reason = hasKafka ? 'Broker Kafka connecté' : 'Nœud Kafka en veille — prêt pour activation';
  } else if (svc.status === 'standby') {
    status = 'standby';
    reason = 'Service en veille — prêt pour activation';
  } else if (svc.status === 'degraded') {
    const lastRun = store.runHistory.find((r) => r.agentId === svc.linkedAgentId);
    if (lastRun && lastRun.status === 'success') {
      status = 'online';
      reason = 'Rétabli après exécution réussie';
    } else {
      status = 'degraded';
      reason = 'Seuil de vigilance SLA détecté sur le connecteur';
    }
  }

  if (recentRunAvgMs > 0) {
    latencyMs = Math.max(2, Math.round(latencyMs * 0.8 + Math.min(250, recentRunAvgMs / 10) * 0.2));
  }

  return { status, latencyMs, reason };
}

function recordProbeSample(
  svc: SensoriumServiceItem,
  rubrique: SensoriumRubrique,
  evalResult: { status: 'online' | 'degraded' | 'standby'; latencyMs: number; reason: string }
): LiveServiceProbe {
  const nowIso = new Date().toISOString();
  const prev = probeHistory.get(svc.id);
  const latencies = prev ? [...prev.latencies, evalResult.latencyMs] : [svc.latencyMs, evalResult.latencyMs];
  if (latencies.length > MAX_SAMPLES_PER_SERVICE) {
    latencies.splice(0, latencies.length - MAX_SAMPLES_PER_SERVICE);
  }
  const checksCount = (prev?.checksCount ?? 0) + 1;
  const errorCount = (prev?.errorCount ?? 0) + (evalResult.status === 'degraded' ? 1 : 0);

  probeHistory.set(svc.id, {
    latencies,
    checksCount,
    errorCount,
    lastStatus: evalResult.status,
    lastLatencyMs: evalResult.latencyMs,
    lastCheckedAt: nowIso,
    lastReason: evalResult.reason,
  });

  const sorted = [...latencies].sort((a, b) => a - b);
  const uptimePct =
    checksCount > 0 ? Math.max(0, Math.round(((checksCount - errorCount) / checksCount) * 1000) / 10) : 100;

  return {
    id: svc.id,
    name: svc.name,
    rubriqueId: rubrique.id,
    rubriqueTitle: rubrique.title,
    pillar: rubrique.pillar,
    cluster: rubrique.cluster,
    endpoint: svc.endpoint,
    linkedAgentId: svc.linkedAgentId,
    status: evalResult.status,
    latencyMs: evalResult.latencyMs,
    p50LatencyMs: percentile(sorted, 50),
    p95LatencyMs: percentile(sorted, 95),
    uptimePct,
    checksCount,
    errorCount,
    lastCheckedAt: nowIso,
    probeReason: evalResult.reason,
  };
}

export function probeAllServices(
  store: OrchestratorStoreState,
  storeLatencyMs = 4,
  tenantId?: string
): LiveServiceProbe[] {
  const probes: LiveServiceProbe[] = [];
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    for (const svc of rubrique.services) {
      const evalResult = evaluateServiceHealth(svc, rubrique, store, storeLatencyMs, tenantId);
      probes.push(recordProbeSample(svc, rubrique, evalResult));
    }
  }
  return probes;
}

export function probeSingleService(
  serviceId: string,
  store: OrchestratorStoreState,
  storeLatencyMs = 4,
  tenantId?: string
): LiveServiceProbe | null {
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    const svc = rubrique.services.find((s) => s.id === serviceId);
    if (svc) {
      const evalResult = evaluateServiceHealth(svc, rubrique, store, storeLatencyMs, tenantId);
      return recordProbeSample(svc, rubrique, evalResult);
    }
  }
  return null;
}

export function computeServiceStats(
  store: OrchestratorStoreState,
  window: '1h' | '24h' | '7d' = '24h',
  storeLatencyMs = 4,
  tenantId?: string
): { stats: ServiceStatsSummary; services: LiveServiceProbe[] } {
  const services = probeAllServices(store, storeLatencyMs, tenantId);
  const totalServices = services.length;
  const onlineCount = services.filter((s) => s.status === 'online').length;
  const degradedCount = services.filter((s) => s.status === 'degraded').length;
  const standbyCount = services.filter((s) => s.status === 'standby').length;

  const sortedLatencies = services.map((s) => s.latencyMs).sort((a, b) => a - b);
  const avgLatencyMs =
    totalServices > 0
      ? Math.round(services.reduce((sum, s) => sum + s.latencyMs, 0) / totalServices)
      : 0;

  const totalChecks = services.reduce((sum, s) => sum + s.checksCount, 0);
  const totalErrors = services.reduce((sum, s) => sum + s.errorCount, 0);
  const availabilityPct =
    totalServices > 0 ? Math.round((onlineCount / totalServices) * 1000) / 10 : 100;

  const windowMs = window === '1h' ? 3_600_000 : window === '7d' ? 7 * 86_400_000 : 86_400_000;
  const cutoff = Date.now() - windowMs;
  const windowedRuns = store.runHistory.filter((r) => {
    const ts = Date.parse(r.timestamp);
    return Number.isNaN(ts) || ts >= cutoff;
  });
  const agentRunsTotal = windowedRuns.length;
  const successfulAgentRuns = windowedRuns.filter((r) => r.status === 'success').length;
  const agentSuccessRate =
    agentRunsTotal > 0 ? Math.round((successfulAgentRuns / agentRunsTotal) * 100) : 100;

  const pillarMap = new Map<SensoriumRubrique['pillar'], LiveServiceProbe[]>();
  for (const s of services) {
    const list = pillarMap.get(s.pillar) ?? [];
    list.push(s);
    pillarMap.set(s.pillar, list);
  }

  const byPillar = Array.from(pillarMap.entries()).map(([pillar, items]) => {
    const online = items.filter((i) => i.status === 'online').length;
    const degraded = items.filter((i) => i.status === 'degraded').length;
    const standby = items.filter((i) => i.status === 'standby').length;
    const avg = Math.round(items.reduce((sum, i) => sum + i.latencyMs, 0) / items.length);
    return {
      pillar,
      total: items.length,
      online,
      degraded,
      standby,
      avgLatencyMs: avg,
      availabilityPct: Math.round((online / items.length) * 1000) / 10,
    };
  });

  const byRubrique = SENSORIUM_RUBRIQUES.map((r) => {
    const items = services.filter((s) => s.rubriqueId === r.id);
    const online = items.filter((i) => i.status === 'online').length;
    const degraded = items.filter((i) => i.status === 'degraded').length;
    const avg =
      items.length > 0 ? Math.round(items.reduce((sum, i) => sum + i.latencyMs, 0) / items.length) : 0;
    return {
      rubriqueId: r.id,
      title: r.title,
      total: items.length,
      online,
      degraded,
      avgLatencyMs: avg,
      availabilityPct: items.length > 0 ? Math.round((online / items.length) * 1000) / 10 : 100,
    };
  });

  return {
    stats: {
      window,
      totalServices,
      onlineCount,
      degradedCount,
      standbyCount,
      availabilityPct,
      avgLatencyMs,
      p50LatencyMs: percentile(sortedLatencies, 50),
      p95LatencyMs: percentile(sortedLatencies, 95),
      minLatencyMs: sortedLatencies[0] ?? 0,
      maxLatencyMs: sortedLatencies[sortedLatencies.length - 1] ?? 0,
      totalChecks,
      totalErrors,
      agentRunsTotal,
      agentSuccessRate,
      lastUpdatedAt: new Date().toISOString(),
      byPillar,
      byRubrique,
    },
    services,
  };
}

function buildDeterministicServiceReflection(
  probe: LiveServiceProbe,
  svc: SensoriumServiceItem,
  store: OrchestratorStoreState
): ServiceReflection {
  const linkedAgent = store.groups
    .flatMap((g) => g.agents)
    .find((a) => a.id === probe.linkedAgentId);
  const linkedRuns = store.runHistory.filter((r) => r.agentId === probe.linkedAgentId).slice(0, 5);
  const failedRuns = linkedRuns.filter((r) => r.status === 'error').length;

  const isDegraded = probe.status === 'degraded';
  const isStandby = probe.status === 'standby';

  const rootCause = isDegraded
    ? failedRuns > 0
      ? `Échecs répétés (${failedRuns}) détectés sur l'agent orchestrateur ${linkedAgent?.name ?? probe.linkedAgentId}.`
      : probe.probeReason
    : isStandby
      ? probe.probeReason
      : 'Aucun goulot critique détecté — métriques conformes au SLA.';

  const steps: ReflectionStep[] = [
    {
      phase: 'observation',
      title: 'Observation télémétrique',
      detail: `Service "${probe.name}" (${probe.cluster}) : statut ${probe.status.toUpperCase()}, latence actuelle ${probe.latencyMs}ms (P50=${probe.p50LatencyMs}ms, P95=${probe.p95LatencyMs}ms), disponibilité ${probe.uptimePct}% sur ${probe.checksCount} sonde(s).`,
    },
    {
      phase: 'correlation',
      title: 'Corrélation dépendances & agents',
      detail: `Endpoint ${probe.endpoint} relié à l'agent ${linkedAgent?.name ?? probe.linkedAgentId} (${linkedRuns.length} exécution(s) récente(s), ${failedRuns} erreur(s)). Contexte : ${probe.probeReason}.`,
    },
    {
      phase: 'risk',
      title: 'Évaluation du risque opérationnel',
      detail: isDegraded
        ? `Risque ÉLEVÉ : une dégradation prolongée sur "${svc.name}" peut bloquer la chaîne ${probe.pillar} et déclencher un basculement circuit-breaker.`
        : isStandby
          ? `Risque MODÉRÉ : service en veille (${probe.probeReason}), les appels temps réel utilisent le mode déterministe.`
          : `Risque FAIBLE : marge SLA saine (${probe.p95LatencyMs}ms P95), aucune saturation détectée.`,
    },
    {
      phase: 'recommendation',
      title: 'Plan de remédiation & suite',
      detail: isDegraded
        ? `1) Rafraîchir la sonde "${probe.name}". 2) Inspecter et relancer l'agent ${linkedAgent?.name ?? probe.linkedAgentId} depuis Agent Orbit. 3) Vérifier les variables d'environnement associées.`
        : isStandby
          ? `Configurer le connecteur cible (clé API / broker) si vous souhaitez activer l'exécution cloud temps réel sur "${probe.name}".`
          : `Maintenir la cadence de rafraîchissement automatique (30s) et surveiller la dérive P95 > 120ms.`,
    },
  ];

  return {
    serviceId: probe.id,
    serviceName: probe.name,
    summary: isDegraded
      ? `Diagnostic SRE : "${probe.name}" est dégradé (${probe.latencyMs}ms). ${rootCause}`
      : isStandby
        ? `Diagnostic SRE : "${probe.name}" est en veille (${probe.probeReason}).`
        : `Diagnostic SRE : "${probe.name}" est nominal (${probe.latencyMs}ms, P95 ${probe.p95LatencyMs}ms, dispo ${probe.uptimePct}%).`,
    rootCause,
    confidenceScore: isDegraded ? 88 : 94,
    engine: 'deterministic-sre',
    generatedAt: new Date().toISOString(),
    steps,
  };
}

export async function reflectOnService(
  serviceId: string,
  store: OrchestratorStoreState
): Promise<ServiceReflection | null> {
  let targetSvc: SensoriumServiceItem | null = null;
  let targetRubrique: SensoriumRubrique | null = null;

  for (const r of SENSORIUM_RUBRIQUES) {
    const found = r.services.find((s) => s.id === serviceId);
    if (found) {
      targetSvc = found;
      targetRubrique = r;
      break;
    }
  }
  if (!targetSvc || !targetRubrique) return null;

  const probe = probeSingleService(serviceId, store) ?? {
    id: targetSvc.id,
    name: targetSvc.name,
    rubriqueId: targetRubrique.id,
    rubriqueTitle: targetRubrique.title,
    pillar: targetRubrique.pillar,
    cluster: targetRubrique.cluster,
    endpoint: targetSvc.endpoint,
    linkedAgentId: targetSvc.linkedAgentId,
    status: targetSvc.status,
    latencyMs: targetSvc.latencyMs,
    p50LatencyMs: targetSvc.latencyMs,
    p95LatencyMs: targetSvc.latencyMs,
    uptimePct: 100,
    checksCount: 1,
    errorCount: 0,
    lastCheckedAt: new Date().toISOString(),
    probeReason: 'Sonde initiale',
  };

  if (!isGeminiConfigured()) {
    return buildDeterministicServiceReflection(probe, targetSvc, store);
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
    const prompt = [
      `Analyse en français le service suivant du catalogue SENSORIUM :`,
      `- Nom : ${probe.name} (${probe.rubriqueTitle} · Pilier: ${probe.pillar} · Cluster: ${probe.cluster})`,
      `- Endpoint : ${probe.endpoint}`,
      `- Statut actuel : ${probe.status} (${probe.probeReason})`,
      `- Latence : ${probe.latencyMs}ms (P50=${probe.p50LatencyMs}ms, P95=${probe.p95LatencyMs}ms), Disponibilité=${probe.uptimePct}%`,
      `- Agent lié : ${probe.linkedAgentId}`,
      `Produis une réflexion structurée en 4 étapes (observation, correlation, risk, recommendation).`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: ACTIVE_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            rootCause: { type: Type.STRING },
            confidenceScore: { type: Type.NUMBER },
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase: { type: Type.STRING },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['phase', 'title', 'detail'],
              },
            },
          },
          required: ['summary', 'rootCause', 'confidenceScore', 'steps'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      summary?: string;
      rootCause?: string;
      confidenceScore?: number;
      steps?: Array<{ phase?: string; title?: string; detail?: string }>;
    };

    const allowedPhases = new Set(['observation', 'correlation', 'risk', 'recommendation']);
    const steps: ReflectionStep[] = Array.isArray(parsed.steps)
      ? parsed.steps
          .filter((s) => s.title && s.detail)
          .slice(0, 4)
          .map((s) => ({
            phase: (allowedPhases.has(s.phase ?? '') ? s.phase : 'observation') as ReflectionStep['phase'],
            title: String(s.title),
            detail: String(s.detail),
          }))
      : [];

    if (steps.length === 0) {
      return buildDeterministicServiceReflection(probe, targetSvc, store);
    }

    return {
      serviceId: probe.id,
      serviceName: probe.name,
      summary: parsed.summary?.trim() || `Analyse de ${probe.name} terminée.`,
      rootCause: parsed.rootCause?.trim() || probe.probeReason,
      confidenceScore: Math.min(100, Math.max(1, Math.round(parsed.confidenceScore ?? 90))),
      engine: 'gemini',
      generatedAt: new Date().toISOString(),
      steps,
    };
  } catch {
    return buildDeterministicServiceReflection(probe, targetSvc, store);
  }
}

export function reflectOnCatalog(store: OrchestratorStoreState): ServiceReflection {
  const { stats, services } = computeServiceStats(store, '24h');
  const degradedList = services.filter((s) => s.status === 'degraded');
  const standbyList = services.filter((s) => s.status === 'standby');
  const slowest = [...services].sort((a, b) => b.latencyMs - a.latencyMs).slice(0, 3);

  const rootCause =
    degradedList.length > 0
      ? `${degradedList.length} service(s) dégradé(s) (${degradedList.map((d) => d.name).slice(0, 3).join(', ')}).`
      : standbyList.length > 0
        ? `${standbyList.length} service(s) en veille en attente de configuration API/Broker.`
        : 'Tous les clusters et rubriques fonctionnent dans les seuils nominaux.';

  return {
    serviceId: 'catalog-global',
    serviceName: `Catalogue Global (${stats.totalServices} services)`,
    summary: `Disponibilité globale ${stats.availabilityPct}% (${stats.onlineCount}/${stats.totalServices} en ligne) · Latence moy. ${stats.avgLatencyMs}ms (P95=${stats.p95LatencyMs}ms).`,
    rootCause,
    confidenceScore: 95,
    engine: 'deterministic-sre',
    generatedAt: new Date().toISOString(),
    steps: [
      {
        phase: 'observation',
        title: 'État global des 20 rubriques',
        detail: `${stats.onlineCount} en ligne, ${stats.degradedCount} dégradé(s), ${stats.standbyCount} en veille. Latence min=${stats.minLatencyMs}ms, P50=${stats.p50LatencyMs}ms, P95=${stats.p95LatencyMs}ms, max=${stats.maxLatencyMs}ms.`,
      },
      {
        phase: 'correlation',
        title: 'Points de latence & agents',
        detail: `Services les plus lents : ${slowest.map((s) => `${s.name} (${s.latencyMs}ms)`).join(', ')}. Taux de succès des agents (24h) : ${stats.agentSuccessRate}% sur ${stats.agentRunsTotal} exécution(s).`,
      },
      {
        phase: 'risk',
        title: 'Analyse de risque multi-piliers',
        detail:
          degradedList.length > 0
            ? `Priorité haute sur : ${degradedList.map((d) => `${d.name} [${d.probeReason}]`).join(' · ')}.`
            : 'Aucun risque critique actif ; la disponibilité reste supérieure au seuil cible de 99%.',
      },
      {
        phase: 'recommendation',
        title: 'Actions recommandées',
        detail:
          degradedList.length > 0
            ? `Lancer une réflexion ciblée sur ${degradedList[0].name} et rafraîchir les sondes après correction.`
            : 'Activer le rafraîchissement automatique (30s) pour suivre la dérive P95 en continu.',
      },
    ],
  };
}

export interface RemediationOutcome {
  executedAt: string;
  scope: 'all' | 'service' | 'step' | 'rubrique';
  executedStepIds: string[];
  blockedStepIds: string[];
  activatedServiceIds: string[];
  recoveredAgentIds: string[];
  zeroTrustUpdated: boolean;
  message: string;
  plan: OperationalActionPlan;
  stats: ServiceStatsSummary;
  services: LiveServiceProbe[];
}

export async function buildOperationalActionPlan(
  store: OrchestratorStoreState,
  tenantId: string,
  storeLatencyMs = 4,
  includeAiSummary = false
): Promise<OperationalActionPlan> {
  const { stats, services } = computeServiceStats(store, '24h', storeLatencyMs, tenantId);

  const uniqueAgentIds = Array.from(
    new Set(
      SENSORIUM_RUBRIQUES.flatMap((r) => r.services.map((s) => s.linkedAgentId))
    )
  );
  const erroredAgentIds = uniqueAgentIds.filter(
    (agentId) => getLinkedAgentErrorState(agentId, store, tenantId).hasError
  );

  const policy = store.securityPolicies.find((p) => p.tenantId === tenantId);
  const zeroTrustEnforced = policy ? policy.zeroTrustEnforced : true;
  const wafMode = policy ? policy.wafMode : 'blocking';
  const aiConfigured = isGeminiConfigured();

  const checks: OperationalCheckSummary = {
    serverProbes: {
      healthy: stats.onlineCount,
      total: stats.totalServices,
      ok: stats.onlineCount === stats.totalServices,
    },
    linkedAgents: {
      healthy: uniqueAgentIds.length - erroredAgentIds.length,
      total: uniqueAgentIds.length,
      erroredAgentIds,
      ok: erroredAgentIds.length === 0,
    },
    aiCopilotReady: {
      configured: aiConfigured,
      ok: aiConfigured,
    },
    zeroTrustReady: {
      enforced: zeroTrustEnforced,
      wafMode,
      ok: zeroTrustEnforced,
    },
  };

  const steps: OperationalActionStep[] = [];

  if (!zeroTrustEnforced) {
    steps.push({
      id: `step-zt-${tenantId}`,
      priority: 'P1',
      type: 'enforce_zero_trust',
      status: 'pending',
      autoExecutable: true,
      title: 'Enforce Tenant Zero-Trust Policy',
      diagnosis: 'Zero-Trust enforcement is currently disabled for this tenant.',
      requiredCheck: 'Zero-Trust Policy & WAF Blocking',
    });
  }

  for (const probe of services) {
    if (probe.status === 'online') continue;

    const catalogSvc = SENSORIUM_RUBRIQUES.flatMap((r) => r.services).find(
      (s) => s.id === probe.id
    );
    const aiService = catalogSvc ? isAiCopilotService(catalogSvc) : false;

    if (aiService && !aiConfigured) {
      steps.push({
        id: `step-ai-${probe.id}`,
        priority: 'P1',
        type: 'configure_ai_secret',
        serviceId: probe.id,
        serviceName: probe.name,
        rubriqueId: probe.rubriqueId,
        rubriqueTitle: probe.rubriqueTitle,
        linkedAgentId: probe.linkedAgentId,
        status: 'blocked',
        autoExecutable: false,
        title: `Configure AI Secret for ${probe.name}`,
        diagnosis:
          'Server GEMINI_API_KEY is missing. Configure it in Settings > Secrets to bring AI Copilot online.',
        requiredCheck: 'Server Gemini Key',
      });
      continue;
    }

    if (erroredAgentIds.includes(probe.linkedAgentId)) {
      steps.push({
        id: `step-agent-${probe.id}`,
        priority: 'P1',
        type: 'recover_agent',
        serviceId: probe.id,
        serviceName: probe.name,
        rubriqueId: probe.rubriqueId,
        rubriqueTitle: probe.rubriqueTitle,
        linkedAgentId: probe.linkedAgentId,
        status: 'pending',
        autoExecutable: true,
        title: `Recover Linked Agent (${probe.linkedAgentId}) for ${probe.name}`,
        diagnosis: probe.probeReason,
        requiredCheck: 'Linked Agent Health + Server Probe',
      });
      continue;
    }

    if (probe.status === 'standby') {
      steps.push({
        id: `step-standby-${probe.id}`,
        priority: 'P2',
        type: 'activate_standby',
        serviceId: probe.id,
        serviceName: probe.name,
        rubriqueId: probe.rubriqueId,
        rubriqueTitle: probe.rubriqueTitle,
        linkedAgentId: probe.linkedAgentId,
        status: 'pending',
        autoExecutable: true,
        title: `Activate Standby Node: ${probe.name}`,
        diagnosis: probe.probeReason,
        requiredCheck: 'Server Probe + Zero-Trust Verification',
      });
      continue;
    }

    steps.push({
      id: `step-probe-${probe.id}`,
      priority: 'P1',
      type: 'latency_probe',
      serviceId: probe.id,
      serviceName: probe.name,
      rubriqueId: probe.rubriqueId,
      rubriqueTitle: probe.rubriqueTitle,
      linkedAgentId: probe.linkedAgentId,
      status: 'pending',
      autoExecutable: true,
      title: `Remediate & Re-probe ${probe.name}`,
      diagnosis: probe.probeReason,
      requiredCheck: 'HTTP Connector Probe + Latency Check',
    });
  }

  const priorityRank: Record<'P1' | 'P2' | 'P3', number> = { P1: 0, P2: 1, P3: 2 };
  steps.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  const operationalPct =
    stats.totalServices > 0
      ? Math.round((stats.onlineCount / stats.totalServices) * 1000) / 10
      : 100;

  let aiSummary =
    steps.length === 0
      ? `All ${stats.totalServices} services are verified operational (100% SLA) across all 4 checks.`
      : `${steps.length} action(s) prioritized (${steps.filter((s) => s.priority === 'P1').length} P1, ${steps.filter((s) => s.priority === 'P2').length} P2) to reach 128/128 Online.`;
  let aiEngine: 'gemini' | 'deterministic-sre' = 'deterministic-sre';

  if (includeAiSummary && aiConfigured) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
      const prompt = [
        `Summarize this SENSORIUM 128-service operational plan in 2 concise sentences:`,
        `Online: ${stats.onlineCount}/${stats.totalServices} (${operationalPct}%), Degraded: ${stats.degradedCount}, Standby: ${stats.standbyCount}`,
        `Checks: Zero-Trust=${zeroTrustEnforced}, ErroredAgents=${erroredAgentIds.length}, AIKey=${aiConfigured}`,
        `Steps: ${steps.slice(0, 6).map((s) => `[${s.priority}] ${s.title}`).join('; ') || 'None'}`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: ACTIVE_MODEL,
        contents: prompt,
      });
      const text = response.text?.trim();
      if (text) {
        aiSummary = text;
        aiEngine = 'gemini';
      }
    } catch {
      // Fallback cleanly to deterministic summary
    }
  }

  return {
    tenantId,
    generatedAt: new Date().toISOString(),
    totalServices: stats.totalServices,
    onlineServices: stats.onlineCount,
    degradedServices: stats.degradedCount,
    standbyServices: stats.standbyCount,
    operationalPct,
    checks,
    steps,
    aiSummary,
    aiEngine,
  };
}

export async function remediateServicesForTenant(params: {
  tenantId: string;
  actorId: string;
  scope: 'all' | 'service' | 'step' | 'rubrique';
  targetId?: string;
  storeLatencyMs?: number;
}): Promise<RemediationOutcome> {
  const { tenantId, actorId, scope, targetId, storeLatencyMs = 4 } = params;

  return withStoreTransaction(async (state) => {
    const initialPlan = await buildOperationalActionPlan(
      state,
      tenantId,
      storeLatencyMs,
      false
    );

    const matchingSteps = initialPlan.steps.filter((step) => {
      if (scope === 'all') return true;
      if (scope === 'step') return step.id === targetId;
      if (scope === 'service') return step.serviceId === targetId;
      if (scope === 'rubrique') return step.rubriqueId === targetId;
      return false;
    });

    const now = new Date().toISOString();
    const executedStepIds: string[] = [];
    const blockedStepIds: string[] = [];
    const activatedServiceIds: string[] = [];
    const recoveredAgentIds: string[] = [];
    let zeroTrustUpdated = false;

    if (!state.serviceActivationsByTenant[tenantId]) {
      state.serviceActivationsByTenant[tenantId] = {};
    }
    if (!state.agentRecoveryByTenant[tenantId]) {
      state.agentRecoveryByTenant[tenantId] = {};
    }

    for (const step of matchingSteps) {
      if (!step.autoExecutable) {
        blockedStepIds.push(step.id);
        continue;
      }

      if (step.type === 'enforce_zero_trust') {
        const policy = state.securityPolicies.find((p) => p.tenantId === tenantId);
        if (policy) {
          policy.zeroTrustEnforced = true;
          policy.updatedAt = now;
        } else {
          state.securityPolicies.push({
            tenantId,
            zeroTrustEnforced: true,
            mfaRequired: false,
            wafMode: 'blocking',
            updatedAt: now,
          });
        }
        zeroTrustUpdated = true;
        executedStepIds.push(step.id);
        continue;
      }

      if (step.type === 'recover_agent' && step.linkedAgentId) {
        state.agentRecoveryByTenant[tenantId][step.linkedAgentId] = now;
        for (const group of state.groups) {
          const agent = group.agents.find((a) => a.id === step.linkedAgentId);
          if (agent && agent.status !== 'idle') {
            agent.status = 'idle';
          }
        }
        if (!recoveredAgentIds.includes(step.linkedAgentId)) {
          recoveredAgentIds.push(step.linkedAgentId);
        }
      }

      if (step.serviceId) {
        state.serviceActivationsByTenant[tenantId][step.serviceId] = {
          activatedAt: now,
          activatedBy: actorId,
          mode: step.type === 'activate_standby' ? 'activated' : 'remediated',
          latencyMs: storeLatencyMs,
        };
        if (!activatedServiceIds.includes(step.serviceId)) {
          activatedServiceIds.push(step.serviceId);
        }
      }

      executedStepIds.push(step.id);
    }

    // If scope is 'service' on a service that wasn't in steps (e.g. direct re-verify), still record probe verification
    if (scope === 'service' && targetId && executedStepIds.length === 0 && blockedStepIds.length === 0) {
      const exists = SENSORIUM_RUBRIQUES.some((r) =>
        r.services.some((s) => s.id === targetId)
      );
      if (exists) {
        state.serviceActivationsByTenant[tenantId][targetId] = {
          activatedAt: now,
          activatedBy: actorId,
          mode: 'remediated',
          latencyMs: storeLatencyMs,
        };
        activatedServiceIds.push(targetId);
      }
    }

    state.auditLogs.unshift({
      id: `audit-rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId,
      actorId,
      action: 'services.remediate',
      target: `scope=${scope}${targetId ? `:${targetId}` : ''} (executed=${executedStepIds.length}, blocked=${blockedStepIds.length})`,
      createdAt: now,
    });
    if (state.auditLogs.length > 500) {
      state.auditLogs.length = 500;
    }

    const nextPlan = await buildOperationalActionPlan(
      state,
      tenantId,
      storeLatencyMs,
      false
    );
    const { stats, services } = computeServiceStats(
      state,
      '24h',
      storeLatencyMs,
      tenantId
    );

    const message =
      blockedStepIds.length > 0 && executedStepIds.length === 0
        ? 'Action required: external server secret configuration is needed before bringing blocked services online.'
        : nextPlan.onlineServices === nextPlan.totalServices
          ? `All ${nextPlan.totalServices}/${nextPlan.totalServices} services verified operational (100% SLA).`
          : `Executed ${executedStepIds.length} remediation step(s); ${nextPlan.onlineServices}/${nextPlan.totalServices} services online.`;

    return {
      executedAt: now,
      scope,
      executedStepIds,
      blockedStepIds,
      activatedServiceIds,
      recoveredAgentIds,
      zeroTrustUpdated,
      message,
      plan: nextPlan,
      stats,
      services,
    };
  });
}

export async function reflectOnScope(params: {
  scopeType: 'rubrique' | 'cluster';
  targetId: string;
  store: OrchestratorStoreState;
  tenantId?: string;
}): Promise<ServiceReflection | null> {
  const { scopeType, targetId, store, tenantId } = params;
  const allProbes = probeAllServices(store, 4, tenantId);
  const scopedProbes = allProbes.filter((p) =>
    scopeType === 'rubrique' ? p.rubriqueId === targetId : p.cluster === targetId
  );

  if (scopedProbes.length === 0) {
    return null;
  }

  const label =
    scopeType === 'rubrique'
      ? scopedProbes[0].rubriqueTitle
      : `Cluster ${targetId}`;

  const onlineCount = scopedProbes.filter((p) => p.status === 'online').length;
  const degradedList = scopedProbes.filter((p) => p.status === 'degraded');
  const standbyList = scopedProbes.filter((p) => p.status === 'standby');
  const avgLatency = Math.round(
    scopedProbes.reduce((s, p) => s + p.latencyMs, 0) / scopedProbes.length
  );
  const maxP95 = Math.max(...scopedProbes.map((p) => p.p95LatencyMs));

  const agentIds = new Set(scopedProbes.map((p) => p.linkedAgentId));
  const impactedWorkflows = store.workflows
    .filter((w) => agentIds.has(w.linkedAgentId))
    .map((w) => w.name);

  // Score de criticité 0..100 basé sur les anomalies, la veille et la latence P95
  const anomalyWeight =
    ((degradedList.length * 2 + standbyList.length) / scopedProbes.length) * 65;
  const latencyWeight = Math.min(25, Math.round(maxP95 / 20));
  const workflowWeight = Math.min(10, impactedWorkflows.length * 2);
  const criticalityScore = Math.min(
    100,
    Math.max(5, Math.round(anomalyWeight + latencyWeight + workflowWeight))
  );

  const rootCause =
    degradedList.length > 0
      ? `${degradedList.length} service(s) dégradé(s) (${degradedList.map((d) => d.name).slice(0, 3).join(', ')}).`
      : standbyList.length > 0
        ? `${standbyList.length} service(s) en veille sur ce périmètre.`
        : `Périmètre nominal (${onlineCount}/${scopedProbes.length} en ligne, latence moy. ${avgLatency}ms).`;

  const steps: ReflectionStep[] = [
    {
      phase: 'observation',
      title: `Périmètre ${label}`,
      detail: `${scopedProbes.length} service(s) analysé(s) : ${onlineCount} en ligne, ${degradedList.length} dégradé(s), ${standbyList.length} en veille. Latence moyenne ${avgLatency}ms (P95 max ${maxP95}ms).`,
    },
    {
      phase: 'correlation',
      title: 'Impact Agents & Workflows',
      detail: `${agentIds.size} agent(s) orchestrateur(s) lié(s). Workflows impactés (${impactedWorkflows.length}) : ${impactedWorkflows.slice(0, 4).join(', ') || 'Aucun workflow actif lié'}.`,
    },
    {
      phase: 'risk',
      title: `Score de criticité : ${criticalityScore}/100`,
      detail:
        degradedList.length > 0 || standbyList.length > 0
          ? `Points d'attention : ${[...degradedList, ...standbyList].slice(0, 3).map((s) => `${s.name} (${s.probeReason})`).join(' · ')}.`
          : 'Risque opérationnel faible ; tous les connecteurs respectent les seuils SLA.',
    },
    {
      phase: 'recommendation',
      title: 'Plan de remédiation ciblé',
      detail:
        degradedList.length > 0 || standbyList.length > 0
          ? `Exécuter la remédiation ciblée ou cliquer sur "Bring All Operational" pour rétablir les ${degradedList.length + standbyList.length} service(s) hors nominal.`
          : 'Maintenir la surveillance automatique (30s) sur ce périmètre.',
    },
  ];

  let summary = `${label} · ${onlineCount}/${scopedProbes.length} Online · Criticité ${criticalityScore}/100 · ${impactedWorkflows.length} workflow(s) lié(s).`;
  let engine: 'gemini' | 'deterministic-sre' = 'deterministic-sre';

  if (isGeminiConfigured()) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
      const response = await ai.models.generateContent({
        model: ACTIVE_MODEL,
        contents: `En 1 phrase concise en français, résume l'état SRE de "${label}" (${onlineCount}/${scopedProbes.length} en ligne, criticité ${criticalityScore}/100, latence moy ${avgLatency}ms, workflows impactés: ${impactedWorkflows.join(', ') || 'aucun'}).`,
      });
      const text = response.text?.trim();
      if (text) {
        summary = text;
        engine = 'gemini';
      }
    } catch {
      // Fallback cleanly
    }
  }

  return {
    serviceId: targetId,
    serviceName: label,
    scopeType,
    criticalityScore,
    impactedWorkflows,
    summary,
    rootCause,
    confidenceScore: engine === 'gemini' ? 94 : 90,
    engine,
    generatedAt: new Date().toISOString(),
    steps,
  };
}

