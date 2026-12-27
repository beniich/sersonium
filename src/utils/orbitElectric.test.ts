import test from 'node:test';
import assert from 'node:assert/strict';
import type { Group } from '../types/agent';
import {
  ORBIT_ROW_CENTERS_PCT,
  computeOrbitElectricState,
  generateLightningBoltPath,
  generateStadiumLoopSparks,
} from './orbitElectric';

const SAMPLE_GROUPS: Group[] = [
  {
    id: 'g-tl',
    title: 'Research',
    position: 'top-left',
    agents: [
      { id: 'r1', name: 'Trend Scout', icon: 'tiktok', description: 'Tracks trends', status: 'idle' },
      { id: 'r2', name: 'Signal Miner', icon: 'reddit', description: 'Mines signals', status: 'active' },
    ],
  },
  {
    id: 'g-ml',
    title: 'Content',
    position: 'middle-left',
    agents: [
      { id: 'c1', name: 'Script Writer', icon: 'doc', description: 'Writes scripts', status: 'idle' },
    ],
  },
  {
    id: 'g-br',
    title: 'Operations',
    position: 'bottom-right',
    agents: [
      { id: 'o1', name: 'Ops Guard', icon: 'shield', description: 'Monitors ops', status: 'success' },
    ],
  },
];

function cloneGroupsWithStatuses(overrides: Record<string, Group['agents'][number]['status']>): Group[] {
  return SAMPLE_GROUPS.map((group) => ({
    ...group,
    agents: group.agents.map((agent) => ({
      ...agent,
      status: overrides[agent.id] ?? agent.status,
    })),
  }));
}

function assertAllNumbersFinite(path: string) {
  const tokens = path.match(/-?\d+(?:\.\d+)?/g) ?? [];
  assert.ok(tokens.length >= 4, `expected at least 4 numeric coordinates in "${path}"`);
  for (const token of tokens) {
    assert.ok(Number.isFinite(Number(token)), `non-finite coordinate "${token}" in "${path}"`);
  }
}

test('computeOrbitElectricState returns idle when no agent is running and isBusy is false', () => {
  const state = computeOrbitElectricState(SAMPLE_GROUPS);
  assert.equal(state.isActive, false);
  assert.equal(state.intensity, 'idle');
  assert.equal(state.isFullCircuitSurge, false);
  assert.equal(state.runningAgentIds.size, 0);
  assert.equal(state.runningGroupIds.size, 0);
  assert.deepEqual(state.activeRowIndices, { left: [], right: [] });
  assert.deepEqual(Array.from(ORBIT_ROW_CENTERS_PCT), [16.6667, 50, 83.3333]);
});

test('computeOrbitElectricState activates single agent and matching connector row', () => {
  const groups = cloneGroupsWithStatuses({ r1: 'running' });
  const state = computeOrbitElectricState(groups);
  assert.equal(state.isActive, true);
  assert.equal(state.intensity, 'single');
  assert.equal(state.isFullCircuitSurge, false);
  assert.deepEqual(Array.from(state.runningAgentIds), ['r1']);
  assert.deepEqual(Array.from(state.runningGroupIds), ['g-tl']);
  assert.deepEqual(Array.from(state.activePositions), ['top-left']);
  assert.deepEqual(state.activeRowIndices, { left: [0], right: [] });
});

test('computeOrbitElectricState escalates to multi intensity across multiple groups', () => {
  const groups = cloneGroupsWithStatuses({ c1: 'running', o1: 'running' });
  const state = computeOrbitElectricState(groups);
  assert.equal(state.isActive, true);
  assert.equal(state.intensity, 'multi');
  assert.equal(state.isFullCircuitSurge, false);
  assert.deepEqual(state.activeRowIndices, { left: [1], right: [2] });
});

test('computeOrbitElectricState triggers full-circuit surge when isBusy has no flagged agent', () => {
  const state = computeOrbitElectricState(SAMPLE_GROUPS, { isBusy: true });
  assert.equal(state.isActive, true);
  assert.equal(state.isFullCircuitSurge, true);
  assert.equal(state.intensity, 'multi');
  assert.equal(state.runningGroupIds.size, 0);
});

test('computeOrbitElectricState includes runningWorkflowAgentIds and their parent group', () => {
  const state = computeOrbitElectricState(SAMPLE_GROUPS, { runningWorkflowAgentIds: ['o1'] });
  assert.equal(state.isActive, true);
  assert.equal(state.intensity, 'single');
  assert.equal(state.runningAgentIds.has('o1'), true);
  assert.equal(state.runningGroupIds.has('g-br'), true);
  assert.deepEqual(state.activeRowIndices, { left: [], right: [2] });
});

test('generateLightningBoltPath preserves exact endpoints, determinism, and seed variation', () => {
  const a1 = generateLightningBoltPath(10, 20, 90, 60, 42, { segments: 6, jitter: 8 });
  const a2 = generateLightningBoltPath(10, 20, 90, 60, 42, { segments: 6, jitter: 8 });
  const b = generateLightningBoltPath(10, 20, 90, 60, 43, { segments: 6, jitter: 8 });

  assert.equal(a1, a2);
  assert.notEqual(a1, b);
  assert.ok(a1.startsWith('M 10 20 '), `expected start "M 10 20", got "${a1}"`);
  assert.ok(a1.endsWith(' L 90 60'), `expected end "L 90 60", got "${a1}"`);
  assertAllNumbersFinite(a1);
});

test('generateLightningBoltPath handles zero-length segments without NaN', () => {
  const zero = generateLightningBoltPath(50, 50, 50, 50, 7);
  assert.equal(zero, 'M 50 50 L 50 50');
  assertAllNumbersFinite(zero);
});

test('generateStadiumLoopSparks returns exact count of valid finite SVG paths', () => {
  const sparks = generateStadiumLoopSparks({
    cx: 92,
    topY: 16,
    bottomY: 620,
    radius: 56,
    seed: 12,
    count: 3,
    arcFraction: 0.14,
    jitter: 6,
  });

  assert.equal(sparks.length, 3);
  for (const spark of sparks) {
    assert.ok(spark.startsWith('M '), `expected M prefix in "${spark}"`);
    assert.ok(spark.includes(' L '), `expected L segments in "${spark}"`);
    assertAllNumbersFinite(spark);
  }
});
