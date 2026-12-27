import { GoogleGenAI } from '@google/genai';
import type { IngestionSchema } from '../../../src/data/ingestionSchemas';
import { isProductionEnv } from '../config/security';

export const INGESTION_AI_MODEL = 'gemini-helium';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_BASE64_CHARS = 7_000_000; // ~5 MB binary

export type AiExtractionResult =
  | {
      ok: true;
      model: string;
      summary: string;
      fields: Record<string, string | number | boolean | null>;
      confidence: Record<string, 'high' | 'review'>;
      warnings: string[];
    }
  | {
      ok: false;
      statusCode: number;
      error: string;
    };

function getConfiguredApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

export async function extractStructuredFieldsWithGemini(params: {
  schema: IngestionSchema;
  mimeType: string;
  base64Data: string;
  fileName?: string;
  hint?: string;
}): Promise<AiExtractionResult> {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) {
    return {
      ok: false,
      statusCode: 503,
      error: 'The AI extraction service is not configured on the server (GEMINI_API_KEY missing).',
    };
  }

  const mime = params.mimeType.trim().toLowerCase().replace('image/jpg', 'image/jpeg');
  if (!ALLOWED_MIMES.has(mime)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Unsupported format. Upload a JPEG, PNG, WebP image or a PDF.',
    };
  }

  const cleanedBase64 = params.base64Data.replace(/^data:[^;]+;base64,/i, '').trim();
  if (!cleanedBase64 || cleanedBase64.length > MAX_BASE64_CHARS) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Empty or oversized document (5 MB maximum).',
    };
  }

  const fieldProperties: Record<string, Record<string, unknown>> = {};
  const confidenceProperties: Record<string, Record<string, unknown>> = {};
  const fieldGuideLines: string[] = [];

  for (const field of params.schema.fields) {
    if (field.type === 'number') {
      fieldProperties[field.key] = {
        type: 'number',
        description: `${field.label}${field.unit ? ` (${field.unit})` : ''} — omit if absent from the document`,
      };
    } else if (field.type === 'boolean') {
      fieldProperties[field.key] = {
        type: 'boolean',
        description: `${field.label} — omit if absent from the document`,
      };
    } else {
      fieldProperties[field.key] = {
        type: 'string',
        description: `${field.label}${field.options?.length ? `. Preferred values: ${field.options.join(', ')}` : ''} — empty string or omit if absent`,
      };
    }
    confidenceProperties[field.key] = {
      type: 'string',
      enum: ['high', 'review'],
    };
    fieldGuideLines.push(
      `- ${field.key} (${field.label}, ${field.type}${field.required ? ', required' : ''})${field.options?.length ? `: options [${field.options.join(' | ')}]` : ''}`
    );
  }

  const responseSchema = {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: 'Short English summary (1 sentence) of the analyzed document.',
      },
      fields: {
        type: 'object',
        properties: fieldProperties,
      },
      confidence: {
        type: 'object',
        properties: confidenceProperties,
      },
      warnings: {
        type: 'array',
        items: { type: 'string' },
        description: 'Ambiguous, unreadable, or missing required fields to verify with the technician.',
      },
    },
    required: ['summary', 'fields', 'confidence', 'warnings'],
  };

  const contentBlock =
    mime === 'application/pdf'
      ? { type: 'document' as const, mime_type: 'application/pdf', data: cleanedBase64 }
      : { type: 'image' as const, mime_type: mime, data: cleanedBase64 };

  const promptText = [
    `Analyze this document (${params.fileName || mime}) to pre-fill the form "${params.schema.label}" (${params.schema.description}).`,
    params.hint ? `Additional technician note: ${params.hint}` : '',
    'Expected fields:',
    ...fieldGuideLines,
    'Strict rules: never invent a value absent from the document (omit the key or leave empty if not found and add a warning in warnings). For confidence, set "high" when the value is legible and certain, otherwise "review".',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: INGESTION_AI_MODEL,
      system_instruction:
        'You are a document extraction assistant for facility maintenance (CAFM/CMMS). Reply only with valid JSON matching the provided schema.',
      input: [contentBlock, { type: 'text', text: promptText }],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return {
        ok: false,
        statusCode: 502,
        error: 'The AI engine returned no usable result for this document.',
      };
    }

    const parsed = JSON.parse(rawText) as {
      summary?: string;
      fields?: Record<string, unknown>;
      confidence?: Record<string, unknown>;
      warnings?: unknown;
    };

    const cleanFields: Record<string, string | number | boolean | null> = {};
    const cleanConfidence: Record<string, 'high' | 'review'> = {};
    for (const field of params.schema.fields) {
      const val = parsed.fields?.[field.key];
      if (val === undefined || val === null || val === '') {
        cleanFields[field.key] = null;
      } else if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        cleanFields[field.key] = val;
      } else {
        cleanFields[field.key] = String(val);
      }
      cleanConfidence[field.key] = parsed.confidence?.[field.key] === 'high' ? 'high' : 'review';
    }

    const warnings = Array.isArray(parsed.warnings)
      ? parsed.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).slice(0, 12)
      : [];

    return {
      ok: true,
      model: INGESTION_AI_MODEL,
      summary: typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim().slice(0, 300)
        : `Document analyzed for ${params.schema.shortLabel}.`,
      fields: cleanFields,
      confidence: cleanConfidence,
      warnings,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error during AI analysis.';
    const lower = msg.toLowerCase();
    if (lower.includes('429') || lower.includes('resource_exhausted')) {
      return {
        ok: false,
        statusCode: 429,
        error: 'AI extraction quota temporarily reached. Please try again shortly.',
      };
    }
    if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Invalid or rejected Gemini key — check Settings > Secrets.',
      };
    }
    return {
      ok: false,
      statusCode: 502,
      error: isProductionEnv() ? 'Unable to analyze this document right now.' : msg,
    };
  }
}
