import React, { useEffect, useState } from 'react';
import { Download, ImageDown, X } from 'lucide-react';
import type { ServiceDiagramSpec } from '../../data/serviceDiagrams';
import { resolveServiceImageFromDiagramSpec } from '../../data/serviceImages';
import {
  DIAGRAM_MOTIF_LABELS,
  downloadServiceDiagramPng,
  downloadServiceDiagramSvg,
  sanitizeDiagramFilename,
} from '../../utils/serviceDiagramExport';
import { ServiceDiagramArtwork } from './ServiceDiagramArtwork';

interface ServiceDiagramModalProps {
  spec: ServiceDiagramSpec | null;
  isDark: boolean;
  onClose: () => void;
}

export function ServiceDiagramModal({ spec, isDark, onClose }: ServiceDiagramModalProps) {
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [modalImgFailed, setModalImgFailed] = useState(false);

  useEffect(() => {
    if (!spec) return;
    setExportNotice(null);
    setModalImgFailed(false);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [spec, onClose]);

  if (!spec) return null;

  const theme = isDark ? 'dark' : 'light';
  const motifLabel = DIAGRAM_MOTIF_LABELS[spec.motif];
  const visual = resolveServiceImageFromDiagramSpec(spec);

  const handleDownloadSvg = () => {
    downloadServiceDiagramSvg(spec, theme);
    setExportNotice('Schéma SVG téléchargé');
  };

  const handleDownloadPng = async () => {
    if (isExportingPng) return;
    setIsExportingPng(true);
    try {
      await downloadServiceDiagramPng(spec, theme);
      setExportNotice('Schéma PNG haute définition téléchargé');
    } catch {
      setExportNotice('Impossible de générer le PNG sur ce navigateur');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleDownloadVisualImage = async () => {
    try {
      const response = await fetch(visual.src);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `visuel-${sanitizeDiagramFilename(spec.id)}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportNotice('Visuel du service téléchargé');
    } catch {
      setExportNotice('Impossible de télécharger le visuel');
    }
  };

  const stages = [spec.input, spec.process, spec.output];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-diagram-modal-title"
      data-testid="service-diagram-modal"
      data-diagram-id={spec.id}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1a1c20] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-4 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span>{spec.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{motifLabel}</span>
              {spec.metaNote && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{spec.metaNote}</span>
                </>
              )}
            </div>
            <h2
              id="service-diagram-modal-title"
              className="text-lg sm:text-xl font-bold tracking-tight text-[#111317] dark:text-white"
            >
              {spec.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="service-diagram-modal-close"
            aria-label="Fermer l’aperçu du schéma"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/[0.08] text-slate-500 hover:text-[#111317] dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* High-Resolution Service Illustration & Overview */}
        {!modalImgFailed && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#141619] p-3">
            <div className="sm:col-span-5 rounded-lg overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-900 relative min-h-[140px]">
              <img
                src={visual.src}
                alt={visual.alt}
                referrerPolicy="no-referrer"
                data-testid="service-diagram-modal-image"
                onError={() => setModalImgFailed(true)}
                className="w-full h-40 sm:h-full object-cover"
              />
              <span
                className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent pointer-events-none"
                aria-hidden="true"
              />
              <span className="absolute bottom-2 left-2.5 right-2.5 text-[11px] font-semibold text-white truncate drop-shadow-xs pointer-events-none">
                {visual.title}
              </span>
            </div>

            <div className="sm:col-span-7 flex flex-col justify-between gap-3 py-0.5">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono font-semibold text-[#EA580C]">
                  IDENTITÉ VISUELLE DU SERVICE
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {spec.caption}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {visual.alt}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDownloadVisualImage()}
                  data-testid="diagram-download-visual"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#1e2023] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[11px] font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ImageDown className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Télécharger le visuel</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Vector Flow Diagram */}
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] overflow-hidden bg-slate-50 dark:bg-[#111317]">
          <ServiceDiagramArtwork spec={spec} theme={theme} variant="full" />
        </div>

        {/* Detailed French Legend (Input -> Processing -> Key Result) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {stages.map((stage) => {
            const isProcess = stage.code === '02';
            return (
              <div
                key={stage.code}
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  isProcess
                    ? 'bg-[#FFF7F3] dark:bg-[#231914] border-[#EA580C]/40'
                    : 'bg-slate-50/70 dark:bg-[#141619] border-slate-200/80 dark:border-white/[0.08]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-mono font-semibold tabular-nums">
                  <span
                    className={
                      isProcess
                        ? 'text-[#EA580C]'
                        : stage.code === '01'
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    {stage.code} · {stage.roleLabel}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#111317] dark:text-white leading-snug">
                  {stage.fullTitle}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {stage.detail}
                </p>
              </div>
            );
          })}
        </div>

        {/* Caption & Export Footer */}
        <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {spec.caption}
            </p>
            {exportNotice && (
              <p
                role="status"
                data-testid="service-diagram-export-status"
                className="text-xs font-medium text-emerald-600 dark:text-emerald-400"
              >
                {exportNotice}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSvg}
              data-testid="diagram-download-svg"
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141619] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-xs font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
              <span>Schéma SVG</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPng()}
              disabled={isExportingPng}
              data-testid="diagram-download-png"
              className="px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isExportingPng ? 'Export PNG…' : 'Schéma PNG'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
