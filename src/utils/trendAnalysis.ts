import type { RunRecord } from '../types/agent';

export interface DailyExecutionPoint {
  dateKey: string;
  shortLabel: string;
  fullDate: string;
  total: number;
  success: number;
  error: number;
  movingAvg: number;
}

export interface TrendAnalysisSummary {
  totalRuns30d: number;
  succeeded30d: number;
  failed30d: number;
  activeDays: number;
  dailyAverage: number;
  peakDayLabel: string;
  peakDayCount: number;
  trendDeltaPct: number | null;
}

export interface TrendAnalysisSeries {
  points: DailyExecutionPoint[];
  summary: TrendAnalysisSummary;
}

export interface ExecutedAgentOption {
  agentId: string;
  agentName: string;
  count: number;
}

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
});

const FULL_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getWindowBounds(referenceDate: Date): {
  days: Date[];
  dayIndexByKey: Map<string, number>;
} {
  const endDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );

  const days: Date[] = [];
  const dayIndexByKey = new Map<string, number>();

  for (let offset = 29; offset >= 0; offset -= 1) {
    const d = new Date(
      endDay.getFullYear(),
      endDay.getMonth(),
      endDay.getDate() - offset,
      0,
      0,
      0,
      0
    );
    const idx = days.length;
    days.push(d);
    dayIndexByKey.set(toLocalDateKey(d), idx);
  }

  return { days, dayIndexByKey };
}

export function build30DayExecutionSeries(
  runHistory: RunRecord[],
  options: {
    referenceDate?: Date;
    agentId?: string | null;
  } = {}
): TrendAnalysisSeries {
  const referenceDate = options.referenceDate ?? new Date();
  const agentFilter = options.agentId && options.agentId !== 'all' ? options.agentId : null;

  const { days, dayIndexByKey } = getWindowBounds(referenceDate);

  const rawPoints = days.map((d) => ({
    dateKey: toLocalDateKey(d),
    shortLabel: SHORT_DATE_FORMAT.format(d),
    fullDate: FULL_DATE_FORMAT.format(d),
    total: 0,
    success: 0,
    error: 0,
  }));

  for (const run of runHistory) {
    if (agentFilter && run.agentId !== agentFilter) {
      continue;
    }
    const parsed = new Date(run.timestamp);
    if (Number.isNaN(parsed.getTime())) {
      continue;
    }
    const idx = dayIndexByKey.get(toLocalDateKey(parsed));
    if (idx === undefined) {
      continue;
    }
    rawPoints[idx].total += 1;
    if (run.status === 'error') {
      rawPoints[idx].error += 1;
    } else {
      rawPoints[idx].success += 1;
    }
  }

  const points: DailyExecutionPoint[] = rawPoints.map((pt, idx) => {
    const windowStart = Math.max(0, idx - 6);
    let sum = 0;
    for (let j = windowStart; j <= idx; j += 1) {
      sum += rawPoints[j].total;
    }
    const span = idx - windowStart + 1;
    return {
      ...pt,
      movingAvg: Math.round((sum / span) * 100) / 100,
    };
  });

  let totalRuns30d = 0;
  let succeeded30d = 0;
  let failed30d = 0;
  let activeDays = 0;
  let peakDayCount = 0;
  let peakDayLabel = '—';

  for (const pt of points) {
    totalRuns30d += pt.total;
    succeeded30d += pt.success;
    failed30d += pt.error;
    if (pt.total > 0) {
      activeDays += 1;
    }
    if (pt.total > peakDayCount) {
      peakDayCount = pt.total;
      peakDayLabel = pt.shortLabel;
    }
  }

  const firstHalfRuns = points.slice(0, 15).reduce((acc, p) => acc + p.total, 0);
  const secondHalfRuns = points.slice(15).reduce((acc, p) => acc + p.total, 0);

  let trendDeltaPct: number | null = null;
  if (firstHalfRuns > 0) {
    trendDeltaPct = Math.round(((secondHalfRuns - firstHalfRuns) / firstHalfRuns) * 100);
  } else if (secondHalfRuns > 0) {
    trendDeltaPct = 100;
  }

  return {
    points,
    summary: {
      totalRuns30d,
      succeeded30d,
      failed30d,
      activeDays,
      dailyAverage: Math.round((totalRuns30d / 30) * 10) / 10,
      peakDayLabel,
      peakDayCount,
      trendDeltaPct,
    },
  };
}

export function getExecutedAgentOptions(
  runHistory: RunRecord[],
  referenceDate: Date = new Date()
): ExecutedAgentOption[] {
  const { dayIndexByKey } = getWindowBounds(referenceDate);
  const byAgent = new Map<string, ExecutedAgentOption>();

  for (const run of runHistory) {
    const parsed = new Date(run.timestamp);
    if (Number.isNaN(parsed.getTime())) continue;
    if (!dayIndexByKey.has(toLocalDateKey(parsed))) continue;

    const existing = byAgent.get(run.agentId);
    if (existing) {
      existing.count += 1;
    } else {
      byAgent.set(run.agentId, {
        agentId: run.agentId,
        agentName: run.agentName,
        count: 1,
      });
    }
  }

  return Array.from(byAgent.values()).sort(
    (a, b) => b.count - a.count || a.agentName.localeCompare(b.agentName)
  );
}
