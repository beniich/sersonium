import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileUp,
  LocateFixed,
  Navigation,
  Radio,
  Send,
  ShieldCheck,
  Signal,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import {
  type IncomingTelemetryFrame,
  parseImportedTelemetryPayload,
} from '../../data/geoFlotte';
import { buildGoogleMapsPlaceUrl } from '../../utils/googleMapsLinks';

interface BeaconHistoryItem {
  id: string;
  at: string;
  lat: number;
  lng: number;
  speedKmh: number;
  mode: string;
  plate: string;
  alertsTriggered: number;
}

interface ParsedHashParams {
  deviceKey: string;
  vehicleId: string;
  identifier: string;
  plate: string;
  trackerSerial: string;
  simPhone: string;
}

function readAndScrubHashParams(): ParsedHashParams {
  if (typeof window === 'undefined') {
    return { deviceKey: '', vehicleId: '', identifier: '', plate: '', trackerSerial: '', simPhone: '' };
  }
  const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const params = new URLSearchParams(rawHash);
  const deviceKey = params.get('key')?.trim() || '';
  const vehicleId = params.get('vehicleId')?.trim() || '';
  const plate = params.get('plate')?.trim() || '';
  const trackerSerial = params.get('tracker')?.trim() || params.get('trackerSerial')?.trim() || '';
  const simPhone = params.get('sim')?.trim() || '';
  const identifier = plate || trackerSerial || simPhone || '';

  if (rawHash) {
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch {
      // ignore history errors
    }
  }

  return { deviceKey, vehicleId, identifier, plate, trackerSerial, simPhone };
}

function buildTargetPayload(vehicleId: string, identifier: string): Record<string, string> {
  const cleanId = identifier.trim();
  const payload: Record<string, string> = {};
  if (vehicleId.trim()) {
    payload.vehicleId = vehicleId.trim();
  }
  if (!cleanId) return payload;
  if (/^\d{14,17}$/.test(cleanId)) {
    payload.deviceImei = cleanId;
  } else if (/^89\d{14,20}$/.test(cleanId.replace(/\s+/g, ''))) {
    payload.simIccid = cleanId.replace(/\s+/g, '');
  } else if (/^[+\d][\d\s().-]{6,}$/.test(cleanId)) {
    payload.simPhoneNumber = cleanId;
  } else if (cleanId.includes('-')) {
    payload.plate = cleanId.toUpperCase();
  } else {
    payload.trackerSerial = cleanId.toUpperCase();
  }
  return payload;
}

export function FleetMobileBeacon() {
  const [initial] = useState<ParsedHashParams>(() => readAndScrubHashParams());
  const [deviceKey, setDeviceKey] = useState(initial.deviceKey);
  const [vehicleId, setVehicleId] = useState(initial.vehicleId);
  const [identifier, setIdentifier] = useState(initial.identifier);
  const [driverNote, setDriverNote] = useState('');

  const [networkLabel, setNetworkLabel] = useState<string>('4G LTE');
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [busy, setBusy] = useState(false);
  const [watching, setWatching] = useState(false);
  const [coords, setCoords] = useState<{
    lat: number;
    lng: number;
    accuracyM: number;
    speedKmh: number;
    headingDeg: number;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );
  const [history, setHistory] = useState<BeaconHistoryItem[]>([]);

  // Manual / SMS / File entry
  const [manualInput, setManualInput] = useState('');
  const [manualSpeed, setManualSpeed] = useState('0');
  const watchRef = useRef<number | null>(null);
  const lastPushMsRef = useRef<number>(0);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const nav = navigator as Navigator & {
      connection?: { effectiveType?: string; addEventListener?: (e: string, cb: () => void) => void; removeEventListener?: (e: string, cb: () => void) => void };
      getBattery?: () => Promise<{ level: number }>;
    };

    const readNet = () => {
      const eff = nav.connection?.effectiveType;
      if (eff) setNetworkLabel(`Cellular ${eff.toUpperCase()}`);
    };
    readNet();
    nav.connection?.addEventListener?.('change', readNet);

    nav.getBattery?.().then((batt) => {
      if (typeof batt?.level === 'number') {
        setBatteryPct(Math.round(batt.level * 100));
      }
    }).catch(() => {});

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      nav.connection?.removeEventListener?.('change', readNet);
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
      }
    };
  }, []);

  const pushFrames = useCallback(
    async (
      frames: Array<
        Partial<IncomingTelemetryFrame> & {
          lat: number;
          lng: number;
          speedKmh?: number | null;
        }
      >,
      source: 'mobile_gps' | 'gps_import',
      modeLabel: string
    ) => {
      if (!deviceKey.trim()) {
        setStatusMsg({
          tone: 'error',
          text: 'Device key required (scan the GeoFleet QR code or paste your gf_live_… key).',
        });
        return;
      }
      const target = buildTargetPayload(vehicleId, identifier);
      if (!target.vehicleId && !target.plate && !target.trackerSerial && !target.deviceImei && !target.simIccid && !target.simPhoneNumber) {
        setStatusMsg({
          tone: 'error',
          text: 'Enter a license plate, IMEI, SIM number, or target vehicle ID.',
        });
        return;
      }

      const enrichedFrames = frames.map((f) => ({
        ...f,
        vehicleId: f.vehicleId || target.vehicleId,
        plate: f.plate || target.plate,
        trackerSerial: f.trackerSerial || target.trackerSerial,
        deviceImei: f.deviceImei || target.deviceImei,
        simIccid: f.simIccid || target.simIccid,
        simPhoneNumber: f.simPhoneNumber || target.simPhoneNumber,
        batteryPct: f.batteryPct ?? batteryPct,
        networkType: f.networkType ?? networkLabel,
        note: f.note ?? (driverNote.trim() || undefined),
        source,
      }));

      const res = await fetch('/api/orbit-v1/fleet/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deviceKey.trim()}`,
        },
        body: JSON.stringify({
          source,
          frames: enrichedFrames.slice(0, 100),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        alertsTriggered?: number;
        vehicles?: Array<{ plate?: string; lat?: number; lng?: number; speedKmh?: number }>;
      };

      if (!res.ok) {
        throw new Error(json.error || `Server error (${res.status})`);
      }

      const firstVeh = json.vehicles?.[0];
      const lastFrame = enrichedFrames[enrichedFrames.length - 1];
      setStatusMsg({
        tone: 'success',
        text: `${enrichedFrames.length} point(s) sent to ${firstVeh?.plate || identifier || 'vehicle'}${
          json.alertsTriggered ? ` · ${json.alertsTriggered} alert(s)` : ''
        }.`,
      });
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
          at: new Date().toLocaleTimeString('en-US', { hour12: false }),
          lat: Number(lastFrame.lat ?? firstVeh?.lat ?? 0),
          lng: Number(lastFrame.lng ?? firstVeh?.lng ?? 0),
          speedKmh: Number(lastFrame.speedKmh ?? firstVeh?.speedKmh ?? 0),
          mode: modeLabel,
          plate: firstVeh?.plate || identifier || vehicleId,
          alertsTriggered: json.alertsTriggered ?? 0,
        },
        ...prev.slice(0, 5),
      ]);
    },
    [deviceKey, vehicleId, identifier, batteryPct, networkLabel, driverNote]
  );

  const handleSendSingleGps = async () => {
    if (!navigator.geolocation) {
      setStatusMsg({ tone: 'error', text: 'Hardware GPS sensor is unavailable on this device.' });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 3000,
        });
      });
      const speedKmh =
        typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
          ? Math.round(pos.coords.speed * 3.6)
          : 0;
      const headingDeg =
        typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0
          ? Math.round(pos.coords.heading)
          : 0;
      const nextCoords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyM: Math.round(pos.coords.accuracy || 12),
        speedKmh,
        headingDeg,
      };
      setCoords(nextCoords);
      await pushFrames(
        [
          {
            lat: nextCoords.lat,
            lng: nextCoords.lng,
            accuracyM: nextCoords.accuracyM,
            speedKmh: nextCoords.speedKmh,
            headingDeg: nextCoords.headingDeg,
            ignitionOn: true,
          },
        ],
        'mobile_gps',
        'Phone GPS'
      );
    } catch (err) {
      setStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to read or send GPS position.',
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleWatch = () => {
    if (watching) {
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      setWatching(false);
      setStatusMsg({ tone: 'success', text: 'Continuous beacon stopped.' });
      return;
    }
    if (!navigator.geolocation) {
      setStatusMsg({ tone: 'error', text: 'Continuous GPS tracking is not supported.' });
      return;
    }
    setWatching(true);
    setStatusMsg(null);
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        const headingDeg =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0
            ? Math.round(pos.coords.heading)
            : 0;
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy || 12),
          speedKmh,
          headingDeg,
        };
        setCoords(next);
        const now = Date.now();
        if (now - lastPushMsRef.current >= 3000) {
          lastPushMsRef.current = now;
          void pushFrames([{ ...next, ignitionOn: true }], 'mobile_gps', 'Live 4G Stream').catch((err) => {
            setStatusMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Live stream error.' });
          });
        }
      },
      (err) => {
        setStatusMsg({ tone: 'error', text: err.message || 'GPS signal lost.' });
        setWatching(false);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  };

  const handleSubmitManualOrSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const parsed = parseImportedTelemetryPayload(manualInput, 'auto', {
        source: 'mobile_gps',
      });
      if (!parsed.ok) {
        setStatusMsg({ tone: 'error', text: 'error' in parsed ? parsed.error : 'Invalid telemetry payload.' });
        return;
      }
      const speedOverride = Number(manualSpeed);
      const frames = parsed.frames.map((f) => ({
        ...f,
        speedKmh:
          f.speedKmh !== null && f.speedKmh !== undefined
            ? f.speedKmh
            : Number.isFinite(speedOverride)
            ? speedOverride
            : 0,
      }));
      await pushFrames(frames, 'mobile_gps', 'Manual / SMS Mobile');
      setManualInput('');
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Submission refused.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = parseImportedTelemetryPayload(text, 'auto', { source: 'gps_import' });
      if (!parsed.ok) {
        setStatusMsg({ tone: 'error', text: 'error' in parsed ? parsed.error : 'Invalid telemetry payload.' });
        return;
      }
      await pushFrames(parsed.frames.slice(0, 100), 'gps_import', `File ${parsed.detectedFormat.toUpperCase()}`);
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Import failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="geoflotte-mobile-beacon"
      className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center p-4 sm:p-6"
    >
      <div className="w-full max-w-md space-y-4">
        {/* Header */}
        <header className="rounded-2xl border border-white/10 bg-[#14171f] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shrink-0">
              <Navigation className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold tracking-tight text-white truncate">
                GeoFleet · Mobile Beacon
              </h1>
              <p className="text-xs text-slate-400 truncate">
                4G/5G link &amp; field import
              </p>
            </div>
          </div>
          <div className="text-right text-[11px] tabular-nums shrink-0">
            <div className="inline-flex items-center gap-1 text-emerald-400 font-medium">
              {isOnline ? <Signal className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5 text-rose-400" />}
              {isOnline ? networkLabel : 'No signal'}
            </div>
            {batteryPct !== null && (
              <div className="text-slate-400 flex items-center justify-end gap-1 mt-0.5">
                <BatteryCharging className="w-3 h-3" /> {batteryPct}%
              </div>
            )}
          </div>
        </header>

        {/* Feedback Banner */}
        {statusMsg && (
          <div
            role="status"
            data-testid="beacon-status-banner"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
              statusMsg.tone === 'success'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
            }`}
          >
            {statusMsg.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Pairing Credentials */}
        <section className="rounded-2xl border border-white/10 bg-[#14171f] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" />
              Vehicle / SIM Identification
            </h2>
            {deviceKey.startsWith('gf_live_') && (
              <span className="text-[11px] font-mono text-emerald-400">Key ready</span>
            )}
          </div>

          <div className="space-y-2.5 text-xs">
            <label className="block">
              <span className="text-[11px] text-slate-400 block mb-1">
                Vehicle (License plate, IMEI, SIM number, or Tracker)
              </span>
              <input
                type="text"
                data-testid="beacon-identifier-input"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (!e.target.value.trim()) setVehicleId('');
                }}
                placeholder="e.g. FR-482-GL, +33740101520, or 35920010..."
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-slate-900 px-3 py-2 font-mono text-sm text-white"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-slate-400 block mb-1">Tracker API Key (gf_live_…)</span>
              <input
                type="password"
                data-testid="beacon-key-input"
                value={deviceKey}
                onChange={(e) => setDeviceKey(e.target.value)}
                placeholder="Paste your pairing key"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-slate-900 px-3 py-2 font-mono text-sm text-white"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-slate-400 block mb-1">Field note (optional)</span>
              <input
                type="text"
                value={driverNote}
                onChange={(e) => setDriverNote(e.target.value)}
                placeholder="e.g. Arrived at depot, delivery completed…"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </label>
          </div>
        </section>

        {/* Hardware Phone GPS Transmission */}
        <section className="rounded-2xl border border-white/10 bg-[#14171f] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-sky-400" />
              Phone GPS Sensor
            </h2>
            {coords && (
              <span className="text-[11px] font-mono tabular-nums text-sky-300">
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)} (±{coords.accuracyM}m)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              data-testid="beacon-send-gps"
              disabled={busy}
              onClick={handleSendSingleGps}
              className="w-full min-h-[48px] rounded-xl bg-[#EA580C] hover:bg-[#c2410c] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <LocateFixed className="w-4 h-4" />
              Send my GPS location now
            </button>

            <button
              type="button"
              data-testid="beacon-watch-toggle"
              onClick={toggleWatch}
              className={`w-full min-h-[46px] rounded-xl border font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                watching
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/15 bg-slate-900 text-slate-200 hover:border-white/30'
              }`}
            >
              <Radio className={`w-4 h-4 ${watching ? 'animate-pulse text-emerald-400' : ''}`} />
              {watching ? 'Continuous 4G/5G tracking active (Stop)' : 'Start continuous tracking'}
            </button>
          </div>
        </section>

        {/* Manual / SMS Coordinates & File Import from Mobile */}
        <section className="rounded-2xl border border-white/10 bg-[#14171f] p-4 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            Manual entry, SMS, or GPS file
          </h2>

          <form onSubmit={handleSubmitManualOrSms} className="space-y-2.5">
            <textarea
              rows={2}
              data-testid="beacon-manual-input"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="e.g. 48.8566, 2.3522 or Maps link / tracker SMS message"
              className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
            />
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={240}
                value={manualSpeed}
                onChange={(e) => setManualSpeed(e.target.value)}
                aria-label="Estimated speed km/h"
                placeholder="km/h"
                className="w-24 min-h-[44px] rounded-xl border border-white/10 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
              />
              <button
                type="submit"
                data-testid="beacon-submit-manual"
                disabled={busy || !manualInput.trim()}
                className="flex-1 min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send these coordinates
              </button>
            </div>
          </form>

          <label className="w-full min-h-[44px] rounded-xl border border-dashed border-white/20 hover:border-[#EA580C] bg-slate-900/60 px-3 py-2 text-xs text-slate-300 flex items-center justify-center gap-2 cursor-pointer">
            <FileUp className="w-4 h-4 text-[#EA580C]" />
            <span>Import a GPX / KML / NMEA / CSV file</span>
            <input
              type="file"
              accept=".gpx,.kml,.nmea,.txt,.csv,.json,.geojson"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </section>

        {/* Recent Transmissions */}
        {history.length > 0 && (
          <section className="rounded-2xl border border-white/10 bg-[#14171f] p-4 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent transmissions ({history.length})
            </h2>
            <div className="divide-y divide-white/[0.06] text-xs">
              {history.map((item) => (
                <div key={item.id} className="py-2 flex items-center justify-between gap-2 tabular-nums">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-white truncate">
                      {item.plate} · {item.mode}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {item.lat.toFixed(4)}, {item.lng.toFixed(4)} · {item.speedKmh} km/h
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={buildGoogleMapsPlaceUrl(item.lat, item.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open in Google Maps"
                      aria-label="Open in Google Maps"
                      className="p-1.5 rounded-lg bg-[#1a73e8]/15 text-sky-300 hover:bg-[#1a73e8]/25"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <span className="text-[11px] text-slate-400">{item.at}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
