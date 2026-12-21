import JSZip from 'jszip';
import type { StudioAttachment, StudioAttachmentFormat } from '../types/agent';

export const MAX_STUDIO_FILE_BYTES = 3 * 1024 * 1024; // 3 MB per file
export const MAX_STUDIO_FILES = 6;

export function detectStudioFormat(fileName: string, mimeType = ''): StudioAttachmentFormat | null {
  const lower = fileName.trim().toLowerCase();
  const mime = mimeType.trim().toLowerCase();

  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (lower.endsWith('.csv') || mime === 'text/csv' || mime === 'application/csv') return 'csv';
  if (lower.endsWith('.txt') || lower.endsWith('.md') || mime.startsWith('text/plain')) return 'txt';
  return null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)));
}

export function extractTextFromDocxXml(xml: string): string {
  // Replace paragraph & row boundaries with newlines, cell boundaries with tabs
  const structured = xml
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<w:tab[^>]*\/>/g, '\t');

  const stripped = structured.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const parts: string[] = [];

  const headerFiles = Object.keys(zip.files)
    .filter((name) => /^word\/header\d*\.xml$/i.test(name))
    .sort();
  for (const hName of headerFiles) {
    const hXml = await zip.files[hName]?.async('string');
    if (hXml) {
      const hText = extractTextFromDocxXml(hXml);
      if (hText) parts.push(hText);
    }
  }

  const docFile = zip.files['word/document.xml'];
  if (docFile) {
    const docXml = await docFile.async('string');
    const bodyText = extractTextFromDocxXml(docXml);
    if (bodyText) parts.push(bodyText);
  }

  const footerFiles = Object.keys(zip.files)
    .filter((name) => /^word\/footer\d*\.xml$/i.test(name))
    .sort();
  for (const fName of footerFiles) {
    const fXml = await zip.files[fName]?.async('string');
    if (fXml) {
      const fText = extractTextFromDocxXml(fXml);
      if (fText) parts.push(fText);
    }
  }

  return parts.join('\n\n').trim();
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function parseStudioFile(file: File): Promise<StudioAttachment> {
  const format = detectStudioFormat(file.name, file.type);
  if (!format) {
    throw new Error(
      `Unsupported format for "${file.name}". Accepted formats: PDF, DOCX, TXT, CSV.`
    );
  }
  if (file.size > MAX_STUDIO_FILE_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the ${Math.round(MAX_STUDIO_FILE_BYTES / (1024 * 1024))} MB limit.`
    );
  }

  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mimeType =
    file.type ||
    (format === 'pdf'
      ? 'application/pdf'
      : format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : format === 'csv'
          ? 'text/csv'
          : 'text/plain');

  if (format === 'txt' || format === 'csv') {
    const text = (await file.text()).slice(0, 28_000);
    return {
      id,
      name: file.name,
      format,
      mimeType,
      sizeBytes: file.size,
      extractedText: text,
      previewSnippet: text.slice(0, 220),
    };
  }

  const buffer = await file.arrayBuffer();

  if (format === 'docx') {
    const extracted = (await extractTextFromDocxBuffer(buffer)).slice(0, 28_000);
    return {
      id,
      name: file.name,
      format,
      mimeType,
      sizeBytes: file.size,
      extractedText: extracted || `[Word Document "${file.name}" imported]`,
      previewSnippet: (extracted || file.name).slice(0, 220),
    };
  }

  // PDF: send base64 for multimodal Gemini analysis
  const base64Data = arrayBufferToBase64(buffer);
  return {
    id,
    name: file.name,
    format: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    base64Data,
    previewSnippet: `PDF Document · ${formatFileSize(file.size)}`,
  };
}
