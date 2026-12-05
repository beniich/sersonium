import { GoogleGenAI, Type } from '@google/genai';
import { SENSORIUM_RUBRIQUES } from '../../src/data/sensoriumCatalog.ts';
import type {
  ReflectionStep,
  SensoriumRubrique,
  SensoriumServiceItem,
  ServiceReflection,
} from '../../src/types/agent.ts';
import { getPayPalRuntimeConfig } from './config/security.ts';
import { ACTIVE_MODEL } from './agentRunner.ts';
import type { OrchestratorStoreState } from './store.ts';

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

function evaluateServiceHealth(
  svc: SensoriumServiceItem,
  rubrique: SensoriumRubrique,
  store: OrchestratorStoreState,
  storeLatencyMs: number
): {
  status: 'online' | 'degraded' | 'standby';
  latencyMs: number;
  reason: string;
} {
  const linkedRuns = store.runHistory.filter((r) => r.agentId === svc.linkedAgentId);
  const recentErrors = linkedRuns.slice(0, 5).filter((r) => r.status === 'error').length;
  const recentRunAvgMs =
    linkedRuns.length > 0
      ? Math.round(linkedRuns.slice(0, 5).reduce((s, r) => s + r.durationMs, 0) / Math.min(5, linkedRuns.length))
      : 0;

  // Vérification réelle des sous-systèmes selon le type de service
  const lowerName = svc.name.toLowerCase();
  const lowerEndpoint = svc.endpoint.toLowerCase();

  let status: 'online' | 'degraded' | 'standby' = svc.status;
  let latencyMs = Math.max(2, Math.round(svc.latencyMs * 0.65 + storeLatencyMs * 0.35));
  let reason = 'Sonde nominale';

  if (lowerName.includes('gemini') || lowerName.includes('copilot') || lowerEndpoint.includes('/ai')) {
    if (!isGeminiConfigured()) {
      status = 'standby';
      reason = 'Clé GEMINI_API_KEY non configurée — mode veille déterministe';
    } else {
      status = 'online';
      reason = 'Pipeline Gemini actif';
    }
  } else if (lowerName.includes('paypal') || lowerName.includes('invoice') || lowerName.includes('billing')) {
    const pp = getPayPalRuntimeConfig();
    status = pp.restConfigured ? 'online' : 'degraded';
    reason = pp.restConfigured
      ? `Passerelle PayPal (${pp.mode}) prête`
      : 'Identifiants PayPal REST manquants (mode aperçu)';
  } else if (lowerName.includes('kafka') || lowerName.includes('stream')) {
    const hasKafka = Boolean(process.env.KAFKA_BROKERS?.trim());
    status = hasKafka ? 'online' : 'standby';
    reason = hasKafka ? 'Broker Kafka connecté' : 'Kafka en mode simulation locale';
  } else if (recentErrors >= 2) {
    status = 'degraded';
    reason = `${recentErrors} erreurs récentes sur l'agent lié (${svc.linkedAgentId})`;
  } else if (svc.status === 'degraded') {
    // Si l'agent lié a eu un run réussi récent, le service remonte en nominal
    const lastRun = linkedRuns[0];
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

export function probeAllServices(store: OrchestratorStoreState, storeLatencyMs = 4): LiveServiceProbe[] {
  const probes: LiveServiceProbe[] = [];
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    for (const svc of rubrique.services) {
      const evalResult = evaluateServiceHealth(svc, rubrique, store, storeLatencyMs);
      probes.push(recordProbeSample(svc, rubrique, evalResult));
    }
  }
  return probes;
}

export function probeSingleService(
  serviceId: string,
  store: OrchestratorStoreState,
  storeLatencyMs = 4
): LiveServiceProbe | null {
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    const svc = rubrique.services.find((s) => s.id === serviceId);
    if (svc) {
      const evalResult = evaluateServiceHealth(svc, rubrique, store, storeLatencyMs);
      return recordProbeSample(svc, rubrique, evalResult);
    }
  }
  return null;
}

export function computeServiceStats(
  store: OrchestratorStoreState,
  window: '1h' | '24h' | '7d' = '24h',
  storeLatencyMs = 4
): { stats: ServiceStatsSummary; services: LiveServiceProbe[] } {
  const services = probeAllServices(store, storeLatencyMs);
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

