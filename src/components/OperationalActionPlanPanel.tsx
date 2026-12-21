import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  OperationalActionPlan,
  OperationalActionStep,
  OperationalAiBrief,
} from '../utils/servicesAnalytics';

interface OperationalActionPlanPanelProps {
  plan: OperationalActionPlan;
  aiBrief: OperationalAiBrief | null;
  isLoading: boolean;
  isRemediatingAll: boolean;
  executingStepId: string | null;
  isGeneratingAiBrief: boolean;
  actionError: string | null;
  lastExecutionSummary: string | null;
  onExecuteAll: () => void;
  onExecuteStep: (step: OperationalActionStep) => void;
  onGenerateAiBrief: () => void;
  onReverifyProbes: () => void;
}

export function OperationalActionPlanPanel({
  plan,
  aiBrief,
  isLoading,
  isRemediatingAll,
  executingStepId,
  isGeneratingAiBrief,
  actionError,
  lastExecutionSummary,
  onExecuteAll,
  onExecuteStep,
  onGenerateAiBrief,
  onReverifyProbes,
}: OperationalActionPlanPanelProps) {
  const autoExecutableSteps = plan.steps.filter((s) => s.autoExecutable);
  const hasExecutableWork = autoExecutableSteps.length > 0;
  const isBusy = isRemediatingAll || executingStepId !== null;

  return (
    <section
      aria-label="Operational Action Plan"
      data-testid="operational-action-plan"
      className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 sm:p-5 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#111317] dark:text-white tracking-tight">
              Operational Action Plan
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#8E929C]">
              · {plan.onlineServices}/{plan.totalServices} Online · {plan.readinessPct.toFixed(1)}% SLA
            </span>
          </div>
          <p className="text-xs text-[#8E929C]">
            {plan.isAllOperational
              ? 'All 128 services verified operational across server probes, linked agents, AI readiness, and Zero-Trust.'
              : `${plan.nonOperationalCount} service${plan.nonOperationalCount === 1 ? '' : 's'} require activation or remediation · ${plan.steps.length} action step${plan.steps.length === 1 ? '' : 's'} generated`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGenerateAiBrief}
            disabled={isGeneratingAiBrief || isLoading}
            data-testid="generate-ai-action-plan-btn"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-semibold text-[#111317] dark:text-white disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            {isGeneratingAiBrief ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D96B43]" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#D96B43]" />
            )}
            <span>{aiBrief ? 'Refresh AI Brief' : 'AI Action Brief'}</span>
          </button>

          {hasExecutableWork ? (
            <button
              type="button"
              onClick={onExecuteAll}
              disabled={isBusy || isLoading}
              data-testid="bring-all-operational-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D96B43] hover:opacity-90 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 transition"
            >
              {isRemediatingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Activating All...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Bring All Operational</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onReverifyProbes}
              disabled={isBusy || isLoading}
              data-testid="reverify-all-probes-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>Re-verify All Probes</span>
            </button>
          )}
        </div>
      </div>

      {/* Readiness Progress Track */}
      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            plan.isAllOperational
              ? 'bg-emerald-500 dark:bg-[#4edea3]'
              : 'bg-[#D96B43]'
          }`}
          style={{ width: `${Math.max(2, Math.min(100, plan.readinessPct))}%` }}
        />
      </div>

      {/* 4 Real Verification Checks Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-white/[0.06] border-y border-slate-100 dark:border-white/[0.06] py-2.5 text-xs">
        <div className="px-2 py-1 flex items-center justify-between gap-2">
          <span className="text-[#8E929C]">Server Probes</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              plan.checks.serverProbes.passed
                ? 'text-emerald-600 dark:text-[#4edea3]'
                : 'text-amber-600 dark:text-amber-300'
            }`}
          >
            {plan.checks.serverProbes.healthyCount}/{plan.checks.serverProbes.totalCount}
          </span>
        </div>

        <div className="px-2 sm:px-3 py-1 flex items-center justify-between gap-2">
          <span className="text-[#8E929C]">Linked Agents</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              plan.checks.linkedAgents.passed
                ? 'text-emerald-600 dark:text-[#4edea3]'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {plan.checks.linkedAgents.passed
              ? `${plan.checks.linkedAgents.healthyCount}/${plan.checks.linkedAgents.totalLinked} Healthy`
              : `${plan.checks.linkedAgents.errorCount} Error`}
          </span>
        </div>

        <div className="px-2 sm:px-3 py-1 flex items-center justify-between gap-2">
          <span className="text-[#8E929C]">AI Readiness</span>
          <span
            className={`font-mono font-semibold ${
              plan.checks.aiCopilotReady
                ? 'text-emerald-600 dark:text-[#4edea3]'
                : 'text-amber-600 dark:text-amber-300'
            }`}
          >
            {plan.checks.aiCopilotReady ? 'Configured' : 'Secret Missing'}
          </span>
        </div>

        <div className="px-2 sm:px-3 py-1 flex items-center justify-between gap-2">
          <span className="text-[#8E929C]">Zero-Trust</span>
          <span
            className={`font-mono font-semibold ${
              plan.checks.zeroTrustReady
                ? 'text-emerald-600 dark:text-[#4edea3]'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {plan.checks.zeroTrustReady ? 'Enforced' : 'Disabled'}
          </span>
        </div>
      </div>

      {/* Execution Feedback or Error */}
      {actionError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </span>
        </div>
      )}

      {lastExecutionSummary && !actionError && (
        <div
          role="status"
          data-testid="action-plan-execution-status"
          className="flex items-center gap-2 text-xs text-emerald-700 dark:text-[#4edea3] font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{lastExecutionSummary}</span>
        </div>
      )}

      {/* Optional Gemini AI Strategic Brief */}
      {aiBrief && (
        <div
          data-testid="action-plan-ai-brief"
          className="pt-2 border-t border-slate-100 dark:border-white/[0.06] space-y-1.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E929C]">
            <span className="font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D96B43]" />
              <span>AI Operational Brief</span>
            </span>
            <span className="font-mono tabular-nums">
              {aiBrief.model} ·{' '}
              {new Date(aiBrief.generatedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          </div>
          <p className="text-slate-700 dark:text-[#e2e2e6] leading-relaxed">
            {aiBrief.summary}
          </p>
          <p className="text-[#8E929C] leading-relaxed">{aiBrief.strategyNote}</p>
        </div>
      )}

      {/* Action Steps List OR Nominal State */}
      {plan.steps.length === 0 ? (
        <div
          data-testid="action-plan-all-operational"
          className="flex items-center gap-2.5 text-xs text-emerald-700 dark:text-[#4edea3] pt-1"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            128 / 128 services online — Zero pending remediation steps.
          </span>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {plan.steps.map((step) => {
            const isExecutingThis = executingStepId === step.id;
            const priorityTone =
              step.priority === 'P1'
                ? 'text-rose-600 dark:text-rose-400'
                : step.priority === 'P2'
                  ? 'text-amber-600 dark:text-amber-300'
                  : 'text-slate-600 dark:text-[#8E929C]';

            return (
              <div
                key={step.id}
                data-testid={`action-plan-step-${step.id}`}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`font-mono font-bold ${priorityTone}`}>
                      {step.priority}
                    </span>
                    <span className="font-semibold text-[#111317] dark:text-white">
                      {step.title}
                    </span>
                    <span className="text-[11px] font-mono text-[#8E929C]">
                      · {step.verificationCheck}
                    </span>
                  </div>
                  <p className="text-xs text-[#8E929C] leading-relaxed">
                    {step.description}
                  </p>
                </div>

                <div className="shrink-0">
                  {step.autoExecutable ? (
                    <button
                      type="button"
                      onClick={() => onExecuteStep(step)}
                      disabled={isBusy}
                      data-testid={`execute-step-${step.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-semibold text-[#111317] dark:text-white disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {isExecutingThis ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D96B43]" />
                          <span>Running...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 text-[#D96B43] fill-current" />
                          <span>
                            {step.category === 'activate_standby'
                              ? 'Activate'
                              : step.category === 'enforce_zero_trust'
                                ? 'Enforce'
                                : 'Remediate'}
                          </span>
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-300 whitespace-nowrap">
                      Settings &gt; Secrets
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
