import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { io, type Socket } from 'socket.io-client';
import {
  BarChart3,
  BellRing,
  ClipboardCheck,
  Compass,
  Cpu,
  Crosshair,
  Database,
  ExternalLink,
  FileUp,
  History,
  KeyRound,
  LayoutGrid,
  LocateFixed,
  Lock,
  Navigation,
  Pause,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  SatelliteDish,
  Search,
  Send,
  ShieldAlert,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import {
  computeFleetKpis,
  evaluateImmobilizationGuard,
  filterByEntityScope,
  filterVehiclesByScope,
  FLEET_ROLE_LIST,
  FLEET_ROLE_META,
  FLEET_VEHICLE_TYPE_LABELS,
  type FleetAlert,
  type FleetRole,
  type FleetTenantState,
  type FleetVehicle,
  type FleetVehicleStatus,
  type FleetVehicleType,
} from '../../data/geoFlotte';
import { fleetApi, getAuthSnapshot, subscribeAuth } from '../../services/apiClient';
import { buildGoogleMapsPlaceUrl } from '../../utils/googleMapsLinks';
import { FleetLiveMap } from './FleetLiveMap';
import { FleetHistoryTab } from './FleetHistoryTab';
import { FleetDatabaseTab } from './FleetDatabaseTab';
import { FleetDriversTab } from './FleetDriversTab';
import { FleetZonesAlertsTab } from './FleetZonesAlertsTab';
import { FleetReportsTab } from './FleetReportsTab';
import { FleetAssetsTab } from './FleetAssetsTab';
import { FleetOperationsTab } from './FleetOperationsTab';
import { FleetSolutionsTab } from './FleetSolutionsTab';
import { FleetNavigationProTab } from './FleetNavigationProTab';
import {
  FleetProductionModal,
  type FleetProductionSection,
} from './FleetProductionModal';

type FleetTabId =
  | 'live'
  | 'nav-pro'
  | 'solutions'
  | 'history'
  | 'database'
  | 'drivers'
  | 'zones'
  | 'reports'
  | 'assets'
  | 'ops';

interface GeoFlotteViewProps {
  isDark: boolean;
  isWorkspaceAdmin: boolean;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

const TABS: Array<{ id: FleetTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'live', label: 'Live Map', icon: Navigation },
  { id: 'nav-pro', label: 'Navigation Pro & Maps', icon: Compass },
  { id: 'solutions', label: 'Solutions', icon: LayoutGrid },
  { id: 'history', label: 'History', icon: History },
  { id: 'database', label: 'Database (2 min)', icon: Database },
  { id: 'drivers', label: 'Drivers & iButton', icon: KeyRound },
  { id: 'zones', label: 'Zones & Alerts', icon: BellRing },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'assets', label: 'Fleet & Missions', icon: Wrench },
  { id: 'ops', label: 'Operations & Accounts', icon: ClipboardCheck },
];

function mergeVehicleUpdates(current: FleetVehicle[], incoming: FleetVehicle[]): FleetVehicle[] {
  if (!incoming || incoming.length === 0) return current;
  const incomingMap = new Map<string, FleetVehicle>();
  for (const v of incoming) {
    incomingMap.set(v.id, v);
  }
  const seen = new Set<string>();
  const updated = current.map((existing) => {
    const replacement = incomingMap.get(existing.id);
    if (replacement) {
      seen.add(existing.id);
      return replacement;
    }
    return existing;
  });
  const added = incoming.filter((v) => !seen.has(v.id));
  return added.length > 0 ? [...added, ...updated] : updated;
}

function mergeAlertUpdates(current: FleetAlert[], incoming?: FleetAlert[]): FleetAlert[] {
  if (!incoming || incoming.length === 0) return current;
  const seen = new Set(current.map((a) => a.id));
  const fresh = incoming.filter((a) => !seen.has(a.id));
  if (fresh.length === 0) return current;
  return [...fresh, ...current].slice(0, 300);
}

function sourceShortLabel(source?: FleetVehicle['trackingSource']): { label: string; cls: string } | null {
  if (source === 'gps_hardware') {
    return {
      label: 'Tracker',
      cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (source === 'mobile_gps') {
    return {
      label: 'Mobile',
      cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    };
  }
  if (source === 'api_webhook') {
    return {
      label: 'Webhook',
      cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    };
  }
  if (source === 'gps_import') {
    return {
      label: 'Import',
      cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  return null;
}

export function GeoFlotteView({
  isDark,
  isWorkspaceAdmin,
  onNotify,
}: GeoFlotteViewProps) {
  const [fleet, setFleet] = useState<FleetTenantState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FleetTabId>('live');
  const [paused, setPaused] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(() => getAuthSnapshot().accessToken);
  const [wsConnected, setWsConnected] = useState(false);
  const [dbRefreshSignal, setDbRefreshSignal] = useState(0);
  const [showProductionModal, setShowProductionModal] = useState(false);
  const [productionModalSection, setProductionModalSection] =
    useState<FleetProductionSection>('connectors');
  const [productionModalVehicleType, setProductionModalVehicleType] =
    useState<FleetVehicleType | undefined>(undefined);

  const openProductionModal = (
    section: FleetProductionSection = 'connectors',
    vehicleType?: FleetVehicleType
  ) => {
    setProductionModalSection(section);
    setProductionModalVehicleType(vehicleType);
    setShowProductionModal(true);
  };

  // Browser / Mobile Hardware GPS state
  const [userPosition, setUserPosition] = useState<{
    lat: number;
    lng: number;
    accuracyM: number;
    speedKmh?: number | null;
    headingDeg?: number | null;
  } | null>(null);
  const [focusUserSignal, setFocusUserSignal] = useState(0);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsWatching, setGpsWatching] = useState(false);
  const [gpsTargetVehicleId, setGpsTargetVehicleId] = useState<string>('');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastGpsSentAt, setLastGpsSentAt] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastWatchPushRef = useRef<number>(0);
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  // RBAC live scope preview
  const [previewRole, setPreviewRole] = useState<FleetRole>(isWorkspaceAdmin ? 'admin' : 'global');
  const [scopedEntityId, setScopedEntityId] = useState<string>('ent-eu-west');

  // Live map filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEntityId, setFilterEntityId] = useState<string>('all');
  const [filterType, setFilterType] = useState<FleetVehicleType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<FleetVehicleStatus | 'all'>('all');
  const [showZones, setShowZones] = useState(true);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [historyVehicleId, setHistoryVehicleId] = useState<string | null>(null);

  // Safe remote restart-inhibitor confirmation modal
  const [lockModalVehicle, setLockModalVehicle] = useState<FleetVehicle | null>(null);
  const [lockAction, setLockAction] = useState<'lock' | 'unlock'>('lock');
  const [lockReason, setLockReason] = useState('');
  const [lockConfirmed, setLockConfirmed] = useState(false);
  const [lockSubmitting, setLockSubmitting] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  const effectiveIsAdmin = isWorkspaceAdmin && previewRole === 'admin';

  useEffect(() => {
    return subscribeAuth((snap) => {
      setAccessToken(snap.accessToken);
    });
  }, []);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fleetApi.getState();
      setFleet(data.fleet);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load GeoFleet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Keep GPS target selector synchronized with fleet / selection
  useEffect(() => {
    if (!fleet || fleet.vehicles.length === 0) return;
    if (selectedVehicleId && fleet.vehicles.some((v) => v.id === selectedVehicleId)) {
      setGpsTargetVehicleId(selectedVehicleId);
      return;
    }
    if (!gpsTargetVehicleId || !fleet.vehicles.some((v) => v.id === gpsTargetVehicleId)) {
      setGpsTargetVehicleId(fleet.vehicles[0].id);
    }
  }, [fleet, selectedVehicleId, gpsTargetVehicleId]);

  // Authenticated Socket.IO real-time telemetry & alerts stream
  useEffect(() => {
    if (!accessToken || paused) {
      setWsConnected(false);
      return;
    }

    const socket: Socket = io(window.location.origin, {
      path: '/socket.io',
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnectionDelay: 1500,
      reconnectionDelayMax: 6000,
    });

    socket.on('connect', () => {
      setWsConnected(true);
    });

    socket.on('fleet:connected', () => {
      setWsConnected(true);
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    socket.on('connect_error', () => {
      setWsConnected(false);
    });

    socket.on(
      'fleet:telemetry',
      (payload: {
        vehicles?: FleetVehicle[];
        generatedAlerts?: FleetAlert[];
        lastTickAt?: string;
      }) => {
        setFleet((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            vehicles: payload.vehicles ? mergeVehicleUpdates(prev.vehicles, payload.vehicles) : prev.vehicles,
            alerts: payload.generatedAlerts ? mergeAlertUpdates(prev.alerts, payload.generatedAlerts) : prev.alerts,
            lastTickAt: payload.lastTickAt ?? new Date().toISOString(),
          };
        });
      }
    );

    socket.on('fleet:alert', (payload: { alerts?: FleetAlert[]; lastTickAt?: string }) => {
      if (!payload.alerts || payload.alerts.length === 0) return;
      setFleet((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          alerts: mergeAlertUpdates(prev.alerts, payload.alerts),
          lastTickAt: payload.lastTickAt ?? prev.lastTickAt,
        };
      });
      const first = payload.alerts[0];
      if (first) {
        onNotifyRef.current('error', `Real-time alert (${first.vehiclePlate}): ${first.message}`);
      }
    });

    socket.on('fleet:db_snapshot', () => {
      setDbRefreshSignal((s) => s + 1);
    });

    return () => {
      socket.disconnect();
      setWsConnected(false);
    };
  }, [accessToken, paused]);

  // Fallback polling / demo tick when simulation is enabled or WebSocket is offline
  const simulationEnabled = fleet?.simulationEnabled !== false;
  useEffect(() => {
    if (!fleet || paused) return;
    if (!simulationEnabled && wsConnected) return;

    const intervalMs = simulationEnabled ? 4000 : 12000;
    const timer = window.setInterval(async () => {
      try {
        const res = await fleetApi.getLiveTick();
        setFleet((prev) =>
          prev
            ? {
                ...prev,
                vehicles: mergeVehicleUpdates(prev.vehicles, res.vehicles),
                lastTickAt: res.lastTickAt,
                simulationEnabled:
                  typeof res.simulationEnabled === 'boolean'
                    ? res.simulationEnabled
                    : prev.simulationEnabled,
              }
            : prev
        );
      } catch {
        // Silent transient polling skip
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [Boolean(fleet), paused, simulationEnabled, wsConnected]);

  const sendCoordinatesToVehicle = useCallback(
    async (
      vehicleId: string,
      coords: {
        lat: number;
        lng: number;
        accuracyM?: number | null;
        speedKmh?: number | null;
        headingDeg?: number | null;
      },
      silent = false
    ) => {
      try {
        const res = await fleetApi.checkinTelemetry({
          vehicleId,
          lat: coords.lat,
          lng: coords.lng,
          accuracyM: coords.accuracyM ?? null,
          speedKmh: coords.speedKmh ?? 0,
          headingDeg: coords.headingDeg ?? 0,
          ignitionOn: true,
          source: 'mobile_gps',
        });
        setFleet(res.fleet);
        setSelectedVehicleId(res.vehicle.id);
        setLastGpsSentAt(new Date().toISOString());
        setGpsError(null);
        if (!silent) {
          const alertMsg =
            res.generatedAlerts.length > 0
              ? ` · ${res.generatedAlerts.length} alert(s) triggered`
              : '';
          onNotify(
            'success',
            `GPS position sent to ${res.vehicle.plate} (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})${alertMsg}.`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'GPS transmission failed.';
        setGpsError(msg);
        if (!silent) onNotify('error', msg);
      }
    },
    [onNotify]
  );

  const readBrowserGps = (): Promise<{
    lat: number;
    lng: number;
    accuracyM: number;
    speedKmh: number | null;
    headingDeg: number | null;
  }> => {
    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        reject(new Error('Hardware geolocation is not supported by this browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const speedKmh =
            typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : null;
          const headingDeg =
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0
              ? Math.round(pos.coords.heading)
              : null;
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.round(pos.coords.accuracy || 15),
            speedKmh,
            headingDeg,
          });
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error('GPS permission denied. Allow location access in your browser.'));
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            reject(new Error('GPS signal is unavailable on this device.'));
          } else {
            reject(new Error('GPS location request timed out.'));
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    });
  };

  const handleLocateMe = async () => {
    setGpsBusy(true);
    setGpsError(null);
    try {
      const coords = await readBrowserGps();
      setUserPosition(coords);
      setFocusUserSignal((s) => s + 1);
      onNotify(
        'success',
        `GPS position acquired (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)} · ±${coords.accuracyM} m).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to determine location.';
      setGpsError(msg);
      onNotify('error', msg);
    } finally {
      setGpsBusy(false);
    }
  };

  const handlePushCurrentPosition = async () => {
    const targetId = gpsTargetVehicleId || selectedVehicleId || fleet?.vehicles[0]?.id;
    if (!targetId) {
      setGpsError('No target vehicle selected.');
      return;
    }
    setGpsBusy(true);
    setGpsError(null);
    try {
      const coords = await readBrowserGps();
      setUserPosition(coords);
      setFocusUserSignal((s) => s + 1);
      await sendCoordinatesToVehicle(targetId, coords, false);
    } catch (err) {
      // If userPosition was already obtained before permission/transient failure, still allow sending cached userPosition
      if (userPosition) {
        await sendCoordinatesToVehicle(targetId, userPosition, false);
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to read GPS sensor.';
        setGpsError(msg);
        onNotify('error', msg);
      }
    } finally {
      setGpsBusy(false);
    }
  };

  const stopWatchingGps = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsWatching(false);
  }, []);

  const toggleContinuousWatch = () => {
    if (gpsWatching) {
      stopWatchingGps();
      onNotify('success', 'Continuous GPS tracking stopped.');
      return;
    }
    const targetId = gpsTargetVehicleId || selectedVehicleId || fleet?.vehicles[0]?.id;
    if (!targetId) {
      setGpsError('Select a target vehicle.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const msg = 'Continuous geolocation is not supported by this browser.';
      setGpsError(msg);
      onNotify('error', msg);
      return;
    }

    setGpsError(null);
    setGpsWatching(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy || 15),
          speedKmh:
            typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : 0,
          headingDeg:
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0
              ? Math.round(pos.coords.heading)
              : 0,
        };
        setUserPosition(coords);
        const now = Date.now();
        if (now - lastWatchPushRef.current >= 3000) {
          lastWatchPushRef.current = now;
          void sendCoordinatesToVehicle(targetId, coords, true);
        }
      },
      (err) => {
        setGpsError(err.message || 'Continuous GPS stream error.');
        stopWatchingGps();
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
    onNotify('success', 'Continuous hardware GPS tracking enabled (live stream).');
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const scopedVehicles = useMemo(() => {
    if (!fleet) return [];
    return filterVehiclesByScope(fleet.vehicles, previewRole, scopedEntityId);
  }, [fleet, previewRole, scopedEntityId]);

  const scopedDrivers = useMemo(() => {
    if (!fleet) return [];
    return filterByEntityScope(fleet.drivers, previewRole, scopedEntityId);
  }, [fleet, previewRole, scopedEntityId]);

  const scopedAlerts = useMemo(() => {
    if (!fleet) return [];
    return filterByEntityScope(fleet.alerts, previewRole, scopedEntityId);
  }, [fleet, previewRole, scopedEntityId]);

  const scopedReservations = useMemo(() => {
    if (!fleet) return [];
    return filterByEntityScope(fleet.reservations, previewRole, scopedEntityId);
  }, [fleet, previewRole, scopedEntityId]);

  const scopedMissions = useMemo(() => {
    if (!fleet) return [];
    return filterByEntityScope(fleet.missions, previewRole, scopedEntityId);
  }, [fleet, previewRole, scopedEntityId]);

  const scopedEntities = useMemo(() => {
    if (!fleet) return [];
    if (previewRole === 'entity_head' || previewRole === 'restricted') {
      return fleet.entities.filter((e) => e.id === scopedEntityId);
    }
    return fleet.entities;
  }, [fleet, previewRole, scopedEntityId]);

  const filteredLiveVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedVehicles.filter((v) => {
      if (filterEntityId !== 'all' && v.entityId !== filterEntityId) return false;
      if (filterType !== 'all' && v.type !== filterType) return false;
      if (filterStatus !== 'all' && v.status !== filterStatus) return false;
      if (
        q &&
        !v.plate.toLowerCase().includes(q) &&
        !v.brand.toLowerCase().includes(q) &&
        !v.model.toLowerCase().includes(q) &&
        !v.trackerSerial.toLowerCase().includes(q) &&
        !(v.deviceImei || '').toLowerCase().includes(q) &&
        !(v.simPhoneNumber || '').toLowerCase().includes(q) &&
        !(v.simIccid || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedVehicles, filterEntityId, filterType, filterStatus, searchQuery]);

  const kpis = useMemo(
    () => computeFleetKpis(scopedVehicles, scopedAlerts),
    [scopedVehicles, scopedAlerts]
  );

  const openLockModal = (vehicle: FleetVehicle) => {
    setLockModalVehicle(vehicle);
    setLockAction(vehicle.lockStatus === 'locked' ? 'unlock' : 'lock');
    setLockReason('');
    setLockConfirmed(false);
    setLockError(null);
  };

  const handleConfirmLock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockModalVehicle) return;
    const guard = evaluateImmobilizationGuard({
      vehicle: lockModalVehicle,
      role: effectiveIsAdmin ? 'admin' : previewRole,
      action: lockAction,
      confirmed: lockConfirmed,
      reason: lockReason,
    });
    if (!guard.allowed) {
      setLockError(guard.error ?? 'Command denied.');
      return;
    }
    setLockSubmitting(true);
    setLockError(null);
    try {
      const res = await fleetApi.immobilizeVehicle(lockModalVehicle.id, {
        action: lockAction,
        confirmed: lockConfirmed,
        reason: lockReason.trim() || 'Unlock authorized by administrator',
      });
      setFleet(res.fleet);
      setLockModalVehicle(null);
      onNotify(
        'success',
        lockAction === 'lock'
          ? `Restart inhibitor activated on ${res.vehicle.plate}.`
          : `Restart re-authorized on ${res.vehicle.plate}.`
      );
    } catch (err) {
      setLockError(err instanceof Error ? err.message : 'Error executing command.');
    } finally {
      setLockSubmitting(false);
    }
  };

  const runMutation = async (fn: () => Promise<{ fleet: FleetTenantState }>, okMsg: string) => {
    try {
      const res = await fn();
      setFleet(res.fleet);
      onNotify('success', okMsg);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Operation denied.');
    }
  };

  if (loading && !fleet) {
    return (
      <div
        data-testid="geoflotte-view"
        className="flex flex-1 items-center justify-center p-10 text-sm text-slate-500 dark:text-[#9ca3af]"
      >
        <RefreshCw className="w-4 h-4 mr-2 animate-spin text-[#EA580C]" />
        Loading GeoFleet…
      </div>
    );
  }

  if (error || !fleet) {
    return (
      <div
        data-testid="geoflotte-view"
        className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center"
      >
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {error ?? 'GeoFleet data unavailable.'}
        </p>
        <button
          type="button"
          onClick={loadState}
          className="rounded-xl bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c2410c] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const realTrackedCount = fleet.vehicles.filter(
    (v) => v.trackingSource && v.trackingSource !== 'simulated'
  ).length;

  return (
    <div
      data-testid="geoflotte-view"
      className="flex flex-col gap-4 p-3 sm:p-5 w-full max-w-[1600px] mx-auto overflow-x-clip shrink-0"
    >
      {/* Top hero header + RBAC scope preview + Live Socket & Production triggers */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#16181d]/85 backdrop-blur-md px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#EA580C] to-amber-500 text-white shadow-sm">
            <Navigation className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                GeoFleet
              </h2>
              <span
                data-testid="geoflotte-ws-status"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  wsConnected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                {wsConnected ? 'WebSocket Live' : paused ? 'Stream paused' : 'API Sync'}
              </span>
              <span
                data-testid="geoflotte-mode-badge"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  simulationEnabled
                    ? 'border-slate-300/60 dark:border-white/15 bg-slate-100/80 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    : 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                }`}
              >
                {simulationEnabled ? 'Hybrid (Demo + Real GPS)' : 'Live Production'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-[#9ca3af] tabular-nums">
                {realTrackedCount} real GPS unit(s) · Capacity {fleet.contractVehicleCapacity}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#9ca3af] truncate">
              Real-time WebSocket tracking, OsmAnd/Traccar trackers, mobile hardware GPS, geofencing, and SLA monitoring.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="geoflotte-open-production"
            onClick={() => openProductionModal('connectors')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c2410c] shadow-xs cursor-pointer transition"
          >
            <SatelliteDish className="w-3.5 h-3.5" />
            GPS Connectors &amp; Production
          </button>
          <button
            type="button"
            data-testid="geoflotte-open-import"
            onClick={() => openProductionModal('import')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-white hover:border-[#EA580C] cursor-pointer transition"
          >
            <FileUp className="w-3.5 h-3.5 text-[#EA580C]" />
            Import / Enter
          </button>

          <label className="text-[11px] font-medium text-slate-500 dark:text-[#9ca3af]">
            Active role:
          </label>
          <select
            data-testid="geoflotte-role-select"
            value={previewRole}
            onChange={(e) => setPreviewRole(e.target.value as FleetRole)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-white cursor-pointer"
          >
            {FLEET_ROLE_LIST.map((role) => (
              <option key={role} value={role}>
                {FLEET_ROLE_META[role].shortLabel}
              </option>
            ))}
          </select>

          {(previewRole === 'entity_head' || previewRole === 'restricted') && (
            <select
              value={scopedEntityId}
              onChange={(e) => setScopedEntityId(e.target.value)}
              className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 cursor-pointer"
            >
              {fleet.entities.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  {ent.code} — {ent.hubCity}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#282a2d] cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5 text-emerald-500" /> : <Pause className="w-3.5 h-3.5 text-amber-500" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Visible fleet', value: String(kpis.total), sub: `${kpis.availabilityPct}% avail.`, tone: 'text-slate-900 dark:text-white' },
          { label: 'Moving', value: String(kpis.moving), sub: 'Active GPS', tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Engine idle', value: String(kpis.idle), sub: 'Ignition ON', tone: 'text-amber-600 dark:text-amber-400' },
          { label: 'Offline', value: String(kpis.offline), sub: 'Check tracker', tone: 'text-rose-600 dark:text-rose-400' },
          { label: 'Open alerts', value: String(kpis.openAlerts), sub: `${kpis.keylessCount} keyless`, tone: 'text-[#EA580C]' },
          { label: 'Avg. fuel', value: `${kpis.avgFuelL100}`, sub: 'L / 100 km', tone: 'text-sky-600 dark:text-sky-400' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 px-3 py-2.5"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9ca3af]">
              {item.label}
            </div>
            <div className={`mt-1 text-lg font-bold tabular-nums ${item.tone}`}>{item.value}</div>
            <div className="text-[10px] text-slate-400">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* 7 Segmented Module Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/75 dark:bg-[#16181d]/75 p-1.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`geoflotte-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[#EA580C] text-white shadow-xs'
                  : 'text-slate-600 dark:text-white/75 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Module Body */}
      {activeTab === 'live' && (
        <div className="space-y-3">
          {/* Map Filters */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 px-3 py-2.5">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by plate, model, or tracker no.…"
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <select
              value={filterEntityId}
              onChange={(e) => setFilterEntityId(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="all">All entities ({scopedEntities.length})</option>
              {scopedEntities.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  {ent.code} ({ent.hubCity})
                </option>
              ))}
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as FleetVehicleType | 'all')}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="all">All types</option>
              {Object.entries(FLEET_VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as FleetVehicleStatus | 'all')}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="all">All statuses</option>
              <option value="moving">Moving</option>
              <option value="idle">Idle</option>
              <option value="stopped">Stopped</option>
              <option value="offline">Offline</option>
            </select>

            <button
              type="button"
              onClick={() => setShowZones((z) => !z)}
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition ${
                showZones
                  ? 'border-[#EA580C]/40 bg-[#EA580C]/10 text-[#EA580C]'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/75'
              }`}
            >
              Zones ({fleet.zones.length})
            </button>
          </div>

          {/* Real Hardware Browser/Mobile GPS Field Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-sky-500/20 bg-sky-500/[0.04] dark:bg-sky-500/[0.06] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="geoflotte-locate-me"
                disabled={gpsBusy}
                onClick={handleLocateMe}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/35 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 disabled:opacity-50 cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                My GPS position
              </button>

              {userPosition && (
                <span
                  data-testid="geoflotte-user-coords"
                  className="text-[11px] font-mono text-slate-700 dark:text-slate-200 tabular-nums"
                >
                  {userPosition.lat.toFixed(5)}, {userPosition.lng.toFixed(5)} (±{userPosition.accuracyM} m)
                </span>
              )}
              {lastGpsSentAt && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Last sent: {new Date(lastGpsSentAt).toLocaleTimeString('en-US', { hour12: false })}
                </span>
              )}
              {gpsError && (
                <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {gpsError}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-300 flex items-center gap-1">
                <Crosshair className="w-3 h-3 text-sky-500" />
                Link to:
              </span>
              <select
                data-testid="geoflotte-gps-target"
                value={gpsTargetVehicleId}
                onChange={(e) => setGpsTargetVehicleId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-white cursor-pointer"
              >
                {scopedVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} — {v.trackerSerial}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="geoflotte-send-gps"
                disabled={gpsBusy || scopedVehicles.length === 0}
                onClick={handlePushCurrentPosition}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send GPS to vehicle
              </button>

              <button
                type="button"
                data-testid="geoflotte-watch-gps"
                onClick={toggleContinuousWatch}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer transition ${
                  gpsWatching
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] text-slate-700 dark:text-slate-200'
                }`}
              >
                <Radio className={`w-3.5 h-3.5 ${gpsWatching ? 'animate-pulse text-emerald-500' : ''}`} />
                {gpsWatching ? 'Continuous tracking ON' : 'Continuous tracking'}
              </button>

              <button
                type="button"
                data-testid="geoflotte-pair-phone-qr"
                onClick={() => openProductionModal('connectors')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#EA580C] cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[#EA580C]" />
                Phone QR
              </button>

              <button
                type="button"
                data-testid="geoflotte-open-hardware"
                onClick={() => openProductionModal('hardware')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#EA580C] cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5 text-sky-500" />
                Trackers &amp; SIM
              </button>
            </div>
          </div>

          {/* Interactive Global Leaflet Map */}
          <FleetLiveMap
            vehicles={filteredLiveVehicles}
            entities={fleet.entities}
            drivers={fleet.drivers}
            zones={fleet.zones}
            isDark={isDark}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={setSelectedVehicleId}
            showZones={showZones}
            heightClass="h-[470px]"
            canLock={effectiveIsAdmin}
            onOpenLockModal={openLockModal}
            onOpenHistory={(vehId) => {
              setHistoryVehicleId(vehId);
              setActiveTab('history');
            }}
            userPosition={userPosition}
            focusUserSignal={focusUserSignal}
          />

          {/* Quick vehicle strip under map */}
          <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06]">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Displayed vehicles ({filteredLiveVehicles.length})
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                Last frame: {new Date(fleet.lastTickAt).toLocaleTimeString('en-US', { hour12: false })}
              </span>
            </div>
            <div className="overflow-x-auto max-h-56 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-slate-50 dark:bg-[#1b1d22] text-slate-500 dark:text-[#9ca3af] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-2">License plate</th>
                    <th className="px-4 py-2">Model</th>
                    <th className="px-4 py-2">SIM Card / Network</th>
                    <th className="px-4 py-2">Source</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2">Speed</th>
                    <th className="px-4 py-2">iButton</th>
                    <th className="px-4 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                  {filteredLiveVehicles.slice(0, 20).map((v) => {
                    const srcBadge = sourceShortLabel(v.trackingSource);
                    return (
                      <tr
                        key={v.id}
                        onClick={() => setSelectedVehicleId(v.id)}
                        className={`cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.04] ${
                          selectedVehicleId === v.id ? 'bg-[#EA580C]/[0.06]' : ''
                        }`}
                      >
                        <td className="px-4 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                          {v.plate}
                        </td>
                        <td className="px-4 py-2 text-slate-600 dark:text-slate-300">
                          {v.brand} {v.model}
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {v.simPhoneNumber || v.trackerSerial}
                          {typeof v.gsmSignalPct === 'number' ? ` · ${v.gsmSignalPct}%` : ''}
                        </td>
                        <td className="px-4 py-2">
                          {srcBadge ? (
                            <span
                              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${srcBadge.cls}`}
                            >
                              {srcBadge.label}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Simulated</span>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                              v.status === 'moving'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : v.status === 'idle'
                                ? 'text-amber-600 dark:text-amber-400'
                                : v.status === 'offline'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {v.status === 'moving'
                              ? 'Moving'
                              : v.status === 'idle'
                              ? 'Idle'
                              : v.status === 'offline'
                              ? 'Offline'
                              : 'Stopped'}
                          </span>
                        </td>
                        <td className="px-4 py-2 tabular-nums font-medium text-slate-800 dark:text-slate-200">
                          {v.speedKmh} km/h
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px]">
                          {v.iButtonSerial ? (
                            <span className="text-slate-600 dark:text-slate-300">{v.iButtonSerial}</span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              No key!
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right space-x-2 whitespace-nowrap">
                          <a
                            href={buildGoogleMapsPlaceUrl(v.lat, v.lng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title={`Open ${v.plate} in Google Maps`}
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#1a73e8] dark:text-sky-300 hover:underline"
                          >
                            Maps
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHistoryVehicleId(v.id);
                              setActiveTab('history');
                            }}
                            className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            History
                          </button>
                          {effectiveIsAdmin && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openLockModal(v);
                              }}
                              className="text-[11px] font-medium text-[#EA580C] hover:underline cursor-pointer"
                            >
                              {v.lockStatus === 'locked' ? 'Unlock' : 'Block'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'nav-pro' && (
        <FleetNavigationProTab vehicles={scopedVehicles} onNotify={onNotify} />
      )}

      {activeTab === 'solutions' && (
        <FleetSolutionsTab
          vehicles={scopedVehicles}
          isAdmin={effectiveIsAdmin}
          onFilterMapByType={(vehicleType) => {
            setFilterType(vehicleType);
            setFilterStatus('all');
            setSearchQuery('');
            setActiveTab('live');
          }}
          onRegisterTracker={(vehicleType) => openProductionModal('vehicles', vehicleType)}
        />
      )}

      {activeTab === 'history' && (
        <FleetHistoryTab
          vehicles={scopedVehicles}
          entities={fleet.entities}
          drivers={fleet.drivers}
          zones={fleet.zones}
          isDark={isDark}
          initialVehicleId={historyVehicleId}
        />
      )}

      {activeTab === 'database' && (
        <FleetDatabaseTab
          vehicles={scopedVehicles}
          entities={fleet.entities}
          isAdmin={effectiveIsAdmin}
          isDark={isDark}
          refreshSignal={dbRefreshSignal}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'drivers' && (
        <FleetDriversTab
          drivers={scopedDrivers}
          iButtons={fleet.iButtons}
          vehicles={scopedVehicles}
          entities={fleet.entities}
          iButtonCapacity={fleet.iButtonCatalogCapacity}
          isAdmin={effectiveIsAdmin}
          onAssignKey={(serial, driverId) =>
            runMutation(() => fleetApi.assignIButton(serial, driverId), `Key ${serial} assigned.`)
          }
          onRevokeKey={(serial, note) =>
            runMutation(() => fleetApi.revokeIButton(serial, note), `Key ${serial} revoked.`)
          }
          onOpenLockModal={openLockModal}
        />
      )}

      {activeTab === 'zones' && (
        <FleetZonesAlertsTab
          zones={fleet.zones}
          alertRules={fleet.alertRules}
          alerts={scopedAlerts}
          isAdmin={effectiveIsAdmin}
          onSetAlertStatus={(alertId, status) =>
            runMutation(() => fleetApi.setAlertStatus(alertId, status), 'Alert status updated.')
          }
          onToggleRule={(ruleId, enabled) =>
            runMutation(() => fleetApi.toggleAlertRule(ruleId, enabled), 'Alert rule updated.')
          }
          onCreateRule={(payload) =>
            runMutation(() => fleetApi.createAlertRule(payload), 'New alert rule created.')
          }
          onCreateZone={(payload) =>
            runMutation(() => fleetApi.createZone(payload), 'Geofence zone created.')
          }
          onDeleteZone={(zoneId) =>
            runMutation(() => fleetApi.deleteZone(zoneId), 'Zone deleted.')
          }
        />
      )}

      {activeTab === 'reports' && (
        <FleetReportsTab
          entities={scopedEntities}
          vehicles={scopedVehicles}
          drivers={scopedDrivers}
          alerts={scopedAlerts}
          scheduledReports={fleet.scheduledReports}
          isDark={isDark}
        />
      )}

      {activeTab === 'assets' && (
        <FleetAssetsTab
          vehicles={scopedVehicles}
          entities={fleet.entities}
          drivers={scopedDrivers}
          reservations={scopedReservations}
          missions={scopedMissions}
          isAdmin={effectiveIsAdmin}
          onRecalibrateOdometer={(vehicleId, odometerKm) =>
            runMutation(
              () => fleetApi.recalibrateOdometer(vehicleId, odometerKm),
              'Odometer recalibrated and logged.'
            )
          }
          onCreateReservation={(payload) =>
            runMutation(() => fleetApi.createReservation(payload), 'Reservation saved.')
          }
          onDecideReservation={(id, status, note) =>
            runMutation(
              () => fleetApi.decideReservation(id, status, note),
              status === 'approved' ? 'Reservation approved.' : 'Reservation rejected.'
            )
          }
          onCreateMission={(payload) =>
            runMutation(() => fleetApi.createMission(payload), 'Mission order issued.')
          }
        />
      )}

      {activeTab === 'ops' && (
        <FleetOperationsTab
          entities={fleet.entities}
          vehicles={scopedVehicles}
          installations={fleet.installations}
          tickets={fleet.tickets}
          accounts={fleet.accounts}
          auditLogs={fleet.auditLogs}
          availabilityPct={kpis.availabilityPct}
          availabilityTargetPct={fleet.contractAvailabilityTargetPct}
          isAdmin={effectiveIsAdmin}
          onCreateTicket={(payload) =>
            runMutation(() => fleetApi.createTicket(payload), 'SLA ticket opened.')
          }
          onUpdateTicketStatus={(ticketId, status) =>
            runMutation(() => fleetApi.updateTicketStatus(ticketId, status), 'Ticket updated.')
          }
          onCreateInstallation={(payload) =>
            runMutation(
              () => fleetApi.createInstallation(payload),
              'Installation sheet saved.'
            )
          }
          onCreateAccount={(payload) =>
            runMutation(() => fleetApi.createAccount(payload), 'Account created.')
          }
          onUpdateAccount={(accountId, payload) =>
            runMutation(() => fleetApi.updateAccount(accountId, payload), 'Account updated.')
          }
          onDeleteAccount={(accountId) =>
            runMutation(() => fleetApi.deleteAccount(accountId), 'Account deleted.')
          }
        />
      )}

      {/* Production Hardware Connectors & Device Keys Modal */}
      {showProductionModal && (
        <FleetProductionModal
          fleet={fleet}
          isAdmin={effectiveIsAdmin}
          initialSection={productionModalSection}
          initialVehicleId={selectedVehicleId || gpsTargetVehicleId || undefined}
          initialVehicleType={productionModalVehicleType}
          onClose={() => setShowProductionModal(false)}
          onFleetUpdate={setFleet}
          onNotify={onNotify}
        />
      )}

      {/* Safe Remote Restart-Inhibitor Modal */}
      {lockModalVehicle &&
        (typeof document !== 'undefined'
          ? createPortal(
              <div
                className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
                data-testid="geoflotte-lock-modal"
              >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16181d] shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
                  {lockAction === 'lock' ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {lockAction === 'lock'
                      ? 'Restart inhibitor'
                      : 'Lift inhibitor'}
                  </h3>
                  <p className="text-xs font-mono text-slate-500 dark:text-[#9ca3af]">
                    {lockModalVehicle.plate} · {lockModalVehicle.brand} {lockModalVehicle.model}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLockModalVehicle(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`rounded-xl border p-3 text-xs ${
                lockAction === 'lock' && lockModalVehicle.speedKmh > 0
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                Current speed: {lockModalVehicle.speedKmh} km/h
              </div>
              <p className="mt-1 text-[11px] opacity-90">
                {lockAction === 'lock' && lockModalVehicle.speedKmh > 0
                  ? 'Safety active: no engine cutoff on a moving vehicle. Wait for a complete stop (0 km/h).'
                  : 'This command only acts on the restart relay while stationary and is recorded in the audit log.'}
              </p>
            </div>

            <form onSubmit={handleConfirmLock} className="space-y-3">
              {lockAction === 'lock' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mandatory intervention reason (min. 5 characters)
                  </label>
                  <textarea
                    value={lockReason}
                    onChange={(e) => setLockReason(e.target.value)}
                    rows={2}
                    placeholder="e.g. Suspected unauthorized use confirmed by supervision…"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lockConfirmed}
                  onChange={(e) => setLockConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I confirm as system administrator executing this critical command and recording it in the audit log.
                </span>
              </label>

              {lockError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                  {lockError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLockModalVehicle(null)}
                  className="rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    lockSubmitting ||
                    !lockConfirmed ||
                    (lockAction === 'lock' &&
                      (lockModalVehicle.speedKmh > 0 || lockReason.trim().length < 5))
                  }
                  className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                >
                  {lockSubmitting
                    ? 'Executing…'
                    : lockAction === 'lock'
                    ? 'Confirm inhibitor'
                    : 'Confirm unlock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ,
              document.body
            )
          : null)}
    </div>
  );
}
