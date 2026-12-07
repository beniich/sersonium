import type { StudioAttachment, StudioFileType } from '../types/agent';

export const STUDIO_MAX_FILES = 12;
export const STUDIO_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const STUDIO_MAX_TOTAL_BYTES = 18 * 1024 * 1024; // 18 MB total
export const STUDIO_MAX_TEXT_CHARS = 45_000;

const ALLOWED_EXTENSIONS: Record<string, StudioFileType> = {
  pdf: 'pdf',
  docx: 'docx',
  txt: 'txt',
  csv: 'csv',
};

const ALLOWED_MIME_MAP: Record<StudioFileType, string[]> = {
  pdf: ['application/pdf', 'application/x-pdf', 'application/octet-stream', ''],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    '',
  ],
  txt: ['text/plain', 'text/markdown', 'application/octet-stream', ''],
  csv: [
    'text/csv',
    'application/csv',
    'text/x-csv',
    'application/x-csv',
    'application/vnd.ms-excel',
    'text/plain',
    'application/octet-stream',
    '',
  ],
};

export function sanitizeStudioFilename(name: string): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').trim();
  return base.slice(0, 140) || 'document';
}

export function detectStudioFileType(
  fileName: string,
  mimeType: string
): StudioFileType | null {
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() ?? '' : '';
  const typeFromExt = ALLOWED_EXTENSIONS[ext] ?? null;
  if (!typeFromExt) return null;

  const normalizedMime = (mimeType || '').toLowerCase().trim();
  const allowedMimes = ALLOWED_MIME_MAP[typeFromExt];
  if (normalizedMime && !allowedMimes.includes(normalizedMime)) {
    return null;
  }
  return typeFromExt;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Recursively collects all File objects from a DataTransfer (supports dropped folders!).
 */
export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) =>
      typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
    )
    .filter((entry): entry is FileSystemEntry => entry !== null);

  if (entries.length === 0) {
    return Array.from(dataTransfer.files ?? []);
  }

  const collected: File[] = [];

  const readEntry = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) => {
        fileEntry.file(resolve, reject);
      });
      collected.push(file);
      return;
    }

    if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const readAllBatch = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
            reader.readEntries(resolve, reject);
          });
          if (batch.length === 0) break;
          all.push(...batch);
        }
        return all;
      };
      const children = await readAllBatch();
      for (const child of children) {
        if (collected.length >= STUDIO_MAX_FILES * 3) break;
        await readEntry(child);
      }
    }
  };

  for (const entry of entries) {
    await readEntry(entry);
  }
  return collected;
}

/**
 * Lightweight browser-native DOCX text extractor (reads word/document.xml from ZIP archive).
 */
export async function extractDocxTextFromBuffer(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) {
      break;
    }

    const flags = view.getUint16(offset + 6, true);
    const compressionMethod = view.getUint16(offset + 8, true);
    let compressedSize = view.getUint32(offset + 18, true);
    const fileNameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;

    if (dataStart > bytes.length) break;

    const entryName = decoder.decode(bytes.subarray(nameStart, nameStart + fileNameLen));

    if ((flags & 0x08) !== 0 && compressedSize === 0) {
      let scan = dataStart;
      while (scan + 4 <= bytes.length) {
        if (
          bytes[scan] === 0x50 &&
          bytes[scan + 1] === 0x4b &&
          (bytes[scan + 2] === 0x03 || bytes[scan + 2] === 0x01 || bytes[scan + 2] === 0x07)
        ) {
          break;
        }
        scan += 1;
      }
      compressedSize = Math.max(0, scan - dataStart);
    }

    const dataEnd = Math.min(bytes.length, dataStart + compressedSize);

    if (entryName === 'word/document.xml') {
      const slice = bytes.subarray(dataStart, dataEnd);
      let xmlText = '';

      if (compressionMethod === 0) {
        xmlText = decoder.decode(slice);
      } else if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        await writer.write(slice);
        await writer.close();
        const decompressedBuf = await new Response(ds.readable).arrayBuffer();
        xmlText = decoder.decode(decompressedBuf);
      }

      if (xmlText) {
        return parseWordXmlToText(xmlText);
      }
      break;
    }

    offset = dataEnd;
    if ((flags & 0x08) !== 0 && offset + 16 <= bytes.length && view.getUint32(offset, true) === 0x08074b50) {
      offset += 16;
    }
  }

  return '';
}

function parseWordXmlToText(xmlText: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
    if (paragraphs.length === 0) {
      return (doc.documentElement?.textContent ?? '').replace(/\s+/g, ' ').trim();
    }
    const lines: string[] = [];
    for (const p of paragraphs) {
      const runs = Array.from(p.getElementsByTagName('w:t'));
      const text = runs.map((r) => r.textContent ?? '').join('');
      if (text.trim().length > 0) {
        lines.push(text.trim());
      }
    }
    return lines.join('\n').slice(0, STUDIO_MAX_TEXT_CHARS);
  } catch {
    return xmlText
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, STUDIO_MAX_TEXT_CHARS);
  }
}

export async function extractStudioAttachment(file: File): Promise<StudioAttachment> {
  const safeName = sanitizeStudioFilename(file.name);
  const fileType = detectStudioFileType(safeName, file.type);

  if (!fileType) {
    throw new Error(
      `Format non autorisé pour "${safeName}". Formats acceptés : PDF, DOCX, TXT, CSV.`
    );
  }

  if (file.size > STUDIO_MAX_FILE_BYTES) {
    throw new Error(
      `Le fichier "${safeName}" dépasse la limite de ${formatBytes(STUDIO_MAX_FILE_BYTES)}.`
    );
  }

  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (fileType === 'txt' || fileType === 'csv') {
    const text = (await file.text()).slice(0, STUDIO_MAX_TEXT_CHARS);
    return {
      id,
      name: safeName,
      fileType,
      mimeType: file.type || (fileType === 'csv' ? 'text/csv' : 'text/plain'),
      sizeBytes: file.size,
      extractedText: text,
    };
  }

  const buffer = await file.arrayBuffer();

  if (fileType === 'docx') {
    const extractedText = (await extractDocxTextFromBuffer(buffer)).slice(
      0,
      STUDIO_MAX_TEXT_CHARS
    );
    return {
      id,
      name: safeName,
      fileType: 'docx',
      mimeType:
        file.type ||
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: file.size,
      extractedText:
        extractedText ||
        `Document Word "${safeName}" (${formatBytes(file.size)}) importé.`,
    };
  }

  return {
    id,
    name: safeName,
    fileType: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    base64Data: arrayBufferToBase64(buffer),
  };
}

export async function extractStudioBatch(
  incomingFiles: File[],
  existingCount: number
): Promise<{
  attachments: StudioAttachment[];
  skipped: string[];
}> {
  const attachments: StudioAttachment[] = [];
  const skipped: string[] = [];

  for (const file of incomingFiles) {
    const safeName = sanitizeStudioFilename(file.name);
    const fileType = detectStudioFileType(safeName, file.type);
    if (!fileType) {
      skipped.push(safeName);
      continue;
    }
    if (existingCount + attachments.length >= STUDIO_MAX_FILES) {
      skipped.push(`${safeName} (limite ${STUDIO_MAX_FILES})`);
      continue;
    }
    try {
      const att = await extractStudioAttachment(file);
      attachments.push(att);
    } catch {
      skipped.push(safeName);
    }
  }

  return { attachments, skipped };
}
