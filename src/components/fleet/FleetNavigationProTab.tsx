import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  BookOpen,
  Car,
  CheckCircle2,
  Cloud,
  CloudRain,
  Download,
  Gauge,
  Globe,
  MoonStar,
  Mountain,
  Navigation,
  Radio,
  RefreshCw,
  Route,
  Search,
  Sparkles,
  Sun,
  Waves,
} from 'lucide-react';
import {
  createDefaultNavProConfig,
  ELEVATION_PROFILE_POINTS,
  NAV_PRO_CATEGORIES,
  NAV_PRO_FEATURES,
  OFFLINE_WEATHER_7_DAYS,
  type ContourInterval,
  type MapUpdateCadence,
  type NavProCategoryId,
  type NavProConfigState,
  type RouteColoringMode,
  type TerrainPalette,
  type Trace3dMetric,
} from '../../data/fleetNavigationPro';
import type { FleetVehicle } from '../../data/geoFlotte';

const STORAGE_KEY = 'sensorium_geoflotte_nav_pro_v1';

interface FleetNavigationProTabProps {
  vehicles: FleetVehicle[];
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

const CATEGORY_ICON: Record<NavProCategoryId, React.ComponentType<{ className?: string }>> = {
  navigation: Navigation,
  sync: Cloud,
  pro: Route,
  maps: Globe,
  topography: Mountain,
  vehicle: Car,
  travel: BookOpen,
  nautical: Anchor,
  astronomy: MoonStar,
};

const ROUTE_COLORING_LABELS: Array<{ id: RouteColoringMode; label: string; swatch: string }> = [
  { id: 'pente', label: 'Slope (%)', swatch: 'from-emerald-500 via-amber-500 to-rose-600' },
  { id: 'type_route', label: 'Road Type', swatch: 'from-sky-500 via-indigo-500 to-slate-600' },
  { id: 'surface', label: 'Surface', swatch: 'from-stone-400 via-amber-600 to-emerald-600' },
  { id: 'douceur', label: 'Smoothness', swatch: 'from-teal-400 via-cyan-500 to-blue-600' },
  { id: 'fermete', label: 'Firmness', swatch: 'from-lime-500 via-yellow-500 to-orange-600' },
];

const TRACE_3D_LABELS: Array<{ id: Trace3dMetric; label: string }> = [
  { id: 'altitude', label: 'Altitude (m)' },
  { id: 'vitesse', label: 'Speed (km/h)' },
  { id: 'hauteur_fixe', label: 'Fixed Height' },
  { id: 'frequence_cardiaque', label: 'Heart Rate (bpm)' },
  { id: 'cadence', label: 'Bike Cadence (rpm)' },
  { id: 'puissance', label: 'Power (W)' },
  { id: 'temperature', label: 'Temperature (°C)' },
];

export function FleetNavigationProTab({ vehicles, onNotify }: FleetNavigationProTabProps) {
  const [config, setConfig] = useState<NavProConfigState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<NavProConfigState>;
        const base = createDefaultNavProConfig();
        return {
          ...base,
          ...parsed,
          enabledFeatures: { ...base.enabledFeatures, ...(parsed.enabledFeatures ?? {}) },
          regions: Array.isArray(parsed.regions) && parsed.regions.length > 0 ? parsed.regions : base.regions,
        };
      }
    } catch {
      // ignore invalid storage
    }
    return createDefaultNavProConfig();
  });

  const [selectedCategory, setSelectedCategory] = useState<NavProCategoryId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncingCloud, setSyncingCloud] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  const activeCount = useMemo(
    () => NAV_PRO_FEATURES.filter((f) => config.enabledFeatures[f.id]).length,
    [config.enabledFeatures]
  );

  const filteredFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return NAV_PRO_FEATURES.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  const leadVehicle = vehicles[0];
  const liveSpeedKmh = leadVehicle?.speedKmh ?? 0;
  const obdRpm = leadVehicle ? Math.round(1100 + liveSpeedKmh * 28) : 0;
  const obdFuelL100 = leadVehicle ? Number((5.2 + liveSpeedKmh * 0.032).toFixed(1)) : 0;

  const toggleFeature = (id: string) => {
    setConfig((prev) => {
      const next = !prev.enabledFeatures[id];
      return {
        ...prev,
        enabledFeatures: { ...prev.enabledFeatures, [id]: next },
      };
    });
  };

  const handleToggleRegion = (regionId: string) => {
    setConfig((prev) => {
      const nextRegions = prev.regions.map((r) => {
        if (r.id !== regionId) return r;
        const downloaded = !r.downloaded;
        return {
          ...r,
          downloaded,
          lastUpdated: downloaded ? 'Downloaded · Up to date' : 'Available',
        };
      });
      const target = nextRegions.find((r) => r.id === regionId);
      if (target) {
        onNotify(
          'success',
          target.downloaded
            ? `Offline map downloaded: ${target.region} (${target.sizeMb} MB).`
            : `Offline map removed from storage: ${target.region}.`
        );
      }
      return { ...prev, regions: nextRegions };
    });
  };

  const handleCloudSync = () => {
    setSyncingCloud(true);
    window.setTimeout(() => {
      const nowIso = new Date().toISOString();
      setConfig((prev) => ({ ...prev, cloudLastSync: nowIso }));
      setSyncingCloud(false);
      onNotify(
        'success',
        'OsmAnd Cloud backup, favorites, and Garmin Connect™ integration synced.'
      );
    }, 350);
  };

  const maxAlt = Math.max(...ELEVATION_PROFILE_POINTS.map((p) => p.alt));
  const minAlt = Math.min(...ELEVATION_PROFILE_POINTS.map((p) => p.alt));

  return (
    <div className="space-y-4" data-testid="geoflotte-nav-pro-tab">
      {/* Header Summary */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1e2023] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#EA580C]/15 text-[#EA580C]">
              <Sparkles className="w-3 h-3" /> Navigation &amp; Maps Pro Suite
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-[#9ca3af]">
              {activeCount}/{NAV_PRO_FEATURES.length} active modules
            </span>
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white mt-1">
            Offline Navigation, 3D Topography, OBD-II, Nautical, Wikivoyage &amp; Astronomy
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#9ca3af] mt-0.5">
            Unified cross-platform configuration with OsmAnd Cloud backup, Garmin Connect™ sync, and unlimited offline maps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCloudSync}
            disabled={syncingCloud}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
            {syncingCloud ? 'Syncing…' : 'Sync OsmAnd Cloud & Garmin'}
          </button>
          <span className="text-[11px] text-slate-500 dark:text-[#9ca3af] font-mono">
            Last sync: {new Date(config.cloudLastSync).toLocaleTimeString('en-US')}
          </span>
        </div>
      </div>

      {/* Interactive Telemetry & Preview Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Pro Route Coloring + Elevation Profile + 3D Trace */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1e2023] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Route className="w-4 h-4 text-[#EA580C]" />
              <span>Pro Route, Elevation Profile &amp; 3D</span>
            </div>
            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
              +1,420 m · 36 km
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Advanced Route Coloring
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ROUTE_COLORING_LABELS.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, routeColoring: mode.id }))}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                    config.routeColoring === mode.id
                      ? 'bg-[#EA580C] text-white border-[#EA580C]'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <div
              className={`h-2 w-full rounded-full bg-gradient-to-r ${
                ROUTE_COLORING_LABELS.find((m) => m.id === config.routeColoring)?.swatch ??
                'from-emerald-500 to-rose-600'
              }`}
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                3D Track View (sensor / metric)
              </span>
              <select
                value={config.trace3dMetric}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, trace3dMetric: e.target.value as Trace3dMetric }))
                }
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282a2d] px-2 py-0.5 text-[11px] text-slate-800 dark:text-slate-200"
              >
                {TRACE_3D_LABELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Elevation Profile Chart */}
            <div className="pt-1">
              <svg viewBox="0 0 320 72" className="w-full h-18 overflow-visible">
                <defs>
                  <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EA580C" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#EA580C" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {(() => {
                  const pts = ELEVATION_PROFILE_POINTS.map((p, idx) => {
                    const x = (idx / (ELEVATION_PROFILE_POINTS.length - 1)) * 316 + 2;
                    const y = 64 - ((p.alt - minAlt) / Math.max(1, maxAlt - minAlt)) * 52;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  });
                  const area = `2,68 ${pts.join(' ')} 318,68`;
                  return (
                    <>
                      <polygon points={area} fill="url(#elevFill)" />
                      <polyline
                        points={pts.join(' ')}
                        fill="none"
                        stroke="#EA580C"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  );
                })()}
              </svg>
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>0 km ({minAlt} m)</span>
                <span>Peak {maxAlt} m · Max slope 11.4%</span>
                <span>36 km</span>
              </div>
            </div>
          </div>
        </div>

        {/* OBD-II Vehicle + External Sensors + Android Auto / CarPlay */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1e2023] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Gauge className="w-4 h-4 text-[#EA580C]" />
              <span>OBD-II Vehicle, Cockpit &amp; Sensors</span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setConfig((p) => ({ ...p, carDisplayMode: 'android_auto' }))}
                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                  config.carDisplayMode === 'android_auto'
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-slate-500'
                }`}
              >
                Android Auto
              </button>
              <button
                type="button"
                onClick={() => setConfig((p) => ({ ...p, carDisplayMode: 'carplay' }))}
                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                  config.carDisplayMode === 'carplay'
                    ? 'bg-sky-600 text-white font-semibold'
                    : 'text-slate-500'
                }`}
              >
                CarPlay
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 dark:bg-[#282a2d] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-[#9ca3af]">OBD-II Speed</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {liveSpeedKmh} km/h
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#282a2d] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-[#9ca3af]">Engine RPM</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {obdRpm} rpm
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#282a2d] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-[#9ca3af]">Fuel Burn</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {obdFuelL100} L/100
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-500" /> External BLE / ANT+ Sensors
              </span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">Active</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
              <div className="rounded-lg bg-slate-50 dark:bg-[#282a2d] py-1">
                <div className="text-slate-400">HR</div>
                <div className="font-bold font-mono text-rose-500">138 bpm</div>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-[#282a2d] py-1">
                <div className="text-slate-400">Cadence</div>
                <div className="font-bold font-mono text-sky-500">84 rpm</div>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-[#282a2d] py-1">
                <div className="text-slate-400">Power</div>
                <div className="font-bold font-mono text-amber-500">235 W</div>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-[#282a2d] py-1">
                <div className="text-slate-400">Temp.</div>
                <div className="font-bold font-mono text-emerald-500">19.4°C</div>
              </div>
            </div>
          </div>
        </div>

        {/* 7-Day Offline Weather + Topography + Nautical + Astronomy */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1e2023] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>7d Offline Weather, Topo, Nautical &amp; Sky</span>
            </div>
            <span className="text-[10px] font-mono text-slate-500 dark:text-[#9ca3af]">
              7-day cache
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {OFFLINE_WEATHER_7_DAYS.map((w) => (
              <div
                key={w.day}
                className="rounded-lg bg-slate-50 dark:bg-[#282a2d] px-1 py-1.5 text-[10px]"
                title={`${w.condition} · Wind ${w.windKmh} km/h · Precip ${w.precipMm} mm`}
              >
                <div className="font-semibold text-slate-600 dark:text-slate-300">{w.day}</div>
                <div className="my-0.5 flex justify-center">
                  {w.precipMm > 1 ? (
                    <CloudRain className="w-3.5 h-3.5 text-sky-500" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  )}
                </div>
                <div className="font-mono font-bold text-slate-900 dark:text-white">{w.tempMax}°</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2 space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                <Waves className="w-3.5 h-3.5 text-sky-500" /> Nautical &amp; Bathymetry
              </div>
              <div className="text-[10px] text-slate-500 dark:text-[#9ca3af]">
                Min sounding: <strong className="text-sky-600 dark:text-sky-400">4.2 m</strong> · Marked channel · Ports &amp; anchorages active
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-2 space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                <MoonStar className="w-3.5 h-3.5 text-indigo-500" /> Astronomy &amp; AR
              </div>
              <div className="text-[10px] text-slate-500 dark:text-[#9ca3af]">
                Sky visibility: <strong className="text-indigo-500">94%</strong> · AR mode &amp; offline star catalog ready
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Topography + Offline Maps Update & Regions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Topography & Travel Guides Controls */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1e2023] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <Mountain className="w-4 h-4 text-[#EA580C]" />
            <span>3D Topography, Contour Lines &amp; Offline Guides</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="space-y-1 text-[11px]">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Contour Lines</span>
              <select
                value={config.contourInterval}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, contourInterval: e.target.value as ContourInterval }))
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282a2d] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                <option value="100m">100 meters (Metric)</option>
                <option value="20ft">20 feet (Imperial)</option>
              </select>
            </label>

            <label className="space-y-1 text-[11px]">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Terrain Palette</span>
              <select
                value={config.terrainPalette}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, terrainPalette: e.target.value as TerrainPalette }))
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282a2d] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                <option value="classique">Classic Relief &amp; Hillshade</option>
                <option value="avalanche">Avalanche Risk (Slopes &gt;30°)</option>
                <option value="pente_vive">Steep Slope Analysis</option>
                <option value="hypsometrique">Custom Hypsometric</option>
              </select>
            </label>

            <label className="space-y-1 text-[11px]">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Wikipedia / Wikivoyage</span>
              <select
                value={config.wikiLang}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, wikiLang: e.target.value as NavProConfigState['wikiLang'] }))
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282a2d] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                <option value="en">English (EN) + Wikimedia</option>
                <option value="fr">French (FR) + Wikimedia</option>
                <option value="es">Spanish (ES) + Wikimedia</option>
                <option value="de">German (DE) + Wikimedia</option>
                <option value="ar">Arabic (AR) + Wikimedia</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.terrainHillshade}
                onChange={(e) => setConfig((p) => ({ ...p, terrainHillshade: e.target.checked }))}
              />
              <span>3D Relief Hillshade</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.terrainAvalancheRisk}
                onChange={(e) => setConfig((p) => ({ ...p, terrainAvalancheRisk: e.target.checked }))}
              />
              <span>Avalanche Risk Assessment</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.garminConnected}
                onChange={(e) => setConfig((p) => ({ ...p, garminConnected: e.target.checked }))}
              />
              <span>Auto-sync Garmin Connect™</span>
            </label>
          </div>
        </div>

        {/* Offline Maps Download & Live Update Manager */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1e2023] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Download className="w-4 h-4 text-[#EA580C]" />
              <span>Unlimited Offline Maps &amp; Live Updates</span>
            </div>
            <select
              value={config.mapUpdateCadence}
              onChange={(e) =>
                setConfig((p) => ({ ...p, mapUpdateCadence: e.target.value as MapUpdateCadence }))
              }
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282a2d] px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="horaire">Live Updates: Hourly</option>
              <option value="quotidienne">Live Updates: Daily</option>
              <option value="hebdomadaire">Live Updates: Weekly</option>
              <option value="mensuelle">Regular Monthly Updates</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
            {config.regions.map((region) => (
              <div
                key={region.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-2.5 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {region.continent} · {region.region}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-[#9ca3af] font-mono">
                    {region.sizeMb} MB · {region.lastUpdated}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleRegion(region.id)}
                  className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                    region.downloaded
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                      : 'bg-[#EA580C] text-white hover:bg-[#c2410c]'
                  }`}
                >
                  {region.downloaded ? 'Installed' : 'Download'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Category Filter + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-[#EA580C] text-white'
                : 'bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
            }`}
          >
            All ({NAV_PRO_FEATURES.length})
          </button>
          {NAV_PRO_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICON[cat.id];
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                  active
                    ? 'bg-[#EA580C] text-white'
                    : 'bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter (GPX, OBD-II, Nautical, AR…)"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* All Feature Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filteredFeatures.map((feat) => {
          const Icon = CATEGORY_ICON[feat.category];
          const enabled = Boolean(config.enabledFeatures[feat.id]);
          return (
            <div
              key={feat.id}
              className={`rounded-2xl border p-4 transition flex flex-col justify-between gap-3 ${
                enabled
                  ? 'border-emerald-500/30 bg-white dark:bg-[#1e2023]'
                  : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#181a1d] opacity-80'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-[#EA580C]/10 text-[#EA580C] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                        {feat.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#9ca3af]">{feat.subtitle}</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 shrink-0">
                    {feat.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {feat.description}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {enabled ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Enabled
                    </>
                  ) : (
                    <span className="text-slate-400">Disabled</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => toggleFeature(feat.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                    enabled
                      ? 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                      : 'bg-[#EA580C] text-white hover:bg-[#c2410c]'
                  }`}
                >
                  {enabled ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
