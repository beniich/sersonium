import type {
  ApprovalItem,
  Group,
  RunRecord,
  WorkflowItem,
} from '../types/agent';

export interface LiveTelemetrySummary {
  runningNowCount: number;
  armedAgentsCount: number;
  todayRunsCount: number;
  failedTodayCount: number;
  pendingApprovalsCount: number;
  pausedWorkflowsCount: number;
}

export function formatRelativeAge(
  timestampIso: string | undefined,
  nowMs = Date.now(),
  fallback = 'Just now'
): string {
  if (!timestampIso) return fallback;
  const parsedMs = Date.parse(timestampIso);
  if (Number.isNaN(parsedMs)) return fallback;

  const diffMs = Math.max(0, nowMs - parsedMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;

  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function computeAverageWaitLabel(
  approvals: ApprovalItem[],
  nowMs = Date.now()
): string {
  const pending = approvals.filter((a) => a.status === 'pending');
  if (pending.length === 0) return 'Queue clear';

  const agesMs: number[] = [];
  for (const item of pending) {
    if (!item.createdAt) continue;
    const ts = Date.parse(item.createdAt);
    if (!Number.isNaN(ts)) {
      agesMs.push(Math.max(0, nowMs - ts));
    }
  }

  if (agesMs.length === 0) return 'Awaiting review';

  const avgMs = agesMs.reduce((sum, v) => sum + v, 0) / agesMs.length;
  const avgMins = Math.round(avgMs / 60_000);
  if (avgMins < 1) return 'Avg wait <1m';
  if (avgMins < 60) return `Avg wait ${avgMins}m`;

  const hours = Math.floor(avgMins / 60);
  const remMins = avgMins % 60;
  return remMins > 0 ? `Avg wait ${hours}h ${remMins}m` : `Avg wait ${hours}h`;
}

export function runMatchesWorkflow(run: RunRecord, workflow: WorkflowItem): boolean {
  if (run.workflowId) {
    return run.workflowId === workflow.id;
  }
  return run.agentName.startsWith(`${workflow.name} · `);
}

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function deriveWorkflowMetrics(
  workflows: WorkflowItem[],
  runHistory: RunRecord[],
  nowMs = Date.now()
): WorkflowItem[] {
  const ref = new Date(nowMs);
  const dayKeys: string[] = [];
  const dayIndexByKey = new Map<string, number>();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - offset);
    const key = toLocalDayKey(d);
    dayIndexByKey.set(key, dayKeys.length);
    dayKeys.push(key);
  }

  return workflows.map((wf) => {
    const matchingRuns = runHistory.filter((run) => runMatchesWorkflow(run, wf));
    const dailyCounts = new Array<number>(7).fill(0);
    let latestRun: RunRecord | null = null;
    let latestTs = -Infinity;

    for (const run of matchingRuns) {
      const parsed = new Date(run.timestamp);
      const ts = parsed.getTime();
      if (!Number.isNaN(ts)) {
        if (ts > latestTs) {
          latestTs = ts;
          latestRun = run;
        }
        const dayIdx = dayIndexByKey.get(toLocalDayKey(parsed));
        if (dayIdx !== undefined) {
          dailyCounts[dayIdx] += 1;
        }
      }
    }

    const maxDaily = dailyCounts.reduce((m, c) => Math.max(m, c), 0);
    const sparkline =
      maxDaily > 10
        ? dailyCounts.map((c) => (c === 0 ? 0 : Math.max(1, Math.round((c / maxDaily) * 10))))
        : dailyCounts;

    let statusLabel = wf.statusLabel;
    let isLive = wf.status === 'active';

    if (wf.status === 'paused') {
      statusLabel = 'Paused';
      isLive = false;
    } else if (wf.status === 'draft') {
      statusLabel = 'Draft';
      isLive = false;
    } else if (latestRun) {
      if (latestRun.status === 'error') {
        statusLabel = 'Failed';
        isLive = false;
      } else {
        statusLabel = formatRelativeAge(latestRun.timestamp, nowMs);
        isLive = true;
      }
    } else {
      statusLabel = 'Ready';
      isLive = true;
    }

    return {
      ...wf,
      runsCount: matchingRuns.length,
      sparkline,
      statusLabel,
      isLive,
    };
  });
}

export function computeLiveTelemetrySummary(params: {
  groups: Group[];
  runHistory: RunRecord[];
  approvals: ApprovalItem[];
  workflows: WorkflowItem[];
  nowMs?: number;
}): LiveTelemetrySummary {
  const nowMs = params.nowMs ?? Date.now();
  const ref = new Date(nowMs);
  const todayStartMs = new Date(
    ref.getFullYear(),
    ref.getMonth(),
    ref.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  let runningNowCount = 0;
  let armedAgentsCount = 0;
  for (const g of params.groups) {
    for (const a of g.agents) {
      if (a.status === 'running') runningNowCount += 1;
      if (a.status === 'active') armedAgentsCount += 1;
    }
  }

  let todayRunsCount = 0;
  let failedTodayCount = 0;
  for (const r of params.runHistory) {
    const ts = Date.parse(r.timestamp);
    if (!Number.isNaN(ts) && ts >= todayStartMs) {
      todayRunsCount += 1;
      if (r.status === 'error') {
        failedTodayCount += 1;
      }
    }
  }

  const pendingApprovalsCount = params.approvals.filter(
    (a) => a.status === 'pending'
  ).length;
  const pausedWorkflowsCount = params.workflows.filter(
    (w) => w.status === 'paused'
  ).length;

  return {
    runningNowCount,
    armedAgentsCount,
    todayRunsCount,
    failedTodayCount,
    pendingApprovalsCount,
    pausedWorkflowsCount,
  };
}

export function computeZeroTrustScore(
  policy?: {
    zeroTrustEnforced: boolean;
    mfaRequired?: boolean;
    wafMode: 'blocking' | 'monitoring';
  } | null
): number {
  if (!policy) return 100;
  if (!policy.zeroTrustEnforced) {
    return policy.wafMode === 'blocking' ? 50 : 25;
  }
  return policy.wafMode === 'blocking' ? 100 : 90;
}
