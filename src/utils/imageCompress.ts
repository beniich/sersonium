import type { IngestionAttachment } from '../data/ingestionSchemas';

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const ALLOWED_EXTRACT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
export const MAX_PHOTO_ATTACHMENTS = 4;
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB before compression

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Unable to read file ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export async function compressFieldPhoto(
  file: File,
  maxEdgePx = 1400,
  quality = 0.78
): Promise<IngestionAttachment> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mime)) {
    throw new Error('Only JPEG, PNG, and WebP photos are supported.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Photo is too large (15 MB maximum before compression).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  let finalDataUrl = rawDataUrl;
  let finalMime = mime;

  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Unreadable image'));
        el.src = rawDataUrl;
      });

      const scale = Math.min(1, maxEdgePx / Math.max(img.width || 1, img.height || 1));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        if (compressed.length < rawDataUrl.length || scale < 1) {
          finalDataUrl = compressed;
          finalMime = 'image/jpeg';
        }
      }
    } catch {
      // Keep original data URL if canvas resize fails
    }
  }

  const approxBytes = Math.round((stripDataUrlPrefix(finalDataUrl).length * 3) / 4);
  if (approxBytes > 1.8 * 1024 * 1024) {
    throw new Error('Photo remains too large after compression (1.8 MB max).');
  }

  return {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name.slice(0, 120),
    mimeType: finalMime,
    sizeBytes: approxBytes,
    dataUrl: finalDataUrl,
    capturedAt: new Date().toISOString(),
  };
}

export async function prepareDocumentForAiExtraction(file: File): Promise<{
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  base64Data: string;
}> {
  const mime = file.type.toLowerCase() || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
  if (!ALLOWED_EXTRACT_MIMES.has(mime)) {
    throw new Error('Unsupported format for AI extraction. Choose a PDF or photo (JPEG, PNG, WebP).');
  }

  if (ALLOWED_IMAGE_MIMES.has(mime)) {
    const compressed = await compressFieldPhoto(file, 1600, 0.82);
    return {
      name: compressed.name,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      dataUrl: compressed.dataUrl,
      base64Data: stripDataUrlPrefix(compressed.dataUrl),
    };
  }

  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('The PDF document exceeds the 5 MB limit.');
  }
  const dataUrl = await readFileAsDataUrl(file);
  return {
    name: file.name.slice(0, 120),
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    dataUrl,
    base64Data: stripDataUrlPrefix(dataUrl),
  };
}

export function triggerTextDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
