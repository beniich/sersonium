import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  FileType,
  Loader2,
  Maximize2,
  Minimize2,
  Paperclip,
  Plus,
  Sparkles,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  Agent,
  Group,
  RunRecord,
  StudioArtifactDocument,
  StudioAttachment,
  StudioConversationMessage,
} from '../types/agent';
import {
  buildDefaultArtifactsFromRun,
  exportStudioArtifactDocx,
  exportStudioArtifactPdf,
} from '../utils/documentExport';
import {
  MAX_STUDIO_FILES,
  formatFileSize,
  parseStudioFile,
} from '../utils/studioFileParser';
import { AgentIcon } from './AgentIcon';

interface AgentWorkspaceStudioProps {
  groups: Group[];
  selectedAgentId: string | null;
  onSelectAgentId: (agentId: string) => void;
  activeRun: RunRecord | null;
  runHistory: RunRecord[];
  onSelectRun: (run: RunRecord) => void;
  onExecuteStudioRun: (params: {
    agent: Agent;
    prompt: string;
    attachments: StudioAttachment[];
  }) => Promise<RunRecord | null>;
  onSendStudioFollowUp: (params: {
    agent: Agent;
    run: RunRecord | null;
    message: string;
    attachments: StudioAttachment[];
  }) => Promise<RunRecord | null>;
  isBusy: boolean;
  errorMessage?: string | null;
  variant?: 'embedded' | 'modal';
  onClose?: () => void;
}

const ZOOM_LEVELS = [50, 66, 75, 100, 125, 150] as const;

function AttachmentFormatBadge({ format }: { format: StudioAttachment['format'] }) {
  const label = format.toUpperCase();
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 tracking-wide">
      {label}
    </span>
  );
}

function AttachmentIcon({ format }: { format: StudioAttachment['format'] }) {
  if (format === 'csv') return <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
  if (format === 'pdf') return <FileType className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />;
  return <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />;
}

export function AgentWorkspaceStudio({
  groups,
  selectedAgentId,
  onSelectAgentId,
  activeRun,
  runHistory,
  onSelectRun,
  onExecuteStudioRun,
  onSendStudioFollowUp,
  isBusy,
  errorMessage,
  variant = 'embedded',
  onClose,
}: AgentWorkspaceStudioProps) {
  const [stagedAttachments, setStagedAttachments] = useState<StudioAttachment[]>([]);
  const [composerText, setComposerText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [isRightFullscreen, setIsRightFullscreen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'left' | 'right'>('left');
  const [expandedReasoningIds, setExpandedReasoningIds] = useState<Record<string, boolean>>({});
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [leftPaneWidthPct, setLeftPaneWidthPct] = useState<number>(42);
  const isResizingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const agentContext = useMemo(() => {
    if (selectedAgentId) {
      for (const group of groups) {
        const found = group.agents.find((a) => a.id === selectedAgentId);
        if (found) return { agent: found, group };
      }
    }
    if (activeRun) {
      for (const group of groups) {
        const found = group.agents.find((a) => a.id === activeRun.agentId);
        if (found) return { agent: found, group };
      }
    }
    const firstGroup = groups[0];
    const firstAgent = firstGroup?.agents[0];
    return firstGroup && firstAgent ? { agent: firstAgent, group: firstGroup } : null;
  }, [groups, selectedAgentId, activeRun]);

  const currentRunForAgent = useMemo(() => {
    if (activeRun && (!agentContext || activeRun.agentId === agentContext.agent.id)) {
      return activeRun;
    }
    if (!agentContext) return null;
    return runHistory.find((r) => r.agentId === agentContext.agent.id) ?? null;
  }, [activeRun, agentContext, runHistory]);

  const artifacts: StudioArtifactDocument[] = useMemo(() => {
    if (!currentRunForAgent) return [];
    return buildDefaultArtifactsFromRun(currentRunForAgent);
  }, [currentRunForAgent]);

  useEffect(() => {
    if (artifacts.length === 0) {
      setActiveArtifactId(null);
      return;
    }
    if (!activeArtifactId || !artifacts.some((a) => a.id === activeArtifactId)) {
      setActiveArtifactId(artifacts[0].id);
    }
  }, [artifacts, activeArtifactId]);

  const activeArtifact = useMemo(
    () => artifacts.find((a) => a.id === activeArtifactId) ?? artifacts[0] ?? null,
    [artifacts, activeArtifactId]
  );

  const conversation: StudioConversationMessage[] = useMemo(() => {
    if (!currentRunForAgent) return [];
    if (currentRunForAgent.conversation && currentRunForAgent.conversation.length > 0) {
      return currentRunForAgent.conversation;
    }
    const items: StudioConversationMessage[] = [];
    if (currentRunForAgent.prompt || (currentRunForAgent.attachments?.length ?? 0) > 0) {
      items.push({
        id: `legacy-u-${currentRunForAgent.id}`,
        role: 'user',
        content:
          currentRunForAgent.prompt ||
          `Run ${currentRunForAgent.agentName} (${currentRunForAgent.groupTitle})`,
        timestamp: currentRunForAgent.timestamp,
        attachments: currentRunForAgent.attachments,
      });
    }
    items.push({
      id: `legacy-a-${currentRunForAgent.id}`,
      role: 'agent',
      content: currentRunForAgent.summary,
      timestamp: currentRunForAgent.timestamp,
      reasoningSteps: currentRunForAgent.reasoningSteps,
      executedCommandsCount: currentRunForAgent.executedCommandsCount ?? 3,
      generatedFilesCount: artifacts.length,
      artifactIds: artifacts.map((a) => a.id),
    });
    return items;
  }, [currentRunForAgent, artifacts]);

  const displayedSourceFiles = useMemo(() => {
    const persisted = currentRunForAgent?.attachments ?? [];
    const merged = new Map<string, StudioAttachment>();
    for (const att of persisted) merged.set(att.id, att);
    for (const att of stagedAttachments) merged.set(att.id, att);
    return Array.from(merged.values());
  }, [currentRunForAgent, stagedAttachments]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [conversation.length, isBusy]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPaneWidthPct(Math.max(30, Math.min(60, Math.round(rawPct))));
    };
    const handleMouseUp = () => {
      isResizingRef.current = false;
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setParseError(null);
    const incoming = Array.from(fileList);
    if (stagedAttachments.length + incoming.length > MAX_STUDIO_FILES) {
      setParseError(`Maximum ${MAX_STUDIO_FILES} attachments per submission.`);
      return;
    }

    const parsed: StudioAttachment[] = [];
    for (const file of incoming) {
      try {
        const att = await parseStudioFile(file);
        parsed.push(att);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Error reading file.');
      }
    }

    if (parsed.length > 0) {
      setStagedAttachments((prev) => [...prev, ...parsed].slice(0, MAX_STUDIO_FILES));
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isBusy || !agentContext) return;
    const text = composerText.trim();
    if (!text && stagedAttachments.length === 0) return;

    const filesToSend = [...stagedAttachments];
    setComposerText('');
    setStagedAttachments([]);
    setParseError(null);

    let updatedRun: RunRecord | null = null;
    if (currentRunForAgent && currentRunForAgent.status === 'success') {
      updatedRun = await onSendStudioFollowUp({
        agent: agentContext.agent,
        run: currentRunForAgent,
        message: text,
        attachments: filesToSend,
      });
    } else {
      updatedRun = await onExecuteStudioRun({
        agent: agentContext.agent,
        prompt: text,
        attachments: filesToSend,
      });
    }

    if (!updatedRun) {
      // Restore draft and staged attachments if the call failed so user loses nothing
      setComposerText(text);
      setStagedAttachments(filesToSend);
    }
  };

  const handleExportDocx = async () => {
    if (!activeArtifact) return;
    try {
      await exportStudioArtifactDocx(activeArtifact, agentContext?.agent.name);
      setExportStatus(`DOCX exported: ${activeArtifact.tabTitle}.docx`);
      setTimeout(() => setExportStatus(null), 3000);
    } catch {
      setParseError('Unable to generate DOCX export.');
    }
  };

  const handleExportPdf = () => {
    if (!activeArtifact) return;
    try {
      exportStudioArtifactPdf(activeArtifact, agentContext?.agent.name);
      setExportStatus(`PDF exported: ${activeArtifact.tabTitle}.pdf`);
      setTimeout(() => setExportStatus(null), 3000);
    } catch {
      setParseError('Unable to generate PDF export.');
    }
  };

  const stepZoom = (delta: number) => {
    const idx = ZOOM_LEVELS.indexOf(zoomPct as (typeof ZOOM_LEVELS)[number]);
    if (idx === -1) {
      setZoomPct(100);
      return;
    }
    const nextIdx = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, idx + delta));
    setZoomPct(ZOOM_LEVELS[nextIdx]);
  };

  const toggleReasoning = (msgId: string) => {
    setExpandedReasoningIds((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const starterPrompts = useMemo(() => {
    if (!agentContext) return [];
    return [
      `Analyze attached files and generate a structured summary + action plan`,
      `Extract critical clauses, amounts, and risks for ${agentContext.agent.name}`,
      `Produce a multi-tab executive report ready to export as DOCX and PDF`,
    ];
  }, [agentContext]);

  const shellClasses =
    variant === 'modal'
      ? 'fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4'
      : 'w-full h-full flex flex-col min-h-[540px]';

  const cardClasses =
    variant === 'modal'
      ? 'w-full max-w-[1440px] h-[92vh] bg-[#F8F9FA] dark:bg-[#111315] border border-slate-200 dark:border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden flex flex-col'
      : 'w-full flex-1 min-h-[560px] h-[calc(100vh-11.5rem)] bg-[#F8F9FA] dark:bg-[#111315] border border-slate-200 dark:border-white/[0.08] rounded-2xl overflow-hidden flex flex-col';

  const scaleFactor = zoomPct / 100;
  const paperWidthPx = Math.round(740 * scaleFactor);
  const baseFontPx = Math.max(10, Math.round(13.5 * scaleFactor));

  return (
    <div className={shellClasses} data-testid="agent-workspace-studio">
      <div className={cardClasses}>
        {/* Studio Top Context Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white dark:bg-[#1E2023] border-b border-slate-200 dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {agentContext ? (
              <div className="flex items-center gap-2 min-w-0">
                <AgentIcon
                  icon={agentContext.agent.icon}
                  highlighted={Boolean(agentContext.agent.highlighted)}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Choose active agent from the 36 agents"
                      value={agentContext.agent.id}
                      onChange={(e) => onSelectAgentId(e.target.value)}
                      className="max-w-[240px] sm:max-w-[300px] bg-transparent text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none cursor-pointer truncate"
                    >
                      {groups.map((grp) => (
                        <optgroup key={grp.id} label={grp.title}>
                          {grp.agents.map((ag) => (
                            <option key={ag.id} value={ag.id}>
                              {ag.name} ({grp.title})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 shrink-0">
                      <Sparkles className="w-3 h-3 text-[#0066FF]" />
                      {currentRunForAgent?.model || 'gemini-4-hydrogen'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Bot className="w-4 h-4 text-[#0066FF]" />
                36-Agent Document Studio
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {runHistory.length > 1 && (
              <select
                aria-label="Load a recent run"
                value={currentRunForAgent?.id ?? ''}
                onChange={(e) => {
                  const found = runHistory.find((r) => r.id === e.target.value);
                  if (found) {
                    onSelectAgentId(found.agentId);
                    onSelectRun(found);
                  }
                }}
                className="hidden lg:block max-w-[210px] bg-slate-50 dark:bg-[#25282C] border border-slate-200 dark:border-white/[0.1] rounded-lg px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 truncate"
              >
                <option value="" disabled>
                  History ({runHistory.length})
                </option>
                {runHistory.slice(0, 20).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.agentName} · {new Date(r.timestamp).toLocaleTimeString()}
                  </option>
                ))}
              </select>
            )}

            {/* Mobile pane toggle */}
            <div className="flex lg:hidden items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#25282C] border border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMobilePane('left')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  mobilePane === 'left'
                    ? 'bg-white dark:bg-[#1E2023] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Conversation
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('right')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  mobilePane === 'right'
                    ? 'bg-white dark:bg-[#1E2023] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Documents ({artifacts.length})
              </button>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Studio"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:bg-slate-100 dark:hover:bg-white/[0.08] flex items-center justify-center text-slate-500 dark:text-slate-300 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Split-Pane Main Workspace */}
        <div ref={containerRef} className="flex-1 min-h-0 flex overflow-hidden relative">
          {/* LEFT PANE: Attachments, Conversation, Reasoning Trace & Composer */}
          {!isRightFullscreen && (
            <section
              aria-label="Agent workspace thread and reasoning"
              style={
                typeof window !== 'undefined' && window.innerWidth >= 1024
                  ? { width: `${leftPaneWidthPct}%` }
                  : undefined
              }
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOver(false);
                void handleFilesSelected(e.dataTransfer.files);
              }}
              className={`${
                mobilePane === 'left' ? 'flex' : 'hidden lg:flex'
              } w-full lg:shrink-0 flex-col bg-white dark:bg-[#181A1D] border-r border-slate-200 dark:border-white/[0.08] min-w-0 relative transition-colors ${
                isDraggingOver ? 'ring-2 ring-inset ring-[#0066FF] bg-blue-50/30 dark:bg-blue-950/20' : ''
              }`}
            >
              {/* Scrollable Feed */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                {/* Imported Document Cards Grid (matching screenshot top-left) */}
                {displayedSourceFiles.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {displayedSourceFiles.map((file) => {
                      const isStaged = stagedAttachments.some((s) => s.id === file.id);
                      return (
                        <div
                          key={file.id}
                          className="relative group p-2.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#1E2023] flex flex-col justify-between gap-2 min-h-[78px]"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span
                              title={file.name}
                              className="text-[11px] font-medium text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug break-all"
                            >
                              {file.name}
                            </span>
                            {isStaged && (
                              <button
                                type="button"
                                onClick={() =>
                                  setStagedAttachments((prev) => prev.filter((p) => p.id !== file.id))
                                }
                                aria-label={`Remove ${file.name}`}
                                className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <AttachmentFormatBadge format={file.format} />
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              {formatFileSize(file.sizeBytes)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Empty / Initial Starter State */}
                {conversation.length === 0 && (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-slate-50/70 dark:bg-[#1E2023]/60 p-5 space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-[#0066FF]/10 text-[#0066FF] dark:text-blue-400 flex items-center justify-center shrink-0">
                        <Upload className="w-4 h-4" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Document Studio · {agentContext?.agent.name ?? 'Agent Orbit'}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {agentContext?.agent.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Drop your <strong>PDF, DOCX, TXT, CSV</strong> files or enter an instruction to generate multi-tab deliverables.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#25282C] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#0066FF] transition-colors"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#0066FF]" />
                        <span>Import Files</span>
                      </button>
                      {starterPrompts.map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => setComposerText(sample)}
                          className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1E2023] text-[11px] text-slate-600 dark:text-slate-300 hover:border-[#0066FF]/60 hover:text-slate-900 dark:hover:text-white transition-colors"
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Conversation & Reasoning Timeline */}
                {conversation.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex flex-col items-end gap-1.5">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-1.5 max-w-[92%]">
                            {msg.attachments.map((att) => (
                              <span
                                key={att.id}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#1E2023] text-[11px] text-slate-700 dark:text-slate-200"
                              >
                                <AttachmentIcon format={att.format} />
                                <span className="truncate max-w-[140px]">{att.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="max-w-[92%] rounded-2xl bg-[#F1F3F5] dark:bg-[#25282C] text-slate-900 dark:text-slate-100 px-4 py-3 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const isExpanded = Boolean(expandedReasoningIds[msg.id]);
                  const stepCount = msg.reasoningSteps?.length ?? 0;
                  const cmdCount = msg.executedCommandsCount ?? Math.max(2, stepCount);
                  const fileGenCount = msg.generatedFilesCount ?? artifacts.length;

                  return (
                    <div key={msg.id} className="space-y-2.5">
                      {/* Collapsible Reasoning & Execution Trace */}
                      {(stepCount > 0 || cmdCount > 0) && (
                        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#1E2023] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleReasoning(msg.id)}
                            aria-expanded={isExpanded}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-white/[0.04] transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                                {msg.reasoningSteps?.[0]?.title ||
                                  'Source analysis and deliverable structuring'}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 tabular-nums">
                                <span>
                                  Executed {cmdCount} step{cmdCount > 1 ? 's' : ''}, {fileGenCount} deliverable{fileGenCount > 1 ? 's' : ''} generated
                                </span>
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                )}
                              </div>
                            </div>
                          </button>

                          {isExpanded && msg.reasoningSteps && msg.reasoningSteps.length > 0 && (
                            <div className="px-3 pb-3 pt-1.5 border-t border-slate-200/70 dark:border-white/[0.06] space-y-2">
                              {msg.reasoningSteps.map((step) => (
                                <div key={step.id} className="flex items-start gap-2 text-xs">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-800 dark:text-slate-100">
                                      {step.title}
                                    </div>
                                    <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                                      {step.detail}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Agent Conversational Answer */}
                      <div className="text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap px-0.5">
                        {msg.content}
                      </div>

                      {/* Quick jump buttons to produced tabs */}
                      {artifacts.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {artifacts.map((art) => (
                            <button
                              key={art.id}
                              type="button"
                              onClick={() => {
                                setActiveArtifactId(art.id);
                                setMobilePane('right');
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                                activeArtifact?.id === art.id
                                  ? 'border-[#0066FF]/50 bg-blue-50/70 dark:bg-blue-500/15 text-[#0056B3] dark:text-blue-300'
                                  : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2023] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                              }`}
                            >
                              <FileText className="w-3 h-3" />
                              <span className="truncate max-w-[160px]">{art.tabTitle}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {isBusy && (
                  <div className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#1E2023] text-xs text-slate-600 dark:text-slate-300">
                    <Loader2 className="w-4 h-4 animate-spin text-[#0066FF] shrink-0" />
                    <span>
                      {agentContext?.agent.name ?? 'Agent'} is analyzing attachments and generating multi-tab deliverables...
                    </span>
                  </div>
                )}

                {(parseError || errorMessage) && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-200"
                  >
                    {parseError || errorMessage}
                  </div>
                )}

                <div ref={feedEndRef} />
              </div>

              {/* Bottom Composer */}
              <form
                onSubmit={(e) => void handleSubmit(e)}
                className="p-3 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#181A1D] shrink-0 space-y-2"
              >
                {stagedAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {stagedAttachments.map((file) => (
                      <span
                        key={file.id}
                        className="inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#25282C] text-[11px] text-slate-700 dark:text-slate-200"
                      >
                        <AttachmentIcon format={file.format} />
                        <span className="truncate max-w-[140px]">{file.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedAttachments((prev) => prev.filter((p) => p.id !== file.id))
                          }
                          aria-label={`Remove ${file.name}`}
                          className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-[#F8F9FA] dark:bg-[#1E2023] px-2.5 py-2 focus-within:border-[#0066FF] transition-colors">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/csv"
                    onChange={(e) => {
                      void handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                    aria-label="Import PDF, DOCX, TXT, or CSV documents"
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isBusy}
                    title="Import PDF, DOCX, TXT, CSV"
                    aria-label="Import documents"
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#25282C] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  <textarea
                    rows={1}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmit();
                      }
                    }}
                    disabled={isBusy}
                    placeholder={
                      currentRunForAgent
                        ? `Follow up with ${agentContext?.agent.name ?? 'the agent'}...`
                        : `Write an instruction or import files for ${agentContext?.agent.name ?? 'the agent'}...`
                    }
                    className="flex-1 min-w-0 max-h-28 resize-none bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none py-1.5"
                  />

                  <button
                    type="submit"
                    disabled={isBusy || (!composerText.trim() && stagedAttachments.length === 0)}
                    aria-label="Send to agent"
                    className="w-8 h-8 rounded-lg bg-[#0066FF] hover:bg-[#0052CC] disabled:bg-slate-200 dark:disabled:bg-[#2C3036] disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors"
                  >
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowUp className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                  <span>PDF, DOCX, TXT, CSV supported · max {MAX_STUDIO_FILES} files</span>
                  <span className="font-mono tabular-nums">{currentRunForAgent?.model || 'gemini-4-hydrogen'}</span>
                </div>
              </form>
            </section>
          )}

          {/* Desktop Resizable Divider */}
          {!isRightFullscreen && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize panes"
              onMouseDown={() => {
                isResizingRef.current = true;
              }}
              className="hidden lg:block w-1 cursor-col-resize bg-transparent hover:bg-[#0066FF]/40 transition-colors shrink-0"
            />
          )}

          {/* RIGHT PANE: Multi-Tab Deliverable Viewer with Zoom & DOCX/PDF Export */}
          <section
            aria-label="Multi-tab deliverable viewer"
            className={`${
              mobilePane === 'right' ? 'flex' : 'hidden lg:flex'
            } flex-1 min-w-0 flex-col bg-[#F8F9FA] dark:bg-[#111315]`}
          >
            {/* Multi-Tab Strip Header */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-[#1E2023] border-b border-slate-200 dark:border-white/[0.08] shrink-0">
              <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {artifacts.length > 0 ? (
                  artifacts.map((art) => {
                    const isActive = activeArtifact?.id === art.id;
                    return (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => setActiveArtifactId(art.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                          isActive
                            ? 'bg-slate-100 dark:bg-[#25282C] border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white'
                            : 'border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04] hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <FileText className={`w-3.5 h-3.5 ${isActive ? 'text-[#0066FF]' : ''}`} />
                        <span>{art.tabTitle}</span>
                      </button>
                    );
                  })
                ) : (
                  <span className="text-xs font-medium text-slate-400 px-2">
                    No deliverables generated for this agent yet
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsRightFullscreen((v) => !v)}
                  title={isRightFullscreen ? 'Exit fullscreen' : 'Document fullscreen'}
                  aria-label={isRightFullscreen ? 'Exit fullscreen' : 'Document fullscreen'}
                  className="w-7 h-7 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:bg-slate-100 dark:hover:bg-white/[0.08] flex items-center justify-center text-slate-500 dark:text-slate-300 transition-colors"
                >
                  {isRightFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Document Toolbar: Title, Zoom Selector, Export DOCX & PDF */}
            {activeArtifact && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-white dark:bg-[#1E2023] border-b border-slate-200 dark:border-white/[0.08] shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {activeArtifact.tabTitle}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {activeArtifact.docType}
                  </span>
                  {exportStatus && (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                      {exportStatus}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Zoom Controls */}
                  <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#25282C] px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => stepZoom(-1)}
                      disabled={zoomPct <= ZOOM_LEVELS[0]}
                      aria-label="Zoom out"
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white disabled:opacity-40"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <select
                      aria-label="Document zoom level"
                      value={zoomPct}
                      onChange={(e) => setZoomPct(Number(e.target.value))}
                      className="bg-transparent text-xs font-mono font-medium text-slate-700 dark:text-slate-200 px-1 focus:outline-none tabular-nums cursor-pointer"
                    >
                      {ZOOM_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}%
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => stepZoom(1)}
                      disabled={zoomPct >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
                      aria-label="Zoom in"
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white disabled:opacity-40"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Export DOCX */}
                  <button
                    type="button"
                    onClick={() => void handleExportDocx()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#25282C] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-[#0066FF]" />
                    <span>DOCX</span>
                  </button>

                  {/* Export PDF */}
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0066FF] hover:bg-[#0052CC] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>
            )}

            {/* Paper Canvas Area */}
            <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 flex justify-center items-start">
              {activeArtifact ? (
                <article
                  data-testid="studio-document-canvas"
                  style={{
                    width: `${paperWidthPx}px`,
                    maxWidth: '100%',
                    fontSize: `${baseFontPx}px`,
                  }}
                  className="bg-white dark:bg-[#191B1F] border border-slate-200 dark:border-white/[0.08] rounded-lg shadow-sm px-6 sm:px-10 py-8 space-y-6 transition-[width] duration-150"
                >
                  {/* Official / Structured Document Header */}
                  <header className="text-center space-y-1.5 pb-2">
                    {activeArtifact.headerMeta?.organization && (
                      <div className="text-[0.82em] font-semibold uppercase tracking-wide text-[#0056B3] dark:text-blue-400">
                        {activeArtifact.headerMeta.organization}
                      </div>
                    )}
                    {activeArtifact.headerMeta?.department && (
                      <div className="text-[0.8em] font-medium text-[#0066CC] dark:text-blue-300">
                        {activeArtifact.headerMeta.department}
                      </div>
                    )}
                    <h1 className="text-[1.45em] font-bold tracking-tight text-red-700 dark:text-rose-400 pt-1">
                      {activeArtifact.docTitle}
                    </h1>
                    {activeArtifact.headerMeta?.subtitle && (
                      <p className="text-[0.88em] text-slate-600 dark:text-slate-300">
                        {activeArtifact.headerMeta.subtitle}
                      </p>
                    )}
                    {activeArtifact.headerMeta?.reference && (
                      <p className="text-[0.78em] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                        Ref. {activeArtifact.headerMeta.reference}
                      </p>
                    )}
                  </header>

                  {/* Document Sections */}
                  <div className="space-y-6">
                    {activeArtifact.sections.map((section) => (
                      <section key={section.id} className="space-y-3">
                        <h2 className="text-[1.02em] font-bold text-[#0056B3] dark:text-blue-400 border-b-2 border-[#0066CC] dark:border-blue-500/70 pb-1">
                          {section.heading}
                        </h2>

                        {section.keyValues && section.keyValues.length > 0 && (
                          <div className="space-y-2.5 text-center py-1">
                            {section.keyValues.map((kv, idx) => (
                              <div key={idx} className="space-y-0.5">
                                <div className="text-[0.85em] text-slate-500 dark:text-slate-400">
                                  {kv.label}
                                </div>
                                <div className="text-[0.95em] font-semibold text-slate-900 dark:text-white leading-snug">
                                  {kv.value}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {section.content && (
                          <p className="text-[0.94em] leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                            {section.content}
                          </p>
                        )}

                        {section.items && section.items.length > 0 && (
                          <ul className="space-y-1.5 list-disc pl-5 text-[0.94em] text-slate-700 dark:text-slate-200">
                            {section.items.map((item, idx) => (
                              <li key={idx} className="leading-relaxed">
                                {item}
                              </li>
                            ))}
                          </ul>
                        )}

                        {section.table &&
                          section.table.headers.length > 0 &&
                          section.table.rows.length > 0 && (
                            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.1]">
                              <table className="w-full text-left border-collapse text-[0.86em] tabular-nums">
                                <thead>
                                  <tr className="bg-[#0056B3] text-white">
                                    {section.table.headers.map((header, hIdx) => (
                                      <th
                                        key={hIdx}
                                        className="px-3 py-2 font-semibold border-r border-blue-400/30 last:border-r-0"
                                      >
                                        {header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.08]">
                                  {section.table.rows.map((row, rIdx) => (
                                    <tr
                                      key={rIdx}
                                      className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-[#191B1F] dark:even:bg-[#1E2023]"
                                    >
                                      {row.map((cell, cIdx) => (
                                        <td
                                          key={cIdx}
                                          className="px-3 py-2 text-slate-800 dark:text-slate-200 border-r border-slate-100 dark:border-white/[0.06] last:border-r-0"
                                        >
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                      </section>
                    ))}
                  </div>
                </article>
              ) : (
                <div className="m-auto max-w-sm text-center space-y-2.5 py-12">
                  <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#1E2023] border border-slate-200 dark:border-white/[0.08] flex items-center justify-center mx-auto text-slate-400">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-white">
                    Multi-tab viewer ready
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Import a file (PDF, DOCX, TXT, CSV) or run an instruction in the left pane to generate and export structured documents.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
