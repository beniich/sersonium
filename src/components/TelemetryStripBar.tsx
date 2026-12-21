import React from 'react';
import { Zap } from 'lucide-react';
import type { Organization } from '../data/organizations';
import { formatQuotaCompact } from '../utils/organizations';
import type { WorkspaceView } from '../types/agent';
import type { TopBarModalType } from './TopNavBar';

interface TelemetryStripBarProps {
  activeOrg: Organization | null;
  isWorkspaceUnlocked?: boolean;
  latencyMs: number | null;
  hasDegradedServices: boolean;
  aiConfigured?: boolean;
  zeroTrustPct?: number;
  onNavigateView: (view: WorkspaceView) => void;
  onOpenModal: (modal: TopBarModalType) => void;
  orientation?: 'vertical' | 'horizontal';
}

export function TelemetryStripBar({
  activeOrg,
  isWorkspaceUnlocked = false,
  latencyMs,
  hasDegradedServices,
  aiConfigured = false,
  zeroTrustPct = 100,
  onNavigateView,
  onOpenModal,
  orientation = 'vertical',
}: TelemetryStripBarProps) {
  const unlocked = Boolean(isWorkspaceUnlocked && activeOrg);
  const quotaUsed = unlocked && activeOrg ? activeOrg.quotaUsed : 0;
  const quotaLimit = unlocked && activeOrg ? activeOrg.quotaLimit : 0;
  const quotaPct =
    unlocked && quotaLimit > 0 ? Math.min(100, Math.round((quotaUsed / quotaLimit) * 100)) : 0;

  const planBadgeLabel = unlocked && activeOrg ? activeOrg.plan.toUpperCase() : 'LOCKED';
  const shortPlanLabel = !unlocked
    ? 'LOCK'
    : planBadgeLabel === 'ACTIVE PASS'
      ? 'PASS'
      : planBadgeLabel === 'ENTERPRISE M'
        ? 'ENT M'
        : planBadgeLabel;

  const isTrialing = unlocked && activeOrg?.subscriptionStatus === 'trialing';
  const isCanceled = !unlocked && activeOrg?.subscriptionStatus === 'canceled';
  const passDays = unlocked && activeOrg?.passDaysLeft !== undefined ? activeOrg.passDaysLeft : 0;
  const passHours = unlocked && activeOrg?.passHoursLeft !== undefined ? activeOrg.passHoursLeft : 0;
  const isGmail24h =
    isTrialing &&
    (activeOrg?.trialType === 'gmail_24h' || (passDays === 0 && passHours > 0));
  const passTitle = !unlocked
    ? isCanceled
      ? 'Subscription canceled — reactivate a plan to unlock'
      : 'Sign in and activate a subscription to unlock telemetry'
    : isGmail24h
      ? `24h Gmail Trial · ${passHours}h remaining`
      : isTrialing
        ? `Pass ${passDays}d ${passHours}h remaining`
        : `${activeOrg?.plan ?? ''} Plan (${activeOrg?.subscriptionStatus ?? 'active'})`;
  const passValueLabel = !unlocked
    ? isCanceled
      ? 'Canceled'
      : 'Locked'
    : isGmail24h
      ? `${passHours}h`
      : isTrialing
        ? `${passDays}d ${passHours}h`
        : activeOrg?.plan === 'Active Pass'
          ? 'Pass ON'
          : 'Active';
  const passSubLabel = !unlocked
    ? isCanceled
      ? 'Reactivate'
      : 'Auth + Plan'
    : isGmail24h
      ? 'Gmail 24h'
      : isTrialing
        ? '10D Trial'
        : 'Subscribed';

  if (orientation === 'horizontal') {
    return (
      <div
        data-purpose="sidebar-telemetry-bar-horizontal"
        className="flex flex-wrap items-center justify-start gap-2 select-none"
      >
        <button
          type="button"
          onClick={() => (unlocked ? onNavigateView('services') : onOpenModal('signup'))}
          title={unlocked ? 'Open telemetry & services catalog' : 'Sign in to view live telemetry'}
          className="flex items-center gap-2.5 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#1a1c1f]/90 hover:bg-white dark:hover:bg-[#22252a] border border-slate-200 dark:border-white/[0.08] text-[11px] transition shrink-0 cursor-pointer"
        >
          <span className="flex items-center gap-1">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                !unlocked
                  ? 'bg-slate-400'
                  : hasDegradedServices
                    ? 'bg-amber-400'
                    : 'bg-emerald-500 dark:bg-[#4edea3]'
              }`}
            />
            <span
              className={`text-[10px] font-bold ${
                !unlocked
                  ? 'text-slate-500 dark:text-white/50'
                  : hasDegradedServices
                    ? 'text-amber-600 dark:text-amber-300'
                    : 'text-emerald-600 dark:text-[#4edea3]'
              }`}
            >
              {!unlocked ? 'SLA —' : hasDegradedServices ? 'DEGRADED' : 'NOMINAL'}
            </span>
          </span>
          <span className="flex items-center gap-1">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                unlocked && aiConfigured ? 'bg-violet-500 dark:bg-[#9d8df1]' : 'bg-slate-400'
              }`}
            />
            <span
              className={`text-[10px] font-semibold ${
                unlocked && aiConfigured
                  ? 'text-violet-600 dark:text-[#b4a7f5]'
                  : 'text-slate-500 dark:text-white/50'
              }`}
            >
              {unlocked && aiConfigured ? 'AI ON' : 'AI OFF'}
            </span>
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 dark:bg-[#22d3ee]" />
            <span className="text-[10px] font-bold text-cyan-600 dark:text-[#22d3ee] tabular-nums">
              {unlocked && latencyMs !== null ? `${latencyMs}ms` : '—'}
            </span>
          </span>
          <span className="flex items-center gap-1">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                unlocked ? 'bg-emerald-500 dark:bg-[#10b981]' : 'bg-slate-400'
              }`}
            />
            <span
              className={`text-[10px] font-bold tabular-nums ${
                unlocked ? 'text-emerald-600 dark:text-[#34d399]' : 'text-slate-500 dark:text-white/50'
              }`}
            >
              {unlocked ? `ZT ${zeroTrustPct}%` : 'ZT —'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('subscription')}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-[#1a1812] border border-amber-400/60 dark:border-amber-400/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold"
        >
          <span>{passValueLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('subscription')}
          className="flex items-center gap-1 px-2 py-1 rounded-full bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/[0.08] text-[10px] font-semibold tabular-nums"
        >
          <Zap className="w-3 h-3 text-slate-500 dark:text-white/60 fill-current" />
          <span>
            {unlocked
              ? `${formatQuotaCompact(quotaUsed)} / ${formatQuotaCompact(quotaLimit)}`
              : '— / —'}
          </span>
          <span className="text-[#8E929C]">({quotaPct}%)</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-purpose="sidebar-telemetry-bar"
      className="flex flex-col items-center gap-1 w-full select-none shrink-0"
    >
      {/* 1. Live Telemetry Card (Compact Vertical) */}
      <button
        type="button"
        onClick={() => (unlocked ? onNavigateView('services') : onOpenModal('signup'))}
        title={
          unlocked
            ? 'SLA · AI · Latency · Security — Open telemetry & services catalog'
            : 'Authenticate & subscribe to unlock live telemetry'
        }
        className="w-full flex flex-col gap-1 px-1.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#1a1c1f]/95 hover:bg-white dark:hover:bg-[#22252a] border border-slate-200 dark:border-white/[0.08] transition cursor-pointer shadow-2xs"
      >
        <div className="flex items-center justify-between w-full leading-none">
          <span className="flex items-center gap-1 text-[7.5px] uppercase tracking-tight text-slate-400 dark:text-white/50">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                !unlocked
                  ? 'bg-slate-400'
                  : hasDegradedServices
                    ? 'bg-amber-400'
                    : 'bg-emerald-500 dark:bg-[#4edea3]'
              }`}
            />
            SLA
          </span>
          <span
            className={`font-bold text-[8px] tracking-tight ${
              !unlocked
                ? 'text-slate-400 dark:text-white/40'
                : hasDegradedServices
                  ? 'text-amber-600 dark:text-amber-300'
                  : 'text-emerald-600 dark:text-[#4edea3]'
            }`}
          >
            {!unlocked ? '—' : hasDegradedServices ? 'DEG' : 'NOM'}
          </span>
        </div>

        <div className="flex items-center justify-between w-full leading-none">
          <span className="flex items-center gap-1 text-[7.5px] uppercase tracking-tight text-slate-400 dark:text-white/50">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                unlocked && aiConfigured ? 'bg-violet-500 dark:bg-[#9d8df1]' : 'bg-slate-400'
              }`}
            />
            AI
          </span>
          <span
            className={`font-semibold text-[8px] ${
              unlocked && aiConfigured
                ? 'text-violet-600 dark:text-[#b4a7f5]'
                : 'text-slate-400 dark:text-white/40'
            }`}
          >
            {unlocked && aiConfigured ? 'ON' : 'OFF'}
          </span>
        </div>

        <div className="flex items-center justify-between w-full leading-none">
          <span className="flex items-center gap-1 text-[7.5px] uppercase tracking-tight text-slate-400 dark:text-white/50">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 dark:bg-[#22d3ee] shrink-0" />
            LAT
          </span>
          <span className="text-cyan-600 dark:text-[#22d3ee] font-bold text-[8px] tabular-nums">
            {unlocked && latencyMs !== null ? `${latencyMs}ms` : '—'}
          </span>
        </div>

        <div className="flex items-center justify-between w-full leading-none">
          <span className="flex items-center gap-1 text-[7.5px] uppercase tracking-tight text-slate-400 dark:text-white/50">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                unlocked ? 'bg-emerald-500 dark:bg-[#10b981]' : 'bg-slate-400'
              }`}
            />
            ZT
          </span>
          <span
            className={`font-bold text-[8px] tabular-nums ${
              unlocked ? 'text-emerald-600 dark:text-[#34d399]' : 'text-slate-400 dark:text-white/40'
            }`}
          >
            {unlocked ? `${zeroTrustPct}%` : '—'}
          </span>
        </div>
      </button>

      {/* 2. Pass / Subscription Card (Compact Vertical) */}
      <button
        type="button"
        onClick={() => onOpenModal('subscription')}
        title={passTitle}
        className="w-full flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl bg-amber-50 dark:bg-[#1a1812] dark:bg-gradient-to-b dark:from-amber-500/15 dark:via-amber-400/15 dark:to-amber-500/15 border border-amber-400/60 dark:border-amber-400/40 text-amber-800 dark:text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.1)] cursor-pointer hover:border-amber-500 dark:hover:border-amber-300 transition text-center"
      >
        <div className="flex items-center justify-center gap-1 leading-none">
          <svg
            className="w-2.5 h-2.5 text-amber-500 dark:text-amber-300 shrink-0"
            fill="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M9.5 2l1.9 5.8 5.8 1.9-5.8 1.9L9.5 17.5l-1.9-5.9-5.8-1.9 5.8-1.9L9.5 2zM17 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3z" />
          </svg>
          <span className="text-[8.5px] font-bold tracking-tight text-amber-900 dark:text-amber-200 tabular-nums">
            {passValueLabel}
          </span>
        </div>
        <span className="text-[7px] text-amber-700/80 dark:text-amber-300/80 font-medium leading-none">
          {passSubLabel}
        </span>
      </button>

      {/* 3. Plan Badge & Quota Card (Compact Vertical) */}
      <button
        type="button"
        onClick={() => onOpenModal('subscription')}
        aria-label={
          unlocked
            ? `Plan ${planBadgeLabel}, quota ${formatQuotaCompact(quotaUsed)} of ${formatQuotaCompact(quotaLimit)}`
            : 'Plan locked — subscribe to unlock quota'
        }
        title={
          unlocked
            ? `${planBadgeLabel} · ${formatQuotaCompact(quotaUsed)} / ${formatQuotaCompact(quotaLimit)} (${quotaPct}%)`
            : 'Sign in and choose a plan to activate quota'
        }
        className="w-full flex flex-col items-center gap-0.5 px-1 py-1 rounded-xl bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-white/90 transition cursor-pointer shadow-2xs text-center"
      >
        <div className="flex items-center justify-between w-full px-0.5 leading-none">
          <span className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-[#282a2d] border border-slate-300/80 dark:border-white/10 text-[6.5px] font-bold text-slate-700 dark:text-white/75 tracking-tight uppercase truncate">
            {shortPlanLabel}
          </span>
          <span className="flex items-center gap-0.5">
            <span className="text-[7.5px] font-semibold text-[#8E929C] tabular-nums">
              {quotaPct}%
            </span>
            <span
              className="w-2.5 h-2.5 rounded-full border-[1.5px] border-amber-500/85 border-t-transparent -rotate-45 shrink-0"
              aria-hidden="true"
            />
          </span>
        </div>

        <div className="flex items-center justify-center gap-0.5 text-[7.5px] font-semibold tabular-nums leading-none tracking-tight w-full truncate">
          <Zap className="w-2.5 h-2.5 text-slate-500 dark:text-white/60 fill-current shrink-0" />
          <span className="truncate">
            {unlocked ? `${formatQuotaCompact(quotaUsed)}/${formatQuotaCompact(quotaLimit)}` : '— / —'}
          </span>
        </div>
      </button>
    </div>
  );
}
