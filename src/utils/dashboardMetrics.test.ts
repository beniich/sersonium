import test from 'node:test';
import assert from 'node:assert/strict';
import type { ApprovalItem, Group, RunRecord, WorkflowItem } from '../types/agent';
import {
  computeAverageWaitLabel,
  computeLiveTelemetrySummary,
  computeZeroTrustScore,
  deriveWorkflowMetrics,
  formatRelativeAge,
} from './dashboardMetrics';

test('formatRelativeAge and computeAverageWaitLabel compute accurate durations from timestamps', () => {
  const nowMs = Date.parse('2026-12-06T12:00:00.000Z');
  assert.equal(formatRelativeAge('2026-12-06T11:59:40.000Z', nowMs), 'Just now');
  assert.equal(formatRelativeAge('2026-12-06T11:48:00.000Z', nowMs), '12m ago');
  assert.equal(formatRelativeAge('2026-12-06T10:00:00.000Z', nowMs), '2h ago');
  assert.equal(formatRelativeAge('2026-12-04T12:00:00.000Z', nowMs), '2d ago');

  const approvals: ApprovalItem[] = [
    {
      id: 'AP-1',
      title: 'A',
      subtitle: 'S',
      ageLabel: 'old',
      createdAt: '2026-12-06T11:50:00.000Z', // 10m ago
      status: 'pending',
    },
    {
      id: 'AP-2',
      title: 'B',
      subtitle: 'S',
      ageLabel: 'old',
      createdAt: '2026-12-06T11:30:00.000Z', // 30m ago
      status: 'pending',
    },
    {
      id: 'AP-3',
      title: 'C',
      subtitle: 'S',
      ageLabel: 'old',
      createdAt: '2026-12-06T08:00:00.000Z', // approved, ignored
      status: 'approved',
    },
  ];
  assert.equal(computeAverageWaitLabel(approvals, nowMs), 'Avg wait 20m');
  assert.equal(
    computeAverageWaitLabel([{ ...approvals[2] }], nowMs),
    'Queue clear'
  );
});

test('deriveWorkflowMetrics computes real runsCount, 7-day sparklines, and statusLabel from runHistory', () => {
  const nowMs = new Date(2026, 11, 6, 15, 0, 0).getTime(); // Dec 6 local time
  const workflows: WorkflowItem[] = [
    {
      id: 'wf-1',
      name: 'Invoice Recon',
      integrations: 'Stripe',
      folder: 'Finance',
      status: 'active',
      statusLabel: 'Live',
      isLive: true,
      icon: 'invoice',
      sparkline: [9, 9, 9, 9, 9, 9, 9],
      linkedAgentId: 'l2',
      description: 'Reconciles invoices',
      runsCount: 999,
    },
    {
      id: 'wf-2',
      name: 'Vendor Audit',
      integrations: 'Brex',
      folder: 'Finance',
      status: 'paused',
      statusLabel: 'Live',
      isLive: true,
      icon: 'wallet',
      sparkline: [5, 5, 5, 5, 5, 5, 5],
      linkedAgentId: 's5',
      description: 'Audits vendors',
      runsCount: 55,
    },
  ];

  const runs: RunRecord[] = [
    {
      id: 'run-1',
      agentId: 'l2',
      agentName: 'Invoice Recon · Revenue Tracker',
      groupId: 'the-loop',
      groupTitle: 'Finance',
      status: 'success',
      durationMs: 420,
      timestamp: new Date(2026, 11, 6, 14, 45, 0).toISOString(), // today (15m ago)
      summary: 'OK',
      logs: [],
      workflowId: 'wf-1',
    },
    {
      id: 'run-2',
      agentId: 'l2',
      agentName: 'Invoice Recon · Revenue Tracker',
      groupId: 'the-loop',
      groupTitle: 'Finance',
      status: 'success',
      durationMs: 390,
      timestamp: new Date(2026, 11, 6, 10, 0, 0).toISOString(), // today
      summary: 'OK',
      logs: [],
      workflowId: 'wf-1',
    },
    {
      id: 'run-3',
      agentId: 'l2',
      agentName: 'Invoice Recon · Revenue Tracker',
      groupId: 'the-loop',
      groupTitle: 'Finance',
      status: 'success',
      durationMs: 510,
      timestamp: new Date(2026, 11, 4, 12, 0, 0).toISOString(), // 2 days ago (index 4)
      summary: 'OK',
      logs: [],
      workflowId: 'wf-1',
    },
  ];

  const derived = deriveWorkflowMetrics(workflows, runs, nowMs);
  assert.equal(derived[0].runsCount, 3);
  assert.deepEqual(derived[0].sparkline, [0, 0, 0, 0, 1, 0, 2]);
  assert.equal(derived[0].statusLabel, '15m ago');
  assert.equal(derived[0].isLive, true);

  assert.equal(derived[1].runsCount, 0);
  assert.deepEqual(derived[1].sparkline, [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(derived[1].statusLabel, 'Paused');
  assert.equal(derived[1].isLive, false);
});

test('computeLiveTelemetrySummary and computeZeroTrustScore reflect real execution state', () => {
  const nowMs = new Date(2026, 11, 6, 15, 0, 0).getTime();
  const groups: Group[] = [
    {
      id: 'research',
      title: 'Research',
      position: 'top-left',
      agents: [
        { id: 'r1', name: 'Trend Scout', icon: 'tiktok', status: 'running', description: '' },
        { id: 'r2', name: 'Audience Listener', icon: 'reddit', status: 'active', description: '' },
        { id: 'r3', name: 'Comment Miner', icon: 'instagram', status: 'idle', description: '' },
      ],
    },
  ];
  const runs: RunRecord[] = [
    {
      id: 'r-today-err',
      agentId: 'r3',
      agentName: 'Comment Miner',
      groupId: 'research',
      groupTitle: 'Research',
      status: 'error',
      durationMs: 250,
      timestamp: new Date(2026, 11, 6, 9, 0, 0).toISOString(),
      summary: 'Failed',
      logs: [],
    },
    {
      id: 'r-yesterday-err',
      agentId: 'r3',
      agentName: 'Comment Miner',
      groupId: 'research',
      groupTitle: 'Research',
      status: 'error',
      durationMs: 250,
      timestamp: new Date(2026, 11, 5, 22, 0, 0).toISOString(),
      summary: 'Old failed',
      logs: [],
    },
  ];

  const summary = computeLiveTelemetrySummary({
    groups,
    runHistory: runs,
    approvals: [{ id: 'AP-1', title: 'T', subtitle: 'S', ageLabel: 'now', status: 'pending' }],
    workflows: [],
    nowMs,
  });

  assert.equal(summary.runningNowCount, 1);
  assert.equal(summary.armedAgentsCount, 1);
  assert.equal(summary.todayRunsCount, 1);
  assert.equal(summary.failedTodayCount, 1);
  assert.equal(summary.pendingApprovalsCount, 1);

  assert.equal(computeZeroTrustScore({ zeroTrustEnforced: true, wafMode: 'blocking' }), 100);
  assert.equal(computeZeroTrustScore({ zeroTrustEnforced: true, wafMode: 'monitoring' }), 90);
  assert.equal(computeZeroTrustScore({ zeroTrustEnforced: false, wafMode: 'blocking' }), 50);
});
