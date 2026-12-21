import React from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import { resolveServiceImageForScope } from '../data/serviceImages';
import type {
  GeminiServiceDiagnostic,
  ServiceReflectionAnalysis,
} from '../utils/servicesAnalytics';

interface ServiceReflectionDrawerProps {
  reflection: ServiceReflectionAnalysis | null;
  diagnostic: GeminiServiceDiagnostic | null;
  isDiagnosing: boolean;
  diagnoseError: string | null;
  canRemediateScope?: boolean;
  isRemediatingScope?: boolean;
  onRemediateScope?: () => void;
  onClose: () => void;
  onRunGeminiDiagnostic: () => void;
  onInspectAgent: (agentId: string) => void;
  onOpenOrbitWithOrder: (order: string) => void;
}

export function ServiceReflectionDrawer({
  reflection,
  diagnostic,
  isDiagnosing,
  diagnoseError,
  canRemediateScope = false,
  isRemediatingScope = false,
  onRemediateScope,
  onClose,
  onRunGeminiDiagnostic,
  onInspectAgent,
  onOpenOrbitWithOrder,
}: ServiceReflectionDrawerProps) {
  if (!reflection) return null;

  const serviceVisual = resolveServiceImageForScope(
    reflection.scope,
    reflection.targetId,
    reflection.targetName
  );

  const severityLabel =
    reflection.severity === 'critical'
      ? 'Critical'
      : reflection.severity === 'attention'
        ? 'Attention Required'
        : 'Nominal';

  const severityToneClass =
    reflection.severity === 'critical'
      ? 'text-rose-600 dark:text-rose-400'
      : reflection.severity === 'attention'
        ? 'text-amber-600 dark:text-amber-300'
        : 'text-emerald-600 dark:text-[#4edea3]';

  const scopeLabel =
    reflection.scope === 'rubrique'
      ? 'Category'
      : reflection.scope === 'cluster'
        ? 'Cluster'
        : 'Service';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        aria-label="Service reflection and diagnostic"
        data-testid="service-reflection-drawer"
        className="w-full max-w-xl h-full bg-white dark:bg-[#1a1c1f] border-l border-slate-200 dark:border-white/[0.08] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-16 h-11 rounded-xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-100 dark:bg-[#141619] shrink-0">
              <img
                src={serviceVisual.src}
                alt={serviceVisual.alt}
                referrerPolicy="no-referrer"
                data-testid="reflection-service-image"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-[#8E929C]">
                <span>Operational Reflection</span>
                <span aria-hidden="true">·</span>
                <span>{scopeLabel}</span>
              </div>
              <h2 className="text-base font-bold text-[#111317] dark:text-white mt-0.5 truncate">
                {reflection.targetName}
              </h2>
              <p className="text-xs text-[#8E929C] font-mono truncate mt-0.5">
                {reflection.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reflection panel"
            className="w-8 h-8 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] flex items-center justify-center text-slate-600 dark:text-[#c4c7c9] shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Criticality Summary Bar */}
          <div className="pb-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[11px] text-[#8E929C]">Criticality Index</div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span
                  className="text-3xl font-bold font-mono tabular-nums text-[#111317] dark:text-white"
                  data-testid="reflection-criticality-score"
                >
                  {reflection.criticalityScore}
                  <span className="text-sm font-normal text-[#8E929C]">/100</span>
                </span>
                <span className={`text-xs font-semibold ${severityToneClass}`}>
                  {severityLabel}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs tabular-nums">
              <div>
                <div className="text-[11px] text-[#8E929C]">Linked Agents</div>
                <div className="font-mono font-semibold text-[#111317] dark:text-white">
                  {reflection.impactedAgents.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E929C]">Workflows</div>
                <div className="font-mono font-semibold text-[#111317] dark:text-white">
                  {reflection.impactedWorkflows.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E929C]">24h Failures</div>
                <div className="font-mono font-semibold text-[#111317] dark:text-white">
                  {reflection.recentErrorRuns}
                </div>
              </div>
              {canRemediateScope && onRemediateScope && (
                <button
                  type="button"
                  onClick={onRemediateScope}
                  disabled={isRemediatingScope}
                  data-testid="drawer-remediate-scope-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D96B43] hover:opacity-90 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 transition"
                >
                  {isRemediatingScope ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Activating...</span>
                    </>
                  ) : (
                    <span>Bring Online</span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Functional Role */}
          <section
            data-testid="drawer-functional-role"
            className="p-3.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#141619] border border-slate-100 dark:border-white/[0.08] space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E929C]">
              <span className="font-semibold text-[#111317] dark:text-white">
                Functional Role
              </span>
              {(reflection.targetPillar || reflection.targetCluster) && (
                <span className="font-mono">
                  {[reflection.targetPillar, reflection.targetCluster]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-700 dark:text-[#d0d3d8] leading-relaxed">
              {reflection.targetRole}
            </p>
          </section>

          {/* Deterministic Signals */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold text-[#111317] dark:text-white flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
              <span>Detected Signals (Local Analysis)</span>
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#d0d3d8]">
              {reflection.detectedSignals.map((signal, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#D96B43] shrink-0" />
                  <span>{signal}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Rule-based Recommendations */}
          <section className="space-y-2 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
            <h3 className="text-xs font-bold text-[#111317] dark:text-white">
              Immediate Recommendations
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#d0d3d8]">
              {reflection.ruleRecommendations.map((rec, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-[#4edea3] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Downstream Impact: Agents & Workflows */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
            <h3 className="text-xs font-bold text-[#111317] dark:text-white">
              Downstream Impact Chain
            </h3>

            {reflection.impactedAgents.length > 0 ? (
              <div className="space-y-2">
                <div className="text-[11px] text-[#8E929C]">
                  Orchestrator Agents ({reflection.impactedAgents.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-100 dark:border-white/[0.08] rounded-xl">
                  {reflection.impactedAgents.slice(0, 12).map((agent) => (
                    <div
                      key={agent.id}
                      className="px-3 py-2.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <Bot
                            className="w-3.5 h-3.5 text-[#D96B43] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-[#111317] dark:text-white">
                            {agent.name}
                          </span>
                          <span className="text-[11px] font-mono text-[#8E929C]">
                            · {agent.groupTitle} ({agent.platform}) · {agent.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-[#c4c7c9] leading-relaxed pl-5">
                          {agent.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectAgent(agent.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-[11px] font-medium text-slate-800 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                      >
                        Inspect Agent
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#8E929C]">
                No individual agents directly attached to this scope.
              </p>
            )}

            {reflection.impactedWorkflows.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] text-[#8E929C]">
                  Dependent Workflows ({reflection.impactedWorkflows.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-100 dark:border-white/[0.08] rounded-xl">
                  {reflection.impactedWorkflows.slice(0, 5).map((wf) => (
                    <div
                      key={wf.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-[#e2e2e6] truncate">
                        <Workflow className="w-3.5 h-3.5 text-[#8E929C] shrink-0" />
                        <span className="truncate">{wf.name}</span>
                      </span>
                      <span className="text-[11px] font-mono text-[#8E929C] tabular-nums shrink-0">
                        {wf.status} · {wf.runsCount} runs
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Gemini AI Diagnostic Section */}
          <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[#111317] dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#D96B43]" aria-hidden="true" />
                  <span>Gemini Deep Analysis</span>
                </h3>
                <p className="text-[11px] text-[#8E929C]">
                  Root cause diagnostic and executable action plan
                </p>
              </div>

              <button
                type="button"
                onClick={onRunGeminiDiagnostic}
                disabled={isDiagnosing}
                data-testid="run-gemini-service-diagnostic"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 transition"
              >
                {isDiagnosing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyzing with Gemini...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {diagnostic
                        ? 'Re-run Diagnostic'
                        : 'Run Gemini Diagnostic'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {diagnoseError && (
              <div
                role="alert"
                className="p-3 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{diagnoseError}</span>
                </div>
                <button
                  type="button"
                  onClick={onRunGeminiDiagnostic}
                  disabled={isDiagnosing}
                  className="text-[11px] font-semibold underline hover:no-underline"
                >
                  Retry Gemini Analysis
                </button>
              </div>
            )}

            {diagnostic && (
              <div
                data-testid="gemini-service-diagnostic-result"
                className="p-4 rounded-2xl bg-[#F8F9FA] dark:bg-[#141619] border border-slate-200/80 dark:border-white/[0.08] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E929C] tabular-nums">
                  <span className="font-mono">
                    {diagnostic.model} · Severity:{' '}
                    <strong className="text-[#111317] dark:text-white">
                      {diagnostic.severityLevel}
                    </strong>
                  </span>
                  <span className="font-mono">
                    {new Date(diagnostic.analyzedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#8E929C]">
                    Root Cause Hypothesis
                  </div>
                  <p className="text-xs text-[#111317] dark:text-[#e2e2e6] leading-relaxed">
                    {diagnostic.rootCauseHypothesis}
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#8E929C]">
                    Operational Impact
                  </div>
                  <p className="text-xs text-slate-700 dark:text-[#c4c7c9] leading-relaxed">
                    {diagnostic.operationalImpact}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#8E929C]">
                    Prioritized Remediation Plan
                  </div>
                  <ol className="space-y-1.5 text-xs text-[#111317] dark:text-[#e2e2e6]">
                    {diagnostic.remediationSteps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#D96B43] shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <code className="text-[11px] font-mono text-slate-700 dark:text-[#c4c7c9]">
                    {diagnostic.suggestedOrbitCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenOrbitWithOrder(diagnostic.suggestedOrbitCommand)
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#D96B43] hover:opacity-90 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 transition"
                  >
                    Open in Agent Orbit
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
