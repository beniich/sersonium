import React, { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  FleetDriver,
  FleetEntity,
  FleetVehicle,
  FleetVehicleHistoryPayload,
  FleetZone,
} from '../../data/geoFlotte';
import { fleetApi } from '../../services/apiClient';
import { buildGoogleMapsRouteFromPoints } from '../../utils/googleMapsLinks';
import { FleetLiveMap } from './FleetLiveMap';

interface FleetHistoryTabProps {
  vehicles: FleetVehicle[];
  entities: FleetEntity[];
  drivers: FleetDriver[];
  zones: FleetZone[];
  isDark: boolean;
  initialVehicleId?: string | null;
}

export function FleetHistoryTab({
  vehicles,
  entities,
  drivers,
  zones,
  isDark,
  initialVehicleId,
}: FleetHistoryTabProps) {
  const [vehicleId, setVehicleId] = useState<string>(
    initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)
      ? initialVehicleId
      : vehicles[0]?.id ?? ''
  );
  const [period, setPeriod] = useState<'24h' | '7d' | '30d'>('24h');
  const [history, setHistory] = useState<FleetVehicleHistoryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 4>(1);

  useEffect(() => {
    if (initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)) {
      setVehicleId(initialVehicleId);
    }
  }, [initialVehicleId, vehicles]);

  useEffect(() => {
    if (!vehicleId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPlaying(false);
    setReplayIndex(0);
    fleetApi
      .getVehicleHistory(vehicleId, period)
      .then((res) => {
        if (!cancelled) setHistory(res.history);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Error while loading trip history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, period]);

  useEffect(() => {
    if (!playing || !history?.points.length) return;
    const id = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= history.points.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, Math.round(700 / replaySpeed));
    return () => window.clearInterval(id);
  }, [playing, history, replaySpeed]);

  const activePoint = history?.points[replayIndex] ?? null;

  const handleExportCsv = () => {
    if (!history) return;
    const header = 'Type;Start;End;Duration (min);Distance (km);Avg Speed (km/h);Max Speed (km/h);Origin;Destination';
    const rows = history.segments.map((s) =>
      [s.type, s.startTime, s.endTime, s.durationMin, s.distanceKm, s.avgSpeedKmh, s.maxSpeedKmh, s.startLabel, s.endLabel].join(';')
    );
    const blob = new Blob([`\uFEFF${[header, ...rows].join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `geofleet-history-${history.vehiclePlate}-${period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!history) return;
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`GeoFleet — History & Trips (${history.vehiclePlate})`, 14, 16);
    doc.setFontSize(10);
    doc.text(
      `Period: ${period} · Driver: ${history.driverName ?? 'Unidentified'} · Distance: ${history.summary.totalDistanceKm} km · Engine hours: ${history.summary.engineHours} h`,
      14,
      24
    );
    autoTable(doc, {
      startY: 30,
      head: [['Type', 'Start', 'End', 'Duration', 'Distance', 'Avg speed', 'Max speed', 'Route']],
      body: history.segments.map((s) => [
        s.type === 'trip' ? 'Trip' : 'Stop',
        s.startTime,
        s.endTime,
        `${s.durationMin} min`,
        `${s.distanceKm} km`,
        `${s.avgSpeedKmh} km/h`,
        `${s.maxSpeedKmh} km/h`,
        `${s.startLabel} → ${s.endLabel}`,
      ]),
    });
    doc.save(`geofleet-history-${history.vehiclePlate}-${period}.pdf`);
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            aria-label="Select a vehicle"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] text-xs font-medium text-[#111317] dark:text-white"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate} — {v.brand} {v.model}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#111317] p-1 border border-slate-200/80 dark:border-white/[0.06]">
            {(['24h', '7d', '30d'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  period === p
                    ? 'bg-[#EA580C] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {history && (
            <span
              data-testid="geoflotte-history-source"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                history.telemetrySource === 'recorded'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400'
              }`}
            >
              {history.telemetrySource === 'recorded'
                ? `Recorded GPS (${history.points.length} pts)`
                : 'Reference route'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {history && history.points.length > 0 && (
            <a
              href={buildGoogleMapsRouteFromPoints(history.points)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="history-google-maps-route"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#1a73e8]/35 bg-[#1a73e8]/10 text-[#1a73e8] dark:text-sky-300 text-xs font-semibold hover:bg-[#1a73e8]/20"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Route in Google Maps
            </a>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!history}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium hover:border-[#EA580C] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Excel / CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!history}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#111317] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Summary KPIs */}
      {history && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: 'Total distance', value: `${history.summary.totalDistanceKm} km` },
            { label: 'Driving', value: `${Math.round(history.summary.drivingDurationMin / 60 * 10) / 10} h` },
            { label: 'Engine idle', value: `${history.summary.idleDurationMin} min` },
            { label: 'Engine hours', value: `${history.summary.engineHours} h` },
            { label: 'Estimated fuel', value: `${history.summary.estimatedFuelL} L` },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-3"
            >
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
              <div className="text-lg font-bold font-mono text-[#111317] dark:text-white mt-0.5">
                {item.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Replay Map + Scrubber */}
      <div className="space-y-2.5">
        <FleetLiveMap
          vehicles={vehicles}
          entities={entities}
          drivers={drivers}
          zones={zones}
          isDark={isDark}
          selectedVehicleId={vehicleId}
          onSelectVehicle={() => {}}
          showZones={false}
          replayPoints={history?.points}
          replayIndex={replayIndex}
          heightClass="h-[360px]"
        />

        {history && (
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] px-4 py-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="w-8 h-8 rounded-lg bg-[#EA580C] text-white flex items-center justify-center"
              aria-label={playing ? 'Pause replay' : 'Start replay'}
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setReplayIndex(0);
              }}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Restart"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0, history.points.length - 1)}
              value={replayIndex}
              onChange={(e) => setReplayIndex(Number(e.target.value))}
              className="flex-1 min-w-[160px] accent-[#EA580C]"
              aria-label="Replay position"
            />
            <div className="flex items-center gap-1 text-[11px]">
              {([1, 2, 4] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setReplaySpeed(sp)}
                  className={`px-2 py-1 rounded-md font-mono ${
                    replaySpeed === sp
                      ? 'bg-[#EA580C] text-white'
                      : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
            {activePoint && (
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {activePoint.label} · <strong>{activePoint.speedKmh} km/h</strong>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Speed Chart & Segments */}
      {history && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Speed profile (km/h)
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history.points}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="speedKmh"
                    stroke="#EA580C"
                    fill="#EA580C"
                    fillOpacity={0.2}
                    name="Speed (km/h)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Trips &amp; stops breakdown (12+ month retention)
            </h3>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {history.segments.map((seg) => (
                <div
                  key={seg.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          seg.type === 'trip'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {seg.type === 'trip' ? 'TRIP' : 'STOP'}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {seg.startTime} → {seg.endTime}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                      {seg.startLabel} → {seg.endLabel}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="font-semibold text-[#111317] dark:text-white">
                      {seg.type === 'trip' ? `${seg.distanceKm} km` : `${seg.durationMin} min`}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {seg.type === 'trip' ? `max ${seg.maxSpeedKmh} km/h` : 'Idle'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="text-xs text-slate-500">Loading telemetry history…</div>
      )}
    </div>
  );
}
