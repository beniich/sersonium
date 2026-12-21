import test from 'node:test';
import assert from 'node:assert/strict';
import { initialGroups } from '../data/initialGroups';
import { initialApprovals, initialWorkflows } from '../data/fieldnoteSeed';
import {
  SENSORIUM_RUBRIQUES,
  SENSORIUM_TOTAL_SERVICES,
} from '../data/sensoriumCatalog';
import { getAgentTechnicalSpec } from '../data/agentSpecs';
import {
  addAgentToGroup,
  applyApprovalDecision,
  computeOrchestratorStats,
  createRunRecord,
  createWorkflowItem,
  deleteAgentFromGroups,
  executeAgentRun,
  filterGroups,
  filterSensoriumRubriques,
  filterWorkflows,
  matchesAgentFilter,
  updateAgentInGroups,
} from './orchestrator';

test('initialGroups contains 6 functional pillars and 36 distinct AI agents', () => {
  assert.equal(initialGroups.length, 6);
  const titles = initialGroups.map((g) => g.title);
  assert.deepEqual(titles, ['Research', 'Content', 'The loop', 'Publish', 'Sales', 'Community']);

  const allAgents = initialGroups.flatMap((g) => g.agents);
  assert.equal(allAgents.length, 36);
  assert.equal(new Set(allAgents.map((a) => a.id)).size, 36);
  assert.equal(new Set(allAgents.map((a) => a.name)).size, 36);

  const highlightedIds = allAgents.filter((a) => a.highlighted).map((a) => a.id);
  assert.deepEqual(highlightedIds, ['r2', 'c1', 'l2', 'p2', 's2', 'cm1']);

  const validIds = new Set(allAgents.map((a) => a.id));
  for (const wf of initialWorkflows) {
    assert.ok(validIds.has(wf.linkedAgentId), `Invalid workflow agent link: ${wf.linkedAgentId}`);
  }
  for (const r of SENSORIUM_RUBRIQUES) {
    for (const svc of r.services) {
      assert.ok(validIds.has(svc.linkedAgentId), `Invalid service agent link: ${svc.linkedAgentId}`);
    }
  }
});

test('matchesAgentFilter filters by search query and status accurately', () => {
  const agent = initialGroups[0].agents[2]; // Comment Miner (idle)
  assert.equal(matchesAgentFilter(agent, '', 'all'), true);
  assert.equal(matchesAgentFilter(agent, 'comment', 'all'), true);
  assert.equal(matchesAgentFilter(agent, 'nonexistent', 'all'), false);
  assert.equal(matchesAgentFilter(agent, '', 'highlighted'), false);
  assert.equal(matchesAgentFilter(agent, '', 'active'), false);
  assert.equal(matchesAgentFilter(agent, '', 'idle'), true);

  const highlightedAgent = initialGroups[0].agents[1]; // Audience Listener (highlighted, active)
  assert.equal(matchesAgentFilter(highlightedAgent, '', 'highlighted'), true);
  assert.equal(matchesAgentFilter(highlightedAgent, '', 'active'), true);
});

test('filterGroups returns matching agent IDs and active filter flag', () => {
  const { matchingAgentIds, hasActiveFilter } = filterGroups(
    initialGroups,
    'TikTok',
    'all'
  );
  assert.equal(hasActiveFilter, true);
  assert.equal(matchingAgentIds.has('r1'), true); // Trend Scout (TikTok)
  assert.equal(matchingAgentIds.has('p2'), true); // TikTok Poster (TikTok)
  assert.equal(matchingAgentIds.has('c1'), false);
});

test('updateAgentInGroups updates only the targeted agent immutably', () => {
  const next = updateAgentInGroups(initialGroups, 'r3', (agent) => ({
    ...agent,
    status: 'success',
    name: 'Comment Intent Miner',
  }));

  const updated = next[0].agents.find((a) => a.id === 'r3');
  const original = initialGroups[0].agents.find((a) => a.id === 'r3');

  assert.equal(updated?.status, 'success');
  assert.equal(updated?.name, 'Comment Intent Miner');
  assert.equal(original?.status, 'idle');
  assert.equal(original?.name, 'Comment Miner');
});

test('addAgentToGroup rejects empty names and adds valid custom agents', () => {
  const invalid = addAgentToGroup(initialGroups, 'research', {
    name: '   ',
    description: 'Should fail',
    icon: 'spark',
  });
  assert.equal(invalid.createdAgent, null);
  assert.equal(invalid.groups[0].agents.length, 6);

  const valid = addAgentToGroup(initialGroups, 'research', {
    name: 'Cohort Attribution Bot',
    description: 'Models multi-quarter retention cohorts.',
    icon: 'database',
    highlighted: true,
  });
  assert.ok(valid.createdAgent);
  assert.equal(valid.groups[0].agents.length, 7);
  assert.equal(valid.groups[0].agents[6].name, 'Cohort Attribution Bot');
});

test('deleteAgentFromGroups removes targeted agent cleanly', () => {
  const next = deleteAgentFromGroups(initialGroups, 'r1');
  assert.equal(next[0].agents.length, 5);
  assert.equal(
    next[0].agents.some((a) => a.id === 'r1'),
    false
  );
});

test('computeOrchestratorStats aggregates agent statuses and run metrics', () => {
  const runs = [
    createRunRecord({
      agentId: 'r1',
      agentName: 'Trend Scout',
      groupId: 'research',
      groupTitle: 'Research',
      status: 'success',
      durationMs: 1200,
      summary: 'OK',
      logs: ['Done'],
    }),
    createRunRecord({
      agentId: 'c1',
      agentName: 'Visual Designer',
      groupId: 'content',
      groupTitle: 'Content',
      status: 'error',
      durationMs: 1800,
      summary: 'Timeout',
      logs: ['Failed'],
    }),
  ];

  const stats = computeOrchestratorStats(initialGroups, runs);
  assert.equal(stats.totalAgents, 36);
  assert.equal(stats.highlightedCount, 6);
  assert.equal(stats.totalRuns, 2);
  assert.equal(stats.successRate, 50);
  assert.equal(stats.avgDurationMs, 1500);
});

test('executeAgentRun resolves deterministic success and error outcomes', async () => {
  const ok = await executeAgentRun('Trend Scout', {
    forcedOutcome: 'success',
    delayMs: 10,
  });
  assert.equal(ok.success, true);
  assert.ok(ok.output?.includes('Trend Scout'));

  const err = await executeAgentRun('Trend Scout', {
    forcedOutcome: 'error',
    delayMs: 10,
  });
  assert.equal(err.success, false);
  assert.ok(err.error);
});

test('filterWorkflows filters by status, folder, subfolder, and search query', () => {
  const coreIds = [
    'wf-viral-to-revenue',
    'wf-comment-to-booking',
    'wf-reactive-competitor',
    'wf-weekly-loop',
    'wf-community-social-proof',
    'wf-email-to-closing',
  ];
  for (const id of coreIds) {
    assert.ok(initialWorkflows.some((w) => w.id === id), `Missing workflow: ${id}`);
  }

  const activeFinance = filterWorkflows(initialWorkflows, {
    status: 'active',
    folder: 'Finance',
  });
  assert.ok(activeFinance.length >= 3);
  assert.ok(activeFinance.every((w) => w.status === 'active' && w.folder === 'Finance'));

  const invoiceRecon = filterWorkflows(initialWorkflows, {
    subfolder: 'Invoice recon',
  });
  assert.ok(invoiceRecon.some((w) => w.id === 'wf-invoice-recon'));
  assert.ok(invoiceRecon.every((w) => w.subfolder === 'Invoice recon'));

  const byQuery = filterWorkflows(initialWorkflows, { query: 'stripe' });
  assert.ok(byQuery.some((w) => w.id === 'wf-invoice-recon'));
});

test('createWorkflowItem rejects empty names and creates valid workflows', () => {
  assert.equal(
    createWorkflowItem({
      name: '   ',
      integrations: 'Stripe',
      folder: 'Finance',
    }),
    null
  );

  const created = createWorkflowItem({
    name: 'Daily Expense Digest',
    integrations: 'Brex · Slack',
    folder: 'Finance',
    subfolder: 'Vendors',
    status: 'active',
    linkedAgentId: 'l5',
  });
  assert.ok(created);
  assert.equal(created.name, 'Daily Expense Digest');
  assert.equal(created.isLive, true);
  assert.equal(created.statusLabel, 'Live');
  assert.equal(created.linkedAgentId, 'l5');
});

test('applyApprovalDecision updates only the targeted approval immutably', () => {
  const decided = applyApprovalDecision(
    initialApprovals,
    'AP-204',
    'approved',
    '2026-11-23T01:00:00.000Z'
  );
  const target = decided.find((a) => a.id === 'AP-204');
  const other = decided.find((a) => a.id === 'AP-203');

  assert.equal(target?.status, 'approved');
  assert.equal(target?.decidedAt, '2026-11-23T01:00:00.000Z');
  assert.equal(other?.status, 'pending');
  assert.equal(initialApprovals[0].status, 'pending');
});

test('SENSORIUM catalog contains 20 rubriques and 128 total services matching screenshot counts', () => {
  assert.equal(SENSORIUM_RUBRIQUES.length, 20);
  assert.equal(SENSORIUM_TOTAL_SERVICES, 128);
  for (const r of SENSORIUM_RUBRIQUES) {
    assert.equal(r.services.length, r.count, `Mismatch for ${r.title}`);
  }
});

test('filterSensoriumRubriques filters by query, rubriqueId, and pillar accurately', () => {
  const kafka = filterSensoriumRubriques(SENSORIUM_RUBRIQUES, { query: 'kafka' });
  assert.equal(kafka.length, 1);
  assert.equal(kafka[0].id, 'flux-temps-reel-kafka');

  const jumeau = filterSensoriumRubriques(SENSORIUM_RUBRIQUES, {
    pillar: '3D Digital Twin',
  });
  assert.equal(jumeau.length, 3);

  const exact = filterSensoriumRubriques(SENSORIUM_RUBRIQUES, {
    rubriqueId: 'zero-trust-ztna',
  });
  assert.equal(exact.length, 1);
  assert.equal(exact[0].count, 5);
});

test('getAgentTechnicalSpec returns complete I/O and algorithm specs for all 36 agents', () => {
  for (const group of initialGroups) {
    for (const agent of group.agents) {
      const spec = getAgentTechnicalSpec(agent, group.id);
      assert.ok(spec.sources.length >= 1, `Missing sources for ${agent.id}`);
      assert.ok(spec.outputs.length >= 1, `Missing outputs for ${agent.id}`);
      assert.ok(spec.algorithms.length >= 1, `Missing algorithms for ${agent.id}`);
      assert.ok(spec.pipelineSteps.length >= 3, `Missing pipeline steps for ${agent.id}`);
    }
  }

  const trendScout = initialGroups[0].agents[0];
  const tsSpec = getAgentTechnicalSpec(trendScout, 'research');
  assert.equal(tsSpec.sources.length, 5);
  assert.equal(tsSpec.outputs.length, 5);
  assert.ok(tsSpec.algorithms.some((a) => a.formula?.includes('Trend Score')));

  const audienceListener = initialGroups[0].agents[1];
  const alSpec = getAgentTechnicalSpec(audienceListener, 'research');
  assert.ok(alSpec.algorithms.some((a) => a.formula?.includes('Pain Score')));
});

