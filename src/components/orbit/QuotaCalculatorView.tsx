import React, { useState, useMemo } from 'react';
import {
  Calculator,
  Cpu,
  Zap,
  Shield,
  ArrowRight,
  Sparkles,
  Sliders,
  Database,
  CheckCircle2,
} from 'lucide-react';
import { PLAN_CATALOG, type PlanCode } from '../../data/plans';
import { formatQuotaCompact } from '../../utils/organizations';

interface QuotaCalculatorViewProps {
  onOpenSubscription?: () => void;
  onNavigateOrbit?: () => void;
}

export function QuotaCalculatorView({
  onOpenSubscription,
  onNavigateOrbit,
}: QuotaCalculatorViewProps) {
  const [activeAgentsCount, setActiveAgentsCount] = useState<number>(36);
  const [requestsPerAgentDaily, setRequestsPerAgentDaily] = useState<number>(120);
  const [avgTokensPerRequest, setAvgTokensPerRequest] = useState<number>(1500);
  const [operatorsCount, setOperatorsCount] = useState<number>(10);
  const [isAnnual, setIsAnnual] = useState<boolean>(true);

  // Calculations
  const calculations = useMemo(() => {
    const dailyRequestsTotal = activeAgentsCount * requestsPerAgentDaily;
    const monthlyRequestsTotal = dailyRequestsTotal * 30;
    const dailyTokensTotal = dailyRequestsTotal * avgTokensPerRequest;
    const monthlyTokensTotal = dailyTokensTotal * 30;

    // Recommended plan logic
    let recommendedTier: PlanCode = 'FREE';
    if (monthlyRequestsTotal > 1000000 || monthlyTokensTotal > 50000000 || activeAgentsCount > 24) {
      recommendedTier = 'ENTERPRISE';
    } else if (monthlyRequestsTotal > 10000 || monthlyTokensTotal > 2000000 || activeAgentsCount > 5) {
      recommendedTier = 'PASS';
    } else {
      recommendedTier = 'FREE';
    }

    const matchedPlan = PLAN_CATALOG.find((p) => p.code === recommendedTier) ?? PLAN_CATALOG[1];
    const monthlyPrice = isAnnual ? matchedPlan.priceYearlyEur : matchedPlan.priceMonthlyEur;
    const savingsPercent = isAnnual ? 17 : 0;

    return {
      dailyRequestsTotal,
      monthlyRequestsTotal,
      dailyTokensTotal,
      monthlyTokensTotal,
      recommendedTier,
      matchedPlan,
      monthlyPrice,
      savingsPercent,
    };
  }, [activeAgentsCount, requestsPerAgentDaily, avgTokensPerRequest, isAnnual]);

  return (
    <div
      data-testid="quota-calculator-view"
      className="flex-1 flex flex-col gap-5 p-2 sm:p-4 lg:p-6 max-w-7xl mx-auto w-full text-[#111317] dark:text-[#e8eaed]"
    >
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-[#111317] to-[#1c1f26] text-white shadow-lg">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EA580C]/20 text-orange-300 text-[11px] font-semibold">
            <Calculator className="w-3.5 h-3.5" />
            <span>Simulation &amp; Sizing</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Token &amp; API Quota Calculator
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Accurately estimate your API call consumption, LLM token volume, and optimal capacity
            sizing for all 36 SENSORIUM CAFM PRO AI agents.
          </p>
        </div>

        {onOpenSubscription && (
          <button
            type="button"
            onClick={onOpenSubscription}
            className="px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-2 shadow-md transition whitespace-nowrap self-start md:self-auto cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>View Plans &amp; Pricing</span>
          </button>
        )}
      </div>

      {/* Main Grid: Sliders Controls + Live Projection Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sliders Control Panel */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#1a1d22] p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.08] pb-3">
            <h2 className="text-sm font-bold text-[#111317] dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#EA580C]" />
              <span>Usage Parameters</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Instant live update
            </span>
          </div>

          {/* Slider 1: Active Agents */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#EA580C]" />
                Active AI Agents (of 36)
              </span>
              <span className="font-mono font-bold text-sm text-[#EA580C] tabular-nums">
                {activeAgentsCount} agents
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={36}
              value={activeAgentsCount}
              onChange={(e) => setActiveAgentsCount(Number(e.target.value))}
              aria-label="Active AI Agents"
              className="w-full accent-[#EA580C] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>1 agent</span>
              <span>18 agents</span>
              <span>36 agents (Max)</span>
            </div>
          </div>

          {/* Slider 2: Requests per agent daily */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#EA580C]" />
                API Requests / Agent / Day
              </span>
              <span className="font-mono font-bold text-sm text-[#EA580C] tabular-nums">
                {requestsPerAgentDaily} req/day
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={1000}
              step={10}
              value={requestsPerAgentDaily}
              onChange={(e) => setRequestsPerAgentDaily(Number(e.target.value))}
              aria-label="API requests per agent per day"
              className="w-full accent-[#EA580C] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>10 req</span>
              <span>500 req</span>
              <span>1,000 req</span>
            </div>
          </div>

          {/* Slider 3: Avg tokens per request */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#EA580C]" />
                Tokens per Request (Prompt + Response)
              </span>
              <span className="font-mono font-bold text-sm text-[#EA580C] tabular-nums">
                {avgTokensPerRequest.toLocaleString()} tokens
              </span>
            </div>
            <input
              type="range"
              min={250}
              max={16000}
              step={250}
              value={avgTokensPerRequest}
              onChange={(e) => setAvgTokensPerRequest(Number(e.target.value))}
              aria-label="Tokens per request"
              className="w-full accent-[#EA580C] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>250 tokens</span>
              <span>8,000 tokens</span>
              <span>16,000 tokens</span>
            </div>
          </div>

          {/* Slider 4: Operators / Seats */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#EA580C]" />
                Operators / Team Seats
              </span>
              <span className="font-mono font-bold text-sm text-[#EA580C] tabular-nums">
                {operatorsCount} seats
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={operatorsCount}
              onChange={(e) => setOperatorsCount(Number(e.target.value))}
              aria-label="Operators and team seats"
              className="w-full accent-[#EA580C] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 font-mono">
              <span>1 seat</span>
              <span>50 seats</span>
              <span>100 seats</span>
            </div>
          </div>

          {/* Billing Cycle Switch */}
          <div className="pt-2 flex items-center justify-between border-t border-slate-100 dark:border-white/[0.08]">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Billing Cycle
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#141619] p-1 text-xs">
              <button
                type="button"
                onClick={() => setIsAnnual(false)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  !isAnnual
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setIsAnnual(true)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  isAnnual
                    ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                Annual (-17%)
              </button>
            </div>
          </div>
        </div>

        {/* Results & Tier Recommendation Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#1a1d22] p-6 space-y-6">
            <div className="space-y-1">
              <div className="text-[10px] font-semibold tracking-wider uppercase text-[#EA580C]">
                Monthly Consumption Projection
              </div>
              <h3 className="text-xl font-bold text-[#111317] dark:text-white">
                Estimated Workspace Summary
              </h3>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAFBFD] dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-slate-600 dark:text-slate-300">Monthly API Requests</span>
                <span className="font-mono font-bold text-sm text-[#111317] dark:text-white tabular-nums">
                  {calculations.monthlyRequestsTotal.toLocaleString()} req/mo
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAFBFD] dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-slate-600 dark:text-slate-300">LLM Token Volume</span>
                <span className="font-mono font-bold text-sm text-[#111317] dark:text-white tabular-nums">
                  {(calculations.monthlyTokensTotal / 1000000).toFixed(2)}M tokens
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAFBFD] dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-slate-600 dark:text-slate-300">Guaranteed Latency &amp; SLA</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-[#4edea3]">
                  &lt; 50 ms · 99.99%
                </span>
              </div>
            </div>

            {/* Recommended Plan Card */}
            <div className="p-4 rounded-xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA580C]">
                    Recommended Plan
                  </div>
                  <div className="text-lg font-bold text-[#111317] dark:text-white">
                    {calculations.matchedPlan.displayName ?? calculations.matchedPlan.name}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold tabular-nums text-[#EA580C]">
                    €{calculations.monthlyPrice}
                    <span className="text-[10px] font-normal text-slate-500">
                      /{isAnnual ? 'yr' : 'mo'}
                    </span>
                  </div>
                  {isAnnual && (
                    <div className="text-[10px] text-emerald-600 font-semibold">
                      17% annual savings included
                    </div>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 pt-1 border-t border-orange-200/60 dark:border-orange-500/20">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                  <span>
                    Included quota: {formatQuotaCompact(calculations.matchedPlan.quotaLimit)} runs
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                  <span>{calculations.matchedPlan.maxUsers} operator seats included</span>
                </div>
              </div>

              {onOpenSubscription && (
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className="w-full py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>Select This Plan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {onNavigateOrbit && (
              <button
                type="button"
                onClick={onNavigateOrbit}
                className="w-full py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-white/[0.05] transition cursor-pointer"
              >
                View 36 Agents in Orbit
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
