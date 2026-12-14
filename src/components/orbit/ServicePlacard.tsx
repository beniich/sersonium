import React, { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronDown, Maximize2, X } from 'lucide-react';
import type {
  ServicePlacardActionId,
  ServicePlacardGuide,
  ServicePlacardSubService,
} from '../../data/servicePlacards';
import { getServiceIdentityMeta, type ServiceDiagramSpec } from '../../data/serviceDiagrams';
import { resolveServiceImageFromDiagramSpec } from '../../data/serviceImages';
import { ServiceDiagramArtwork } from './ServiceDiagramArtwork';

interface ServicePlacardProps {
  guide: ServicePlacardGuide;
  diagramSpec: ServiceDiagramSpec;
  isDark: boolean;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onHide: () => void;
  onOpenDiagram: () => void;
  onRunAction: (actionId: ServicePlacardActionId) => void;
  onSelectSubService: (subService: ServicePlacardSubService) => void;
}

export function ServicePlacard({
  guide,
  diagramSpec,
  isDark,
  isExpanded,
  onToggleExpanded,
  onHide,
  onOpenDiagram,
  onRunAction,
  onSelectSubService,
}: ServicePlacardProps) {
  const visual = resolveServiceImageFromDiagramSpec(diagramSpec);
  const identity = getServiceIdentityMeta(diagramSpec);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [visual.src]);

  return (
    <section
      aria-label={`Guide du module ${guide.title}`}
      data-testid="service-placard"
      data-placard-id={guide.id}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isExpanded) {
          onToggleExpanded();
        }
      }}
      className="w-full min-w-0 bg-white dark:bg-[#1e2023] border border-slate-200/90 dark:border-white/[0.08] rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none transition-colors"
    >
      {/* Compact 1-line minimalist header bar with top-right service identity image */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            data-testid="service-placard-title"
            title={guide.title}
            className="text-xs font-semibold text-[#111317] dark:text-white truncate sm:shrink-0 sm:max-w-[240px] lg:max-w-none"
          >
            {guide.title}
          </span>
          <span
            className="text-slate-300 dark:text-slate-600 shrink-0 hidden sm:inline"
            aria-hidden="true"
          >
            ·
          </span>
          <p
            data-testid="service-placard-summary"
            title={guide.summary}
            className="text-xs text-slate-600 dark:text-slate-300 truncate min-w-0 hidden sm:block"
          >
            {guide.summary}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onRunAction(guide.quickAction.actionId)}
            data-testid="service-placard-action-button"
            className="px-2.5 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{guide.quickAction.label}</span>
            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={isExpanded}
            data-testid="service-placard-toggle-details"
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Réduire' : 'Détails'}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                isExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <span
            className="hidden sm:inline-block w-px h-5 bg-slate-200/80 dark:bg-white/[0.08] mx-0.5 shrink-0"
            aria-hidden="true"
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenDiagram}
              data-testid="service-diagram-thumbnail"
              data-diagram-id={diagramSpec.id}
              aria-label={`Identifier et agrandir le service : ${diagramSpec.title}`}
              title={`${visual.title} — Cliquer pour agrandir le visuel et le schéma`}
              className="w-[96px] h-[40px] sm:w-[112px] sm:h-[44px] rounded-lg border border-slate-200/90 dark:border-white/[0.12] hover:border-[#EA580C] dark:hover:border-[#EA580C] overflow-hidden relative shrink-0 group transition-colors cursor-pointer bg-slate-100 dark:bg-[#141619] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]"
            >
              {imgFailed ? (
                <ServiceDiagramArtwork
                  spec={diagramSpec}
                  theme={isDark ? 'dark' : 'light'}
                  variant="mini"
                />
              ) : (
                <>
                  <img
                    src={visual.src}
                    alt={visual.alt}
                    referrerPolicy="no-referrer"
                    data-testid="service-placard-image"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <span
                    className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none"
                    aria-hidden="true"
                  />
                  <span className="absolute bottom-0.5 left-1.5 right-5 text-left font-mono text-[9px] font-bold tracking-wider text-white truncate drop-shadow-xs pointer-events-none">
                    {identity.codeLabel}
                  </span>
                </>
              )}
              <span
                className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded bg-black/55 backdrop-blur-[2px] border border-white/25 flex items-center justify-center text-white group-hover:bg-[#EA580C] group-hover:border-[#EA580C] transition-colors"
                aria-hidden="true"
              >
                <Maximize2 className="w-2 h-2" />
              </span>
            </button>

            <button
              type="button"
              onClick={onHide}
              data-testid="service-placard-hide-button"
              aria-label="Masquer le pancarte sur cette page"
              title="Masquer sur cette page (réouvrable via Aide)"
              className="w-7 h-7 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile summary line (shown cleanly below controls on very narrow screens) */}
      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 sm:hidden leading-snug">
        {guide.summary}
      </p>

      {/* Expandable Role Key Points & Sub-Services Drawer */}
      {isExpanded && (
        <div
          data-testid="service-placard-details"
          className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] grid grid-cols-1 lg:grid-cols-12 gap-3"
        >
          <div className="lg:col-span-5 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Points clés d’utilisation
            </div>
            <ol className="space-y-1">
              {guide.keyPoints.map((point, idx) => (
                <li
                  key={point}
                  className="text-xs text-slate-700 dark:text-slate-200 flex items-baseline gap-2 leading-snug"
                >
                  <span className="font-mono text-[11px] font-semibold text-[#EA580C] tabular-nums shrink-0">
                    0{idx + 1}.
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:col-span-7 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Sous-services &amp; modules liés ({guide.subServices.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {guide.subServices.map((sub) => {
                const interactive = Boolean(
                  sub.targetView || sub.actionId || sub.rubriqueId || sub.serviceId
                );
                const isActiveService = Boolean(
                  sub.serviceId && guide.id === `services:service:${sub.serviceId}`
                );
                return interactive ? (
                  <button
                    key={sub.serviceId ?? sub.label}
                    type="button"
                    onClick={() => onSelectSubService(sub)}
                    data-testid={
                      sub.serviceId ? `placard-subservice-${sub.serviceId}` : undefined
                    }
                    className={`text-left px-2.5 py-1.5 rounded-lg border transition cursor-pointer group ${
                      isActiveService
                        ? 'bg-[#FDF0EA] dark:bg-orange-950/30 border-[#EA580C]/50'
                        : 'bg-slate-50/80 dark:bg-[#141619] hover:bg-orange-50/60 dark:hover:bg-orange-950/20 border-slate-200/70 dark:border-white/[0.06] hover:border-[#EA580C]/40'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-[#111317] dark:text-white flex items-center justify-between gap-1.5">
                      <span className="truncate">{sub.label}</span>
                      <ArrowUpRight
                        className={`w-3 h-3 shrink-0 ${
                          isActiveService
                            ? 'text-[#EA580C]'
                            : 'text-slate-400 group-hover:text-[#EA580C]'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {sub.detail}
                    </div>
                  </button>
                ) : (
                  <div
                    key={sub.label}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50/80 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06]"
                  >
                    <div className="text-[11px] font-semibold text-[#111317] dark:text-white truncate">
                      {sub.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {sub.detail}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
