import JSZip from 'jszip';
import { NATIVE_TARGET_IDS } from '../data/ingestionSchemas';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 1000;
const MAX_XLSX_ENTRIES = 80;
const MAX_XLSX_UNCOMPRESSED_BYTES = 18 * 1024 * 1024; // 18 MB zip-bomb guard

export interface ParsedSpreadsheetSheet {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ParsedImportFile {
  format: 'csv' | 'xlsx' | 'json';
  fileName: string;
  sheets: ParsedSpreadsheetSheet[];
  detectedDelimiter?: string;
}

export function detectCsvDelimiter(sample: string): string {
  const firstLines = sample.split(/\r?\n/).slice(0, 5).filter((l) => l.trim().length > 0);
  if (firstLines.length === 0) return ';';
  const candidates = [';', ',', '\t'];
  let best = ';';
  let bestScore = -1;

  for (const delim of candidates) {
    let total = 0;
    let consistent = true;
    let prev = -1;
    for (const line of firstLines) {
      let count = 0;
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count += 1;
      }
      total += count;
      if (prev >= 0 && count !== prev) consistent = false;
      prev = count;
    }
    const score = total > 0 ? total * (consistent ? 2 : 1) : 0;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

export function parseCsvMatrix(text: string, delimiter?: string): {
  delimiter: string;
  matrix: string[][];
} {
  const cleaned = text.replace(/^\uFEFF/, '');
  const delim = delimiter ?? detectCsvDelimiter(cleaned);
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  return {
    delimiter: delim,
    matrix: matrix.filter((r) => r.some((c) => c.trim().length > 0)),
  };
}

function matrixToSheet(name: string, matrix: string[][]): ParsedSpreadsheetSheet {
  if (matrix.length === 0) {
    return { name, headers: [], rows: [] };
  }
  const rawHeaders = matrix[0];
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((raw, idx) => {
    const base = raw.trim() || `column_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rows: Record<string, string>[] = [];
  for (let r = 1; r < matrix.length && rows.length < MAX_IMPORT_ROWS + 1; r += 1) {
    const cells = matrix[r];
    if (!cells.some((c) => c.trim().length > 0)) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = (cells[c] ?? '').trim();
    }
    rows.push(obj);
  }

  return { name, headers, rows };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number.parseInt(dec, 10)));
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    const inner = match[1];
    const parts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      parts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(parts.join(''));
  }
  return strings;
}

function parseWorksheetXml(xml: string, sharedStrings: string[]): string[][] {
  const matrix: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowContent = rowMatch[1];
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    let sequentialCol = 0;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const refMatch = /\br="([^"]+)"/.exec(attrs);
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : sequentialCol;
      sequentialCol = colIdx + 1;
      if (colIdx > 200) continue; // guard absurd sparse columns

      while (cells.length <= colIdx) cells.push('');
      const cellType = typeMatch ? typeMatch[1] : '';

      if (cellType === 'inlineStr') {
        const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body);
        cells[colIdx] = tMatch ? decodeXmlEntities(tMatch[1]) : '';
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const raw = vMatch ? vMatch[1].trim() : '';
        if (cellType === 's') {
          const sIdx = Number.parseInt(raw, 10);
          cells[colIdx] = Number.isFinite(sIdx) ? sharedStrings[sIdx] ?? '' : '';
        } else if (cellType === 'b') {
          cells[colIdx] = raw === '1' ? 'true' : 'false';
        } else {
          cells[colIdx] = decodeXmlEntities(raw);
        }
      }
    }

    if (cells.some((c) => c.trim().length > 0)) {
      matrix.push(cells);
    }
    if (matrix.length > MAX_IMPORT_ROWS + 5) break;
  }

  return matrix;
}

export async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<ParsedSpreadsheetSheet[]> {
  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);
  if (entryNames.length > MAX_XLSX_ENTRIES) {
    throw new Error('The Excel workbook contains too many internal entries to process safely.');
  }

  let totalUncompressed = 0;
  const readZipText = async (filePath: string): Promise<string | null> => {
    const entry = zip.files[filePath];
    if (!entry || entry.dir) return null;
    const text = await entry.async('string');
    totalUncompressed += text.length * 2;
    if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
      throw new Error('The Excel workbook exceeds the maximum allowed uncompressed size.');
    }
    return text;
  };

  const sharedXml = await readZipText('xl/sharedStrings.xml');
  const sharedStrings = sharedXml ? parseSharedStrings(sharedXml) : [];

  // Map sheet names to worksheet XML paths via workbook.xml + rels
  const workbookXml = await readZipText('xl/workbook.xml');
  const relsXml = await readZipText('xl/_rels/workbook.xml.rels');

  const relMap = new Map<string, string>();
  if (relsXml) {
    const relRegex = /<Relationship\b([^>]*)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = relRegex.exec(relsXml)) !== null) {
      const attrs = m[1];
      const id = /\bId="([^"]+)"/.exec(attrs)?.[1];
      const target = /\bTarget="([^"]+)"/.exec(attrs)?.[1];
      if (id && target) {
        const normalized = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.?\//, '')}`;
        relMap.set(id, normalized);
      }
    }
  }

  const sheetSpecs: Array<{ name: string; path: string }> = [];
  if (workbookXml) {
    const sheetRegex = /<sheet\b([^>]*)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = sheetRegex.exec(workbookXml)) !== null) {
      const attrs = m[1];
      const name = decodeXmlEntities(/\bname="([^"]+)"/.exec(attrs)?.[1] ?? `Sheet ${sheetSpecs.length + 1}`);
      const rId = /\br:id="([^"]+)"/.exec(attrs)?.[1];
      const targetPath = rId ? relMap.get(rId) : undefined;
      if (targetPath && zip.files[targetPath]) {
        sheetSpecs.push({ name, path: targetPath });
      }
    }
  }

  if (sheetSpecs.length === 0) {
    const fallbackPaths = entryNames
      .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
      .sort();
    fallbackPaths.forEach((p, idx) => sheetSpecs.push({ name: `Sheet ${idx + 1}`, path: p }));
  }

  const sheets: ParsedSpreadsheetSheet[] = [];
  for (const spec of sheetSpecs.slice(0, 12)) {
    const xml = await readZipText(spec.path);
    if (!xml) continue;
    const matrix = parseWorksheetXml(xml, sharedStrings);
    sheets.push(matrixToSheet(spec.name, matrix));
  }

  if (sheets.length === 0) {
    throw new Error('No usable worksheet found in this Excel (.xlsx) file.');
  }
  return sheets;
}

export function parseJsonImportText(text: string): ParsedSpreadsheetSheet {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  const parsed = JSON.parse(cleaned) as unknown;
  let list: unknown[] | null = null;

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const wrapped = obj.records ?? obj.rows ?? obj.items ?? obj.data;
    if (Array.isArray(wrapped)) list = wrapped;
    else list = [obj];
  }

  if (!list || list.length === 0) {
    throw new Error('The JSON file contains no records.');
  }

  const headerSet = new Set<string>();
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < list.length && rows.length < MAX_IMPORT_ROWS + 1; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      headerSet.add(k);
      if (v === null || v === undefined) flat[k] = '';
      else if (typeof v === 'object') flat[k] = JSON.stringify(v);
      else flat[k] = String(v);
    }
    rows.push(flat);
  }

  if (rows.length === 0) {
    throw new Error('The JSON file must contain a list of key/value objects.');
  }

  return {
    name: 'JSON',
    headers: Array.from(headerSet),
    rows,
  };
}

export async function parseImportFile(file: File): Promise<ParsedImportFile> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error(`The file exceeds the ${Math.round(MAX_IMPORT_FILE_BYTES / (1024 * 1024))} MB limit.`);
  }
  const lower = file.name.trim().toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const { delimiter, matrix } = parseCsvMatrix(text);
    return {
      format: 'csv',
      fileName: file.name,
      detectedDelimiter: delimiter,
      sheets: [matrixToSheet('CSV', matrix)],
    };
  }
  if (lower.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    const sheets = await parseXlsxBuffer(buffer);
    return {
      format: 'xlsx',
      fileName: file.name,
      sheets,
    };
  }
  if (lower.endsWith('.json')) {
    const text = await file.text();
    return {
      format: 'json',
      fileName: file.name,
      sheets: [parseJsonImportText(text)],
    };
  }
  throw new Error('Unsupported format. Use a CSV, Excel (.xlsx), or JSON file.');
}

export function applyColumnMapping(
  rows: Record<string, string>[],
  mapping: Record<string, string>,
  keepUnmapped = false
): Record<string, unknown>[] {
  const mappedSources = new Set(Object.values(mapping).filter(Boolean));
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [fieldKey, sourceHeader] of Object.entries(mapping)) {
      if (!sourceHeader) continue;
      out[fieldKey] = row[sourceHeader] ?? '';
    }
    if (keepUnmapped) {
      for (const [header, val] of Object.entries(row)) {
        if (!mappedSources.has(header) && val !== '') {
          out[header] = val;
        }
      }
    }
    return out;
  });
}

export interface ResolvedQrFieldIntent {
  kind: 'inventory' | 'asset' | 'service' | 'unknown';
  suggestedTargetId: string;
  prefill: Record<string, string>;
  label: string;
}

export function parseQrFieldPayload(
  rawText: string,
  knownSkus: string[] = []
): ResolvedQrFieldIntent {
  const cleaned = rawText.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!cleaned) {
    return { kind: 'unknown', suggestedTargetId: NATIVE_TARGET_IDS.CAFM_CLAIMS, prefill: {}, label: '' };
  }

  // Try URL query extraction (e.g. ?sku=..., ?asset=..., ?service=...)
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const url = new URL(cleaned);
      const sku = url.searchParams.get('sku')?.trim();
      const asset = (url.searchParams.get('asset') || url.searchParams.get('assetTag'))?.trim();
      const service = url.searchParams.get('service')?.trim();
      if (sku) {
        return {
          kind: 'inventory',
          suggestedTargetId: NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS,
          prefill: { sku: sku.toUpperCase() },
          label: `Part ${sku.toUpperCase()}`,
        };
      }
      if (service) {
        return {
          kind: 'service',
          suggestedTargetId: service.startsWith('service:') ? service : `service:${service}`,
          prefill: {},
          label: `Service ${service}`,
        };
      }
      if (asset) {
        return {
          kind: 'asset',
          suggestedTargetId: NATIVE_TARGET_IDS.CAFM_CLAIMS,
          prefill: { assetTag: asset.toUpperCase() },
          label: `Equipment ${asset.toUpperCase()}`,
        };
      }
    } catch {
      // fall through
    }
  }

  // Explicit prefixed payloads: SKU:..., AST:..., SVC:..., service:...
  const upper = cleaned.toUpperCase();
  if (upper.startsWith('SKU:') || upper.startsWith('SKU-')) {
    const val = cleaned.slice(4).trim().toUpperCase();
    return {
      kind: 'inventory',
      suggestedTargetId: NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS,
      prefill: { sku: val || upper },
      label: `Part ${val || upper}`,
    };
  }
  if (cleaned.toLowerCase().startsWith('service:') || cleaned.toLowerCase().startsWith('svc:')) {
    const svcId = cleaned.replace(/^(service|svc):/i, '').trim();
    return {
      kind: 'service',
      suggestedTargetId: `service:${svcId}`,
      prefill: {},
      label: `Service ${svcId}`,
    };
  }
  if (knownSkus.some((s) => s.toUpperCase() === upper)) {
    return {
      kind: 'inventory',
      suggestedTargetId: NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS,
      prefill: { sku: upper },
      label: `Part ${upper}`,
    };
  }
  if (/^(AST|EQP|CTA|AHU|TGBT|PMP|ASC)[-_/]/i.test(cleaned)) {
    return {
      kind: 'asset',
      suggestedTargetId: NATIVE_TARGET_IDS.FIELD_INTERVENTIONS,
      prefill: { assetTag: upper },
      label: `Equipment ${upper}`,
    };
  }

  return {
    kind: 'unknown',
    suggestedTargetId: NATIVE_TARGET_IDS.CAFM_CLAIMS,
    prefill: { assetTag: cleaned.slice(0, 64) },
    label: cleaned.slice(0, 64),
  };
}
