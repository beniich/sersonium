import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  ColorScheme,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { Layers, Minus, Navigation2, Plus, RotateCcw, Route, Search, X } from 'lucide-react';
import type {
  FleetTripPoint,
  FleetVehicle,
  FleetZone,
} from '../../data/geoFlotte';
import { getGoogleMapsMapId } from '../../utils/googleMapsLinks';

export type GoogleBasemapType = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

interface FleetGoogleMapProps {
  apiKey: string;
  vehicles: FleetVehicle[];
  zones: FleetZone[];
  isDark: boolean;
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string | null) => void;
  showZones?: boolean;
  replayPoints?: FleetTripPoint[];
  replayIndex?: number;
  userPosition?: { lat: number; lng: number; accuracyM: number } | null;
  focusUserSignal?: number;
  focusVehicle?: { lat: number; lng: number; signal: number } | null;
}

const DEFAULT_CENTER = { lat: 46.5, lng: 3.2 };
const DEFAULT_ZOOM = 5;

function statusColor(vehicle: FleetVehicle): string {
  if (vehicle.lockStatus === 'locked') return '#a855f7';
  if (vehicle.status === 'moving') return '#10b981';
  if (vehicle.status === 'idle') return '#f59e0b';
  if (vehicle.status === 'offline') return '#f43f5e';
  return '#64748b';
}

function zoneStrokeColor(category: FleetZone['category']): string {
  if (category === 'worksite') return '#f59e0b';
  if (category === 'depot') return '#0ea5e9';
  if (category === 'industrial') return '#a855f7';
  return '#10b981';
}

function VehiclePin({
  vehicle,
  isSelected,
  isDark,
}: {
  vehicle: FleetVehicle;
  isSelected: boolean;
  isDark: boolean;
}) {
  const color = statusColor(vehicle);
  const size = isSelected ? 34 : 26;
  const radius = isSelected ? 9 : 6.5;
  const cx = size / 2;
  const stroke = isSelected ? '#ffffff' : isDark ? '#0b1320' : '#ffffff';
  const strokeWidth = isSelected ? 2.6 : 1.8;

  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transform: 'translateY(50%)',
        cursor: 'pointer',
      }}
      title={`${vehicle.plate} · ${vehicle.speedKmh} km/h`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ overflow: 'visible', filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.45))' }}
      >
        {(isSelected || vehicle.status === 'moving') && (
          <circle
            cx={cx}
            cy={cx}
            r={isSelected ? radius * 1.75 : radius * 1.45}
            fill={color}
            fillOpacity={isSelected ? 0.3 : 0.18}
          />
        )}
        <circle
          cx={cx}
          cy={cx}
          r={radius}
          fill={color}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {vehicle.speedKmh > 0 && (
          <g transform={`translate(${cx},${cx}) rotate(${vehicle.headingDeg})`}>
            <polygon
              points={`0,${-radius - 5} -3.5,${-radius + 0.5} 3.5,${-radius + 0.5}`}
              fill={color}
            />
          </g>
        )}
        {!vehicle.iButtonSerial && (
          <circle
            cx={cx + radius * 0.85}
            cy={cx - radius * 0.85}
            r={3.4}
            fill="#ef4444"
            stroke="#ffffff"
            strokeWidth={1}
          />
        )}
      </svg>
    </div>
  );
}

function FleetGoogleMapOverlays({
  zones,
  showZones,
  replayPoints,
  userPosition,
  focusUserSignal,
  focusVehicle,
  vehicles,
  controlsSignal,
  showTraffic,
  destination,
  routePolylines,
}: {
  zones: FleetZone[];
  showZones: boolean;
  replayPoints?: FleetTripPoint[];
  userPosition?: { lat: number; lng: number; accuracyM: number } | null;
  focusUserSignal: number;
  focusVehicle?: { lat: number; lng: number; signal: number } | null;
  vehicles: FleetVehicle[];
  controlsSignal: { kind: 'in' | 'out' | 'reset'; seq: number } | null;
  showTraffic: boolean;
  destination: { lat: number; lng: number; label: string } | null;
  routePolylines: google.maps.Polyline[];
}) {
  const map = useMap();
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const zoneOverlaysRef = useRef<Array<google.maps.Circle | google.maps.Polygon>>([]);
  const replayPolylineRef = useRef<google.maps.Polyline | null>(null);
  const userCircleRef = useRef<google.maps.Circle | null>(null);
  const vehiclesRef = useRef<FleetVehicle[]>(vehicles);
  const replayPointsRef = useRef<FleetTripPoint[] | undefined>(replayPoints);
  vehiclesRef.current = vehicles;
  replayPointsRef.current = replayPoints;

  const zonesKey = useMemo(
    () =>
      showZones
        ? zones
            .filter((z) => z.active)
            .map((z) => `${z.id}:${z.kind}:${z.centerLat}:${z.centerLng}:${z.radiusKm}:${z.category}`)
            .join('|')
        : 'hidden',
    [zones, showZones]
  );

  // Geofence Circles and Polygons managed strictly via useRef
  useEffect(() => {
    for (const overlay of zoneOverlaysRef.current) {
      overlay.setMap(null);
    }
    zoneOverlaysRef.current = [];

    if (!map || !showZones || typeof google === 'undefined' || !google.maps) return;

    const created: Array<google.maps.Circle | google.maps.Polygon> = [];
    for (const zone of zones) {
      if (!zone.active) continue;
      const color = zoneStrokeColor(zone.category);
      if (zone.kind === 'polygon' && zone.polygonPoints && zone.polygonPoints.length >= 3) {
        const poly = new google.maps.Polygon({
          map,
          paths: zone.polygonPoints.map((pt) => ({ lat: pt.lat, lng: pt.lng })),
          strokeColor: color,
          strokeOpacity: 0.9,
          strokeWeight: 2,
          fillColor: color,
          fillOpacity: 0.14,
          clickable: false,
        });
        created.push(poly);
      } else {
        const circle = new google.maps.Circle({
          map,
          center: { lat: zone.centerLat, lng: zone.centerLng },
          radius: Math.max(500, zone.radiusKm * 1000),
          strokeColor: color,
          strokeOpacity: 0.9,
          strokeWeight: 2,
          fillColor: color,
          fillOpacity: 0.14,
          clickable: false,
        });
        created.push(circle);
      }
    }
    zoneOverlaysRef.current = created;

    return () => {
      for (const overlay of zoneOverlaysRef.current) {
        overlay.setMap(null);
      }
      zoneOverlaysRef.current = [];
    };
  }, [map, showZones, zonesKey]);

  const replayKey = useMemo(
    () =>
      replayPoints && replayPoints.length > 0
        ? `${replayPoints.length}:${replayPoints[0].lat.toFixed(5)}:${replayPoints[0].lng.toFixed(5)}:${replayPoints[replayPoints.length - 1].lat.toFixed(5)}:${replayPoints[replayPoints.length - 1].lng.toFixed(5)}`
        : '',
    [replayPoints]
  );

  // History Replay Polyline managed strictly via useRef
  useEffect(() => {
    if (replayPolylineRef.current) {
      replayPolylineRef.current.setMap(null);
      replayPolylineRef.current = null;
    }

    const pts = replayPointsRef.current;
    if (!map || !pts || pts.length === 0 || typeof google === 'undefined' || !google.maps) {
      return;
    }

    const poly = new google.maps.Polyline({
      map,
      path: pts.map((pt) => ({ lat: pt.lat, lng: pt.lng })),
      strokeColor: '#EA580C',
      strokeOpacity: 0.92,
      strokeWeight: 4,
      geodesic: true,
    });
    replayPolylineRef.current = poly;

    const bounds = new google.maps.LatLngBounds();
    for (const pt of pts) {
      bounds.extend({ lat: pt.lat, lng: pt.lng });
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, 40);
    }

    return () => {
      if (replayPolylineRef.current) {
        replayPolylineRef.current.setMap(null);
        replayPolylineRef.current = null;
      }
    };
  }, [map, replayKey]);

  const userLat = userPosition?.lat ?? null;
  const userLng = userPosition?.lng ?? null;
  const userAccuracy = userPosition?.accuracyM ?? 35;

  // User hardware GPS accuracy circle
  useEffect(() => {
    if (userCircleRef.current) {
      userCircleRef.current.setMap(null);
      userCircleRef.current = null;
    }
    if (!map || userLat === null || userLng === null || typeof google === 'undefined' || !google.maps) {
      return;
    }

    userCircleRef.current = new google.maps.Circle({
      map,
      center: { lat: userLat, lng: userLng },
      radius: Math.max(15, Math.min(2500, userAccuracy)),
      strokeColor: '#0284c7',
      strokeOpacity: 0.85,
      strokeWeight: 1.5,
      fillColor: '#38bdf8',
      fillOpacity: 0.18,
      clickable: false,
    });

    return () => {
      if (userCircleRef.current) {
        userCircleRef.current.setMap(null);
        userCircleRef.current = null;
      }
    };
  }, [map, userLat, userLng, userAccuracy]);

  // Pan to user location when requested
  useEffect(() => {
    if (!map || !focusUserSignal || userLat === null || userLng === null) return;
    map.panTo({ lat: userLat, lng: userLng });
    map.setZoom(13);
  }, [map, focusUserSignal, userLat, userLng]);

  // Pan to focused vehicle when requested
  const focusVehLat = focusVehicle?.lat ?? null;
  const focusVehLng = focusVehicle?.lng ?? null;
  const focusVehSignal = focusVehicle?.signal ?? 0;
  useEffect(() => {
    if (!map || !focusVehSignal || focusVehLat === null || focusVehLng === null) return;
    map.panTo({ lat: focusVehLat, lng: focusVehLng });
    map.setZoom(13);
  }, [map, focusVehSignal, focusVehLat, focusVehLng]);

  // External zoom / reset toolbar triggers
  const controlSeq = controlsSignal?.seq ?? 0;
  const controlKind = controlsSignal?.kind ?? null;
  useEffect(() => {
    if (!map || !controlSeq || !controlKind) return;
    const currentZoom = map.getZoom() ?? DEFAULT_ZOOM;
    if (controlKind === 'in') {
      map.setZoom(Math.min(20, currentZoom + 1));
    } else if (controlKind === 'out') {
      map.setZoom(Math.max(2, currentZoom - 1));
    } else if (controlKind === 'reset') {
      const pts = replayPointsRef.current;
      if (pts && pts.length > 0 && typeof google !== 'undefined' && google.maps) {
        const bounds = new google.maps.LatLngBounds();
        for (const p of pts) bounds.extend({ lat: p.lat, lng: p.lng });
        map.fitBounds(bounds, 40);
        return;
      }
      const vehs = vehiclesRef.current;
      if (vehs.length > 0 && typeof google !== 'undefined' && google.maps) {
        const bounds = new google.maps.LatLngBounds();
        for (const v of vehs) bounds.extend({ lat: v.lat, lng: v.lng });
        map.fitBounds(bounds, 40);
        return;
      }
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
    }
  }, [map, controlSeq, controlKind]);

  // Live Traffic Layer
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    if (showTraffic) {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = new google.maps.TrafficLayer();
      }
      trafficLayerRef.current.setMap(map);
    } else if (trafficLayerRef.current) {
      trafficLayerRef.current.setMap(null);
    }
    return () => {
      if (trafficLayerRef.current) {
        trafficLayerRef.current.setMap(null);
      }
    };
  }, [map, showTraffic]);

  // Attach computed Routes API polylines
  useEffect(() => {
    if (!map) return;
    for (const line of routePolylines) {
      line.setMap(map);
    }
    return () => {
      for (const line of routePolylines) {
        line.setMap(null);
      }
    };
  }, [map, routePolylines]);

  // Pan to searched destination
  useEffect(() => {
    if (!map || !destination) return;
    map.panTo({ lat: destination.lat, lng: destination.lng });
    if ((map.getZoom() ?? DEFAULT_ZOOM) < 12) {
      map.setZoom(13);
    }
  }, [map, destination]);

  return null;
}

type RouteTravelMode = 'DRIVING' | 'WALKING' | 'BICYCLING';

function FleetGoogleMapInner({
  vehicles,
  zones,
  isDark,
  selectedVehicleId,
  onSelectVehicle,
  showZones = true,
  replayPoints,
  replayIndex = 0,
  userPosition = null,
  focusUserSignal = 0,
  focusVehicle = null,
}: Omit<FleetGoogleMapProps, 'apiKey'>) {
  const status = useApiLoadingStatus();
  const map = useMap();
  const [mapTypeId, setMapTypeId] = useState<GoogleBasemapType>('roadmap');
  const [showTraffic, setShowTraffic] = useState(false);
  const [controlsSignal, setControlsSignal] = useState<{
    kind: 'in' | 'out' | 'reset';
    seq: number;
  } | null>(null);

  // Places API (New) search state
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<
    Array<{ id: string; text: string; prediction: google.maps.places.PlacePrediction }>
  >([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [destination, setDestination] = useState<{ lat: number; lng: number; label: string } | null>(
    null
  );

  // Routes API state
  const [travelMode, setTravelMode] = useState<RouteTravelMode>('DRIVING');
  const [routeBusy, setRouteBusy] = useState(false);
  const [routeSummary, setRouteSummary] = useState<{ distance: string; duration: string } | null>(
    null
  );
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routePolylines, setRoutePolylines] = useState<google.maps.Polyline[]>([]);

  const mapId = useMemo(() => getGoogleMapsMapId(), []);
  const activeReplayPoint =
    replayPoints && replayPoints.length > 0
      ? replayPoints[Math.max(0, Math.min(replayPoints.length - 1, replayIndex))]
      : null;

  const triggerControl = useCallback((kind: 'in' | 'out' | 'reset') => {
    setControlsSignal((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  // Places API (New) AutocompleteSuggestion with sessionToken
  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 3 || status !== APILoadingStatus.LOADED) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        setSearchError(null);
        const placesLib = (await google.maps.importLibrary('places')) as google.maps.PlacesLibrary;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: q,
            sessionToken: sessionTokenRef.current,
          });
        if (cancelled) return;
        const mapped = raw
          .map((s) => s.placePrediction)
          .filter((p): p is google.maps.places.PlacePrediction => Boolean(p))
          .slice(0, 5)
          .map((p, idx) => ({
            id: p.placeId || String(idx),
            text: p.text.toString(),
            prediction: p,
          }));
        setSuggestions(mapped);
      } catch (err) {
        if (!cancelled) {
          setSuggestions([]);
          setSearchError(
            err instanceof Error ? err.message : 'Places API (New) unavailable or quota reached.'
          );
        }
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText, status]);

  const handleSelectSuggestion = async (item: {
    id: string;
    text: string;
    prediction: google.maps.places.PlacePrediction;
  }) => {
    try {
      setSearchError(null);
      const place = item.prediction.toPlace();
      await place.fetchFields({ fields: ['location', 'displayName', 'formattedAddress'] });
      sessionTokenRef.current = null;
      setSuggestions([]);
      setSearchText(item.text);
      const loc = place.location;
      if (loc) {
        setDestination({
          lat: loc.lat(),
          lng: loc.lng(),
          label: place.displayName || place.formattedAddress || item.text,
        });
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to fetch place coordinates.');
    }
  };

  const handleComputeRoute = async (modeOverride?: RouteTravelMode) => {
    if (!destination) return;
    const activeMode = modeOverride ?? travelMode;
    const selectedVeh = selectedVehicleId
      ? vehicles.find((v) => v.id === selectedVehicleId) ?? null
      : null;
    const originCoords = selectedVeh
      ? { lat: selectedVeh.lat, lng: selectedVeh.lng }
      : userPosition
      ? { lat: userPosition.lat, lng: userPosition.lng }
      : vehicles[0]
      ? { lat: vehicles[0].lat, lng: vehicles[0].lng }
      : null;

    if (!originCoords) {
      setRouteError('Select a vehicle or enable GPS to compute a route.');
      return;
    }

    setRouteBusy(true);
    setRouteError(null);
    try {
      const routesLib = (await google.maps.importLibrary('routes')) as google.maps.RoutesLibrary;
      const travelModeEnum =
        activeMode === 'WALKING'
          ? google.maps.TravelMode.WALKING
          : activeMode === 'BICYCLING'
          ? google.maps.TravelMode.BICYCLING
          : google.maps.TravelMode.DRIVING;

      const result = await routesLib.Route.computeRoutes({
        origin: originCoords,
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode: travelModeEnum,
        fields: ['path', 'distanceMeters', 'durationMillis', 'localizedValues'],
      });

      const first = result.routes?.[0];
      if (!first) {
        setRouteError('No route found for this destination.');
        setRoutePolylines([]);
        setRouteSummary(null);
        return;
      }

      const polylines = first.createPolylines({
        polylineOptions: {
          strokeColor: '#EA580C',
          strokeOpacity: 0.9,
          strokeWeight: 5,
        },
      });
      setRoutePolylines(polylines);
      const distText =
        first.localizedValues?.distance ??
        (typeof first.distanceMeters === 'number'
          ? `${(first.distanceMeters / 1000).toFixed(1)} km`
          : '—');
      const durText =
        first.localizedValues?.duration ??
        (typeof first.durationMillis === 'number'
          ? `${Math.max(1, Math.round(first.durationMillis / 60000))} min`
          : '—');
      setRouteSummary({ distance: distText, duration: durText });

      if (map) {
        const bounds = new google.maps.LatLngBounds();
        bounds.extend(originCoords);
        bounds.extend({ lat: destination.lat, lng: destination.lng });
        map.fitBounds(bounds, 60);
      }
    } catch (err) {
      setRouteError(
        err instanceof Error ? err.message : 'Routes API unavailable, restricted, or quota exceeded.'
      );
    } finally {
      setRouteBusy(false);
    }
  };

  const clearRouteAndDestination = () => {
    setDestination(null);
    setRoutePolylines([]);
    setRouteSummary(null);
    setRouteError(null);
    setSearchText('');
    setSuggestions([]);
  };

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-100 dark:bg-[#0b1320] text-slate-700 dark:text-slate-200">
        <p className="text-sm font-semibold">Unable to load Google Maps</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
          Please check your network connection, Maps JavaScript API enablement, HTTP referrer restrictions, or API quota.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <GoogleMap
        defaultCenter={DEFAULT_CENTER}
        defaultZoom={DEFAULT_ZOOM}
        mapId={mapId}
        mapTypeId={mapTypeId}
        colorScheme={isDark ? ColorScheme.DARK : ColorScheme.LIGHT}
        gestureHandling="greedy"
        disableDefaultUI
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={() => onSelectVehicle(null)}
      >
        <FleetGoogleMapOverlays
          zones={zones}
          showZones={showZones}
          replayPoints={replayPoints}
          userPosition={userPosition}
          focusUserSignal={focusUserSignal}
          focusVehicle={focusVehicle}
          vehicles={vehicles}
          controlsSignal={controlsSignal}
          showTraffic={showTraffic}
          destination={destination}
          routePolylines={routePolylines}
        />

        {destination && (
          <AdvancedMarker
            position={{ lat: destination.lat, lng: destination.lng }}
            title={destination.label}
            zIndex={550}
          >
            <div className="px-2 py-1 rounded-lg bg-[#EA580C] text-white text-[11px] font-semibold shadow-lg border border-white">
              {destination.label.slice(0, 28)}
            </div>
          </AdvancedMarker>
        )}

        {userPosition && (
          <AdvancedMarker
            position={{ lat: userPosition.lat, lng: userPosition.lng }}
            title={`My GPS location (${userPosition.lat.toFixed(4)}, ${userPosition.lng.toFixed(4)})`}
            zIndex={400}
          >
            <div className="w-4 h-4 rounded-full bg-sky-600 border-2 border-white shadow-md" />
          </AdvancedMarker>
        )}

        {(!replayPoints || replayPoints.length === 0) &&
          vehicles.map((v) => {
            const isSelected = v.id === selectedVehicleId;
            return (
              <AdvancedMarker
                key={v.id}
                position={{ lat: v.lat, lng: v.lng }}
                title={`${v.plate} · ${v.speedKmh} km/h`}
                zIndex={isSelected ? 500 : v.status === 'moving' ? 100 : 10}
                onClick={() => onSelectVehicle(v.id)}
              >
                <VehiclePin vehicle={v} isSelected={isSelected} isDark={isDark} />
              </AdvancedMarker>
            );
          })}

        {activeReplayPoint && (
          <AdvancedMarker
            position={{ lat: activeReplayPoint.lat, lng: activeReplayPoint.lng }}
            title={`${activeReplayPoint.label} · ${activeReplayPoint.speedKmh} km/h`}
            zIndex={600}
          >
            <div className="w-5 h-5 rounded-full bg-[#EA580C] border-2 border-white shadow-lg" />
          </AdvancedMarker>
        )}
      </GoogleMap>

      {/* Places API (New) Search & Routes API Panel */}
      <div className="absolute top-3 left-3 z-[900] w-72 max-w-[calc(100%-8rem)] space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search address (Places API New)…"
            className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white shadow-sm"
          />
          {(searchText || destination) && (
            <button
              type="button"
              onClick={clearRouteAndDestination}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {suggestions.length > 0 && (
          <div className="rounded-xl bg-white/98 dark:bg-[#161b24]/98 border border-slate-200 dark:border-white/12 shadow-lg overflow-hidden">
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void handleSelectSuggestion(item)}
                className="w-full text-left px-3 py-1.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 border-b last:border-b-0 border-slate-100 dark:border-white/5 cursor-pointer"
              >
                {item.text}
              </button>
            ))}
          </div>
        )}

        {destination && (
          <div className="rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 p-2 shadow-sm space-y-1.5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-800 dark:text-white truncate">
              <span className="truncate">{destination.label}</span>
              {routeSummary && (
                <span className="shrink-0 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  {routeSummary.distance} · {routeSummary.duration}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'DRIVING', label: 'Car' },
                  { id: 'WALKING', label: 'Walk' },
                  { id: 'BICYCLING', label: 'Bike' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setTravelMode(m.id);
                    void handleComputeRoute(m.id);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                    travelMode === m.id
                      ? 'bg-[#EA580C] text-white'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <button
                type="button"
                disabled={routeBusy}
                onClick={() => void handleComputeRoute()}
                className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[10px] font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Route className="w-3 h-3" />
                {routeBusy ? '…' : 'Route'}
              </button>
            </div>
          </div>
        )}

        {(searchError || routeError) && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-2.5 py-1.5 text-[10px] text-rose-700 dark:text-rose-200">
            {searchError || routeError}
          </div>
        )}
      </div>

      {/* Google Maps Layer, Traffic & Zoom Controls */}
      <div className="absolute top-3 right-3 z-[900] flex flex-col items-end gap-2">
        <div className="inline-flex items-center gap-0.5 rounded-xl bg-white/95 dark:bg-[#161b24]/95 backdrop-blur-md border border-slate-200 dark:border-white/12 p-1 shadow-sm">
          <Layers className="w-3.5 h-3.5 mx-1.5 text-[#EA580C] shrink-0" />
          {(
            [
              { id: 'roadmap', label: 'Map' },
              { id: 'satellite', label: 'Satellite' },
              { id: 'hybrid', label: 'Hybrid' },
              { id: 'terrain', label: 'Terrain' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setMapTypeId(mode.id)}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                mapTypeId === mode.id
                  ? 'bg-[#EA580C] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              {mode.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowTraffic((v) => !v)}
            className={`ml-0.5 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
              showTraffic
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
            title="Live Traffic Layer"
          >
            <Navigation2 className="w-3 h-3" />
            Traffic
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => triggerControl('in')}
            aria-label="Zoom in Google Map"
            className="w-8 h-8 rounded-lg bg-white/95 dark:bg-[#161b24]/95 border border-slate-200 dark:border-white/12 text-slate-700 dark:text-white flex items-center justify-center shadow-sm hover:border-[#EA580C] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => triggerControl('out')}
            aria-label="Zoom out Google Map"
            className="w-8 h-8 rounded-lg bg-white/95 dark:bg-[#161b24]/95 border border-slate-200 dark:border-white/12 text-slate-700 dark:text-white flex items-center justify-center shadow-sm hover:border-[#EA580C] cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => triggerControl('reset')}
            aria-label="Recenter on fleet"
            title="Recenter on fleet"
            className="w-8 h-8 rounded-lg bg-white/95 dark:bg-[#161b24]/95 border border-slate-200 dark:border-white/12 text-slate-700 dark:text-white flex items-center justify-center shadow-sm hover:border-[#EA580C] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function FleetGoogleMap(props: FleetGoogleMapProps) {
  const { apiKey, ...rest } = props;
  return (
    <APIProvider apiKey={apiKey} libraries={['marker', 'places', 'routes']} language="en" region="US">
      <FleetGoogleMapInner {...rest} />
    </APIProvider>
  );
}
