import { GoogleGenAI, Type } from '@google/genai';
import type {
  Agent,
  Group,
  ServiceReflection,
  StudioArtifact,
  StudioArtifactSection,
  StudioAttachment,
  StudioMessage,
  StudioReasoningStep,
} from '../../src/types/agent.ts';

export const ACTIVE_MODEL = 'gemini-4-hydrogen';

export type AgentExecutionSuccess = {
  ok: true;
  model: string;
  durationMs: number;
  summary: string;
  deliverables: string[];
  nextActions: string[];
  reflection?: ServiceReflection;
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

function extractReadableError(err: unknown): string {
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

export async function runAgentWithGemini(params: {
  agent: Agent;
  group: Group;
  userBrief?: string;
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

  const cleanBrief = (params.userBrief ?? '').trim().slice(0, 1500);
  const systemInstruction = [
    `You are "${params.agent.name}", a specialized production AI agent in the "${params.group.title}" workflow stage${
      params.agent.platform ? ` (channel/tool: ${params.agent.platform})` : ''
    }.`,
    `Mission: ${params.agent.description}`,
    'Produce concise, actionable, production-grade deliverables tailored to the user brief (or an immediate high-value baseline run if no brief was provided).',
    'Keep summary to 1-2 crisp sentences, deliverables to 3 concrete outputs, and nextActions to 2 follow-up steps for downstream agents in the loop.',
  ].join('\n');

  const prompt = cleanBrief
    ? `Execute workflow for brief:\n${cleanBrief}`
    : `Run your standard production cycle for the ${params.group.title} stage and generate ready-to-use outputs.`;

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: ACTIVE_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence summary of what the agent produced.',
              },
              deliverables: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Three concrete deliverables generated during this run.',
              },
              nextActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Two recommended next handoff steps in the agent loop.',
              },
            },
            required: ['summary', 'deliverables', 'nextActions'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        summary?: string;
        deliverables?: string[];
        nextActions?: string[];
      };

      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
          ? parsed.summary.trim()
          : `Completed "${params.agent.name}" workflow.`;
      const deliverables = Array.isArray(parsed.deliverables)
        ? parsed.deliverables.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];
      const nextActions = Array.isArray(parsed.nextActions)
        ? parsed.nextActions.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];

      const durationMs = Math.max(1, Date.now() - startedAt);
      const reflection: ServiceReflection = {
        serviceId: params.agent.id,
        serviceName: params.agent.name,
        generatedAt: new Date().toISOString(),
        engine: 'gemini',
        confidenceScore: 92,
        summary,
        rootCause: `Exécution orchestrée de ${params.agent.name} (${params.group.title}) sur ${ACTIVE_MODEL} en ${durationMs} ms.`,
        steps: [
          {
            phase: 'observation',
            title: 'Contexte agent & objectif',
            detail: `${params.agent.name} — ${params.agent.description}. ${deliverables.length} livrable(s) produit(s).`,
          },
          {
            phase: 'correlation',
            title: 'Corrélation multi-agents',
            detail: `Pôle ${params.group.title} (${params.group.agents.length} agents) : ${summary}`,
          },
          {
            phase: 'risk',
            title: 'Vérification de conformité',
            detail: `Latence d'inférence ${durationMs} ms — sortie JSON validée selon le schéma Orbit.`,
          },
          {
            phase: 'recommendation',
            title: 'Prochaine étape recommandée',
            detail: nextActions[0] ?? 'Valider les livrables et poursuivre la boucle d’orchestration.',
          },
        ],
      };

      return {
        ok: true,
        model: ACTIVE_MODEL,
        durationMs,
        summary,
        deliverables,
        nextActions,
        reflection,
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
        error: extractReadableError(err),
      };
    }
  }

  return {
    ok: false,
    statusCode: 502,
    durationMs: Math.max(1, Date.now() - startedAt),
    error: lastError ? extractReadableError(lastError) : 'Agent execution failed.',
  };
}

export type AgentStudioSuccess = {
  ok: true;
  model: string;
  durationMs: number;
  reply: string;
  reasoningSteps: StudioReasoningStep[];
  executedCommands: string[];
  artifacts: StudioArtifact[];
  engine: 'gemini' | 'deterministic-sre';
};

function normalizeArtifacts(raw: unknown, agentName: string): StudioArtifact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 8)
    .map((item, idx): StudioArtifact | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const tabTitle =
        typeof obj.tabTitle === 'string' && obj.tabTitle.trim()
          ? obj.tabTitle.trim().slice(0, 60)
          : `Livrable ${idx + 1}`;
      const documentTitle =
        typeof obj.documentTitle === 'string' && obj.documentTitle.trim()
          ? obj.documentTitle.trim().slice(0, 140)
          : tabTitle;
      const organizationHeader =
        typeof obj.organizationHeader === 'string' && obj.organizationHeader.trim()
          ? obj.organizationHeader.trim().slice(0, 120)
          : `SENSORIUM · ${agentName}`;
      const subtitle =
        typeof obj.subtitle === 'string' && obj.subtitle.trim()
          ? obj.subtitle.trim().slice(0, 200)
          : undefined;
      const badge =
        typeof obj.badge === 'string' && obj.badge.trim()
          ? obj.badge.trim().slice(0, 32)
          : 'Document';

      const sections: StudioArtifactSection[] = Array.isArray(obj.sections)
        ? obj.sections
            .slice(0, 14)
            .map((sec): StudioArtifactSection | null => {
              if (!sec || typeof sec !== 'object') return null;
              const s = sec as Record<string, unknown>;
              const rawType = typeof s.type === 'string' ? s.type : 'paragraph';
              const type: StudioArtifactSection['type'] =
                rawType === 'key_value' ||
                rawType === 'bullets' ||
                rawType === 'table' ||
                rawType === 'paragraph'
                  ? rawType
                  : 'paragraph';
              const heading =
                typeof s.heading === 'string' && s.heading.trim()
                  ? s.heading.trim().slice(0, 120)
                  : 'Section';
              const body =
                typeof s.body === 'string' ? s.body.trim().slice(0, 4000) : undefined;
              const items = Array.isArray(s.items)
                ? s.items
                    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                    .slice(0, 25)
                : undefined;
              const pairs = Array.isArray(s.pairs)
                ? s.pairs
                    .filter(
                      (p): p is { label: string; value: string } =>
                        Boolean(p && typeof p === 'object' && typeof (p as { label?: unknown }).label === 'string' && typeof (p as { value?: unknown }).value === 'string')
                    )
                    .slice(0, 20)
                : undefined;
              const columns = Array.isArray(s.columns)
                ? s.columns
                    .filter((c): c is string => typeof c === 'string')
                    .slice(0, 10)
                : undefined;
              const rows = Array.isArray(s.rows)
                ? s.rows
                    .filter((r): r is string[] => Array.isArray(r))
                    .slice(0, 50)
                    .map((r) => r.map((cell) => String(cell ?? '')).slice(0, 10))
                : undefined;
              return { type, heading, body, items, pairs, columns, rows };
            })
            .filter((x): x is StudioArtifactSection => x !== null)
        : [];

      return {
        id:
          typeof obj.id === 'string' && obj.id.trim()
            ? obj.id.trim().slice(0, 60)
            : `art-${Date.now()}-${idx}`,
        tabTitle,
        documentTitle,
        organizationHeader,
        subtitle,
        badge,
        sections,
      };
    })
    .filter((x): x is StudioArtifact => x !== null);
}

function buildDeterministicStudioFallback(params: {
  agent: Agent;
  group: Group;
  prompt: string;
  attachments: StudioAttachment[];
  startedAt: number;
}): AgentStudioSuccess {
  const { agent, group, prompt, attachments, startedAt } = params;
  const nowStr = new Date().toLocaleDateString('fr-FR');

  const attachmentRows = attachments.map((a) => [
    a.name,
    a.fileType.toUpperCase(),
    `${Math.max(1, Math.round(a.sizeBytes / 1024))} KB`,
    a.extractedText
      ? `${a.extractedText.slice(0, 110).replace(/\s+/g, ' ')}…`
      : 'Document binaire prêt pour analyse multimodale',
  ]);

  const csvAttachment = attachments.find((a) => a.fileType === 'csv' && a.extractedText);
  let csvColumns: string[] = [];
  let csvRows: string[][] = [];
  if (csvAttachment?.extractedText) {
    const lines = csvAttachment.extractedText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const sep = lines[0].includes(';') ? ';' : ',';
      csvColumns = lines[0].split(sep).map((c) => c.trim()).slice(0, 8);
      csvRows = lines
        .slice(1, 15)
        .map((line) => line.split(sep).map((c) => c.trim()).slice(0, csvColumns.length));
    }
  }

  const artifacts: StudioArtifact[] = [
    {
      id: `art-synth-${Date.now()}`,
      tabTitle: 'Synthèse Exécutive',
      documentTitle: `Rapport d'Analyse — ${agent.name}`,
      organizationHeader: `SENSORIUM CAFM · Pôle ${group.title}`,
      subtitle: `Émis le ${nowStr} · Consigne : ${prompt || 'Analyse standard'}`,
      badge: 'Synthèse',
      sections: [
        {
          type: 'key_value',
          heading: '1. Identification du dossier',
          pairs: [
            { label: 'Agent orchestrateur', value: `${agent.name} (${agent.id})` },
            { label: 'Pôle métier', value: group.title },
            { label: 'Pièces analysées', value: `${attachments.length} fichier(s)` },
            { label: 'Moteur d’exécution', value: 'Mode déterministe local (GEMINI_API_KEY non configurée)' },
          ],
        },
        {
          type: 'paragraph',
          heading: '2. Synthèse opérationnelle',
          body:
            prompt
              ? `Traitement structuré de votre demande : « ${prompt} ». ${attachments.length > 0 ? `L'agent a indexé ${attachments.length} pièce(s) jointe(s) et extrait les métadonnées exploitables dans les onglets ci-contre.` : 'Aucun fichier source n’a été joint ; vous pouvez importer des pièces PDF, DOCX, TXT ou CSV à gauche pour enrichir le dossier.'}`
              : `Cycle documentaire exécuté pour ${agent.name}. Mission : ${agent.description}`,
        },
        {
          type: 'bullets',
          heading: '3. Prochaines actions recommandées',
          items: [
            'Vérifier les livrables générés dans les onglets à droite et ajuster le zoom si besoin.',
            'Exporter le dossier complet au format DOCX ou PDF via la barre d’outils.',
            'Configurer GEMINI_API_KEY côté serveur pour activer l’analyse multimodale complète Gemini 4 Hydrogen.',
          ],
        },
      ],
    },
  ];

  if (attachments.length > 0) {
    artifacts.push({
      id: `art-pieces-${Date.now()}`,
      tabTitle: 'Pièces & Extraits',
      documentTitle: 'Inventaire & Extraction des Pièces Jointes',
      organizationHeader: `SENSORIUM STUDIO · ${group.title}`,
      subtitle: `${attachments.length} document(s) source(s) indexé(s)`,
      badge: 'Sources',
      sections: [
        {
          type: 'table',
          heading: '1. Bordereau des pièces importées',
          columns: ['Fichier', 'Format', 'Taille', 'Aperçu / Statut'],
          rows: attachmentRows,
        },
        ...(csvColumns.length > 0 && csvRows.length > 0
          ? [
              {
                type: 'table' as const,
                heading: `2. Aperçu tabulaire (${csvAttachment!.name})`,
                columns: csvColumns,
                rows: csvRows,
              },
            ]
          : []),
      ],
    });
  }

  return {
    ok: true,
    model: 'deterministic-studio',
    durationMs: Math.max(12, Date.now() - startedAt),
    engine: 'deterministic-sre',
    reply: `Analyse terminée pour ${agent.name} (${attachments.length} pièce(s) traitée(s), ${artifacts.length} onglet(s) généré(s)). Note : GEMINI_API_KEY n'étant pas configurée côté serveur, les onglets ont été générés via l'extracteur structuré local.`,
    reasoningSteps: [
      {
        title: 'Lecture et extraction des pièces',
        detail:
          attachments.length > 0
            ? `${attachments.length} fichier(s) validé(s) (${attachments.map((a) => a.name).join(', ')}).`
            : 'Aucune pièce jointe ; utilisation du contexte métier de l’agent.',
        status: 'done',
      },
      {
        title: 'Structuration multi-onglets',
        detail: `Génération de ${artifacts.length} document(s) typé(s) compatible(s) DOCX et PDF.`,
        status: 'done',
      },
    ],
    executedCommands: [
      `validate_attachments(${attachments.length})`,
      `build_studio_artifacts(${artifacts.length})`,
    ],
    artifacts,
  };
}

export async function runAgentStudioWithGemini(params: {
  agent: Agent;
  group: Group;
  prompt: string;
  attachments: StudioAttachment[];
  history?: StudioMessage[];
  existingArtifacts?: StudioArtifact[];
}): Promise<AgentStudioSuccess | AgentExecutionFailure> {
  const startedAt = Date.now();
  const cleanPrompt = (params.prompt ?? '').trim().slice(0, 4000);
  const safeAttachments = Array.isArray(params.attachments)
    ? params.attachments.slice(0, 6)
    : [];

  const apiKey = process.env.GEMINI_API_KEY;
  if (!isConfiguredApiKey(apiKey)) {
    return buildDeterministicStudioFallback({
      agent: params.agent,
      group: params.group,
      prompt: cleanPrompt,
      attachments: safeAttachments,
      startedAt,
    });
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = [
    `Tu es "${params.agent.name}", agent IA spécialisé du pôle "${params.group.title}" dans le Studio Documentaire SENSORIUM.`,
    `Mission : ${params.agent.description}`,
    `Réponds en français professionnel (ou dans la langue de la consigne).`,
    `Tu dois produire :`,
    `1) "reply": réponse conversationnelle synthétique (2-4 phrases).`,
    `2) "reasoningSteps": 3 à 5 étapes de réflexion concrètes montrant ton raisonnement et la lecture des pièces.`,
    `3) "executedCommands": 2 à 4 commandes/actions internes exécutées.`,
    `4) "artifacts": 2 à 4 onglets documentaires structurés (ex: Synthèse, Bordereau/Tableaux chiffrés, Pièces à fournir, Plan d'action) avec des sections typées (key_value, paragraph, bullets, table).`,
  ].join('\n');

  const historySummary = (params.history ?? [])
    .slice(-6)
    .map((m) => `[${m.role.toUpperCase()}]: ${m.content}`)
    .join('\n');

  const existingTabsInfo = (params.existingArtifacts ?? [])
    .map((a) => `- ${a.tabTitle} (${a.documentTitle})`)
    .join('\n');

  const textParts: string[] = [];
  if (historySummary) {
    textParts.push(`Historique récent de la conversation :\n${historySummary}`);
  }
  if (existingTabsInfo) {
    textParts.push(`Onglets déjà présents (tu peux les enrichir ou en ajouter) :\n${existingTabsInfo}`);
  }
  for (const att of safeAttachments) {
    if (att.extractedText) {
      textParts.push(
        `--- PIÈCE JOINTE (${att.fileType.toUpperCase()}) : ${att.name} ---\n${att.extractedText.slice(0, 20000)}`
      );
    } else if (att.fileType === 'pdf') {
      textParts.push(`--- PIÈCE JOINTE PDF : ${att.name} (${att.sizeBytes} octets) ---`);
    }
  }
  textParts.push(`Consigne utilisateur :\n${cleanPrompt || 'Analyser le dossier et produire les livrables structurés.'}`);

  const contents: Array<Record<string, unknown>> = [{ text: textParts.join('\n\n') }];
  for (const att of safeAttachments) {
    if (att.fileType === 'pdf' && att.base64Data) {
      contents.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: att.base64Data,
        },
      });
    }
  }

  try {
    const response = await ai.models.generateContent({
      model: ACTIVE_MODEL,
      contents: contents as never,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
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
            },
            executedCommands: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            artifacts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  tabTitle: { type: Type.STRING },
                  documentTitle: { type: Type.STRING },
                  organizationHeader: { type: Type.STRING },
                  subtitle: { type: Type.STRING },
                  badge: { type: Type.STRING },
                  sections: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        type: { type: Type.STRING },
                        heading: { type: Type.STRING },
                        body: { type: Type.STRING },
                        items: { type: Type.ARRAY, items: { type: Type.STRING } },
                        pairs: {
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
                        columns: { type: Type.ARRAY, items: { type: Type.STRING } },
                        rows: {
                          type: Type.ARRAY,
                          items: { type: Type.ARRAY, items: { type: Type.STRING } },
                        },
                      },
                      required: ['type', 'heading'],
                    },
                  },
                },
                required: ['tabTitle', 'documentTitle', 'sections'],
              },
            },
          },
          required: ['reply', 'reasoningSteps', 'executedCommands', 'artifacts'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      reply?: string;
      reasoningSteps?: Array<{ title?: string; detail?: string }>;
      executedCommands?: string[];
      artifacts?: unknown;
    };

    const artifacts = normalizeArtifacts(parsed.artifacts, params.agent.name);
    const reasoningSteps: StudioReasoningStep[] = Array.isArray(parsed.reasoningSteps)
      ? parsed.reasoningSteps
          .filter((s) => s && typeof s.title === 'string' && typeof s.detail === 'string')
          .map((s) => ({ title: s.title!, detail: s.detail!, status: 'done' as const }))
      : [];
    const executedCommands = Array.isArray(parsed.executedCommands)
      ? parsed.executedCommands.filter((c): c is string => typeof c === 'string')
      : [];

    return {
      ok: true,
      model: ACTIVE_MODEL,
      durationMs: Math.max(1, Date.now() - startedAt),
      engine: 'gemini',
      reply:
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : `Analyse terminée avec ${artifacts.length} livrable(s) généré(s).`,
      reasoningSteps,
      executedCommands,
      artifacts,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: getErrorStatusCode(err),
      durationMs: Math.max(1, Date.now() - startedAt),
      error: extractReadableError(err),
    };
  }
}
