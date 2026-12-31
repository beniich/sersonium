import type { ApprovalItem, WorkflowItem } from '../types/agent';

export const initialWorkflows: WorkflowItem[] = [
  {
    id: 'wf-1',
    name: 'Viral Content → Revenue',
    integrations: 'TikTok · Reddit · Figma · Stripe',
    folder: 'Finance',
    subfolder: 'Month-end close',
    status: 'active',
    statusLabel: 'Live',
    isLive: true,
    icon: 'spark',
    sparkline: [8, 12, 10, 15, 18, 22, 25],
    linkedAgentId: 'r2',
    description: 'Autonomous multi-agent pipeline monitoring emerging TikTok and Reddit signals, producing Figma assets, and attributing revenue via Stripe.',
    runsCount: 1420,
  },
  {
    id: 'wf-2',
    name: 'Comment Lead → Booked Call',
    integrations: 'Instagram · HubSpot · Booking',
    folder: 'Finance',
    subfolder: 'Invoice recon',
    status: 'active',
    statusLabel: 'Live',
    isLive: true,
    icon: 'user',
    sparkline: [5, 7, 9, 8, 11, 14, 16],
    linkedAgentId: 's2',
    description: 'Mines buying intent from Instagram comments, scores leads in HubSpot CRM, and dispatches booking links.',
    runsCount: 890,
  },
  {
    id: 'wf-3',
    name: 'Reactive Competitor Watch',
    integrations: 'YouTube · Analytics · TikTok',
    folder: 'Finance',
    subfolder: 'Vendors',
    status: 'active',
    statusLabel: 'Live',
    isLive: true,
    icon: 'wallet',
    sparkline: [3, 4, 6, 5, 8, 9, 12],
    linkedAgentId: 'r4',
    description: 'Tracks YouTube competitor retention hooks and flags content gaps for instant drafting.',
    runsCount: 540,
  },
  {
    id: 'wf-4',
    name: 'Weekly Optimization Loop',
    integrations: 'Digest · Stripe · Feedback',
    folder: 'People ops',
    status: 'active',
    statusLabel: 'Live',
    isLive: true,
    icon: 'invoice',
    sparkline: [10, 12, 11, 14, 15, 18, 20],
    linkedAgentId: 'l5',
    description: 'Compiles executive digest reports and feeds winning conversion angles back into research.',
    runsCount: 210,
  },
  {
    id: 'wf-5',
    name: 'Community Activation → Social Proof',
    integrations: 'Reviews · Messages · Knowledge',
    folder: 'IT & access',
    status: 'active',
    statusLabel: 'Live',
    isLive: true,
    icon: 'shield',
    sparkline: [4, 6, 8, 7, 10, 12, 15],
    linkedAgentId: 'cm4',
    description: 'Requests testimonials at peak satisfaction moments and updates community FAQ knowledge base.',
    runsCount: 430,
  },
];

export const initialApprovals: ApprovalItem[] = [
  {
    id: 'AP-204',
    title: 'TikTok campaign brand compliance',
    subtitle: 'Access & brand review · requested by Brand Check',
    ageLabel: '12m',
    status: 'pending',
    workflowId: 'wf-1',
  },
  {
    id: 'AP-203',
    title: 'Refund $7,420 to Northwind',
    subtitle: 'Initiator: system · over the $5,000 auto-limit',
    ageLabel: '24m',
    status: 'pending',
    workflowId: 'wf-2',
  },
  {
    id: 'AP-201',
    title: 'VIP Email → Closing Sequence',
    subtitle: 'Pre-send review · Email Writer & Payment Link',
    ageLabel: '1h',
    status: 'pending',
    workflowId: 'wf-3',
  },
];

export interface ChartColumn {
  time: string;
  runs: number;
  dots: number;
  tone: 'strong' | 'medium' | 'muted' | 'faint';
  isPeak?: boolean;
}

export interface ChartTimeframeSeries {
  columns: ChartColumn[];
  totalRuns: number;
  liveCount: number;
  failedCount: number;
  scheduledCount: number;
  queueCount: number;
  deltaText: string;
  subtitle: string;
  successRate: string;
  medianRun: string;
  peakLabel: string;
  axisLabels: string[];
}

function buildChartColumns(entries: { time: string; runs: number }[]): ChartColumn[] {
  const maxRuns = Math.max(1, ...entries.map((e) => e.runs));
  let peakAssigned = false;
  return entries.map((entry) => {
    const ratio = entry.runs / maxRuns;
    const isPeak = !peakAssigned && entry.runs === maxRuns;
    if (isPeak) peakAssigned = true;
    const tone: ChartColumn['tone'] =
      ratio >= 0.72
        ? 'strong'
        : ratio >= 0.42
        ? 'medium'
        : ratio >= 0.2
        ? 'muted'
        : 'faint';
    const dots = Math.max(1, Math.min(12, Math.round(ratio * 12)));
    return {
      time: entry.time,
      runs: entry.runs,
      dots,
      tone,
      ...(isPeak ? { isPeak: true } : {}),
    };
  });
}

export const CHART_SERIES_BY_TIMEFRAME: Record<'today' | '7d' | '30d', ChartTimeframeSeries> = {
  today: {
    columns: buildChartColumns([
      { time: '00:00', runs: 3 },
      { time: '01:00', runs: 2 },
      { time: '02:00', runs: 4 },
      { time: '03:00', runs: 3 },
      { time: '04:00', runs: 7 },
      { time: '05:00', runs: 26 },
      { time: '06:00', runs: 19 },
      { time: '07:00', runs: 8 },
      { time: '08:00', runs: 14 },
      { time: '09:00', runs: 24 },
      { time: '09:25', runs: 48 },
      { time: '10:30', runs: 38 },
      { time: '12:00', runs: 28 },
      { time: '13:30', runs: 17 },
      { time: '15:00', runs: 11 },
      { time: '16:30', runs: 7 },
      { time: '18:00', runs: 4 },
      { time: '19:30', runs: 3 },
      { time: '21:00', runs: 3 },
      { time: '22:00', runs: 2 },
      { time: '23:00', runs: 1 },
      { time: '23:45', runs: 1 },
    ]),
    totalRuns: 335,
    liveCount: 3088,
    failedCount: 1,
    scheduledCount: 82,
    queueCount: 0,
    deltaText: '↑ 14% last Wednesday',
    subtitle: 'Runs since midnight, 82 more scheduled before 24:00',
    successRate: '99.4%',
    medianRun: '4.1 s',
    peakLabel: '09:25',
    axisLabels: ['00', '03', '06', '09', '12', '15', '18', '21', '24'],
  },
  '7d': {
    columns: buildChartColumns([
      { time: 'Mon', runs: 210 },
      { time: 'Tue', runs: 240 },
      { time: 'Wed', runs: 290 },
      { time: 'Thu', runs: 335 },
      { time: 'Fri', runs: 380 },
      { time: 'Sat', runs: 410 },
      { time: 'Sun', runs: 450 },
    ]),
    totalRuns: 2310,
    liveCount: 21500,
    failedCount: 4,
    scheduledCount: 410,
    queueCount: 0,
    deltaText: '↑ 22% vs prior week',
    subtitle: 'Weekly aggregated pipeline runs across all 6 pillars',
    successRate: '99.2%',
    medianRun: '4.3 s',
    peakLabel: 'Sun',
    axisLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
  '30d': {
    columns: buildChartColumns([
      { time: 'W1', runs: 850 },
      { time: 'W2', runs: 920 },
      { time: 'W3', runs: 1100 },
      { time: 'W4', runs: 1350 },
      { time: 'Now', runs: 1420 },
    ]),
    totalRuns: 9840,
    liveCount: 92000,
    failedCount: 18,
    scheduledCount: 1250,
    queueCount: 0,
    deltaText: '↑ 35% month-over-month',
    subtitle: 'Monthly enterprise automation throughput and success rate',
    successRate: '99.1%',
    medianRun: '4.2 s',
    peakLabel: 'Now',
    axisLabels: ['W1', 'W2', 'W3', 'W4', 'Now'],
  },
};
