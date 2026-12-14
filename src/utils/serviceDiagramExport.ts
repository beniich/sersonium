import type { DiagramGlyph, DiagramMotif, ServiceDiagramSpec } from '../data/serviceDiagrams';

export interface DiagramThemePalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  processSurface: string;
  border: string;
  processBorder: string;
  gridDot: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  inputTint: string;
  outputTint: string;
  connector: string;
}

export function getDiagramPalette(theme: 'light' | 'dark'): DiagramThemePalette {
  if (theme === 'dark') {
    return {
      bg: '#111317',
      surface: '#1a1c20',
      surfaceAlt: '#14161a',
      processSurface: '#231914',
      border: 'rgba(255,255,255,0.10)',
      processBorder: 'rgba(234,88,12,0.55)',
      gridDot: 'rgba(255,255,255,0.07)',
      textPrimary: '#F8FAFC',
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      accent: '#EA580C',
      accentSoft: 'rgba(234,88,12,0.16)',
      inputTint: '#38BDF8',
      outputTint: '#34D399',
      connector: '#64748B',
    };
  }

  return {
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F5F9',
    processSurface: '#FFF7F3',
    border: 'rgba(15,23,42,0.10)',
    processBorder: 'rgba(234,88,12,0.45)',
    gridDot: 'rgba(15,23,42,0.08)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    accent: '#EA580C',
    accentSoft: 'rgba(234,88,12,0.10)',
    inputTint: '#0284C7',
    outputTint: '#059669',
    connector: '#94A3B8',
  };
}

/**
 * Pure geometric paths normalized inside a 24x24 viewBox for both React JSX
 * artwork and standalone SVG/PNG export serialization.
 */
export const DIAGRAM_GLYPH_PATHS: Record<DiagramGlyph, string[]> = {
  'input-doc': [
    'M6 3h8l4 4v14H6V3z',
    'M14 3v4h4',
    'M9 11h6',
    'M9 15h4',
  ],
  'input-qr': [
    'M4 4h6v6H4z',
    'M14 4h6v6h-6z',
    'M4 14h6v6H4z',
    'M14 14h2v2h-2z',
    'M18 14h2v6h-4v-2',
  ],
  'input-sensor': [
    'M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
    'M8.5 8.5a5 5 0 0 0 0 7',
    'M15.5 8.5a5 5 0 0 1 0 7',
    'M5.5 5.5a9 9 0 0 0 0 13',
    'M18.5 5.5a9 9 0 0 1 0 13',
  ],
  'input-ticket': [
    'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7z',
    'M10 9v6',
    'M14 11h3',
  ],
  'input-prompt': [
    'M4 5h16v11H8l-4 3V5z',
    'M8 9h8',
    'M8 12h5',
  ],
  'input-sliders': [
    'M4 7h16',
    'M4 12h16',
    'M4 17h16',
    'M9 5v4',
    'M15 10v4',
    'M11 15v4',
  ],
  'input-user': [
    'M12 8m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0',
    'M5 20a7 7 0 0 1 14 0',
  ],
  'process-ai': [
    'M12 3l2.2 5.3L19.5 10l-5.3 2.2L12 17.5l-2.2-5.3L4.5 10l5.3-1.7z',
    'M18 16l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z',
  ],
  'process-flow': [
    'M5 6h5v5H5z',
    'M14 13h5v5h-5z',
    'M10 8.5h4.5a2 2 0 0 1 2 2V13',
    'M7.5 11v4.5a2 2 0 0 0 2 2H14',
  ],
  'process-twin': [
    'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z',
    'M12 12l8-4.5',
    'M12 12v9',
    'M12 12L4 7.5',
  ],
  'process-audit': [
    'M10.5 10.5m-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0',
    'M14.5 14.5L20 20',
    'M8.5 10.5l1.5 1.5 3-3',
  ],
  'process-calc': [
    'M5 4h14v16H5z',
    'M8 8h8',
    'M8 12h2',
    'M12 12h2',
    'M16 12h0.5',
    'M8 16h2',
    'M12 16h4',
  ],
  'process-shield': [
    'M12 3l7 3v5c0 4.8-3 8.4-7 10-4-1.6-7-5.2-7-10V6l7-3z',
    'M9.5 12l2 2 3.5-3.5',
  ],
  'output-report': [
    'M6 3h9l3 3v15H6V3z',
    'M9 15v-3',
    'M12 15v-5',
    'M15 15v-2',
  ],
  'output-stock': [
    'M4 8l8-4 8 4v9l-8 4-8-4V8z',
    'M4 8l8 4 8-4',
    'M12 12v9',
  ],
  'output-sla': [
    'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0',
    'M8.5 12.5l2.3 2.3 4.7-4.8',
  ],
  'output-kpi': [
    'M4 19h16',
    'M6 15l4-4 3 3 5-6',
    'M15 8h3v3',
  ],
  'output-team': [
    'M9 9m-2.8 0a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0',
    'M15.5 10.2m-2.2 0a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0',
    'M4.5 18.5a4.8 4.8 0 0 1 9 0',
    'M13.5 18.5a4 4 0 0 1 6 0',
  ],
  'output-unlock': [
    'M6 11h12v9H6z',
    'M8.5 11V7.8a3.5 3.5 0 0 1 6.7-1.3',
    'M12 14.5v2',
  ],
};

export const DIAGRAM_MOTIF_LABELS: Record<DiagramMotif, string> = {
  orchestration: 'Orchestration IA',
  workflow: 'Automatisation',
  telemetry: 'Télémétrie SLA',
  twin3d: 'Topologie 3D',
  inventory: 'Flux Logistique',
  claims: 'Cycle CAFM',
  analytics: 'Analytique KPI',
  security: 'Gouvernance',
  access: 'Portail & Accès',
};

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeDiagramFilename(id: string): string {
  const cleaned = id
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'service-schema';
}

function wrapSvgLabel(text: string, maxChars: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
    if (lines.length === maxLines) {
      current = '';
      break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1).trimEnd()}…` : `${last}…`;
  }
  return lines;
}

function renderSvgGlyphPaths(
  glyph: DiagramGlyph,
  x: number,
  y: number,
  scale: number,
  stroke: string,
  strokeWidth = 1.8
): string {
  const paths = DIAGRAM_GLYPH_PATHS[glyph] ?? [];
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${paths
    .map((d) => `<path d="${d}" />`)
    .join('')}</g>`;
}

export function buildStandaloneServiceDiagramSvg(
  spec: ServiceDiagramSpec,
  theme: 'light' | 'dark'
): string {
  const p = getDiagramPalette(theme);
  const motifLabel = DIAGRAM_MOTIF_LABELS[spec.motif];
  const headerMeta = [spec.categoryLabel, motifLabel, spec.metaNote]
    .filter(Boolean)
    .join(' · ');

  const stages = [
    {
      node: spec.input,
      x: 56,
      tint: p.inputTint,
      cardFill: p.surface,
      cardBorder: p.border,
      badgeFill: p.surfaceAlt,
    },
    {
      node: spec.process,
      x: 356,
      tint: p.accent,
      cardFill: p.processSurface,
      cardBorder: p.processBorder,
      badgeFill: p.accentSoft,
    },
    {
      node: spec.output,
      x: 656,
      tint: p.outputTint,
      cardFill: p.surface,
      cardBorder: p.border,
      badgeFill: p.surfaceAlt,
    },
  ];

  const cardWidth = 248;
  const cardHeight = 262;
  const cardY = 124;

  const gridDots: string[] = [];
  for (let gx = 32; gx <= 928; gx += 32) {
    for (let gy = 28; gy <= 512; gy += 32) {
      gridDots.push(`<circle cx="${gx}" cy="${gy}" r="1" fill="${p.gridDot}" />`);
    }
  }

  const stageCards = stages
    .map(({ node, x, tint, cardFill, cardBorder, badgeFill }) => {
      const titleLines = wrapSvgLabel(node.fullTitle, 22, 2);
      const detailLines = wrapSvgLabel(node.detail, 31, 4);
      const detailStartY = titleLines.length > 1 ? cardY + 170 : cardY + 154;
      return `
  <g>
    <rect x="${x}" y="${cardY}" width="${cardWidth}" height="${cardHeight}" rx="16" fill="${cardFill}" stroke="${cardBorder}" stroke-width="1.25" />
    <text x="${x + 22}" y="${cardY + 32}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="${tint}">${escapeXml(node.code)} · ${escapeXml(node.roleLabel.toUpperCase())}</text>
    <rect x="${x + 22}" y="${cardY + 48}" width="44" height="44" rx="12" fill="${badgeFill}" stroke="${cardBorder}" stroke-width="1" />
    ${renderSvgGlyphPaths(node.glyph, x + 31, cardY + 57, 1.12, tint, 1.85)}
    ${titleLines
      .map(
        (line, idx) =>
          `<text x="${x + 22}" y="${cardY + 120 + idx * 20}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="16" font-weight="700" fill="${p.textPrimary}">${escapeXml(line)}</text>`
      )
      .join('')}
    ${detailLines
      .map(
        (line, idx) =>
          `<text x="${x + 22}" y="${detailStartY + idx * 17}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="12.2" font-weight="400" fill="${p.textSecondary}">${escapeXml(line)}</text>`
      )
      .join('')}
  </g>`;
    })
    .join('');

  const captionLines = wrapSvgLabel(spec.caption, 92, 2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540" role="img" aria-label="${escapeXml(spec.title)}">
  <rect width="960" height="540" rx="20" fill="${p.bg}" />
  <g>${gridDots.join('')}</g>

  <!-- Header -->
  <text x="56" y="54" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="12" font-weight="600" fill="${p.accent}">${escapeXml(headerMeta)}</text>
  <text x="56" y="84" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="24" font-weight="700" fill="${p.textPrimary}">${escapeXml(spec.title)}</text>
  <line x1="56" y1="104" x2="904" y2="104" stroke="${p.border}" stroke-width="1" />

  <!-- Flow Connectors -->
  <line x1="304" y1="253" x2="350" y2="253" stroke="${p.accent}" stroke-width="2" stroke-dasharray="4 4" />
  <polygon points="354,253 345,248 345,258" fill="${p.accent}" />
  <line x1="604" y1="253" x2="650" y2="253" stroke="${p.outputTint}" stroke-width="2" stroke-dasharray="4 4" />
  <polygon points="654,253 645,248 645,258" fill="${p.outputTint}" />

  ${stageCards}

  <!-- Footer Caption -->
  <line x1="56" y1="414" x2="904" y2="414" stroke="${p.border}" stroke-width="1" />
  <text x="56" y="444" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="600" fill="${p.textMuted}">FLUX OPÉRATIONNEL · ENTRÉE → TRAITEMENT → RÉSULTAT CLÉ</text>
  ${captionLines
    .map(
      (line, idx) =>
        `<text x="56" y="${470 + idx * 20}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="14" font-weight="500" fill="${p.textSecondary}">${escapeXml(line)}</text>`
    )
    .join('')}
  <text x="904" y="508" text-anchor="end" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="11.5" font-weight="600" fill="${p.textMuted}">SENSORIUM CAFM</text>
</svg>`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadServiceDiagramSvg(
  spec: ServiceDiagramSpec,
  theme: 'light' | 'dark'
): string {
  const svgString = buildStandaloneServiceDiagramSvg(spec, theme);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `schema-${sanitizeDiagramFilename(spec.id)}-${dateStamp}.svg`;
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function downloadServiceDiagramPng(
  spec: ServiceDiagramSpec,
  theme: 'light' | 'dark'
): Promise<string> {
  const svgString = buildStandaloneServiceDiagramSvg(spec, theme);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `schema-${sanitizeDiagramFilename(spec.id)}-${dateStamp}.png`;

  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG rasterization failed.'));
      image.src = svgUrl;
    });

    const scale = 2;
    const width = 960 * scale;
    const height = 540 * scale;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable.');
    }

    const palette = getDiagramPalette(theme);
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG encoding failed.'));
      }, 'image/png');
    });

    triggerBlobDownload(pngBlob, filename);
    return filename;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
