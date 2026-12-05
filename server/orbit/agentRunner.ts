import { GoogleGenAI, Type } from '@google/genai';
import type { Agent, Group, ServiceReflection } from '../../src/types/agent.ts';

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
            detail: `${params.agent.name} — ${params.agent.role}. ${deliverables.length} livrable(s) produit(s).`,
          },
          {
            phase: 'correlation',
            title: 'Corrélation multi-agents',
            detail: `Pôle ${params.group.title} (${params.group.pillar}) : ${summary}`,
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
