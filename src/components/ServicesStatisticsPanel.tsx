import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SensoriumRubrique } from '../types/agent';
import type {
  PillarHealthStat,
  RubriqueHealthStat,
  ServiceStatisticsReport,
  ServiceStatusFilter,
} from '../utils/servicesAnalytics';

interface ServicesStatisticsPanelProps {
  stats: ServiceStatisticsReport;
  selectedPillar: SensoriumRubrique['pillar'] | null;
  statusFilter: ServiceStatusFilter;
  onSelectPillar: (pillar: SensoriumRubrique['pillar'] | null) => void;
  onSelectStatusFilter: (status: ServiceStatusFilter) => void;
  onSelectRubrique: (rubriqueId: string) => void;
}

interface PillarTooltipProps {
  active?: boolean;
  payload?: { payload?: PillarHealthStat }[];
}

function PillarTooltip({ active, payload }: PillarTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/95 dark:bg-[#16181b]/95 px-3 py-2 shadow-lg text-xs tabular-nums">
      <div className="font-semibold text-slate-900 dark:text-white mb-1">
        {row.pillar}
      </div>
      <div className="space-y-0.5 text-[11px]">
        <div className="flex justify-between gap-4">
          <span className="text-[#8E929C]">Availability</span>
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            {row.availabilityPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-emerald-600 dark:text-[#4edea3]">Online</span>
          <span className="font-mono">{row.online}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-amber-600 dark:text-amber-300">Degraded</span>
          <span className="font-mono">{row.degraded}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Standby</span>
          <span className="font-mono">{row.standby}</span>
        </div>
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-white/[0.08]">
          <span className="text-[#8E929C]">Latency p95</span>
          <span className="font-mono font-medium">{row.p95LatencyMs} ms</span>
        </div>
      </div>
    </div>
  );
}

interface RubriqueTooltipProps {
  active?: boolean;
  payload?: { payload?: RubriqueHealthStat }[];
}

function RubriqueLatencyTooltip({ active, payload }: RubriqueTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/95 dark:bg-[#16181b]/95 px-3 py-2 shadow-lg text-xs tabular-nums">
      <div className="font-semibold text-slate-900 dark:text-white mb-1 max-w-[220px] truncate">
        {row.title}
      </div>
      <div className="space-y-0.5 text-[11px]">
        <div className="flex justify-between gap-4">
          <span className="text-[#D96B43]">Median (p50)</span>
          <span className="font-mono font-semibold">{row.p50LatencyMs} ms</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300">Tail (p95)</span>
          <span className="font-mono font-semibold">{row.p95LatencyMs} ms</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[#8E929C]">Average</span>
          <span className="font-mono">{row.avgLatencyMs} ms</span>
        </div>
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-white/[0.08]">
          <span className="text-[#8E929C]">SLA</span>
          <span className="font-mono">{row.availabilityPct.toFixed(1)}%</span>
        </div>
      </div>
    </div>
  );
}

export function ServicesStatisticsPanel({
  stats,
  selectedPillar,
  statusFilter,
  onSelectPillar,
  onSelectStatusFilter,
  onSelectRubrique,
}: ServicesStatisticsPanelProps) {
  const latencyChartData = React.useMemo(() => {
    const base = selectedPillar
      ? stats.rubriqueBreakdown.filter((r) => r.pillar === selectedPillar)
      : [...stats.rubriqueBreakdown]
          .sort((a, b) => b.p95LatencyMs - a.p95LatencyMs)
          .slice(0, 8);
    return base;
  }, [stats.rubriqueBreakdown, selectedPillar]);

  const deltaText =
    stats.avgLatencyDeltaMs === 0
      ? 'Stable vs previous probe'
      : `${stats.avgLatencyDeltaMs > 0 ? '+' : ''}${stats.avgLatencyDeltaMs} ms vs prev. probe`;

  return (
    <div className="space-y-3" data-testid="services-statistics-panel">
      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)]">
          <div className="text-xs text-[#8E929C] font-medium">
            Global SLA Availability
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className="text-2xl font-bold tracking-tight text-[#111317] dark:text-white font-mono tabular-nums"
              data-testid="services-kpi-availability"
            >
              {stats.availabilityPct.toFixed(1)}%
            </span>
            <span className="text-[11px] font-medium text-emerald-600 dark:text-[#4edea3] tabular-nums">
              {stats.onlineCount}/{stats.totalServices} active
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E929C] tabular-nums">
            Zero-Trust active · 6 pillars covered
          </div>
        </div>

        <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)]">
          <div className="text-xs text-[#8E929C] font-medium">
            Anomalies &amp; Standby
          </div>
          <div className="mt-1.5 flex items-baseline gap-3 font-mono tabular-nums">
            <span className="text-2xl font-bold text-[#111317] dark:text-white">
              {stats.degradedCount + stats.standbyCount}
            </span>
            <span className="text-[11px] text-amber-600 dark:text-amber-300 font-sans font-medium">
              {stats.degradedCount} degraded ·{' '}
              <span className="text-[#8E929C]">{stats.standbyCount} standby</span>
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() =>
                onSelectStatusFilter(statusFilter === 'degraded' ? 'all' : 'degraded')
              }
              className="text-[#D96B43] hover:underline font-medium whitespace-nowrap"
            >
              {statusFilter === 'degraded' ? 'Show all' : 'Isolate degraded'}
            </button>
            <span aria-hidden="true" className="text-[#8E929C]">
              ·
            </span>
            <button
              type="button"
              onClick={() =>
                onSelectStatusFilter(statusFilter === 'standby' ? 'all' : 'standby')
              }
              className="text-slate-600 dark:text-[#c4c7c9] hover:underline font-medium whitespace-nowrap"
            >
              {statusFilter === 'standby' ? 'Show all' : 'Isolate standby'}
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)]">
          <div className="text-xs text-[#8E929C] font-medium">
            Median Latency (p50)
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className="text-2xl font-bold tracking-tight text-[#111317] dark:text-white font-mono tabular-nums"
              data-testid="services-kpi-p50"
            >
              {stats.p50LatencyMs} ms
            </span>
            <span className="text-[11px] text-[#8E929C] font-mono tabular-nums">
              avg {stats.avgLatencyMs} ms
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E929C] tabular-nums">
            {deltaText}
          </div>
        </div>

        <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)]">
          <div className="text-xs text-[#8E929C] font-medium">
            Tail Latency (p95)
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className="text-2xl font-bold tracking-tight text-[#111317] dark:text-white font-mono tabular-nums"
              data-testid="services-kpi-p95"
            >
              {stats.p95LatencyMs} ms
            </span>
            <span className="text-[11px] text-[#8E929C] font-mono tabular-nums">
              peak {stats.topSlowServices[0]?.latencyMs ?? 0} ms
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#8E929C] truncate">
            {stats.topSlowServices[0]?.name ?? 'No latency drift'}
          </div>
        </div>
      </div>

      {/* 2-Column Recharts Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Left: Pillar Health Distribution */}
        <section
          aria-label="Health statistics by pillar"
          className="lg:col-span-6 bg-white dark:bg-[#1e2023] rounded-[20px] p-4 border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Health Distribution by Pillar
              </h3>
              <p className="text-[11px] text-[#8E929C]">
                Click a bar to filter by pillar
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#8E929C] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-[#16A34A]" />
                Online
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-[#D97706]" />
                Degraded
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-[#64748B]" />
                Standby
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 h-[210px]" data-testid="services-pillar-chart">
            <ResponsiveContainer width="100%" height={210} minWidth={0}>
              <BarChart
                data={stats.pillarBreakdown}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="currentColor"
                  className="text-slate-200/80 dark:text-white/[0.07]"
                />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: '#8E929C' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={30}
                  tick={{ fontSize: 11, fill: '#8E929C' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<PillarTooltip />} cursor={{ fill: 'rgba(148,163,184,0.1)' }} />
                <Bar
                  dataKey="online"
                  stackId="a"
                  fill="#16A34A"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const p = (
                      entry as unknown as { payload?: PillarHealthStat }
                    )?.payload?.pillar;
                    if (p) {
                      onSelectPillar(selectedPillar === p ? null : p);
                    }
                  }}
                  className="cursor-pointer"
                />
                <Bar
                  dataKey="degraded"
                  stackId="a"
                  fill="#D97706"
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const p = (
                      entry as unknown as { payload?: PillarHealthStat }
                    )?.payload?.pillar;
                    if (p) {
                      onSelectPillar(selectedPillar === p ? null : p);
                    }
                  }}
                  className="cursor-pointer"
                />
                <Bar
                  dataKey="standby"
                  stackId="a"
                  fill="#64748B"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const p = (
                      entry as unknown as { payload?: PillarHealthStat }
                    )?.payload?.pillar;
                    if (p) {
                      onSelectPillar(selectedPillar === p ? null : p);
                    }
                  }}
                  className="cursor-pointer"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Right: Latency p50 vs p95 by Category */}
        <section
          aria-label="p50 and p95 latency profile by category"
          className="lg:col-span-6 bg-white dark:bg-[#1e2023] rounded-[20px] p-4 border border-white dark:border-white/[0.06] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                p50 / p95 Latency by Category
              </h3>
              <p className="text-[11px] text-[#8E929C]">
                {selectedPillar
                  ? `Categories in pillar ${selectedPillar}`
                  : 'Top 8 categories by p95 latency (ms)'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#8E929C] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-[#D96B43]" />
                p50 (ms)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-[#64748B]" />
                p95 (ms)
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 h-[210px]" data-testid="services-latency-chart">
            <ResponsiveContainer width="100%" height={210} minWidth={0}>
              <BarChart
                data={latencyChartData}
                margin={{ top: 8, right: 12, left: 22, bottom: 6 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="currentColor"
                  className="text-slate-200/80 dark:text-white/[0.07]"
                />
                <XAxis
                  dataKey="shortTitle"
                  tick={{ fontSize: 10, fill: '#8E929C' }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={42}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={32}
                  tick={{ fontSize: 11, fill: '#8E929C' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<RubriqueLatencyTooltip />}
                  cursor={{ fill: 'rgba(148,163,184,0.1)' }}
                />
                <Bar
                  dataKey="p50LatencyMs"
                  fill="#D96B43"
                  radius={[4, 4, 0, 0]}
                  barSize={12}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const id = (
                      entry as unknown as { payload?: RubriqueHealthStat }
                    )?.payload?.rubriqueId;
                    if (id) onSelectRubrique(id);
                  }}
                  className="cursor-pointer"
                />
                <Bar
                  dataKey="p95LatencyMs"
                  fill="#64748B"
                  radius={[4, 4, 0, 0]}
                  barSize={12}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const id = (
                      entry as unknown as { payload?: RubriqueHealthStat }
                    )?.payload?.rubriqueId;
                    if (id) onSelectRubrique(id);
                  }}
                  className="cursor-pointer"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
