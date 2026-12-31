import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Zap } from 'lucide-react';
import { useConnectionHealth } from '@/erp/hooks/useConnectionHealth';
import { useSubscriptionQuota } from '@/erp/hooks/useSubscriptionQuota';
import TrialService, { TrialStatus } from '../services/trial.service';

interface ErpTelemetryStackProps {
  orientation?: 'vertical' | 'horizontal';
  onAfterNavigate?: () => void;
}

function formatCompactTokens(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)}M`;
  if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(val);
}

export const ErpTelemetryStack: React.FC<ErpTelemetryStackProps> = ({
  orientation = 'vertical',
  onAfterNavigate,
}) => {
  const navigate = useNavigate();
  const { sla, latency, aiStatus, aiCircuitState, zeroTrustStatus, zeroTrustScore } = useConnectionHealth();
  const { tier, config, monthlyTokensPercent, monthlyTokensUsed, monthlyTokensLimit } = useSubscriptionQuota();
  const [trialStatus, setTrialStatus] = useState<TrialStatus>(() => TrialService.getTrialStatus());

  useEffect(() => {
    const updateTrial = () => setTrialStatus(TrialService.getTrialStatus());
    window.addEventListener('sensorium:trial_updated', updateTrial);
    window.addEventListener('sensorium:subscription_changed', updateTrial);
    const interval = setInterval(updateTrial, 60000);
    return () => {
      window.removeEventListener('sensorium:trial_updated', updateTrial);
      window.removeEventListener('sensorium:subscription_changed', updateTrial);
      clearInterval(interval);
    };
  }, []);

  const goToPricing = () => {
    navigate('/pricing');
    onAfterNavigate?.();
  };

  const handlePassClick = () => {
    if (trialStatus.isTrialActive) {
      goToPricing();
    } else {
      TrialService.activate10DayFreeTrial();
      setTrialStatus(TrialService.getTrialStatus());
    }
  };

  const pct = Math.min(100, Math.max(0, Math.round(monthlyTokensPercent ?? 0)));
  const dashOffset = 37.7 - (37.7 * pct) / 100;
  const tierShort = (tier || 'free').toUpperCase();
  const planName = config?.name || 'FREE Starter';
  const usedMonth = monthlyTokensUsed ?? 0;
  const limitMonth = monthlyTokensLimit ?? config?.monthlyTokens ?? 10_000;
  const slaShort = sla ? sla.replace('%', '') : '99.9';
  const aiShort =
    aiCircuitState === 'OPEN'
      ? 'ERR'
      : aiCircuitState === 'HALF_OPEN'
        ? 'TEST'
        : aiStatus === 'Active'
          ? 'ON'
          : aiStatus || 'ON';
  const latShort = latency || '42ms';
  const ztShort = `${zeroTrustScore}%`;

  const aiDotColor =
    aiCircuitState === 'OPEN'
      ? 'bg-rose-400'
      : aiCircuitState === 'HALF_OPEN'
        ? 'bg-amber-400'
        : 'bg-indigo-400';

  const ztDotColor =
    zeroTrustStatus === 'ALERT'
      ? 'bg-rose-400'
      : zeroTrustStatus === 'NOMINAL'
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  if (orientation === 'horizontal') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#181A1F] border border-slate-200/80 dark:border-white/[0.08] text-[10px]">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            SLA {slaShort}%
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-indigo-400">
            <span className={`w-1.5 h-1.5 rounded-full ${aiDotColor}`} />
            AI {aiShort}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-cyan-400">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            {latShort}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
            <span className={`w-1.5 h-1.5 rounded-full ${ztDotColor}`} />
            ZT {ztShort}
          </span>
        </div>

        <button
          type="button"
          onClick={handlePassClick}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-700 dark:text-amber-300 text-[10px] font-semibold cursor-pointer"
        >
          <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
          <span>{trialStatus.isTrialActive ? `Pass 10J · ${trialStatus.formattedTime}` : 'Activer Pass 10J'}</span>
        </button>

        <button
          type="button"
          onClick={goToPricing}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#181A1F] border border-slate-200/80 dark:border-white/[0.08] text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Zap className="w-3 h-3 text-amber-500 shrink-0" />
          <span>
            {tierShort} · {formatCompactTokens(usedMonth)}/{formatCompactTokens(limitMonth)} ({pct}%)
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1.5 w-full shrink-0" data-purpose="erp-telemetry-vertical">
      {/* 1. Capsule Télémétrie verticale (SLA / AI / LAT / ZT) */}
      <div
        className="w-[58px] px-1.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#181A1F] border border-slate-200/90 dark:border-white/[0.08] shadow-xs flex flex-col gap-0.5 text-[8px] leading-tight select-none"
        title={`SLA: ${sla || '99.99%'} · AI: ${aiStatus || 'Active'} (${aiCircuitState || 'CLOSED'}) · Latency: ${latShort} · Zero-Trust: ${zeroTrustStatus} (${ztShort})`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            SLA
          </span>
          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{slaShort}</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
            <span className={`w-1.5 h-1.5 rounded-full ${aiDotColor} shrink-0`} />
            AI
          </span>
          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{aiShort}</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
            LAT
          </span>
          <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400 tabular-nums">{latShort}</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
            <span className={`w-1.5 h-1.5 rounded-full ${ztDotColor} shrink-0`} />
            ZT
          </span>
          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{ztShort}</span>
        </div>
      </div>

      {/* 2. Pass Découverte 10 Jours */}
      <button
        type="button"
        onClick={handlePassClick}
        title={
          trialStatus.isTrialActive
            ? `Pass Découverte 10 Jours Actif (${trialStatus.formattedTime})`
            : 'Activer un accès gratuit de 10 jours à tous les services'
        }
        className="w-[58px] px-1 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-800 dark:text-amber-300 flex flex-col items-center justify-center gap-0.5 transition cursor-pointer shadow-xs"
      >
        <div className="flex items-center gap-0.5 text-[8.5px] font-bold leading-none">
          <Sparkles className="w-2.5 h-2.5 text-amber-500 dark:text-amber-400 shrink-0" />
          <span>Pass 10J</span>
        </div>
        <span className="text-[7.5px] font-mono text-amber-700 dark:text-amber-200 leading-none truncate max-w-full">
          {trialStatus.isTrialActive ? trialStatus.formattedTime.replace(' restants', '') : 'Activer'}
        </span>
      </button>

      {/* 3. Quota / Plan Pill */}
      <button
        type="button"
        onClick={goToPricing}
        title={`${planName} — ${usedMonth.toLocaleString()} / ${limitMonth.toLocaleString()} tokens (${pct}%)`}
        className="w-[58px] px-1 py-1.5 rounded-xl bg-white/95 dark:bg-[#181A1F] hover:bg-slate-50 dark:hover:bg-[#22252c] border border-slate-200/90 dark:border-white/[0.08] shadow-xs flex flex-col items-center justify-center gap-0.5 transition cursor-pointer"
      >
        <div className="flex items-center gap-1">
          <span className="text-[7.5px] font-bold uppercase tracking-tight text-slate-600 dark:text-slate-300">
            {tierShort}
          </span>
          <svg className="w-3.5 h-3.5 -rotate-90 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
            <circle
              cx="8"
              cy="8"
              r="6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="text-slate-200 dark:text-white/10"
            />
            <circle
              cx="8"
              cy="8"
              r="6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray="37.7"
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              className="text-orange-500 dark:text-amber-400"
            />
          </svg>
        </div>
        <span className="text-[8px] font-mono font-semibold text-slate-700 dark:text-slate-200 leading-none tabular-nums">
          {formatCompactTokens(usedMonth)}/{formatCompactTokens(limitMonth)}
        </span>
      </button>
    </div>
  );
};

export default ErpTelemetryStack;

