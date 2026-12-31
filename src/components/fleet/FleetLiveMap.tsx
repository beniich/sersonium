import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Eye,
  Fuel,
  Gauge,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Route,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  FleetDriver,
  FleetEntity,
  FleetTripPoint,
  FleetVehicle,
  FleetZone,
} from '../../data/geoFlotte';
import { FLEET_VEHICLE_TYPE_LABELS } from '../../data/geoFlotte';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsStreetViewUrl,
  getGoogleMapsApiKey,
} from '../../utils/googleMapsLinks';
import { FleetGoogleMap } from './FleetGoogleMap';

interface FleetLiveMapProps {
  vehicles: FleetVehicle[];
  entities: FleetEntity[];
  drivers: FleetDriver[];
  zones: FleetZone[];
  isDark: boolean;
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string | null) => void;
  showZones?: boolean;
  replayPoints?: FleetTripPoint[];
  replayIndex?: number;
  heightClass?: string;
  onOpenHistory?: (vehicleId: string) => void;
  onOpenLockModal?: (vehicle: FleetVehicle) => void;
  canLock?: boolean;
  userPosition?: { lat: number; lng: number; accuracyM: number } | null;
  focusUserSignal?: number;
}

type MapBasemapMode = 'auto' | 'streets' | 'dark' | 'satellite';

const TILE_LAYERS: Record<
  Exclude<MapBasemapMode, 'auto'>,
  { url: string; overlayUrl?: string; tileClassName?: string; attribution: string; label: string }
> = {
  streets: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    label: 'Streets',
  },
  dark: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    tileClassName: 'invert hue-rotate-180 brightness-95 contrast-90',
    attribution: '&copy; OpenStreetMap contributors',
    label: 'Dark',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    label: 'Satellite',
  },
};

function statusColor(vehicle: FleetVehicle): string {
  if (vehicle.lockStatus === 'locked') return '#a855f7';
  if (vehicle.status === 'moving') return '#10b981';
  if (vehicle.status === 'idle') return '#f59e0b';
  if (vehicle.status === 'offline') return '#f43f5e';
  return '#64748b';
}

function statusLabel(vehicle: FleetVehicle): string {
  if (vehicle.lockStatus === 'locked') return 'Restart blocked';
  if (vehicle.status === 'moving') return 'Moving';
  if (vehicle.status === 'idle') return 'Idle';
  if (vehicle.status === 'offline') return 'Offline';
  return 'Stopped';
}

function trackingSourceBadge(source?: FleetVehicle['trackingSource']): {
  label: string;
  cls: string;
} {
  if (source === 'gps_hardware') {
    return {
      label: 'Real GPS Tracker',
      cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (source === 'mobile_gps') {
    return {
      label: 'Live Mobile GPS',
      cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    };
  }
  if (source === 'api_webhook') {
    return {
      label: 'GNSS Webhook',
      cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    };
  }
  if (source === 'gps_import') {
    return {
      label: 'GPS Import',
      cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  return {
    label: 'Demo Simulator',
    cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/30',
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function zoneStyle(category: FleetZone['category']) {
  if (category === 'worksite') {
    return { color: '#f59e0b', fillColor: '#f59e0b' };
  }
  if (category === 'depot') {
    return { color: '#0ea5e9', fillColor: '#0ea5e9' };
  }
  if (category === 'industrial') {
    return { color: '#a855f7', fillColor: '#a855f7' };
  }
  return { color: '#10b981', fillColor: '#10b981' };
}

function buildVehicleMarkerIcon(
  v: FleetVehicle,
  isSelected: boolean,
  isDarkTheme: boolean
): L.DivIcon {
  const color = statusColor(v);
  const size = isSelected ? 34 : 26;
  const radius = isSelected ? 9 : 6.5;
  const cx = size / 2;
  const stroke = isSelected ? '#ffffff' : isDarkTheme ? '#0b1320' : '#ffffff';
  const strokeWidth = isSelected ? 2.6 : 1.8;

  const halo =
    isSelected || v.status === 'moving'
      ? `<circle cx="${cx}" cy="${cx}" r="${isSelected ? radius * 1.75 : radius * 1.45}" fill="${color}" fill-opacity="${isSelected ? 0.3 : 0.18}" />`
      : '';

  const arrow =
    v.speedKmh > 0
      ? `<g transform="translate(${cx},${cx}) rotate(${v.headingDeg})">
           <polygon points="0,${-radius - 5} -3.5,${-radius + 0.5} 3.5,${-radius + 0.5}" fill="${color}" />
         </g>`
      : '';

  const keylessDot = !v.iButtonSerial
    ? `<circle cx="${cx + radius * 0.85}" cy="${cx - radius * 0.85}" r="3.4" fill="#ef4444" stroke="#ffffff" stroke-width="1" />`
    : '';

  const html = `
    <div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="overflow:visible;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.45));">
        ${halo}
        <circle cx="${cx}" cy="${cx}" r="${radius}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />
        ${arrow}
        ${keylessDot}
      </svg>
    </div>
  `;

  return L.divIcon({
    className: 'geoflotte-leaflet-marker',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function FleetLiveMap({
  vehicles,
  entities,
  drivers,
  zones,
  isDark,
  selectedVehicleId,
  onSelectVehicle,
  showZones = true,
  replayPoints,
  replayIndex = 0,
  heightClass = 'h-[470px]',
  onOpenHistory,
  onOpenLockModal,
  canLock = false,
  userPosition = null,
  focusUserSignal = 0,
}: FleetLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.TileLayer | null>(null);
  const zonesLayerRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null);
  const vehicleMarkersRef = useRef<Map<string, { marker: L.Marker; signature: string }>>(new Map());
  const replayLayerRef = useRef<L.LayerGroup | null>(null);
  const replayCursorRef = useRef<L.CircleMarker | null>(null);
  const onSelectVehicleRef = useRef(onSelectVehicle);
  onSelectVehicleRef.current = onSelectVehicle;

  const googleMapsApiKey = useMemo(() => getGoogleMapsApiKey(), []);
  const hasGoogleKey = googleMapsApiKey.length > 0;
  const [mapEngine, setMapEngine] = useState<'osm' | 'google'>(hasGoogleKey ? 'google' : 'osm');
  const [showGoogleKeyNotice, setShowGoogleKeyNotice] = useState(false);
  const [googleFocusVehicle, setGoogleFocusVehicle] = useState<{
    lat: number;
    lng: number;
    signal: number;
  } | null>(null);
  const [basemapMode, setBasemapMode] = useState<MapBasemapMode>('auto');
  const [mapReady, setMapReady] = useState(false);

  const effectiveEngine: 'osm' | 'google' = hasGoogleKey && mapEngine === 'google' ? 'google' : 'osm';

  const effectiveBasemap: Exclude<MapBasemapMode, 'auto'> =
    basemapMode === 'auto' ? (isDark ? 'dark' : 'streets') : basemapMode;

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const selectedVehicle = useMemo(
    () => (selectedVehicleId ? vehicles.find((v) => v.id === selectedVehicleId) ?? null : null),
    [selectedVehicleId, vehicles]
  );

  const selectedEntity = selectedVehicle ? entityMap.get(selectedVehicle.entityId) ?? null : null;
  const selectedDriver =
    selectedVehicle?.driverId ? driverMap.get(selectedVehicle.driverId) ?? null : null;

  const activeReplayPoint =
    replayPoints && replayPoints.length > 0
      ? replayPoints[Math.max(0, Math.min(replayPoints.length - 1, replayIndex))]
      : null;

  // Initialize Leaflet map instance once
  useEffect(() => {
    if (effectiveEngine !== 'osm') return;
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [46.5, 3.2],
      zoom: 5,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
    });

    map.attributionControl.setPrefix(false);

    const zonesLayer = L.layerGroup().addTo(map);
    const userLocationLayer = L.layerGroup().addTo(map);
    const vehiclesLayer = L.layerGroup().addTo(map);
    const replayLayer = L.layerGroup().addTo(map);

    map.on('click', () => {
      onSelectVehicleRef.current(null);
    });

    mapRef.current = map;
    zonesLayerRef.current = zonesLayer;
    userLocationLayerRef.current = userLocationLayer;
    vehiclesLayerRef.current = vehiclesLayer;
    replayLayerRef.current = replayLayer;
    setMapReady(true);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      ro.observe(el);
    }

    const timer = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 120);

    return () => {
      window.clearTimeout(timer);
      ro?.disconnect();
      vehicleMarkersRef.current.clear();
      replayCursorRef.current = null;
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayLayerRef.current = null;
      zonesLayerRef.current = null;
      userLocationLayerRef.current = null;
      vehiclesLayerRef.current = null;
      replayLayerRef.current = null;
      setMapReady(false);
    };
  }, [effectiveEngine]);

  // Switch tile basemap cleanly when theme or basemapMode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }
    const spec = TILE_LAYERS[effectiveBasemap];
    const layer = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxZoom: 19,
      ...(spec.tileClassName ? { className: spec.tileClassName } : {}),
    });
    layer.addTo(map);
    tileLayerRef.current = layer;

    if (spec.overlayUrl) {
      const overlay = L.tileLayer(spec.overlayUrl, {
        maxZoom: 19,
        opacity: 0.9,
      });
      overlay.addTo(map);
      overlayLayerRef.current = overlay;
    }
  }, [effectiveBasemap, mapReady]);

  // Render Geofence Zones
  useEffect(() => {
    const layer = zonesLayerRef.current;
    if (!layer || !mapReady) return;
    layer.clearLayers();
    if (!showZones) return;

    for (const zone of zones) {
      if (!zone.active) continue;
      const style = zoneStyle(zone.category);
      const safeName = escapeHtml(zone.name);
      const tooltipHtml = `<div style="font-size:11px;font-weight:600;">${safeName}</div><div style="font-size:10px;opacity:0.85;">Limit: ${Math.round(zone.speedLimitKmh)} km/h</div>`;
      if (zone.kind === 'polygon' && zone.polygonPoints && zone.polygonPoints.length >= 3) {
        L.polygon(
          zone.polygonPoints.map((pt) => [pt.lat, pt.lng] as L.LatLngExpression),
          {
            color: style.color,
            fillColor: style.fillColor,
            fillOpacity: 0.16,
            weight: 1.8,
            dashArray: '5 4',
          }
        )
          .bindTooltip(tooltipHtml, { sticky: true })
          .addTo(layer);
      } else {
        L.circle([zone.centerLat, zone.centerLng], {
          radius: Math.max(500, zone.radiusKm * 1000),
          color: style.color,
          fillColor: style.fillColor,
          fillOpacity: 0.15,
          weight: 1.8,
          dashArray: '5 4',
        })
          .bindTooltip(tooltipHtml, { sticky: true })
          .addTo(layer);
      }
    }
  }, [zones, showZones, mapReady]);

  // Render Browser / Mobile Hardware GPS User Location
  useEffect(() => {
    const layer = userLocationLayerRef.current;
    if (!layer || !mapReady) return;
    layer.clearLayers();
    if (!userPosition) return;

    const clampedRadius = Math.max(15, Math.min(2500, userPosition.accuracyM || 35));
    L.circle([userPosition.lat, userPosition.lng], {
      radius: clampedRadius,
      color: '#0284c7',
      fillColor: '#38bdf8',
      fillOpacity: 0.18,
      weight: 1.5,
    }).addTo(layer);

    L.circleMarker([userPosition.lat, userPosition.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#0284c7',
      fillOpacity: 1,
    })
      .bindTooltip(
        `My GPS location (${userPosition.lat.toFixed(4)}, ${userPosition.lng.toFixed(4)} · ±${Math.round(userPosition.accuracyM)} m)`
      )
      .addTo(layer);
  }, [userPosition, mapReady]);

  // Fly to user's hardware GPS coordinates when explicitly requested
  useEffect(() => {
    if (!focusUserSignal || !userPosition || !mapRef.current || !mapReady) return;
    mapRef.current.flyTo([userPosition.lat, userPosition.lng], 13, { duration: 0.8 });
  }, [focusUserSignal, userPosition, mapReady]);

  // Sync Live Vehicle Markers smoothly without recreating unchanged icons
  useEffect(() => {
    const layer = vehiclesLayerRef.current;
    if (!layer || !mapReady) return;

    if (replayPoints && replayPoints.length > 0) {
      layer.clearLayers();
      vehicleMarkersRef.current.clear();
      return;
    }

    const visibleIds = new Set(vehicles.map((v) => v.id));
    for (const [id, entry] of vehicleMarkersRef.current.entries()) {
      if (!visibleIds.has(id)) {
        layer.removeLayer(entry.marker);
        vehicleMarkersRef.current.delete(id);
      }
    }

    for (const v of vehicles) {
      const isSelected = v.id === selectedVehicleId;
      const sig = `${v.status}|${v.lockStatus}|${v.speedKmh > 0 ? Math.round(v.headingDeg / 10) : '0'}|${v.iButtonSerial ? '1' : '0'}|${isSelected ? '1' : '0'}|${isDark ? 'd' : 'l'}`;
      const existing = vehicleMarkersRef.current.get(v.id);
      if (existing) {
        existing.marker.setLatLng([v.lat, v.lng]);
        existing.marker.setZIndexOffset(isSelected ? 500 : v.status === 'moving' ? 100 : 0);
        if (existing.signature !== sig) {
          existing.marker.setIcon(buildVehicleMarkerIcon(v, isSelected, isDark));
          existing.signature = sig;
        }
      } else {
        const marker = L.marker([v.lat, v.lng], {
          icon: buildVehicleMarkerIcon(v, isSelected, isDark),
          zIndexOffset: isSelected ? 500 : v.status === 'moving' ? 100 : 0,
        });
        marker.bindTooltip(`${v.plate} · ${v.speedKmh} km/h`, {
          direction: 'top',
          offset: [0, -10],
        });
        marker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          onSelectVehicleRef.current(v.id);
        });
        marker.addTo(layer);
        vehicleMarkersRef.current.set(v.id, { marker, signature: sig });
      }
    }
  }, [vehicles, selectedVehicleId, isDark, replayPoints, mapReady]);

  // Render History Replay Route & Stops
  useEffect(() => {
    const layer = replayLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map || !mapReady) return;
    layer.clearLayers();
    replayCursorRef.current = null;

    if (!replayPoints || replayPoints.length === 0) return;

    const latLngs = replayPoints.map((pt) => [pt.lat, pt.lng] as L.LatLngExpression);
    const poly = L.polyline(latLngs, {
      color: '#EA580C',
      weight: 4,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(layer);

    for (const pt of replayPoints) {
      L.circleMarker([pt.lat, pt.lng], {
        radius: pt.speedKmh === 0 ? 5.5 : 2.5,
        color: '#0f172a',
        weight: 1,
        fillColor: pt.speedKmh === 0 ? '#f59e0b' : '#fed7aa',
        fillOpacity: 0.95,
      })
        .bindTooltip(`${pt.label} · ${pt.speedKmh} km/h`)
        .addTo(layer);
    }

    const firstPt = replayPoints[Math.max(0, Math.min(replayPoints.length - 1, replayIndex))];
    replayCursorRef.current = L.circleMarker([firstPt.lat, firstPt.lng], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#EA580C',
      fillOpacity: 1,
    }).addTo(layer);

    const bounds = poly.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12, animate: false });
    }
  }, [replayPoints, mapReady]);

  // Move replay cursor when replayIndex advances
  useEffect(() => {
    if (replayCursorRef.current && activeReplayPoint) {
      replayCursorRef.current.setLatLng([activeReplayPoint.lat, activeReplayPoint.lng]);
    }
  }, [activeReplayPoint]);

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const handleReset = () => {
    const map = mapRef.current;
    if (!map) return;
    if (replayPoints && replayPoints.length > 0) {
      const bounds = L.latLngBounds(replayPoints.map((p) => [p.lat, p.lng] as L.LatLngExpression));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
        return;
      }
    }
    if (vehicles.length > 0) {
      const bounds = L.latLngBounds(vehicles.map((v) => [v.lat, v.lng] as L.LatLngExpression));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 10 });
        return;
      }
    }
    map.setView([46.5, 3.2], 5);
  };

  const focusVehicle = (v: FleetVehicle) => {
    onSelectVehicle(v.id);
    if (effectiveEngine === 'google') {
      setGoogleFocusVehicle((prev) => ({
        lat: v.lat,
        lng: v.lng,
        signal: (prev?.signal ?? 0) + 1,
      }));
      return;
    }
    mapRef.current?.flyTo([v.lat, v.lng], 12, { duration: 0.75 });
  };

  const handleEngineSwitch = (next: 'osm' | 'google') => {
    if (next === 'google' && !hasGoogleKey) {
      setShowGoogleKeyNotice(true);
      return;
    }
    setShowGoogleKeyNotice(false);
    setMapEngine(next);
  };

  const mapCenterTarget = selectedVehicle
    ? { lat: selectedVehicle.lat, lng: selectedVehicle.lng }
    : vehicles[0]
    ? { lat: vehicles[0].lat, lng: vehicles[0].lng }
    : { lat: 46.5, lng: 3.2 };

  return (
    <div
      data-testid="geoflotte-live-map"
      className={`relative w-full ${heightClass} rounded-2xl border overflow-hidden select-none ${
        isDark
          ? 'bg-[#0b1320] border-white/[0.08]'
          : 'bg-[#e6f0f7] border-slate-200/90'
      }`}
    >
      {/* Interactive Map Surface: Google Maps JS API or OpenStreetMap Leaflet */}
      {effectiveEngine === 'google' ? (
        <FleetGoogleMap
          apiKey={googleMapsApiKey}
          vehicles={vehicles}
          zones={zones}
          isDark={isDark}
          selectedVehicleId={selectedVehicleId}
          onSelectVehicle={onSelectVehicle}
          showZones={showZones}
          replayPoints={replayPoints}
          replayIndex={replayIndex}
          userPosition={userPosition}
          focusUserSignal={focusUserSignal}
          focusVehicle={googleFocusVehicle}
        />
      ) : (
        <div
          ref={containerRef}
          className="w-full h-full z-0"
          aria-label="Interactive live fleet tracking map for GeoFleet"
        />
      )}

      {/* Map Engine Switcher (bottom-right, clear of Leaflet attribution) */}
      <div className="absolute bottom-7 right-3 z-[900] flex items-center gap-1.5">
        <div className="inline-flex items-center gap-0.5 rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 p-1 shadow-sm">
          <button
            type="button"
            data-testid="map-engine-osm"
            onClick={() => handleEngineSwitch('osm')}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
              effectiveEngine === 'osm'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-[#111317]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
          >
            OSM
          </button>
          <button
            type="button"
            data-testid="map-engine-google"
            onClick={() => handleEngineSwitch('google')}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer inline-flex items-center gap-1 ${
              effectiveEngine === 'google'
                ? 'bg-[#1a73e8] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
          >
            <MapPin className="w-3 h-3" />
            Google Maps
          </button>
        </div>
        <a
          href={buildGoogleMapsPlaceUrl(mapCenterTarget.lat, mapCenterTarget.lng)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="open-active-in-google-maps"
          title="Open current view in Google Maps"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 text-[11px] font-medium text-[#1a73e8] dark:text-sky-300 shadow-sm hover:border-[#1a73e8]"
        >
          <ExternalLink className="w-3 h-3" />
          Open
        </a>
      </div>

      {/* Inline Setup Notice when Google Maps button is clicked without API key */}
      {showGoogleKeyNotice && !hasGoogleKey && (
        <div
          data-testid="google-maps-key-notice"
          className="absolute bottom-[74px] right-3 left-3 sm:left-auto sm:w-80 z-[950] rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-[#1a73e8]/40 shadow-xl p-3 text-xs space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#1a73e8]" />
              Google Maps API Key Not Configured
            </div>
            <button
              type="button"
              onClick={() => setShowGoogleKeyNotice(false)}
              aria-label="Dismiss Google Maps notice"
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Direct <strong>Google Maps</strong>, <strong>Directions</strong>, and <strong>Street View</strong> links are active on every vehicle, route, and zone. To embed the live interactive Google Maps layer directly here, enable the Google Maps key in the <strong>Google Maps Settings Panel</strong> or set <code className="font-mono text-[10px]">VITE_GOOGLE_MAPS_API_KEY</code>.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildGoogleMapsPlaceUrl(mapCenterTarget.lat, mapCenterTarget.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1a73e8] text-white text-[11px] font-semibold hover:bg-[#1558b0]"
            >
              <ExternalLink className="w-3 h-3" />
              Open in Google Maps
            </a>
            <button
              type="button"
              onClick={() => setShowGoogleKeyNotice(false)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Keep OSM
            </button>
          </div>
        </div>
      )}

      {/* OSM Basemap Layer Switcher & Zoom Controls */}
      {effectiveEngine === 'osm' && (
        <div className="absolute top-3 right-3 z-[900] flex flex-col items-end gap-2">
          <div className="inline-flex items-center gap-0.5 rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 p-1 shadow-sm">
            <Layers className="w-3.5 h-3.5 mx-1.5 text-[#EA580C] shrink-0" />
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'streets', label: 'Streets' },
                { id: 'dark', label: 'Dark' },
                { id: 'satellite', label: 'Satellite' },
              ] as const
            ).map((mode) => {
              const active = basemapMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setBasemapMode(mode.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#EA580C] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleZoomIn}
              aria-label="Zoom in map"
              className="w-8 h-8 rounded-lg bg-white/95 dark:bg-[#161b24]/95 border border-slate-200 dark:border-white/12 text-slate-700 dark:text-white flex items-center justify-center shadow-sm hover:border-[#EA580C] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Zoom out map"
              className="w-8 h-8 rounded-lg bg-white/95 dark:bg-[#161b24]/95 border border-slate-200 dark:border-white/12 text-slate-700 dark:text-white flex items-center justify-center shadow-sm hover:border-[#EA580C] cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Recenter on fleet"
              title="Recenter on fleet"
              className="w-8 h-8 rounded-lg bg-white/95 dark:bg-[#161b24]/95 border border-slate-200 dark:border-white/12 text-slate-700 dark:text-white flex items-center justify-center shadow-sm hover:border-[#EA580C] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Status Legend */}
      <div className="absolute bottom-3 left-3 z-[900] flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#111824]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 text-[11px] shadow-sm">
        {[
          { label: 'Moving', color: 'bg-emerald-500' },
          { label: 'Idle', color: 'bg-amber-500' },
          { label: 'Stopped', color: 'bg-slate-500' },
          { label: 'Offline', color: 'bg-rose-500' },
          { label: 'Blocked', color: 'bg-purple-500' },
        ].map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
            <span className={`w-2 h-2 rounded-full ${item.color}`} />
            {item.label}
          </span>
        ))}
      </div>

      {/* Selected Vehicle Inspection Card */}
      {selectedVehicle && !replayPoints && (
        <div
          data-testid="geoflotte-vehicle-popup"
          className="absolute top-3 left-3 z-[900] w-72 max-w-[calc(100%-56px)] rounded-2xl bg-white/95 dark:bg-[#141a24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 shadow-xl p-3.5 space-y-2.5 text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-sm text-[#111317] dark:text-white">
                  {selectedVehicle.plate}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                  style={{ backgroundColor: statusColor(selectedVehicle) }}
                >
                  {statusLabel(selectedVehicle)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {selectedVehicle.brand} {selectedVehicle.model} · {FLEET_VEHICLE_TYPE_LABELS[selectedVehicle.type]}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${trackingSourceBadge(selectedVehicle.trackingSource).cls}`}
                >
                  {trackingSourceBadge(selectedVehicle.trackingSource).label}
                </span>
                {typeof selectedVehicle.lastAccuracyM === 'number' && (
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    ±{selectedVehicle.lastAccuracyM} m
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectVehicle(null)}
              aria-label="Close vehicle card"
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            <div className="rounded-lg bg-slate-50 dark:bg-white/[0.04] px-2 py-1.5">
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <Gauge className="w-3 h-3" /> Speed
              </div>
              <div className="font-mono font-semibold text-[#111317] dark:text-white">
                {selectedVehicle.speedKmh} km/h
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-white/[0.04] px-2 py-1.5">
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <Navigation className="w-3 h-3" /> Heading
              </div>
              <div className="font-mono font-semibold text-[#111317] dark:text-white">
                {selectedVehicle.headingDeg}°
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-white/[0.04] px-2 py-1.5">
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <Fuel className="w-3 h-3" /> Fuel
              </div>
              <div className="font-mono font-semibold text-[#111317] dark:text-white">
                {selectedVehicle.fuelPct}%
              </div>
            </div>
          </div>

          <div className="space-y-1 text-[11px] border-t border-slate-100 dark:border-white/[0.08] pt-2">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Entity</span>
              <span className="font-medium text-[#111317] dark:text-white truncate">
                {selectedEntity?.code ?? '—'} · {selectedEntity?.hubCity ?? ''}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Driver</span>
              <span className="font-medium text-[#111317] dark:text-white truncate">
                {selectedDriver?.fullName ?? (
                  <span className="text-rose-500 inline-flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" /> Unidentified
                  </span>
                )}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1">
                <KeyRound className="w-3 h-3" /> iButton
              </span>
              <span className="font-mono text-[#111317] dark:text-white truncate">
                {selectedVehicle.iButtonSerial ?? 'No key'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Odometer</span>
              <span className="font-mono text-[#111317] dark:text-white">
                {selectedVehicle.odometerKm.toLocaleString('en-US')} km
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">GPS Position</span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {selectedVehicle.lat.toFixed(4)}, {selectedVehicle.lng.toFixed(4)}
              </span>
            </div>
            {(selectedVehicle.simPhoneNumber || selectedVehicle.deviceImei) && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">SIM Card / IMEI</span>
                <span className="font-mono text-slate-600 dark:text-slate-300 truncate">
                  {selectedVehicle.simPhoneNumber || selectedVehicle.deviceImei}
                  {selectedVehicle.simCarrier ? ` · ${selectedVehicle.simCarrier}` : ''}
                </span>
              </div>
            )}
            {(selectedVehicle.networkType || typeof selectedVehicle.gsmSignalPct === 'number') && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Network / GNSS</span>
                <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  {selectedVehicle.networkType || '4G LTE'}
                  {typeof selectedVehicle.gsmSignalPct === 'number'
                    ? ` · ${selectedVehicle.gsmSignalPct}%`
                    : ''}
                  {typeof selectedVehicle.satellites === 'number'
                    ? ` · ${selectedVehicle.satellites} sat.`
                    : ''}
                </span>
              </div>
            )}
            {(typeof selectedVehicle.gpsSats === 'number' ||
              typeof selectedVehicle.glonassSats === 'number' ||
              typeof selectedVehicle.galileoSats === 'number' ||
              typeof selectedVehicle.beidouSats === 'number' ||
              selectedVehicle.constellationMode) && (
              <div className="rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Unit Sensors · GNSS
                  </span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    {selectedVehicle.constellationMode || 'GPS+GLONASS+GALILEO+BEIDOU'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
                  <div className="rounded bg-white dark:bg-[#1e2023] py-0.5">
                    <span className="block text-[9px] text-slate-400">GPS</span>
                    <span className="font-bold text-slate-800 dark:text-white">
                      {selectedVehicle.gpsSats ?? '—'}
                    </span>
                  </div>
                  <div className="rounded bg-white dark:bg-[#1e2023] py-0.5">
                    <span className="block text-[9px] text-slate-400">GLONASS</span>
                    <span className="font-bold text-slate-800 dark:text-white">
                      {selectedVehicle.glonassSats ?? '—'}
                    </span>
                  </div>
                  <div className="rounded bg-white dark:bg-[#1e2023] py-0.5">
                    <span className="block text-[9px] text-slate-400">GALILEO</span>
                    <span className="font-bold text-slate-800 dark:text-white">
                      {selectedVehicle.galileoSats ?? '—'}
                    </span>
                  </div>
                  <div className="rounded bg-white dark:bg-[#1e2023] py-0.5">
                    <span className="block text-[9px] text-slate-400">BEIDOU</span>
                    <span className="font-bold text-slate-800 dark:text-white">
                      {selectedVehicle.beidouSats ?? '—'}
                    </span>
                  </div>
                </div>
              </div>
            )}
            {selectedVehicle.lastTelemetryNote && (
              <div className="pt-1 text-[10px] text-slate-500 dark:text-slate-400 italic truncate">
                Note: {selectedVehicle.lastTelemetryNote}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => focusVehicle(selectedVehicle)}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-medium hover:border-[#EA580C] cursor-pointer"
            >
              <Crosshair className="w-3 h-3" /> Track
            </button>
            {onOpenHistory && (
              <button
                type="button"
                onClick={() => onOpenHistory(selectedVehicle.id)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold hover:bg-[#C2410C] cursor-pointer"
              >
                History
              </button>
            )}
            {canLock && onOpenLockModal && (
              <button
                type="button"
                onClick={() => onOpenLockModal(selectedVehicle)}
                aria-label="Restart inhibitor"
                className="p-1.5 rounded-lg border border-purple-400/40 bg-purple-500/10 text-purple-600 dark:text-purple-300 hover:bg-purple-500/20 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.08]">
            <a
              href={buildGoogleMapsPlaceUrl(selectedVehicle.lat, selectedVehicle.lng)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="vehicle-google-maps-link"
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-[#1a73e8]/30 bg-[#1a73e8]/10 text-[#1a73e8] dark:text-sky-300 text-[10px] font-semibold hover:bg-[#1a73e8]/20"
            >
              <MapPin className="w-3 h-3 shrink-0" />
              Maps
            </a>
            <a
              href={buildGoogleMapsDirectionsUrl(
                { lat: selectedVehicle.lat, lng: selectedVehicle.lng },
                userPosition
              )}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="vehicle-google-directions-link"
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold hover:bg-emerald-500/20"
            >
              <Route className="w-3 h-3 shrink-0" />
              Directions
            </a>
            <a
              href={buildGoogleMapsStreetViewUrl(
                selectedVehicle.lat,
                selectedVehicle.lng,
                selectedVehicle.headingDeg
              )}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="vehicle-google-streetview-link"
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 text-[10px] font-semibold hover:border-[#EA580C]"
            >
              <Eye className="w-3 h-3 shrink-0" />
              Street
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
