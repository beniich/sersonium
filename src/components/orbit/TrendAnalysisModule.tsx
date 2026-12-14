import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, ChevronRight } from 'lucide-react';
import type { RunRecord } from '../../types/agent';
import {
  build30DayExecutionSeries,
  getExecutedAgentOptions,
  type DailyExecutionPoint,
} from '../../utils/trendAnalysis';

type TrendSeriesMode = 'total' | 'outcome' | 'average';

interface TrendAnalysisModuleProps {
  runHistory: RunRecord[];
  onOpenRunLog: () => void;
  onOpenOrbit?: () => void;
}

interface CustomTooltipPayloadItem {
  dataKey?: string | number;
  name?: string;
  value?: number | string;
  color?: string;
  payload?: DailyExecutionPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}

function TrendTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.12] bg-white/95 dark:bg-[#16181b]/95 px-3 py-2 shadow-lg backdrop-blur-sm text-xs">
      <div className="font-semibold text-slate-900 dark:text-white mb-1.5">
        {point.fullDate}
      </div>
      <div className="space-y-1 text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#6E7480] dark:text-[#9EA3AE] flex items-center gap-1.5">
            <span className="w-2 h-0.5 rounded-full bg-[#D96B43]" />
            Total runs
          </span>
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            {point.total}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#6E7480] dark:text-[#9EA3AE] flex items-center gap-1.5">
            <span className="w-2 h-0.5 rounded-full bg-[#16A34A]" />
            Succeeded
          </span>
          <span className="font-mono font-medium text-emerald-700 dark:text-[#4edea3]">
            {point.success}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#6E7480] dark:text-[#9EA3AE] flex items-center gap-1.5">
            <span className="w-2 h-0.5 rounded-full bg-[#DC2626]" />
            Failed
          </span>
          <span className="font-mono font-medium text-rose-600 dark:text-rose-400">
            {point.error}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-white/[0.08]">
          <span className="text-[#6E7480] dark:text-[#9EA3AE]">7d average</span>
          <span className="font-mono font-medium text-slate-700 dark:text-[#e2e2e6]">
            {point.movingAvg.toFixed(1)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TrendAnalysisModule({
  runHistory,
  onOpenRunLog,
  onOpenOrbit,
}: TrendAnalysisModuleProps) {
  const [seriesMode, setSeriesMode] = useState<TrendSeriesMode>('total');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('all');

  const agentOptions = useMemo(
    () => getExecutedAgentOptions(runHistory),
    [runHistory]
  );

  const effectiveAgentId = useMemo(() => {
    if (selectedAgentId === 'all') return 'all';
    return agentOptions.some((opt) => opt.agentId === selectedAgentId)
      ? selectedAgentId
      : 'all';
  }, [selectedAgentId, agentOptions]);

  const { points, summary } = useMemo(
    () =>
      build30DayExecutionSeries(runHistory, {
        agentId: effectiveAgentId,
      }),
    [runHistory, effectiveAgentId]
  );

  const deltaLabel = useMemo(() => {
    if (summary.trendDeltaPct === null) return null;
    const prefix = summary.trendDeltaPct > 0 ? '+' : '';
    return `${prefix}${summary.trendDeltaPct}% vs prior 15d`;
  }, [summary.trendDeltaPct]);

  const formattedDailyAvg =
    summary.totalRuns30d > 0 && summary.dailyAverage < 0.1
      ? (summary.totalRuns30d / 30).toFixed(2)
      : summary.dailyAverage.toFixed(1);

  return (
    <section
      data-testid="trend-analysis-module"
      aria-label="Trend Analysis"
      className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04),0_4px_12px_-2px_rgba(0,0,0,0.02)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white/80 dark:border-white/[0.06]"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Activity className="w-4 h-4 text-[#D96B43] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-bold text-[#111317] dark:text-white whitespace-nowrap">
            Trend Analysis
          </h2>
          <span className="text-[11px] text-[#8E929C] whitespace-nowrap">
            Last 30 days · {points[0]?.shortLabel} – {points[points.length - 1]?.shortLabel}
          </span>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            id="trend-agent-filter"
            aria-label="Filter trend by agent"
            value={effectiveAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            className="h-7 max-w-[165px] truncate rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] border border-black/[0.05] dark:border-white/[0.08] px-2 text-[11px] font-medium text-slate-800 dark:text-[#e2e2e6] focus:outline-none focus:ring-2 focus:ring-black/15 dark:focus:ring-white/20"
          >
            <option value="all">All agents</option>
            {agentOptions.map((opt) => (
              <option key={opt.agentId} value={opt.agentId}>
                {opt.agentName} ({opt.count})
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Trend series mode"
            className="flex items-center bg-[#F2F4F7] dark:bg-[#282a2d] p-0.5 rounded-lg border border-black/[0.04] dark:border-white/[0.06]"
          >
            <button
              type="button"
              onClick={() => setSeriesMode('total')}
              aria-pressed={seriesMode === 'total'}
              className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition ${
                seriesMode === 'total'
                  ? 'bg-white dark:bg-[#333538] text-black dark:text-white shadow-xs'
                  : 'text-[#8E929C] hover:text-black dark:hover:text-white'
              }`}
            >
              Executions
            </button>
            <button
              type="button"
              onClick={() => setSeriesMode('outcome')}
              aria-pressed={seriesMode === 'outcome'}
              className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition ${
                seriesMode === 'outcome'
                  ? 'bg-white dark:bg-[#333538] text-black dark:text-white shadow-xs'
                  : 'text-[#8E929C] hover:text-black dark:hover:text-white'
              }`}
            >
              Outcome
            </button>
            <button
              type="button"
              onClick={() => setSeriesMode('average')}
              aria-pressed={seriesMode === 'average'}
              className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition ${
                seriesMode === 'average'
                  ? 'bg-white dark:bg-[#333538] text-black dark:text-white shadow-xs'
                  : 'text-[#8E929C] hover:text-black dark:hover:text-white'
              }`}
            >
              7d avg
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenRunLog}
            className="text-xs text-[#8E929C] hover:text-black dark:hover:text-white font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Run history</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Series Legend & 30-Day Telemetry Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-[11px] text-[#8E929C]">
        <div className="flex flex-wrap items-center gap-4">
          {seriesMode !== 'outcome' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 rounded-full bg-[#D96B43]" />
              Daily agent executions
            </span>
          )}
          {seriesMode === 'outcome' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full bg-[#16A34A]" />
                Succeeded ({summary.succeeded30d})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full border-t-2 border-dashed border-[#DC2626]" />
                Failed ({summary.failed30d})
              </span>
            </>
          )}
          {seriesMode === 'average' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 rounded-full border-t-2 border-dashed border-slate-500" />
              7-day moving average
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
          <span>
            Total{' '}
            <strong className="font-mono font-semibold text-slate-900 dark:text-[#e2e2e6]">
              {summary.totalRuns30d}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Avg{' '}
            <strong className="font-mono font-semibold text-slate-900 dark:text-[#e2e2e6]">
              {formattedDailyAvg}/day
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Active{' '}
            <strong className="font-mono font-semibold text-slate-900 dark:text-[#e2e2e6]">
              {summary.activeDays}/30d
            </strong>
          </span>
          {summary.peakDayCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Peak{' '}
                <strong className="font-mono font-semibold text-slate-900 dark:text-[#e2e2e6]">
                  {summary.peakDayCount} ({summary.peakDayLabel})
                </strong>
              </span>
            </>
          )}
          {deltaLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={
                  summary.trendDeltaPct !== null && summary.trendDeltaPct >= 0
                    ? 'font-mono font-medium text-emerald-600 dark:text-[#4edea3]'
                    : 'font-mono font-medium text-amber-600 dark:text-amber-300'
                }
              >
                {deltaLabel}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Recharts 30-Day Line Chart */}
      <div className="w-full min-w-0 h-[230px]" data-testid="trend-analysis-chart">
        <ResponsiveContainer width="100%" height={230} minWidth={0}>
          <LineChart
            data={points}
            margin={{ top: 10, right: 12, left: -18, bottom: 2 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="currentColor"
              className="text-slate-200/80 dark:text-white/[0.08]"
            />
            <XAxis
              dataKey="shortLabel"
              interval={4}
              tick={{ fontSize: 11, fill: '#8E929C' }}
              axisLine={false}
              tickLine={false}
              dy={4}
            />
            <YAxis
              allowDecimals={false}
              width={38}
              tick={{ fontSize: 11, fill: '#8E929C' }}
              axisLine={false}
              tickLine={false}
              domain={[0, (dataMax: number) => Math.max(4, Math.ceil(dataMax * 1.15))]}
            />
            <Tooltip
              content={<TrendTooltip />}
              cursor={{ stroke: '#8E929C', strokeWidth: 1, strokeDasharray: '3 3' }}
            />
            {seriesMode === 'total' && (
              <Line
                type="monotone"
                dataKey="total"
                name="Executions"
                stroke="#D96B43"
                strokeWidth={2.25}
                dot={false}
                activeDot={{ r: 4.5, strokeWidth: 0, fill: '#D96B43' }}
                isAnimationActive={false}
              />
            )}
            {seriesMode === 'outcome' && (
              <>
                <Line
                  type="monotone"
                  dataKey="success"
                  name="Succeeded"
                  stroke="#16A34A"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: '#16A34A' }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="error"
                  name="Failed"
                  stroke="#DC2626"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: '#DC2626' }}
                  isAnimationActive={false}
                />
              </>
            )}
            {seriesMode === 'average' && (
              <>
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Daily runs"
                  stroke="#D96B43"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: '#D96B43' }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="movingAvg"
                  name="7d moving avg"
                  stroke="#64748B"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: '#64748B' }}
                  isAnimationActive={false}
                />
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Empty Baseline Notice */}
      {summary.totalRuns30d === 0 && (
        <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#8E929C]">
            No agent executions recorded in the last 30 days. Trigger an agent or workflow to populate the 30-day trend curve.
          </span>
          {onOpenOrbit && (
            <button
              type="button"
              onClick={onOpenOrbit}
              className="px-3 py-1 rounded-lg bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-[11px] font-semibold whitespace-nowrap shrink-0 hover:opacity-90 transition"
            >
              Open Agent Orbit
            </button>
          )}
        </div>
      )}
    </section>
  );
}
