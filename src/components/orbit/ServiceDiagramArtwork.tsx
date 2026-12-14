import React from 'react';
import {
  getServiceIdentityMeta,
  type DiagramGlyph,
  type DiagramMotif,
  type ServiceDiagramSpec,
} from '../../data/serviceDiagrams';
import { DIAGRAM_GLYPH_PATHS, getDiagramPalette } from '../../utils/serviceDiagramExport';

interface ServiceDiagramArtworkProps {
  spec: ServiceDiagramSpec;
  theme: 'light' | 'dark';
  variant: 'mini' | 'full';
  className?: string;
}

function MotifBackdropSvg({
  motif,
  stroke,
}: {
  motif: DiagramMotif;
  stroke: string;
}) {
  switch (motif) {
    case 'orchestration':
      return (
        <g stroke={stroke} fill="none" opacity="0.22">
          <circle cx="204" cy="40" r="24" strokeWidth="1.3" strokeDasharray="4 3" />
          <circle cx="204" cy="40" r="12" strokeWidth="1.2" />
          <circle cx="182" cy="28" r="2.6" fill={stroke} />
          <circle cx="222" cy="52" r="2.6" fill={stroke} />
        </g>
      );
    case 'twin3d':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.4" strokeLinejoin="round" opacity="0.22">
          <path d="M204 14l20 11v24l-20 11-20-11V25l20-11z" />
          <path d="M204 36l20-11M204 36l-20-11M204 36v24" />
        </g>
      );
    case 'inventory':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.8" strokeLinecap="round" opacity="0.24">
          <path d="M180 24v-6h6M218 18h6v6M180 54v6h6M218 60h6v-6" />
          <rect x="193" y="30" width="8" height="8" rx="1.5" />
          <rect x="205" y="42" width="8" height="8" rx="1.5" />
        </g>
      );
    case 'telemetry':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" opacity="0.25">
          <path d="M168 44h14l7-14 8 24 8-18 6 8h16" />
        </g>
      );
    case 'workflow':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.5" strokeLinecap="round" opacity="0.24">
          <rect x="176" y="20" width="16" height="12" rx="3" />
          <rect x="206" y="46" width="16" height="12" rx="3" />
          <path d="M192 26h10a8 8 0 0 1 8 8v12" />
        </g>
      );
    case 'claims':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.3" opacity="0.20">
          <line x1="176" y1="24" x2="226" y2="24" />
          <line x1="176" y1="40" x2="226" y2="40" />
          <line x1="176" y1="56" x2="226" y2="56" />
          <line x1="194" y1="14" x2="194" y2="66" />
          <line x1="212" y1="14" x2="212" y2="66" />
        </g>
      );
    case 'security':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.6" strokeLinejoin="round" opacity="0.22">
          <path d="M204 16l18 7v14c0 12-7.5 21-18 25-10.5-4-18-13-18-25V23l18-7z" />
          <path d="M197 38l5 5 10-10" strokeLinecap="round" />
        </g>
      );
    case 'access':
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.5" strokeLinecap="round" opacity="0.22">
          <path d="M186 58V34a18 18 0 0 1 36 0v24" />
          <circle cx="204" cy="36" r="5" />
        </g>
      );
    case 'analytics':
    default:
      return (
        <g stroke={stroke} fill="none" strokeWidth="1.6" strokeLinecap="round" opacity="0.24">
          <rect x="180" y="42" width="8" height="16" rx="2" />
          <rect x="194" y="32" width="8" height="26" rx="2" />
          <rect x="208" y="20" width="8" height="38" rx="2" />
        </g>
      );
  }
}

function GlyphSvg({
  glyph,
  x,
  y,
  scale,
  stroke,
  strokeWidth = 1.8,
}: {
  glyph: DiagramGlyph;
  x: number;
  y: number;
  scale: number;
  stroke: string;
  strokeWidth?: number;
}) {
  const paths = DIAGRAM_GLYPH_PATHS[glyph] ?? [];
  return (
    <g
      transform={`translate(${x} ${y}) scale(${scale})`}
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map((d, idx) => (
        <path key={`${glyph}-${idx}`} d={d} />
      ))}
    </g>
  );
}

function wrapNodeLabel(text: string, maxChars = 19): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
    if (lines.length === 2) {
      current = '';
      break;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  return lines.slice(0, 2);
}

export function ServiceDiagramArtwork({
  spec,
  theme,
  variant,
  className = '',
}: ServiceDiagramArtworkProps) {
  const p = getDiagramPalette(theme);

  if (variant === 'mini') {
    const identity = getServiceIdentityMeta(spec);
    const accent = theme === 'dark' ? identity.accentDark : identity.accentLight;
    const soft = theme === 'dark' ? identity.softDark : identity.softLight;

    return (
      <svg
        viewBox="0 0 232 76"
        className={`w-full h-full block ${className}`}
        role="img"
        aria-hidden="true"
      >
        <rect width="232" height="76" fill={p.bg} />
        <MotifBackdropSvg motif={spec.motif} stroke={accent} />

        {/* Focal service emblem */}
        <rect
          x="10"
          y="11"
          width="52"
          height="54"
          rx="12"
          fill={soft}
          stroke={accent}
          strokeWidth="1.6"
        />
        <GlyphSvg
          glyph={spec.process.glyph}
          x={20}
          y={22}
          scale={1.32}
          stroke={accent}
          strokeWidth={2}
        />

        {/* Service identification label */}
        <text
          x="73"
          y="34"
          fontFamily="var(--font-mono), ui-monospace, system-ui, sans-serif"
          fontSize="16"
          fontWeight="700"
          letterSpacing="0.04em"
          fill={p.textPrimary}
        >
          {identity.codeLabel}
        </text>

        {/* Minimal 3-step flow indicator (Entrée → Traitement → Résultat) */}
        <line
          x1="77"
          y1="52"
          x2="122"
          y2="52"
          stroke={p.connector}
          strokeWidth="1.4"
          strokeDasharray="3 3"
          opacity="0.75"
        />
        <circle cx="77" cy="52" r="3.4" fill={p.inputTint} />
        <circle cx="99.5" cy="52" r="4" fill={accent} />
        <circle cx="122" cy="52" r="3.4" fill={p.outputTint} />
      </svg>
    );
  }

  const gridDots: Array<{ x: number; y: number }> = [];
  for (let gx = 28; gx <= 792; gx += 32) {
    for (let gy = 24; gy <= 236; gy += 32) {
      gridDots.push({ x: gx, y: gy });
    }
  }

  const stages = [
    {
      node: spec.input,
      x: 34,
      tint: p.inputTint,
      cardFill: p.surface,
      cardBorder: p.border,
      iconBg: p.surfaceAlt,
    },
    {
      node: spec.process,
      x: 294,
      tint: p.accent,
      cardFill: p.processSurface,
      cardBorder: p.processBorder,
      iconBg: p.accentSoft,
    },
    {
      node: spec.output,
      x: 554,
      tint: p.outputTint,
      cardFill: p.surface,
      cardBorder: p.border,
      iconBg: p.surfaceAlt,
    },
  ];

  return (
    <svg
      viewBox="0 0 820 260"
      className={`w-full h-auto block ${className}`}
      role="img"
      aria-label={`Schéma Entrée, Traitement et Résultat pour ${spec.title}`}
    >
      <rect width="820" height="260" rx="14" fill={p.bg} />
      <g>
        {gridDots.map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r="1" fill={p.gridDot} />
        ))}
      </g>

      {/* Connector 1 -> 2 */}
      <line
        x1="266"
        y1="130"
        x2="288"
        y2="130"
        stroke={p.accent}
        strokeWidth="2"
        strokeDasharray="4 4"
      />
      <polygon points="292,130 284,125.5 284,134.5" fill={p.accent} />

      {/* Connector 2 -> 3 */}
      <line
        x1="526"
        y1="130"
        x2="548"
        y2="130"
        stroke={p.outputTint}
        strokeWidth="2"
        strokeDasharray="4 4"
      />
      <polygon points="552,130 544,125.5 544,134.5" fill={p.outputTint} />

      {stages.map(({ node, x, tint, cardFill, cardBorder, iconBg }) => {
        const titleLines = wrapNodeLabel(node.shortTitle, 19);
        const subY = titleLines.length > 1 ? 198 : 182;
        return (
          <g key={node.code}>
            <rect
              x={x}
              y={32}
              width="232"
              height="196"
              rx="14"
              fill={cardFill}
              stroke={cardBorder}
              strokeWidth="1.25"
            />
            <text
              x={x + 20}
              y={60}
              fontFamily="var(--font-mono), ui-monospace, monospace"
              fontSize="11.5"
              fontWeight="700"
              fill={tint}
            >
              {node.code} · {node.roleLabel.toUpperCase()}
            </text>
            <rect
              x={x + 20}
              y={76}
              width="48"
              height="48"
              rx="12"
              fill={iconBg}
              stroke={cardBorder}
              strokeWidth="1"
            />
            <GlyphSvg glyph={node.glyph} x={x + 30} y={86} scale={1.18} stroke={tint} strokeWidth={1.85} />
            {titleLines.map((line, idx) => (
              <text
                key={`${node.code}-t-${idx}`}
                x={x + 20}
                y={154 + idx * 20}
                fontFamily="var(--font-display), system-ui, sans-serif"
                fontSize="15.5"
                fontWeight="700"
                fill={p.textPrimary}
              >
                {line}
              </text>
            ))}
            <text
              x={x + 20}
              y={subY}
              fontFamily="var(--font-sans), system-ui, sans-serif"
              fontSize="11.5"
              fontWeight="500"
              fill={p.textMuted}
            >
              {node.code === '01'
                ? 'Source & signal métier'
                : node.code === '02'
                  ? 'Moteur & règles actives'
                  : 'Sortie exploitable'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
