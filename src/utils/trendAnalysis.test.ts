import test from 'node:test';
import assert from 'node:assert/strict';
import type { RunRecord } from '../types/agent';
import {
  build30DayExecutionSeries,
  getExecutedAgentOptions,
  toLocalDateKey,
} from './trendAnalysis';

function makeRun(
  id: string,
  daysAgo: number,
  referenceDate: Date,
  overrides: Partial<RunRecord> = {}
): RunRecord {
  const ts = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - daysAgo,
    14,
    30,
    0,
    0
  );
  return {
    id,
    agentId: 'agent-1',
    agentName: 'HVAC Guard',
    groupId: 'pillar-vision',
    groupTitle: 'Vision Dashboard',
    status: 'success',
    durationMs: 420,
    timestamp: ts.toISOString(),
    summary: 'Completed cycle',
    logs: ['ok'],
    ...overrides,
  };
}

test('build30DayExecutionSeries always pads exactly 30 days even with empty history', () => {
  const ref = new Date(2026, 10, 30, 12, 0, 0);
  const result = build30DayExecutionSeries([], { referenceDate: ref });

  assert.equal(result.points.length, 30);
  assert.equal(result.points[0].dateKey, '2026-11-01');
  assert.equal(result.points[29].dateKey, '2026-11-30');
  assert.equal(result.summary.totalRuns30d, 0);
  assert.equal(result.summary.activeDays, 0);
  assert.equal(result.summary.dailyAverage, 0);
  assert.equal(result.summary.peakDayLabel, '—');
  assert.equal(result.summary.peakDayCount, 0);
  assert.equal(result.summary.trendDeltaPct, null);
});

test('build30DayExecutionSeries buckets runs by local date, splits success/error, and ignores out-of-window runs', () => {
  const ref = new Date(2026, 10, 30, 12, 0, 0);
  const runs: RunRecord[] = [
    makeRun('r-today-1', 0, ref, { status: 'success' }),
    makeRun('r-today-2', 0, ref, { status: 'error' }),
    makeRun('r-today-3', 0, ref, { status: 'success' }),
    makeRun('r-5d', 5, ref, { status: 'success' }),
    makeRun('r-29d', 29, ref, { status: 'error' }),
    makeRun('r-30d-old', 30, ref, { status: 'success' }),
    makeRun('r-future', -2, ref, { status: 'success' }),
    {
      ...makeRun('r-bad-ts', 1, ref),
      timestamp: 'not-a-valid-date',
    },
  ];

  const result = build30DayExecutionSeries(runs, { referenceDate: ref });
  assert.equal(result.points.length, 30);

  const day0 = result.points[29];
  assert.equal(day0.dateKey, toLocalDateKey(ref));
  assert.equal(day0.total, 3);
  assert.equal(day0.success, 2);
  assert.equal(day0.error, 1);

  const dayMinus5 = result.points[24];
  assert.equal(dayMinus5.total, 1);
  assert.equal(dayMinus5.success, 1);

  const dayMinus29 = result.points[0];
  assert.equal(dayMinus29.total, 1);
  assert.equal(dayMinus29.error, 1);

  assert.equal(result.summary.totalRuns30d, 5);
  assert.equal(result.summary.succeeded30d, 3);
  assert.equal(result.summary.failed30d, 2);
  assert.equal(result.summary.activeDays, 3);
  assert.equal(result.summary.peakDayCount, 3);
  assert.equal(result.summary.peakDayLabel, day0.shortLabel);
  assert.equal(result.summary.dailyAverage, 0.2);
  assert.equal(result.summary.trendDeltaPct, 300);
});

test('build30DayExecutionSeries computes 7-day trailing moving average and filters by agentId', () => {
  const ref = new Date(2026, 10, 30, 12, 0, 0);
  const runs: RunRecord[] = [
    makeRun('a1-d0', 0, ref, { agentId: 'alpha', agentName: 'Alpha' }),
    makeRun('a1-d1', 1, ref, { agentId: 'alpha', agentName: 'Alpha' }),
    makeRun('a1-d2', 2, ref, { agentId: 'alpha', agentName: 'Alpha' }),
    makeRun('a2-d0', 0, ref, { agentId: 'beta', agentName: 'Beta' }),
  ];

  const allSeries = build30DayExecutionSeries(runs, { referenceDate: ref });
  assert.equal(allSeries.points[29].movingAvg, Math.round((4 / 7) * 100) / 100);

  const alphaOnly = build30DayExecutionSeries(runs, {
    referenceDate: ref,
    agentId: 'alpha',
  });
  assert.equal(alphaOnly.summary.totalRuns30d, 3);
  assert.equal(alphaOnly.points[29].total, 1);

  const options = getExecutedAgentOptions(runs, ref);
  assert.deepEqual(options, [
    { agentId: 'alpha', agentName: 'Alpha', count: 3 },
    { agentId: 'beta', agentName: 'Beta', count: 1 },
  ]);
});
