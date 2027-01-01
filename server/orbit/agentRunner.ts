import { GoogleGenAI, Type, type Part } from '@google/genai';
import type {
  Agent,
  Group,
  StudioArtifactDocument,
  StudioArtifactSection,
  StudioAttachment,
  StudioAttachmentFormat,
  StudioReasoningStep,
} from '../../src/types/agent';
import { isProductionEnv } from './config/security';

export const ACTIVE_MODEL = 'gemini-4-hydrogen';

const ALLOWED_FORMATS = new Set<StudioAttachmentFormat>(['pdf', 'docx', 'txt', 'csv']);
const MAX_ATTACHMENTS_PER_REQUEST = 6;
const MAX_PDF_BASE64_CHARS = 4_200_000; // ~3 MB binary PDF
const MAX_EXTRACTED_TEXT_CHARS = 28_000;

export type AgentExecutionSuccess = {
  ok: true;
  model: string;
  durationMs: number;
  summary: string;
  assistantReply: string;
  deliverables: string[];
  nextActions: string[];
  reasoningSteps: StudioReasoningStep[];
  executedCommandsCount: number;
  artifacts: StudioArtifactDocument[];
};

export type AgentExecutionFailure = {
  ok: false;
  statusCode: number;
  durationMs: number;
  error: string;
};

export type AgentExecutionOutput = AgentExecutionSuccess | AgentExecutionFailure;

function isConfiguredApiKey(key: string | undefined): key is string {
  return Boolean(key && key.trim().length > 0 && key.trim() !== 'MY_GEMINI_API_KEY');
}

function extractReadableError(err: unknown, statusCode = 502): string {
  if (isProductionEnv() && statusCode >= 500) {
    return 'AI agent service temporarily unavailable.';
  }
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Not raw JSON
  }
  return raw;
}

function getErrorStatusCode(err: unknown): number {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      return status;
    }
  }
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('UNAVAILABLE') || message.includes('503')) return 503;
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) return 429;
  if (message.includes('PERMISSION_DENIED') || message.includes('403')) return 403;
  if (message.includes('NOT_FOUND') || message.includes('404')) return 404;
  if (message.includes('API_KEY_INVALID') || message.includes('400')) return 400;
  return 502;
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 429 || statusCode === 503 || statusCode === 504;
}

export function sanitizeStudioAttachments(raw: unknown): {
  attachments: StudioAttachment[];
  persistedAttachments: StudioAttachment[];
} {
  if (!Array.isArray(raw)) {
    return { attachments: [], persistedAttachments: [] };
  }

  const attachments: StudioAttachment[] = [];
  const persistedAttachments: StudioAttachment[] = [];

  for (const item of raw.slice(0, MAX_ATTACHMENTS_PER_REQUEST)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawFormat = typeof obj.format === 'string' ? obj.format.toLowerCase() : '';
    if (!ALLOWED_FORMATS.has(rawFormat as StudioAttachmentFormat)) continue;

    const format = rawFormat as StudioAttachmentFormat;
    const rawName = typeof obj.name === 'string' ? obj.name : `document.${format}`;
    const safeName = rawName.replace(/[^a-zA-Z0-9._\- ()[\]]+/g, '_').trim().slice(0, 140) || `document.${format}`;
    const id =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 64)
        : `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sizeBytes =
      typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) && obj.sizeBytes >= 0
        ? Math.round(obj.sizeBytes)
        : 0;
    const mimeType =
      typeof obj.mimeType === 'string' && obj.mimeType.trim().length > 0
        ? obj.mimeType.trim().slice(0, 120)
        : format === 'pdf'
          ? 'application/pdf'
          : format === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : format === 'csv'
              ? 'text/csv'
              : 'text/plain';

    const extractedText =
      typeof obj.extractedText === 'string'
        ? obj.extractedText.slice(0, MAX_EXTRACTED_TEXT_CHARS)
        : undefined;

    const base64Data =
      format === 'pdf' &&
      typeof obj.base64Data === 'string' &&
      obj.base64Data.length > 0 &&
      obj.base64Data.length <= MAX_PDF_BASE64_CHARS
        ? obj.base64Data.replace(/^data:application\/pdf;base64,/i, '')
        : undefined;

    const previewSnippet =
      typeof obj.previewSnippet === 'string'
        ? obj.previewSnippet.slice(0, 400)
        : extractedText
          ? extractedText.slice(0, 260)
          : undefined;

    attachments.push({
      id,
      name: safeName,
      format,
      mimeType,
      sizeBytes,
      extractedText,
      base64Data,
      previewSnippet,
    });

    // Never persist multi-megabyte base64 blobs inside orchestrator-store.json
    persistedAttachments.push({
      id,
      name: safeName,
      format,
      mimeType,
      sizeBytes,
      extractedText: extractedText ? extractedText.slice(0, 8_000) : undefined,
      previewSnippet,
    });
  }

  return { attachments, persistedAttachments };
}

type RawGeminiSection = {
  heading?: string;
  kind?: string;
  content?: string;
  items?: string[];
  keyValues?: Array<{ label?: string; value?: string }>;
  tableHeaders?: string[];
  tableRows?: string[][];
};

type RawGeminiArtifact = {
  tabTitle?: string;
  docTitle?: string;
  docType?: string;
  organization?: string;
  department?: string;
  reference?: string;
  subtitle?: string;
  sections?: RawGeminiSection[];
};

function normalizeArtifacts(
  rawArtifacts: unknown,
  fallback: {
    agent: Agent;
    group: Group;
    summary: string;
    deliverables: string[];
    nextActions: string[];
  }
): StudioArtifactDocument[] {
  const nowIso = new Date().toISOString();
  const normalized: StudioArtifactDocument[] = [];

  if (Array.isArray(rawArtifacts)) {
    rawArtifacts.slice(0, 6).forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const item = rawItem as RawGeminiArtifact;
      const tabTitle =
        typeof item.tabTitle === 'string' && item.tabTitle.trim().length > 0
          ? item.tabTitle.trim().slice(0, 60)
          : `Livrable_${idx + 1}`;
      const docTitle =
        typeof item.docTitle === 'string' && item.docTitle.trim().length > 0
          ? item.docTitle.trim().slice(0, 140)
          : tabTitle.replace(/_/g, ' ').toUpperCase();
      const rawDocType = typeof item.docType === 'string' ? item.docType.toUpperCase() : 'DOCX';
      const docType: StudioArtifactDocument['docType'] =
        rawDocType === 'PDF' ? 'PDF' : rawDocType === 'REPORT' ? 'REPORT' : 'DOCX';

      const sections: StudioArtifactSection[] = [];
      if (Array.isArray(item.sections)) {
        item.sections.forEach((sec, sIdx) => {
          if (!sec || typeof sec !== 'object') return;
          const heading =
            typeof sec.heading === 'string' && sec.heading.trim().length > 0
              ? sec.heading.trim().slice(0, 140)
              : `${sIdx + 1}. SECTION`;

          const keyValues = Array.isArray(sec.keyValues)
            ? sec.keyValues
                .filter(
                  (kv): kv is { label: string; value: string } =>
                    Boolean(kv && typeof kv.label === 'string' && typeof kv.value === 'string')
                )
                .map((kv) => ({
                  label: kv.label.trim().slice(0, 100),
                  value: kv.value.trim().slice(0, 600),
                }))
            : [];

          const tableHeaders = Array.isArray(sec.tableHeaders)
            ? sec.tableHeaders.filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
            : [];
          const tableRows = Array.isArray(sec.tableRows)
            ? sec.tableRows
                .filter((row): row is string[] => Array.isArray(row))
                .map((row) => row.map((cell) => (typeof cell === 'string' ? cell : String(cell ?? ''))))
            : [];

          const items = Array.isArray(sec.items)
            ? sec.items.filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
            : [];

          const content = typeof sec.content === 'string' ? sec.content.trim() : '';

          let kind: StudioArtifactSection['kind'] = 'paragraph';
          if (tableHeaders.length > 0 && tableRows.length > 0) {
            kind = 'table';
          } else if (keyValues.length > 0) {
            kind = 'keyValues';
          } else if (items.length > 0) {
            kind = 'bullets';
          } else if (sec.kind === 'keyValues' || sec.kind === 'table' || sec.kind === 'bullets') {
            kind = sec.kind;
          }

          sections.push({
            id: `sec-${idx}-${sIdx}`,
            heading,
            kind,
            content: content || undefined,
            items: items.length > 0 ? items : undefined,
            keyValues: keyValues.length > 0 ? keyValues : undefined,
            table:
              tableHeaders.length > 0 && tableRows.length > 0
                ? { headers: tableHeaders, rows: tableRows }
                : undefined,
          });
        });
      }

      if (sections.length === 0) {
        sections.push({
          id: `sec-${idx}-0`,
          heading: '1. OPERATIONAL SUMMARY',
          kind: 'paragraph',
          content: fallback.summary,
        });
      }

      normalized.push({
        id: `art-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        tabTitle,
        docTitle,
        docType,
        headerMeta: {
          organization:
            typeof item.organization === 'string' && item.organization.trim()
              ? item.organization.trim().slice(0, 140)
              : 'SENSORIUM CAFM · AGENT ORBIT',
          department:
            typeof item.department === 'string' && item.department.trim()
              ? item.department.trim().slice(0, 140)
              : `${fallback.group.title} · ${fallback.agent.name}`,
          reference:
            typeof item.reference === 'string' && item.reference.trim()
              ? item.reference.trim().slice(0, 120)
              : undefined,
          subtitle:
            typeof item.subtitle === 'string' && item.subtitle.trim()
              ? item.subtitle.trim().slice(0, 180)
              : undefined,
        },
        sections,
        updatedAt: nowIso,
      });
    });
  }

  if (normalized.length > 0) {
    return normalized;
  }

  // Deterministic fallback multi-tab artifact if Gemini returns empty artifacts array
  return [
    {
      id: `art-synth-${Date.now()}`,
      tabTitle: `Summary_${fallback.agent.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 22)}`,
      docTitle: `EXECUTION REPORT · ${fallback.agent.name.toUpperCase()}`,
      docType: 'DOCX',
      headerMeta: {
        organization: 'SENSORIUM CAFM · AGENT ORBIT ORCHESTRATION',
        department: `Team ${fallback.group.title}`,
        subtitle: fallback.agent.description,
      },
      sections: [
        {
          id: 'sec-fb-1',
          heading: '1. IDENTIFICATION & CONCLUSION',
          kind: 'keyValues',
          keyValues: [
            { label: 'Agent Executed', value: fallback.agent.name },
            { label: 'Workflow Pillar', value: fallback.group.title },
            { label: 'AI Model', value: ACTIVE_MODEL },
            { label: 'Executive Summary', value: fallback.summary },
          ],
        },
        ...(fallback.deliverables.length > 0
          ? [
              {
                id: 'sec-fb-2',
                heading: '2. DELIVERABLES PRODUCED',
                kind: 'bullets' as const,
                items: fallback.deliverables,
              },
            ]
          : []),
        ...(fallback.nextActions.length > 0
          ? [
              {
                id: 'sec-fb-3',
                heading: '3. RECOMMENDED ACTIONS',
                kind: 'bullets' as const,
                items: fallback.nextActions,
              },
            ]
          : []),
      ],
      updatedAt: nowIso,
    },
  ];
}

export async function runAgentWithGemini(params: {
  agent: Agent;
  group: Group;
  userBrief?: string;
  attachments?: StudioAttachment[];
  conversationHistory?: Array<{ role: 'user' | 'agent'; content: string }>;
  existingArtifacts?: StudioArtifactDocument[];
}): Promise<AgentExecutionOutput> {
  const startedAt = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;

  if (!isConfiguredApiKey(apiKey)) {
    return {
      ok: false,
      statusCode: 503,
      durationMs: Math.max(1, Date.now() - startedAt),
      error:
        'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to execute production agents.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const cleanBrief = (params.userBrief ?? '').trim().slice(0, 6000);
  const attachments = params.attachments ?? [];
  const history = (params.conversationHistory ?? []).slice(-10);
  const existingArtifacts = (params.existingArtifacts ?? []).slice(0, 6);

  const systemInstruction = [
    `You are "${params.agent.name}", a specialized production AI agent in the "${params.group.title}" workflow pillar${
      params.agent.platform ? ` (channel/tool: ${params.agent.platform})` : ''
    }.`,
    `Mission: ${params.agent.description}`,
    'You operate inside a split-pane AI Document Studio:',
    '- Left pane shows your reasoning steps, executed checks, and conversational answer.',
    '- Right pane renders 1 to 3 multi-tab structured documents (`artifacts`) ready for zoom inspection and DOCX/PDF export.',
    'Rules:',
    '1. Match the language of the user prompt (e.g., respond in French if the user writes in French, otherwise English).',
    '2. If files (PDF, DOCX, TXT, CSV) are attached, thoroughly analyze their actual content, clauses, figures, tables, and requirements.',
    '3. Provide 3 to 5 crisp `reasoningSteps` detailing how you inspected the inputs and structured the deliverables.',
    '4. Produce rich, realistic, well-structured `artifacts` with clear `tabTitle` (short filename-style tab like `Executive_Summary`, `Cost_Breakdown`, `Action_Checklist`), `docTitle`, optional `headerMeta` (`organization`, `department`, `reference`, `subtitle`), and structured `sections` (using `keyValues` for structured metadata, `tableHeaders`/`tableRows` for quantitative schedules/estimates, `bullets` for checklists/clauses, and `content` for narrative analysis).',
    '5. When existing artifacts and conversation history are provided, preserve or refine relevant tabs based on the follow-up request.',
  ].join('\n');

  const parts: Part[] = [];

  if (existingArtifacts.length > 0) {
    const artifactDigest = existingArtifacts
      .map(
        (a) =>
          `Tab "${a.tabTitle}" (${a.docTitle}): ${a.sections
            .map((s) => s.heading)
            .join(', ')}`
      )
      .join('\n');
    parts.push({
      text: `Existing workspace deliverable tabs:\n${artifactDigest}`,
    });
  }

  if (history.length > 0) {
    const historyBlock = history
      .map((m) => `${m.role === 'user' ? 'User' : 'Agent'}: ${m.content.slice(0, 1200)}`)
      .join('\n');
    parts.push({
      text: `Previous conversation turns:\n${historyBlock}`,
    });
  }

  for (const att of attachments) {
    if (att.format === 'pdf' && att.base64Data) {
      parts.push({
        text: `Attached PDF file: "${att.name}" (${Math.round(att.sizeBytes / 1024)} KB). Inspect its pages thoroughly.`,
      });
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: att.base64Data,
        },
      });
    } else if (att.extractedText) {
      parts.push({
        text: `Attached ${att.format.toUpperCase()} file "${att.name}":\n---\n${att.extractedText}\n---`,
      });
    } else {
      parts.push({
        text: `Attached ${att.format.toUpperCase()} file: "${att.name}" (${att.sizeBytes} bytes).`,
      });
    }
  }

  const promptText = cleanBrief
    ? `Execute request:\n${cleanBrief}`
    : attachments.length > 0
      ? `Analyze the attached ${attachments.length} file(s) for the ${params.group.title} stage and generate complete multi-tab deliverables.`
      : `Run your standard production cycle for the ${params.group.title} stage and generate structured multi-tab deliverables.`;

  parts.push({ text: promptText });

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: ACTIVE_MODEL,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence executive summary of the run.',
              },
              assistantReply: {
                type: Type.STRING,
                description: 'Clear conversational response explaining what was analyzed and produced.',
              },
              executedCommandsCount: {
                type: Type.INTEGER,
                description: 'Number of analysis steps or checks executed (between 2 and 8).',
              },
              reasoningSteps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                  },
                  required: ['title', 'detail'],
                },
                description: '3 to 5 concrete reasoning & execution trace steps.',
              },
              deliverables: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Three concise deliverable summary lines.',
              },
              nextActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Two recommended next handoff actions.',
              },
              artifacts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    tabTitle: { type: Type.STRING },
                    docTitle: { type: Type.STRING },
                    docType: { type: Type.STRING },
                    organization: { type: Type.STRING },
                    department: { type: Type.STRING },
                    reference: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    sections: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          heading: { type: Type.STRING },
                          kind: { type: Type.STRING },
                          content: { type: Type.STRING },
                          items: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                          },
                          keyValues: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                label: { type: Type.STRING },
                                value: { type: Type.STRING },
                              },
                              required: ['label', 'value'],
                            },
                          },
                          tableHeaders: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                          },
                          tableRows: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.ARRAY,
                              items: { type: Type.STRING },
                            },
                          },
                        },
                        required: ['heading', 'kind'],
                      },
                    },
                  },
                  required: ['tabTitle', 'docTitle', 'sections'],
                },
                description: '1 to 3 rich multi-tab document deliverables.',
              },
            },
            required: [
              'summary',
              'assistantReply',
              'reasoningSteps',
              'deliverables',
              'nextActions',
              'artifacts',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        summary?: string;
        assistantReply?: string;
        executedCommandsCount?: number;
        reasoningSteps?: Array<{ title?: string; detail?: string }>;
        deliverables?: string[];
        nextActions?: string[];
        artifacts?: unknown;
      };

      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
          ? parsed.summary.trim()
          : `Completed "${params.agent.name}" workflow.`;
      const assistantReply =
        typeof parsed.assistantReply === 'string' && parsed.assistantReply.trim().length > 0
          ? parsed.assistantReply.trim()
          : summary;
      const deliverables = Array.isArray(parsed.deliverables)
        ? parsed.deliverables.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];
      const nextActions = Array.isArray(parsed.nextActions)
        ? parsed.nextActions.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];

      const reasoningSteps: StudioReasoningStep[] = Array.isArray(parsed.reasoningSteps)
        ? parsed.reasoningSteps
            .filter(
              (s): s is { title: string; detail: string } =>
                Boolean(s && typeof s.title === 'string' && typeof s.detail === 'string')
            )
            .slice(0, 8)
            .map((s, idx) => ({
              id: `step-${Date.now()}-${idx}`,
              title: s.title.trim(),
              detail: s.detail.trim(),
              status: 'completed' as const,
            }))
        : [
            {
              id: `step-${Date.now()}-0`,
              title: 'Context & file ingestion',
              detail:
                attachments.length > 0
                  ? `Analyzed ${attachments.length} attached source document(s).`
                  : `Loaded ${params.agent.name} domain configuration.`,
              status: 'completed',
            },
            {
              id: `step-${Date.now()}-1`,
              title: 'Structured deliverable synthesis',
              detail: summary,
              status: 'completed',
            },
          ];

      const executedCommandsCount =
        typeof parsed.executedCommandsCount === 'number' &&
        Number.isFinite(parsed.executedCommandsCount) &&
        parsed.executedCommandsCount > 0
          ? Math.min(20, Math.round(parsed.executedCommandsCount))
          : Math.max(2, reasoningSteps.length);

      const artifacts = normalizeArtifacts(parsed.artifacts, {
        agent: params.agent,
        group: params.group,
        summary,
        deliverables,
        nextActions,
      });

      return {
        ok: true,
        model: ACTIVE_MODEL,
        durationMs: Math.max(1, Date.now() - startedAt),
        summary,
        assistantReply,
        deliverables,
        nextActions,
        reasoningSteps,
        executedCommandsCount,
        artifacts,
      };
    } catch (err) {
      lastError = err;
      const statusCode = getErrorStatusCode(err);
      if (attempt < maxAttempts && isRetryableStatus(statusCode)) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
        continue;
      }
      return {
        ok: false,
        statusCode,
        durationMs: Math.max(1, Date.now() - startedAt),
        error: extractReadableError(err, statusCode),
      };
    }
  }

  return {
    ok: false,
    statusCode: 502,
    durationMs: Math.max(1, Date.now() - startedAt),
    error: lastError ? extractReadableError(lastError, 502) : 'Agent execution failed.',
  };
}

export interface OpenSourceModelInfo {
  id: string;
  name: string;
  provider: 'ollama' | 'openai-compatible';
  sizeBytes?: number;
}

export function getOllamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
}

export function getOpenAiCompatBaseUrl(): string {
  return (process.env.OPENAI_COMPAT_BASE_URL || '').replace(/\/+$/, '');
}

export function getDefaultOpenSourceModel(provider: 'ollama' | 'openai-compatible'): string {
  if (provider === 'openai-compatible') {
    return (process.env.OPENAI_COMPAT_MODEL || 'qwen2.5:7b').trim();
  }
  return (process.env.OLLAMA_DEFAULT_MODEL || 'qwen2.5:7b').trim();
}

export async function listOpenSourceModels(): Promise<{
  ollamaAvailable: boolean;
  ollamaBaseUrl: string;
  openAiCompatConfigured: boolean;
  models: OpenSourceModelInfo[];
}> {
  const ollamaBaseUrl = getOllamaBaseUrl();
  const openAiCompatBaseUrl = getOpenAiCompatBaseUrl();
  const models: OpenSourceModelInfo[] = [];
  let ollamaAvailable = false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${ollamaBaseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      ollamaAvailable = true;
      const data = (await res.json()) as {
        models?: Array<{ name?: string; model?: string; size?: number }>;
      };
      for (const m of data.models ?? []) {
        const id = (m.name || m.model || '').trim();
        if (id) {
          models.push({
            id,
            name: id,
            provider: 'ollama',
            sizeBytes: typeof m.size === 'number' ? m.size : undefined,
          });
        }
      }
    }
  } catch {
    // Ollama not running locally
  }

  if (openAiCompatBaseUrl) {
    const compatModel = getDefaultOpenSourceModel('openai-compatible');
    models.push({
      id: compatModel,
      name: `${compatModel} (OpenAI-compat)`,
      provider: 'openai-compatible',
    });
  }

  return {
    ollamaAvailable,
    ollamaBaseUrl,
    openAiCompatConfigured: Boolean(openAiCompatBaseUrl),
    models,
  };
}

function buildOpenSourcePromptPayload(params: {
  agent: Agent;
  group: Group;
  userBrief?: string;
  attachments?: StudioAttachment[];
  conversationHistory?: Array<{ role: 'user' | 'agent'; content: string }>;
}): { systemPrompt: string; userPrompt: string } {
  const attachments = params.attachments ?? [];
  const attachmentText = attachments
    .map((a, idx) => {
      const snippet = a.extractedText ? a.extractedText.slice(0, 6000) : '[binary attachment]';
      return `Attachment ${idx + 1}: ${a.name} (${a.format})\n${snippet}`;
    })
    .join('\n\n');

  const historyText = (params.conversationHistory ?? [])
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
    .join('\n');

  const systemPrompt = [
    `You are "${params.agent.name}", an autonomous AI agent in the "${params.group.title}" pillar of SENSORIUM / Agent Orbit.`,
    `Role: ${params.agent.description}`,
    `Respond ONLY with valid JSON matching this schema:`,
    `{"summary":"string","assistantReply":"string","deliverables":["string"],"nextActions":["string"],"reasoningSteps":[{"title":"string","detail":"string"}],"artifacts":[{"tabTitle":"string","documentTitle":"string","documentType":"report|plan|analysis|matrix|checklist","summary":"string","sections":[{"heading":"string","body":"string","bullets":["string"]}]}]}`,
  ].join('\n');

  const userPrompt = [
    params.userBrief ? `Mission / Brief:\n${params.userBrief}` : `Execute standard operational cycle for ${params.agent.name}.`,
    historyText ? `Recent conversation:\n${historyText}` : '',
    attachmentText ? `Source documents:\n${attachmentText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { systemPrompt, userPrompt };
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    }
    return {
      summary: trimmed.slice(0, 400),
      assistantReply: trimmed,
      deliverables: [],
      nextActions: [],
    };
  }
}

export async function runAgentWithOpenSource(params: {
  agent: Agent;
  group: Group;
  provider: 'ollama' | 'openai-compatible';
  model?: string;
  userBrief?: string;
  attachments?: StudioAttachment[];
  conversationHistory?: Array<{ role: 'user' | 'agent'; content: string }>;
}): Promise<AgentExecutionOutput> {
  const startedAt = Date.now();
  const modelName = (params.model || params.agent.model || getDefaultOpenSourceModel(params.provider)).trim();
  const { systemPrompt, userPrompt } = buildOpenSourcePromptPayload(params);

  try {
    let content = '';
    if (params.provider === 'ollama') {
      const res = await fetch(`${getOllamaBaseUrl()}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelName,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          ok: false,
          statusCode: res.status,
          durationMs: Math.max(1, Date.now() - startedAt),
          error: `Ollama error (${res.status}): ${errText || res.statusText}`,
        };
      }
      const data = (await res.json()) as { message?: { content?: string } };
      content = data.message?.content ?? '';
    } else {
      const baseUrl = getOpenAiCompatBaseUrl();
      if (!baseUrl) {
        return {
          ok: false,
          statusCode: 503,
          durationMs: Math.max(1, Date.now() - startedAt),
          error: 'OPENAI_COMPAT_BASE_URL is not configured on the server.',
        };
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.OPENAI_COMPAT_API_KEY) {
        headers.Authorization = `Bearer ${process.env.OPENAI_COMPAT_API_KEY}`;
      }
      const res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: modelName,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          ok: false,
          statusCode: res.status,
          durationMs: Math.max(1, Date.now() - startedAt),
          error: `OpenAI-compatible endpoint error (${res.status}): ${errText || res.statusText}`,
        };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      content = data.choices?.[0]?.message?.content ?? '';
    }

    const parsed = extractJsonObject(content);
    const summary =
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : `${params.agent.name} completed execution using ${modelName}.`;
    const assistantReply =
      typeof parsed.assistantReply === 'string' && parsed.assistantReply.trim()
        ? parsed.assistantReply.trim()
        : summary;
    const deliverables = Array.isArray(parsed.deliverables)
      ? parsed.deliverables.filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
      : [];
    const nextActions = Array.isArray(parsed.nextActions)
      ? parsed.nextActions.filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
      : [];
    const reasoningSteps: StudioReasoningStep[] = Array.isArray(parsed.reasoningSteps)
      ? parsed.reasoningSteps
          .filter(
            (s): s is { title: string; detail: string } =>
              Boolean(s && typeof s.title === 'string' && typeof s.detail === 'string')
          )
          .slice(0, 8)
          .map((s, idx) => ({
            id: `oss-step-${Date.now()}-${idx}`,
            title: s.title.trim(),
            detail: s.detail.trim(),
            status: 'completed' as const,
          }))
      : [
          {
            id: `oss-step-${Date.now()}-0`,
            title: `Open-source inference (${params.provider})`,
            detail: `Executed with model ${modelName}.`,
            status: 'completed',
          },
        ];

    const artifacts = normalizeArtifacts(parsed.artifacts, {
      agent: params.agent,
      group: params.group,
      summary,
      deliverables,
      nextActions,
    });

    return {
      ok: true,
      model: `${params.provider}:${modelName}`,
      durationMs: Math.max(1, Date.now() - startedAt),
      summary,
      assistantReply,
      deliverables,
      nextActions,
      reasoningSteps,
      executedCommandsCount: Math.max(1, reasoningSteps.length),
      artifacts,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 503,
      durationMs: Math.max(1, Date.now() - startedAt),
      error: `Open-source AI connection failed (${getOllamaBaseUrl()}): ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

export async function runAgentWithProvider(params: {
  agent: Agent;
  group: Group;
  userBrief?: string;
  attachments?: StudioAttachment[];
  conversationHistory?: Array<{ role: 'user' | 'agent'; content: string }>;
  existingArtifacts?: StudioArtifactDocument[];
}): Promise<AgentExecutionOutput> {
  let provider = params.agent.provider ?? 'gemini';
  if (provider === 'gemini' && !isConfiguredApiKey(process.env.GEMINI_API_KEY)) {
    if ((process.env.OLLAMA_BASE_URL || '').trim()) {
      provider = 'ollama';
    } else if ((process.env.OPENAI_COMPAT_BASE_URL || '').trim()) {
      provider = 'openai-compatible';
    }
  }
  if (provider === 'ollama' || provider === 'openai-compatible') {
    return runAgentWithOpenSource({
      agent: params.agent,
      group: params.group,
      provider,
      model: params.agent.model,
      userBrief: params.userBrief,
      attachments: params.attachments,
      conversationHistory: params.conversationHistory,
    });
  }
  return runAgentWithGemini(params);
}
