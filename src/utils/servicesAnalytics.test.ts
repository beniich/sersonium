import test from 'node:test';
import assert from 'node:assert/strict';
import { SENSORIUM_RUBRIQUES } from '../data/sensoriumCatalog';
import { initialGroups } from '../data/initialGroups';
import { initialWorkflows } from '../data/fieldnoteSeed';
import type { RunRecord } from '../types/agent';
import {
  analyzeServiceReflection,
  buildOperationalActionPlan,
  computePercentile,
  computeServiceStatistics,
  enrichRubriquesWithTelemetry,
  filterEnrichedRubriques,
  type ServiceTelemetrySnapshot,
} from './servicesAnalytics';

test('computePercentile computes exact p50 and p95 percentiles and handles empty inputs', () => {
  assert.equal(computePercentile([], 50), 0);
  assert.equal(computePercentile([42], 95), 42);
  assert.equal(computePercentile([10, 20, 30, 40, 50], 50), 30);
  assert.equal(computePercentile([10, 20, 30, 40, 100], 95), 88);
});

test('enrichRubriquesWithTelemetry and computeServiceStatistics aggregate 128 services accurately', () => {
  const overrides: Record<string, ServiceTelemetrySnapshot> = {
    'patrimoine-cafm-gmao-svc-1': {
      serviceId: 'patrimoine-cafm-gmao-svc-1',
      status: 'degraded',
      latencyMs: 140,
      previousLatencyMs: 30,
      uptimePct: 96.4,
      errorRatePct: 4.2,
      lastCheckedAt: '2026-12-04T20:00:00.000Z',
    },
  };

  const { rubriques, services } = enrichRubriquesWithTelemetry(
    SENSORIUM_RUBRIQUES,
    overrides
  );
  assert.equal(services.length, 128);
  assert.equal(rubriques.length, 20);

  const degradedSvc = services.find((s) => s.id === 'patrimoine-cafm-gmao-svc-1');
  assert.ok(degradedSvc);
  assert.equal(degradedSvc.status, 'degraded');
  assert.equal(degradedSvc.latencyDeltaMs, 110);

  const stats = computeServiceStatistics(services, rubriques);
  assert.equal(stats.totalServices, 128);
  assert.equal(stats.degradedCount, 1);
  assert.equal(stats.standbyCount, 1);
  assert.equal(stats.onlineCount, 126);
  assert.equal(stats.availabilityPct, 98.4);
  assert.equal(stats.pillarBreakdown.length, 6);
  assert.equal(stats.rubriqueBreakdown.length, 20);
  assert.ok(stats.p95LatencyMs >= stats.p50LatencyMs);
  assert.equal(stats.topSlowServices[0].id, 'patrimoine-cafm-gmao-svc-1');
  assert.equal(stats.lastCheckedAt, '2026-12-04T20:00:00.000Z');
});

test('filterEnrichedRubriques filters by status, pillar, and search query', () => {
  const { rubriques } = enrichRubriquesWithTelemetry(SENSORIUM_RUBRIQUES);

  const standbyOnly = filterEnrichedRubriques(rubriques, {
    statusFilter: 'standby',
  });
  assert.equal(standbyOnly.length, 1);
  assert.equal(standbyOnly[0].services.length, 1);
  assert.equal(standbyOnly[0].services[0].status, 'standby');

  const pillarFiltered = filterEnrichedRubriques(rubriques, {
    pillar: 'AI Copilot',
  });
  assert.equal(pillarFiltered.length, 2);
});

test('analyzeServiceReflection maps degraded latency and agent error history to criticality score and impacted workflows', () => {
  const { rubriques, services } = enrichRubriquesWithTelemetry(SENSORIUM_RUBRIQUES, {
    'patrimoine-cafm-gmao-svc-1': {
      serviceId: 'patrimoine-cafm-gmao-svc-1',
      status: 'degraded',
      latencyMs: 165,
      previousLatencyMs: 24,
      uptimePct: 95.2,
      errorRatePct: 6.1,
      lastCheckedAt: '2026-12-04T20:05:00.000Z',
    },
  });
  const stats = computeServiceStatistics(services, rubriques);
  const targetService = services.find((s) => s.id === 'patrimoine-cafm-gmao-svc-1')!;
  const groupsWithError = initialGroups.map((g) => ({
    ...g,
    agents: g.agents.map((a) =>
      a.id === targetService.linkedAgentId ? { ...a, status: 'error' as const } : a
    ),
  }));
  const runHistory: RunRecord[] = [
    {
      id: 'run-err-1',
      agentId: targetService.linkedAgentId,
      agentName: 'Agent Linked',
      groupId: 'revenue',
      groupTitle: 'Revenue',
      status: 'error',
      durationMs: 1200,
      timestamp: '2026-12-04T19:55:00.000Z',
      summary: 'Timeout upstream',
      logs: ['err'],
    },
  ];

  const reflection = analyzeServiceReflection({
    scope: 'service',
    service: targetService,
    allServices: services,
    stats,
    groups: groupsWithError,
    workflows: initialWorkflows,
    runHistory,
  });

  assert.equal(reflection.severity, 'critical');
  assert.ok(reflection.criticalityScore >= 60);
  assert.equal(reflection.impactedAgents.length, 1);
  assert.equal(reflection.recentErrorRuns, 1);
  assert.ok(reflection.detectedSignals.length >= 2);
  assert.ok(reflection.defaultOrbitOrder.startsWith('run @'));
});

test('buildOperationalActionPlan prioritizes P1 blockers and standby steps, and marks 128/128 healthy when resolved', () => {
  const { services: baselineServices } = enrichRubriquesWithTelemetry(SENSORIUM_RUBRIQUES);
  const standbySvc = baselineServices.find((s) => s.status === 'standby')!;
  assert.ok(standbySvc);
  const targetAgentId = baselineServices[0].linkedAgentId;

  const planWithIssues = buildOperationalActionPlan({
    services: baselineServices,
    groups: initialGroups.map((g) => ({
      ...g,
      agents: g.agents.map((a) =>
        a.id === targetAgentId ? { ...a, status: 'error' as const } : a
      ),
    })),
    runHistory: [],
    aiConfigured: false,
    securityPolicy: { zeroTrustEnforced: false, wafMode: 'monitoring' },
  });

  assert.equal(planWithIssues.isAllOperational, false);
  assert.equal(planWithIssues.checks.aiCopilotReady, false);
  assert.equal(planWithIssues.checks.zeroTrustReady, false);
  assert.equal(planWithIssues.checks.linkedAgents.errorCount, 1);
  assert.ok(planWithIssues.steps.some((s) => s.category === 'enforce_zero_trust' && s.priority === 'P1' && s.autoExecutable));
  assert.ok(planWithIssues.steps.some((s) => s.category === 'configure_ai_secret' && s.priority === 'P1' && !s.autoExecutable && s.status === 'blocked'));
  assert.ok(planWithIssues.steps.some((s) => s.category === 'recover_agent' && s.linkedAgentId === targetAgentId));
  assert.ok(planWithIssues.steps.some((s) => s.category === 'activate_standby' && s.targetId === standbySvc.id));

  // Now simulate all 128 services online + healthy agents + AI key + Zero-Trust
  const { services: healthyServices } = enrichRubriquesWithTelemetry(SENSORIUM_RUBRIQUES, {
    [standbySvc.id]: {
      serviceId: standbySvc.id,
      status: 'online',
      latencyMs: standbySvc.latencyMs,
      previousLatencyMs: standbySvc.latencyMs,
      uptimePct: 100,
      errorRatePct: 0,
      lastCheckedAt: '2026-12-06T12:00:00.000Z',
    },
  });

  const resolvedPlan = buildOperationalActionPlan({
    services: healthyServices,
    groups: initialGroups,
    runHistory: [],
    aiConfigured: true,
    securityPolicy: { zeroTrustEnforced: true, wafMode: 'blocking' },
  });

  assert.equal(resolvedPlan.isAllOperational, true);
  assert.equal(resolvedPlan.onlineServices, 128);
  assert.equal(resolvedPlan.nonOperationalCount, 0);
  assert.equal(resolvedPlan.readinessPct, 100);
  assert.equal(resolvedPlan.steps.length, 0);
  assert.equal(resolvedPlan.checks.serverProbes.passed, true);
  assert.equal(resolvedPlan.checks.linkedAgents.passed, true);
  assert.equal(resolvedPlan.checks.aiCopilotReady, true);
  assert.equal(resolvedPlan.checks.zeroTrustReady, true);
});

test('all 128 services have unique domain-specific functional role summaries searchable via filterEnrichedRubriques', () => {
  const { rubriques, services } = enrichRubriquesWithTelemetry(SENSORIUM_RUBRIQUES);
  assert.equal(services.length, 128);

  const uniqueRoles = new Set<string>();
  for (const svc of services) {
    assert.ok(svc.summary.trim().length >= 25, `Role too short for ${svc.id}`);
    assert.equal(
      svc.summary.includes('operational service endpoint monitored under Zero-Trust SLA'),
      false,
      `Generic boilerplate found on ${svc.id}`
    );
    assert.equal(
      uniqueRoles.has(svc.summary),
      false,
      `Duplicate role summary found: ${svc.summary}`
    );
    uniqueRoles.add(svc.summary);
  }
  assert.equal(uniqueRoles.size, 128);

  const operatMatches = filterEnrichedRubriques(rubriques, { query: 'ADEME OPERAT' });
  assert.equal(operatMatches.length, 1);
  assert.equal(operatMatches[0].services[0].name, 'OPERAT Compliance Export');

  const merkleMatches = filterEnrichedRubriques(rubriques, { query: 'Merkle proofs' });
  assert.equal(merkleMatches.length, 1);
  assert.equal(merkleMatches[0].services[0].name, 'Cryptographic Log Signing');

  const stats = computeServiceStatistics(services, rubriques);
  const reflection = analyzeServiceReflection({
    scope: 'service',
    service: operatMatches[0].services[0],
    allServices: services,
    stats,
    groups: initialGroups,
    workflows: initialWorkflows,
    runHistory: [],
  });
  assert.equal(reflection.targetRole, operatMatches[0].services[0].summary);
  assert.ok(reflection.impactedAgents[0]?.description.length > 10);
  assert.ok(reflection.impactedAgents[0]?.platform.length > 0);
});
