import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Baby,
  BellRing,
  Bike,
  Box,
  Car,
  CheckCircle2,
  Cpu,
  Navigation,
  PawPrint,
  Plus,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  FLEET_VEHICLE_TYPE_LABELS,
  type FleetVehicle,
  type FleetVehicleType,
} from '../../data/geoFlotte';
import {
  filterSolutionsByQuery,
  getSolutionStats,
  getSuggestedVehicleType,
  GPS_TRACKER_SOLUTIONS,
  type GpsSolutionId,
  type GpsTrackerSolution,
} from '../../data/gpsSolutions';
import carImg from '../../assets/images/gps_tracker_car_1798377324285.jpg';
import truckImg from '../../assets/images/gps_tracker_truck_1798377324316.jpg';
import motorcycleImg from '../../assets/images/gps_tracker_motorcycle_1798377324311.jpg';
import kidsImg from '../../assets/images/gps_tracker_kids_1798377326900.jpg';
import petImg from '../../assets/images/gps_tracker_pet_1798377325198.jpg';
import assetsImg from '../../assets/images/gps_tracker_assets_1798377325826.jpg';

const SOLUTION_MEDIA: Record<
  GpsSolutionId,
  {
    src: string;
    alt: string;
    fallbackClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  car: {
    src: carImg,
    alt: 'Modern sedan driving along an urban boulevard at dusk equipped for real-time car GPS tracking',
    fallbackClass: 'from-slate-700 to-slate-900',
    icon: Car,
  },
  truck: {
    src: truckImg,
    alt: 'Commercial freight semi-truck cruising on a highway at golden hour for fleet GPS tracking',
    fallbackClass: 'from-sky-800 to-slate-900',
    icon: Truck,
  },
  motorcycle: {
    src: motorcycleImg,
    alt: 'Matte-black street motorcycle parked beside a city promenade at dusk for discreet GPS recovery',
    fallbackClass: 'from-zinc-700 to-neutral-900',
    icon: Bike,
  },
  kids: {
    src: kidsImg,
    alt: 'Child wearing a compact navy-blue GPS safety smartwatch in a bright sunlit park',
    fallbackClass: 'from-emerald-700 to-slate-900',
    icon: Baby,
  },
  pet: {
    src: petImg,
    alt: 'Golden retriever outdoors at sunset wearing a collar with a lightweight GPS pet tracker capsule',
    fallbackClass: 'from-amber-700 to-slate-900',
    icon: PawPrint,
  },
  other: {
    src: assetsImg,
    alt: 'Rugged waterproof industrial GPS asset tracker bolted onto a brushed steel shipping container',
    fallbackClass: 'from-slate-600 to-zinc-900',
    icon: Box,
  },
};

type GroupFilter = 'All' | GpsTrackerSolution['categoryGroup'];
const GROUP_FILTERS: GroupFilter[] = ['All', 'Vehicles', 'Heavy Fleet', 'Personal Safety', 'Assets'];

interface SolutionPhotoProps {
  solutionId: GpsSolutionId;
  className?: string;
}

function SolutionPhoto({ solutionId, className = '' }: SolutionPhotoProps) {
  const [failed, setFailed] = useState(false);
  const media = SOLUTION_MEDIA[solutionId];
  const Icon = media.icon;

  if (failed) {
    return (
      <div
        className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${media.fallbackClass} text-white/85 ${className}`}
        role="img"
        aria-label={media.alt}
      >
        <Icon className="h-12 w-12" />
      </div>
    );
  }

  return (
    <img
      src={media.src}
      alt={media.alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`h-full w-full object-cover ${className}`}
      loading="eager"
    />
  );
}

interface FleetSolutionsTabProps {
  vehicles: FleetVehicle[];
  isAdmin: boolean;
  onFilterMapByType: (vehicleType: FleetVehicleType) => void;
  onRegisterTracker: (vehicleType: FleetVehicleType) => void;
}

export function FleetSolutionsTab({
  vehicles,
  isAdmin,
  onFilterMapByType,
  onRegisterTracker,
}: FleetSolutionsTabProps) {
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('All');
  const [activeSolution, setActiveSolution] = useState<GpsTrackerSolution | null>(null);

  useEffect(() => {
    if (!activeSolution) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSolution(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSolution]);

  const filteredSolutions = useMemo(() => {
    const byQuery = filterSolutionsByQuery(GPS_TRACKER_SOLUTIONS, query);
    if (groupFilter === 'All') return byQuery;
    return byQuery.filter((item) => item.categoryGroup === groupFilter);
  }, [query, groupFilter]);

  const statsById = useMemo(() => {
    const map = new Map<GpsSolutionId, ReturnType<typeof getSolutionStats>>();
    for (const item of GPS_TRACKER_SOLUTIONS) {
      map.set(item.id, getSolutionStats(item, vehicles));
    }
    return map;
  }, [vehicles]);

  const totalMappedUnits = useMemo(() => {
    let sum = 0;
    for (const s of statsById.values()) sum += s.totalUnits;
    return sum;
  }, [statsById]);

  const activeCategories = useMemo(() => {
    let count = 0;
    for (const s of statsById.values()) {
      if (s.totalUnits > 0) count += 1;
    }
    return count;
  }, [statsById]);

  const activeStats = activeSolution ? statsById.get(activeSolution.id) : null;

  return (
    <div className="space-y-5" data-testid="geoflotte-solutions-tab">
      {/* Header & Summary */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            GPS Tracking Solutions
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
            Monitor vehicles, two-wheelers, loved ones, pets, and valuable equipment inside one
            unified platform. Select any category to inspect specifications, alerts, and deployment
            options.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          <span className="font-semibold text-slate-900 dark:text-white">6 categories</span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-slate-900 dark:text-white">{activeCategories}</strong> active in
            fleet
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-slate-900 dark:text-white">{totalMappedUnits}</strong> linked
            units
          </span>
        </div>
      </div>

      {/* Search & Group Filter Toolbar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 px-3 py-2.5">
        <div className="relative flex-1 min-w-0 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trackers, alerts, or use cases..."
            aria-label="Search GPS tracking solutions"
            data-testid="solutions-search-input"
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#EA580C] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Solution categories">
          {GROUP_FILTERS.map((group) => {
            const active = groupFilter === group;
            return (
              <button
                key={group}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGroupFilter(group)}
                className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
              >
                {group}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Grid */}
      {filteredSolutions.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/60 dark:bg-[#16181d]/60 px-6 py-12 text-center">
          <Search className="h-7 w-7 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            No matching GPS solutions
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Try clearing your search or switching back to all categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setGroupFilter('All');
            }}
            className="mt-4 whitespace-nowrap shrink-0 rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c2410c] transition cursor-pointer"
          >
            Show all solutions
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredSolutions.map((solution) => {
            const stats = statsById.get(solution.id) ?? {
              totalUnits: 0,
              movingUnits: 0,
              stoppedOrIdleUnits: 0,
              offlineUnits: 0,
            };
            const suggestedType = getSuggestedVehicleType(solution, vehicles);
            return (
              <article
                key={solution.id}
                data-testid={`solution-card-${solution.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#16181d] transition hover:border-[#EA580C]/50"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                  <SolutionPhoto
                    solutionId={solution.id}
                    className="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="uppercase tracking-wider">{solution.categoryGroup}</span>
                    <span aria-hidden="true">·</span>
                    {stats.totalUnits > 0 ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {stats.totalUnits} {stats.totalUnits === 1 ? 'unit' : 'units'}
                        {stats.movingUnits > 0 ? ` (${stats.movingUnits} moving)` : ''}
                      </span>
                    ) : (
                      <span>Ready to pair</span>
                    )}
                  </div>

                  <h3 className="mt-1.5 text-base font-bold tracking-tight text-slate-900 dark:text-white">
                    {solution.title}
                  </h3>

                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 flex-1">
                    {solution.shortDescription}
                  </p>

                  <div className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{solution.protectionRating}</span>
                    <span className="truncate text-right tabular-nums">{solution.updateIntervalLabel}</span>
                  </div>

                  <div className="mt-3.5 flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`solution-readmore-${solution.id}`}
                      onClick={() => setActiveSolution(solution)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#EA580C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#c2410c] transition cursor-pointer"
                    >
                      <span>Read More</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>

                    {stats.totalUnits > 0 ? (
                      <button
                        type="button"
                        onClick={() => onFilterMapByType(suggestedType)}
                        className="inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition cursor-pointer"
                        title={`Show ${FLEET_VEHICLE_TYPE_LABELS[suggestedType]} units on Live Map`}
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>Map</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRegisterTracker(solution.defaultVehicleType)}
                        disabled={!isAdmin}
                        title={
                          isAdmin
                            ? `Register a ${FLEET_VEHICLE_TYPE_LABELS[solution.defaultVehicleType]}`
                            : 'Admin access required to register a tracker'
                        }
                        className="inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Read More Detail Modal */}
      {activeSolution && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="solution-modal-title"
          data-testid="solution-detail-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSolution(null);
          }}
        >
          <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#16181d] shadow-2xl">
            {/* Hero Image */}
            <div className="relative h-40 sm:h-48 w-full shrink-0 overflow-hidden bg-slate-900">
              <SolutionPhoto solutionId={activeSolution.id} className="object-[center_45%]" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
              <button
                type="button"
                aria-label="Close details"
                data-testid="solution-modal-close"
                onClick={() => setActiveSolution(null)}
                className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute bottom-4 left-5 right-5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-white/80 tabular-nums">
                  <span className="uppercase tracking-wider">{activeSolution.categoryGroup}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeSolution.connectivity}</span>
                  {activeStats && activeStats.totalUnits > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-300">
                        {activeStats.totalUnits} linked · {activeStats.movingUnits} moving
                      </span>
                    </>
                  )}
                </div>
                <h3
                  id="solution-modal-title"
                  className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white"
                >
                  {activeSolution.title}
                </h3>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <p className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
                {activeSolution.longDescription}
              </p>

              {/* Live Fleet Summary Strip */}
              {activeStats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.06] dark:bg-white/[0.08]">
                  {[
                    { label: 'Linked units', value: activeStats.totalUnits, tone: 'text-slate-900 dark:text-white' },
                    { label: 'Moving', value: activeStats.movingUnits, tone: 'text-emerald-600 dark:text-emerald-400' },
                    { label: 'Idle / Stopped', value: activeStats.stoppedOrIdleUnits, tone: 'text-amber-600 dark:text-amber-400' },
                    { label: 'Offline', value: activeStats.offlineUnits, tone: 'text-rose-600 dark:text-rose-400' },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="bg-slate-50 dark:bg-[#1b1e24] px-3 py-2.5"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {stat.label}
                      </div>
                      <div className={`mt-0.5 text-base font-bold tabular-nums ${stat.tone}`}>
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Technical Specifications */}
              <div>
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Cpu className="h-3.5 w-3.5" />
                  <span>Technical Specifications</span>
                </h4>
                <dl className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 border-t border-black/[0.06] dark:border-white/[0.08] pt-2.5">
                  {activeSolution.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex items-baseline justify-between gap-3 border-b border-black/[0.05] dark:border-white/[0.06] pb-1.5 text-xs"
                    >
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0">{spec.label}</dt>
                      <dd className="text-right font-medium text-slate-900 dark:text-white tabular-nums">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Capabilities & Alerts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Key Capabilities</span>
                  </h4>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    {activeSolution.keyFeatures.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#EA580C]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <BellRing className="h-3.5 w-3.5 text-[#EA580C]" />
                    <span>Supported Alerts</span>
                  </h4>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    {activeSolution.alertTypes.map((alert) => (
                      <li key={alert} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" />
                        <span>{alert}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Use Cases & Compatible Hardware */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 border-t border-black/[0.06] dark:border-white/[0.08] pt-4">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Typical Applications
                  </h4>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {activeSolution.useCases.join(' · ')}
                  </p>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Compatible Trackers
                  </h4>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {activeSolution.hardwareExamples.join(' · ')}
                  </p>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-black/[0.08] dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#1b1e24] px-5 py-3.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveSolution(null)}
                className="whitespace-nowrap shrink-0 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#16181d] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
              >
                Close
              </button>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  data-testid="solution-modal-filter-map"
                  onClick={() => {
                    const targetType = getSuggestedVehicleType(activeSolution, vehicles);
                    setActiveSolution(null);
                    onFilterMapByType(targetType);
                  }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#16181d] px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.07] transition cursor-pointer"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>
                    Filter Live Map ({FLEET_VEHICLE_TYPE_LABELS[getSuggestedVehicleType(activeSolution, vehicles)]})
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="solution-modal-register"
                  disabled={!isAdmin}
                  title={isAdmin ? undefined : 'Admin access required to add a tracker'}
                  onClick={() => {
                    const targetType = activeSolution.defaultVehicleType;
                    setActiveSolution(null);
                    onRegisterTracker(targetType);
                  }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c2410c] transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Tracker / SIM</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
