import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Organization } from '../../data/organizations';
import { studioApi } from '../../services/orbitApiClient';
import type {
  Group,
  RunRecord,
  StudioArtifact,
  StudioAttachment,
  StudioSession,
} from '../../types/agent';
import { exportArtifactsToDocx, exportArtifactsToPdf } from '../../utils/studioExport';
import {
  STUDIO_MAX_FILES,
  extractFilesFromDataTransfer,
  extractStudioBatch,
  formatBytes,
} from '../../utils/studioFileExtractor';

interface AgentStudioViewProps {
  groups: Group[];
  initialAgentId?: string | null;
  initialSessionId?: string | null;
  initialRun?: RunRecord | null;
  onBackToOrbit: () => void;
  onSessionSynced?: (payload: {
    groups: Group[];
    runHistory: RunRecord[];
    organization: Organization | null;
  }) => void;
}

const ZOOM_LEVELS = [50, 66, 75, 100, 125, 150] as const;

function buildFallbackArtifactsFromRun(run: RunRecord): StudioArtifact[] {
  return [
    {
      id: `art-run-${run.id}`,
      tabTitle: 'Synthèse Run',
      documentTitle: `${run.agentName} — Compte-rendu d'exécution`,
      organizationHeader: `SENSORIUM ORBIT · ${run.groupTitle}`,
      subtitle: `Exécuté le ${new Date(run.timestamp).toLocaleString('fr-FR')} · ${run.durationMs} ms`,
      badge: run.status === 'success' ? 'Vérifié' : 'Erreur',
      sections: [
        {
          type: 'key_value',
          heading: '1. Paramètres d’exécution',
          pairs: [
            { label: 'Agent', value: `${run.agentName} (${run.agentId})` },
            { label: 'Pôle', value: run.groupTitle },
            { label: 'Modèle', value: run.model || 'gemini-4-hydrogen' },
            { label: 'Durée', value: `${run.durationMs} ms` },
          ],
        },
        {
          type: 'paragraph',
          heading: '2. Résumé produit',
          body: run.summary,
        },
        ...(run.deliverables && run.deliverables.length > 0
          ? [
              {
                type: 'bullets' as const,
                heading: '3. Livrables générés',
                items: run.deliverables,
              },
            ]
          : []),
        ...(run.nextActions && run.nextActions.length > 0
          ? [
              {
                type: 'bullets' as const,
                heading: '4. Prochaines étapes recommandées',
                items: run.nextActions,
              },
            ]
          : []),
      ],
    },
  ];
}

export function AgentStudioView({
  groups,
  initialAgentId,
  initialSessionId,
  initialRun,
  onBackToOrbit,
  onSessionSynced,
}: AgentStudioViewProps) {
  const allAgents = useMemo(
    () =>
      groups.flatMap((g) =>
        g.agents.map((a) => ({ agent: a, group: g }))
      ),
    [groups]
  );

  const [selectedAgentId, setSelectedAgentId] = useState<string>(() => {
    if (initialAgentId) return initialAgentId;
    if (initialRun?.agentId) return initialRun.agentId;
    return allAgents[0]?.agent.id ?? '';
  });

  const selectedContext = useMemo(
    () => allAgents.find((item) => item.agent.id === selectedAgentId) ?? allAgents[0],
    [allAgents, selectedAgentId]
  );

  // Split pane & responsive tabs
  const [leftRatio, setLeftRatio] = useState<number>(42);
  const [isFullscreenDoc, setIsFullscreenDoc] = useState(false);
  const [mobileTab, setMobileTab] = useState<'conversation' | 'documents'>('conversation');
  const containerRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);

  // Studio session & artifacts state
  const [session, setSession] = useState<StudioSession | null>(null);
  const [artifacts, setArtifacts] = useState<StudioArtifact[]>(() =>
    initialRun ? buildFallbackArtifactsFromRun(initialRun) : []
  );
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [zoom, setZoom] = useState<number>(100);
  const [expandedReasoningIds, setExpandedReasoningIds] = useState<Set<string>>(
    () => new Set()
  );

  // Composer & attachments state
  const [draftPrompt, setDraftPrompt] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<StudioAttachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Load initial StudioSession if provided
  useEffect(() => {
    if (!initialSessionId) return;
    let cancelled = false;
    studioApi
      .getSession(initialSessionId)
      .then((res) => {
        if (cancelled) return;
        setSession(res.session);
        setSelectedAgentId(res.session.agentId);
        setArtifacts(res.session.artifacts);
        if (res.session.artifacts[0]) {
          setActiveTabId(res.session.artifacts[0].id);
        }
      })
      .catch(() => {
        // Fallback already populated if initialRun exists
      });
    return () => {
      cancelled = true;
    };
  }, [initialSessionId]);

  useEffect(() => {
    if (artifacts.length > 0 && !artifacts.some((a) => a.id === activeTabId)) {
      setActiveTabId(artifacts[0].id);
    }
  }, [artifacts, activeTabId]);

  // Resizable divider handlers
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftRatio(Math.min(62, Math.max(28, Math.round(pct))));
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

  const activeArtifact = useMemo(
    () => artifacts.find((a) => a.id === activeTabId) ?? artifacts[0] ?? null,
    [artifacts, activeTabId]
  );

  const handleFilesAdded = async (files: FileList | File[]) => {
    setErrorMsg(null);
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    const { attachments, skipped } = await extractStudioBatch(
      incoming,
      pendingAttachments.length
    );

    if (attachments.length > 0) {
      setPendingAttachments((prev) => [...prev, ...attachments]);
    }

    if (attachments.length === 0 && skipped.length > 0) {
      setErrorMsg(
        `Aucun fichier compatible trouvé (PDF, DOCX, TXT, CSV). Ignorés : ${skipped.slice(0, 4).join(', ')}${skipped.length > 4 ? '…' : ''}`
      );
    } else if (skipped.length > 0) {
      setErrorMsg(
        `${attachments.length} fichier(s) importé(s). ${skipped.length} élément(s) ignoré(s) (format non supporté ou limite ${STUDIO_MAX_FILES} fichiers).`
      );
    }
  };

  const handleExecute = async () => {
    if (!selectedContext || isExecuting) return;
    const trimmed = draftPrompt.trim();
    if (!trimmed && pendingAttachments.length === 0) {
      setErrorMsg('Saisissez une consigne ou importez au moins un document (PDF, DOCX, TXT, CSV).');
      return;
    }

    setIsExecuting(true);
    setErrorMsg(null);

    try {
      const res = await studioApi.execute({
        agentId: selectedContext.agent.id,
        sessionId: session?.id,
        prompt: trimmed,
        attachments: pendingAttachments,
      });

      setSession(res.session);
      setArtifacts(res.session.artifacts);
      if (res.session.artifacts.length > 0) {
        setActiveTabId(res.session.artifacts[0].id);
      }
      setDraftPrompt('');
      setPendingAttachments([]);

      // Auto-expand latest reasoning block
      const lastAssistant = [...res.session.messages]
        .reverse()
        .find((m) => m.role === 'assistant');
      if (lastAssistant) {
        setExpandedReasoningIds((prev) => new Set([...prev, lastAssistant.id]));
      }

      onSessionSynced?.({
        groups: res.groups,
        runHistory: res.runHistory,
        organization: res.organization,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erreur lors de l’exécution Studio. Vos pièces et votre brouillon ont été conservés.'
      );
    } finally {
      setIsExecuting(false);
    }
  };

  const handleNewSession = () => {
    setSession(null);
    setArtifacts([]);
    setActiveTabId('');
    setPendingAttachments([]);
    setDraftPrompt('');
    setErrorMsg(null);
  };

  const toggleReasoning = (msgId: string) => {
    setExpandedReasoningIds((prev) => {
      const next = new Set(prev);
      if (next.has(msgId)) next.delete(msgId);
      else next.add(msgId);
      return next;
    });
  };

  const handleExportDocx = async () => {
    if (!activeArtifact || isExportingDocx) return;
    setIsExportingDocx(true);
    try {
      await exportArtifactsToDocx(artifacts, activeArtifact.tabTitle);
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleExportPdf = () => {
    if (!activeArtifact) return;
    exportArtifactsToPdf(artifacts, activeArtifact.tabTitle);
  };

  const suggestedPrompts = useMemo(() => {
    const groupTitle = selectedContext?.group.title ?? 'Analyse';
    return [
      `Analyser les pièces importées pour le pôle ${groupTitle} et générer une synthèse exécutive + un tableau chiffré.`,
      `Extraire les exigences clés, risques et livrables attendus sous forme d'onglets structurés.`,
      `Produire un plan d'action opérationnel prêt à exporter en DOCX et PDF.`,
    ];
  }, [selectedContext]);

  return (
    <div className="bg-[#F8F9FA] dark:bg-[#111315] rounded-[20px] border border-[#E5E7EB] dark:border-[#2C3036] overflow-hidden flex flex-col h-[calc(100vh-170px)] min-h-[640px]">
      {/* Studio Top Bar */}
      <div className="bg-white dark:bg-[#1E2023] border-b border-[#E5E7EB] dark:border-[#2C3036] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToOrbit}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-xs font-medium text-[#111827] dark:text-[#F3F4F6] hover:opacity-85 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Orbit</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Bot className="w-4 h-4 text-[#0066FF] dark:text-[#3B82F6] shrink-0" />
            <select
              aria-label="Sélectionner un des 36 agents"
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="max-w-[260px] px-2.5 py-1.5 rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]"
            >
              {groups.map((g) => (
                <optgroup key={g.id} label={g.title}>
                  {g.agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {selectedContext && (
              <span className="hidden md:inline text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                {selectedContext.group.title}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Mobile Tab Switcher */}
          <div className="flex lg:hidden items-center rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMobileTab('conversation')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                mobileTab === 'conversation'
                  ? 'bg-[#0066FF] text-white'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              Conversation
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('documents')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                mobileTab === 'documents'
                  ? 'bg-[#0066FF] text-white'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              Documents ({artifacts.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleNewSession}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-xs font-medium text-[#111827] dark:text-[#F3F4F6] hover:opacity-85 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouveau dossier</span>
          </button>
        </div>
      </div>

      {/* Double-Pane Split Workspace */}
      <div
        ref={containerRef}
        className="flex-1 flex min-h-0 overflow-hidden relative"
      >
        {/* LEFT PANE: Agent Context, Attachments, Reasoning Chain & Follow-up */}
        {!isFullscreenDoc && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsDragging(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void extractFilesFromDataTransfer(e.dataTransfer).then((files) => {
                if (files.length > 0) {
                  void handleFilesAdded(files);
                }
              });
            }}
            className={`${
              mobileTab === 'conversation' ? 'flex' : 'hidden'
            } lg:flex flex-col min-h-0 border-r border-[#E5E7EB] dark:border-[#2C3036] bg-[#F8F9FA] dark:bg-[#111315] w-full lg:w-[var(--left-pane-w)] shrink-0 ${
              isDragging ? 'ring-2 ring-inset ring-[#0066FF]' : ''
            }`}
            style={
              {
                ['--left-pane-w' as string]: `${leftRatio}%`,
              } as React.CSSProperties
            }
          >
            {/* Uploaded / Session Attachments Grid */}
            <div
              className={`p-3 border-b border-[#E5E7EB] dark:border-[#2C3036] transition-colors ${
                isDragging ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
                  Pièces du dossier (PDF · DOCX · TXT · CSV)
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0066FF] dark:text-[#3B82F6] hover:underline"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Fichiers</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0066FF] dark:text-[#3B82F6] hover:underline"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>Dossier</span>
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt,.csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleFilesAdded(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleFilesAdded(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
              </div>

              {pendingAttachments.length === 0 &&
              (session?.attachments.length ?? 0) === 0 ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border border-dashed border-[#E5E7EB] dark:border-[#2C3036] bg-white dark:bg-[#1E2023] p-3 text-center text-[11px] text-[#6B7280] dark:text-[#9CA3AF] hover:border-[#0066FF]"
                >
                  Glisser-déposer des fichiers ici (PDF, DOCX, TXT, CSV) ou cliquer pour importer
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                  {(session?.attachments ?? []).map((att) => (
                    <div
                      key={`saved-${att.id}`}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1E2023] border border-[#E5E7EB] dark:border-[#2C3036] flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {att.fileType === 'csv' ? (
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-[#0066FF] shrink-0" />
                        )}
                        <span className="truncate font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {att.name}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-[#6B7280] dark:text-[#9CA3AF] shrink-0 tabular-nums">
                        {att.fileType.toUpperCase()} · {formatBytes(att.sizeBytes)}
                      </span>
                    </div>
                  ))}
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/25 border border-[#0066FF]/40 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-[#0066FF] shrink-0" />
                        <span className="truncate font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {att.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                          {att.fileType.toUpperCase()}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) =>
                              prev.filter((p) => p.id !== att.id)
                            )
                          }
                          aria-label={`Retirer ${att.name}`}
                          className="text-[#6B7280] hover:text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Conversation Thread */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {(!session || session.messages.length === 0) && !isExecuting && (
                <div className="bg-white dark:bg-[#1E2023] border border-[#E5E7EB] dark:border-[#2C3036] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#111827] dark:text-[#F3F4F6]">
                    <Sparkles className="w-4 h-4 text-[#0066FF]" />
                    <span>
                      Atelier documentaire · {selectedContext?.agent.name}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
                    {selectedContext?.agent.description}
                  </p>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#9CA3AF]">
                      Exemples de consignes :
                    </div>
                    {suggestedPrompts.map((example, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDraftPrompt(example)}
                        className="w-full text-left px-3 py-2 rounded-xl bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-[11px] text-[#111827] dark:text-[#F3F4F6] hover:border-[#0066FF] transition-colors"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {session?.messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[90%] rounded-2xl bg-[#0066FF] text-white px-3.5 py-2.5 text-xs space-y-1.5">
                        <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {msg.attachments.map((att) => (
                              <span
                                key={att.id}
                                className="px-2 py-0.5 rounded bg-white/15 font-mono text-[10px]"
                              >
                                {att.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                const isReasoningOpen = expandedReasoningIds.has(msg.id);
                return (
                  <div
                    key={msg.id}
                    className="bg-white dark:bg-[#1E2023] border border-[#E5E7EB] dark:border-[#2C3036] rounded-2xl p-3.5 space-y-2.5 text-xs"
                  >
                    {(msg.reasoningSteps && msg.reasoningSteps.length > 0) ||
                    (msg.executedCommands && msg.executedCommands.length > 0) ? (
                      <div className="rounded-xl bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleReasoning(msg.id)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#111827] dark:text-[#F3F4F6]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {isReasoningOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#0066FF]" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-[#0066FF]" />
                            )}
                            <span>
                              Exécuté {msg.reasoningSteps?.length ?? 0} étape(s) ·{' '}
                              {msg.deliverablesCount ?? 0} livrable(s) généré(s)
                            </span>
                          </span>
                          <Terminal className="w-3 h-3 text-[#6B7280]" />
                        </button>
                        {isReasoningOpen && (
                          <div className="px-3 pb-2.5 pt-1 border-t border-[#E5E7EB] dark:border-[#2C3036] space-y-1.5">
                            {msg.reasoningSteps?.map((step, idx) => (
                              <div key={idx} className="text-[11px]">
                                <span className="font-semibold text-[#0066FF] dark:text-[#3B82F6]">
                                  {idx + 1}. {step.title} :{' '}
                                </span>
                                <span className="text-[#6B7280] dark:text-[#9CA3AF]">
                                  {step.detail}
                                </span>
                              </div>
                            ))}
                            {msg.executedCommands && msg.executedCommands.length > 0 && (
                              <div className="pt-1 flex flex-wrap gap-1">
                                {msg.executedCommands.map((cmd, idx) => (
                                  <code
                                    key={idx}
                                    className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/[0.06] font-mono text-[10px] text-[#111827] dark:text-[#F3F4F6]"
                                  >
                                    {cmd}
                                  </code>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : null}

                    <p className="text-[#111827] dark:text-[#F3F4F6] leading-relaxed whitespace-pre-wrap">
                      {msg.content}
                    </p>
                  </div>
                );
              })}

              {isExecuting && (
                <div className="bg-white dark:bg-[#1E2023] border border-[#E5E7EB] dark:border-[#2C3036] rounded-2xl p-3.5 flex items-center gap-2.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0066FF]" />
                  <span>
                    Lecture des pièces jointes, raisonnement métier et rédaction des onglets livrables…
                  </span>
                </div>
              )}
            </div>

            {/* Error Banner with Retry */}
            {errorMsg && (
              <div className="mx-3 mb-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                <span>{errorMsg}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleExecute()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-semibold"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Relancer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    aria-label="Fermer l’erreur"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Persistent Bottom Composer */}
            <div className="p-3 bg-white dark:bg-[#1E2023] border-t border-[#E5E7EB] dark:border-[#2C3036] shrink-0">
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Joindre PDF, DOCX, TXT ou CSV"
                  className="p-2 rounded-xl bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-[#111827] dark:text-[#F3F4F6] hover:border-[#0066FF] shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <textarea
                  rows={2}
                  value={draftPrompt}
                  onChange={(e) => setDraftPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleExecute();
                    }
                  }}
                  placeholder="Consigne pour l’agent (Entrée pour envoyer, Maj+Entrée pour saut de ligne)…"
                  className="flex-1 resize-none rounded-xl bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] px-3 py-2 text-xs text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#0066FF]"
                />
                <button
                  type="button"
                  onClick={() => void handleExecute()}
                  disabled={isExecuting}
                  className="px-3.5 py-2.5 rounded-xl bg-[#0066FF] hover:opacity-95 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  {isExecuting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Envoyer</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Resizable Divider (Desktop) */}
        {!isFullscreenDoc && (
          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={() => {
              isResizingRef.current = true;
            }}
            className="hidden lg:block w-1.5 cursor-col-resize bg-transparent hover:bg-[#0066FF]/40 transition-colors shrink-0"
          />
        )}

        {/* RIGHT PANE: Multi-Tab Deliverable Viewer + Zoom + DOCX/PDF Export */}
        <div
          className={`${
            mobileTab === 'documents' || isFullscreenDoc ? 'flex' : 'hidden'
          } lg:flex flex-1 flex-col min-h-0 min-w-0 bg-[#F8F9FA] dark:bg-[#111315]`}
        >
          {/* Tabs Bar */}
          <div className="bg-white dark:bg-[#1E2023] border-b border-[#E5E7EB] dark:border-[#2C3036] px-3 pt-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {artifacts.length === 0 ? (
              <div className="py-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Aucun livrable généré pour l’instant
              </div>
            ) : (
              artifacts.map((art) => {
                const isActive = art.id === activeArtifact?.id;
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setActiveTabId(art.id)}
                    className={`px-3 py-2 rounded-t-lg text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                      isActive
                        ? 'border-[#0066FF] text-[#0066FF] dark:text-[#3B82F6] bg-[#F8F9FA] dark:bg-[#111315]'
                        : 'border-transparent text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
                    }`}
                  >
                    {art.tabTitle}
                  </button>
                );
              })
            )}
          </div>

          {/* Document Toolbar */}
          {activeArtifact && (
            <div className="bg-white dark:bg-[#1E2023] border-b border-[#E5E7EB] dark:border-[#2C3036] px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-[#111827] dark:text-[#F3F4F6] truncate">
                  {activeArtifact.documentTitle}
                </span>
                {activeArtifact.badge && (
                  <span className="px-2 py-0.5 rounded border border-[#E5E7EB] dark:border-[#2C3036] font-mono text-[10px] text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
                    {activeArtifact.badge}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Niveau de zoom"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] font-mono text-xs tabular-nums text-[#111827] dark:text-[#F3F4F6]"
                >
                  {ZOOM_LEVELS.map((z) => (
                    <option key={z} value={z}>
                      {z} %
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setIsFullscreenDoc((v) => !v)}
                  title={isFullscreenDoc ? 'Quitter le plein écran' : 'Plein écran'}
                  className="p-1.5 rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-[#111827] dark:text-[#F3F4F6]"
                >
                  {isFullscreenDoc ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportDocx()}
                  disabled={isExportingDocx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8F9FA] dark:bg-[#111315] border border-[#E5E7EB] dark:border-[#2C3036] text-xs font-semibold text-[#111827] dark:text-[#F3F4F6] hover:border-[#0066FF] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#0066FF]" />
                  <span>{isExportingDocx ? 'Export…' : 'Exporter DOCX'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0066FF] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exporter PDF</span>
                </button>
              </div>
            </div>
          )}

          {/* Centered Document Reading Sheet */}
          <div className="flex-1 overflow-auto p-4 sm:p-6">
            {!activeArtifact ? (
              <div className="h-full flex items-center justify-center">
                <div className="max-w-sm text-center space-y-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  <FileText className="w-8 h-8 mx-auto opacity-40" />
                  <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Visionneuse de livrables multi-onglets
                  </p>
                  <p>
                    Importez vos pièces à gauche et envoyez une consigne à l’agent pour générer vos documents structurés exportables en DOCX et PDF.
                  </p>
                </div>
              </div>
            ) : (
              <div
                style={{
                  transform: `scale(${zoom / 100})`,
                  transformOrigin: 'top center',
                  width: zoom > 100 ? `${10000 / zoom}%` : '100%',
                }}
                className="mx-auto max-w-3xl bg-white dark:bg-[#191B1F] border border-[#E5E7EB] dark:border-[#2C3036] rounded-xl shadow-sm p-6 sm:p-8 space-y-6 transition-transform"
              >
                {/* Institutional / Business Header */}
                <header className="border-b border-[#E5E7EB] dark:border-[#2C3036] pb-4 space-y-1">
                  {activeArtifact.organizationHeader && (
                    <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0066FF] dark:text-[#3B82F6]">
                      {activeArtifact.organizationHeader}
                    </div>
                  )}
                  <h1 className="text-lg sm:text-xl font-bold text-[#111827] dark:text-[#F3F4F6]">
                    {activeArtifact.documentTitle}
                  </h1>
                  {activeArtifact.subtitle && (
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {activeArtifact.subtitle}
                    </p>
                  )}
                </header>

                {/* Declarative Typed Sections */}
                <div className="space-y-5">
                  {activeArtifact.sections.map((section, idx) => (
                    <section key={idx} className="space-y-2">
                      <h2 className="text-xs sm:text-sm font-bold text-[#0066FF] dark:text-[#3B82F6]">
                        {section.heading}
                      </h2>

                      {section.type === 'paragraph' && section.body && (
                        <p className="text-xs sm:text-sm text-[#111827] dark:text-[#F3F4F6] leading-relaxed whitespace-pre-wrap">
                          {section.body}
                        </p>
                      )}

                      {section.type === 'bullets' &&
                        section.items &&
                        section.items.length > 0 && (
                          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[#111827] dark:text-[#F3F4F6]">
                            {section.items.map((item, i) => (
                              <li key={i} className="leading-relaxed">
                                {item}
                              </li>
                            ))}
                          </ul>
                        )}

                      {section.type === 'key_value' &&
                        section.pairs &&
                        section.pairs.length > 0 && (
                          <div className="border border-[#E5E7EB] dark:border-[#2C3036] rounded-lg overflow-hidden">
                            <table className="w-full text-xs border-collapse">
                              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#2C3036]">
                                {section.pairs.map((pair, pIdx) => (
                                  <tr key={pIdx}>
                                    <td className="w-1/3 px-3 py-2 font-semibold bg-[#F8F9FA] dark:bg-[#111315] text-[#6B7280] dark:text-[#9CA3AF]">
                                      {pair.label}
                                    </td>
                                    <td className="px-3 py-2 text-[#111827] dark:text-[#F3F4F6] font-mono tabular-nums">
                                      {pair.value}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                      {section.type === 'table' &&
                        section.columns &&
                        section.columns.length > 0 && (
                          <div className="border border-[#E5E7EB] dark:border-[#2C3036] rounded-lg overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-[#F8F9FA] dark:bg-[#111315] border-b border-[#E5E7EB] dark:border-[#2C3036]">
                                  {section.columns.map((col, cIdx) => (
                                    <th
                                      key={cIdx}
                                      className="px-3 py-2 text-left font-semibold text-[#111827] dark:text-[#F3F4F6]"
                                    >
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#2C3036]">
                                {(section.rows ?? []).map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {section.columns!.map((_, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="px-3 py-2 text-[#111827] dark:text-[#F3F4F6] font-mono tabular-nums"
                                      >
                                        {row[cIdx] ?? ''}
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
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
