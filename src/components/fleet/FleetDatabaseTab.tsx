import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  FleetEntity,
  FleetTrackingSource,
  FleetVehicle,
  FleetVehicleStatus,
} from '../../data/geoFlotte';
import { fleetApi } from '../../services/apiClient';
import {
  type FleetDatabaseQueryResponse,
  type FleetDatabaseRecord,
  type FleetSnapshotTrigger,
  formatSnapshotCountdown,
  sourceDisplayLabel,
  triggerLabel,
} from '../../utils/fleetDatabase';
import { buildGoogleMapsPlaceUrl } from '../../utils/googleMapsLinks';

interface FleetDatabaseTabProps {
  vehicles: FleetVehicle[];
  entities: FleetEntity[];
  isAdmin: boolean;
  isDark: boolean;
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

type DatabaseViewMode = 'records' | 'snapshots';

const PAGE_SIZE = 25;

function statusBadge(status: FleetVehicleStatus): { label: string; cls: string } {
  switch (status) {
    case 'moving':
      return {
        label: 'Moving',
        cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      };
    case 'idle':
      return {
        label: 'Idle',
        cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      };
    case 'offline':
      return {
        label: 'Offline',
        cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      };
    default:
      return {
        label: 'Stopped',
        cls: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/30',
      };
  }
}

function triggerBadge(trigger: FleetSnapshotTrigger): string {
  if (trigger === 'auto_2min') {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  }
  if (trigger === 'manual') {
    return 'bg-[#EA580C]/15 text-[#EA580C] border-[#EA580C]/30';
  }
  return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-400/30';
}

function sourceBadge(source: FleetTrackingSource): string {
  if (source === 'gps_hardware') {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
  }
  if (source === 'mobile_gps') {
    return 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25';
  }
  if (source === 'api_webhook') {
    return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25';
  }
  if (source === 'gps_import') {
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
  return 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-400/25';
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function FleetDatabaseTab({
  vehicles,
  entities,
  isAdmin,
  isDark,
  refreshSignal,
  onNotify,
}: FleetDatabaseTabProps) {
  const [data, setData] = useState<FleetDatabaseQueryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [viewMode, setViewMode] = useState<DatabaseViewMode>('records');
  const [page, setPage] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const [filterEntityId, setFilterEntityId] = useState<string>('all');
  const [filterVehicleId, setFilterVehicleId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterTrigger, setFilterTrigger] = useState<string>('all');
  const [filterSource, setFilterSource] = useState<string>('all');

  // Tick live countdown every second
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadDatabase = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fleetApi.getDatabase({
          q: searchQuery.trim() || undefined,
          snapshotId: selectedSnapshotId || undefined,
          vehicleId: filterVehicleId !== 'all' ? filterVehicleId : undefined,
          entityId: filterEntityId !== 'all' ? filterEntityId : undefined,
          status: filterStatus,
          trigger: filterTrigger,
          source: filterSource,
          limit: 500,
        });
        setData(res);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load fleet database.';
        setError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [
      searchQuery,
      selectedSnapshotId,
      filterVehicleId,
      filterEntityId,
      filterStatus,
      filterTrigger,
      filterSource,
    ]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDatabase(false);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadDatabase]);

  // Real-time refresh when backend emits fleet:db_snapshot every 2 minutes
  useEffect(() => {
    if (refreshSignal <= 0) return;
    void loadDatabase(true);
  }, [refreshSignal, loadDatabase]);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    selectedSnapshotId,
    filterVehicleId,
    filterEntityId,
    filterStatus,
    filterTrigger,
    filterSource,
    viewMode,
  ]);

  const handleCaptureNow = async () => {
    setCapturing(true);
    try {
      const res = await fleetApi.captureDatabaseSnapshot();
      setData(res.database);
      if (selectedSnapshotId) setSelectedSnapshotId('');
      await loadDatabase(true);
      onNotify(
        'success',
        `Fleet snapshot saved (${formatDateTime(res.recordedAt)}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Snapshot capture failed.');
    } finally {
      setCapturing(false);
    }
  };

  const handleToggleAutoCapture = async () => {
    if (!data || !isAdmin) return;
    setTogglingAuto(true);
    try {
      const next = !data.autoCaptureEnabled;
      const res = await fleetApi.updateDatabaseSettings(next);
      setData(res.database);
      onNotify(
        'success',
        next
          ? 'Automatic 2-minute recording resumed.'
          : 'Automatic 2-minute recording paused.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update recording setting.');
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleClearDatabase = async () => {
    if (!isAdmin) return;
    setClearing(true);
    try {
      const res = await fleetApi.clearDatabase();
      setData(res.database);
      setSelectedSnapshotId('');
      setConfirmClear(false);
      onNotify('success', 'Recorded fleet database snapshots cleared.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to clear fleet database.');
    } finally {
      setClearing(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const csvText = await fleetApi.exportDatabaseCsv({
        q: searchQuery.trim() || undefined,
        snapshotId: selectedSnapshotId || undefined,
        vehicleId: filterVehicleId !== 'all' ? filterVehicleId : undefined,
        entityId: filterEntityId !== 'all' ? filterEntityId : undefined,
        status: filterStatus,
        trigger: filterTrigger,
        source: filterSource,
      });
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `geofleet-database-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Fleet database CSV exported.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportPdf = () => {
    const records = data?.records ?? [];
    if (records.length === 0) {
      onNotify('error', 'No recorded rows available to export.');
      return;
    }
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text('GeoFleet — 2-Minute Fleet Database Table', 36, 38);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Generated ${new Date().toLocaleString('en-GB', { hour12: false })} · ${records.length} row(s) shown · Recording interval: 120s`,
      36,
      54
    );

    autoTable(doc, {
      startY: 66,
      styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [234, 88, 12], textColor: 255 },
      head: [
        [
          'Recorded At',
          'Trigger',
          'Plate',
          'Entity',
          'Driver / iButton',
          'Source',
          'Status',
          'Speed',
          'Fuel',
          'Odometer',
          'Coordinates',
        ],
      ],
      body: records.slice(0, 150).map((r: FleetDatabaseRecord) => [
        formatDateTime(r.recordedAt),
        triggerLabel(r.trigger),
        r.plate,
        r.entityCode,
        r.driverName ? `${r.driverName}${r.iButtonSerial ? ` (${r.iButtonSerial})` : ''}` : r.iButtonSerial ?? 'No key',
        sourceDisplayLabel(r.trackingSource),
        r.status,
        `${r.speedKmh} km/h`,
        `${r.fuelPct}%`,
        `${r.odometerKm.toLocaleString('en-US')} km`,
        `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}`,
      ]),
    });

    doc.save(`geofleet-database-${new Date().toISOString().slice(0, 10)}.pdf`);
    onNotify('success', 'Fleet database PDF exported.');
  };

  const allRecords = data?.records ?? [];
  const totalPages = Math.max(1, Math.ceil(allRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = useMemo(
    () => allRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [allRecords, safePage]
  );

  const countdown = data?.autoCaptureEnabled
    ? formatSnapshotCountdown(data.nextCaptureAt, nowMs)
    : 'Paused';

  const latestSnap = data?.snapshots[0] ?? null;

  return (
    <div data-testid="fleet-database-tab" className="space-y-2.5">
      {/* Header & Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#16181d]/85 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Fleet Database (2-Minute Recorder)
              </h3>
              <span
                data-testid="fleet-db-status-badge"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  data?.autoCaptureEnabled
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    data?.autoCaptureEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                {data?.autoCaptureEnabled ? 'Auto-Save Every 2 Min' : 'Auto-Save Paused'}
              </span>
              <span
                data-testid="fleet-db-countdown"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2023] px-2 py-0.5 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums"
              >
                <Clock className="w-3 h-3 text-[#EA580C]" />
                Next: {countdown}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#9ca3af] truncate">
              Persistent server-side table recording GPS coordinates, speed, fuel, odometer, iButton, and signal every 120 seconds.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="fleet-db-capture-now"
            disabled={capturing}
            onClick={handleCaptureNow}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer transition"
          >
            {capturing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            Record Now
          </button>

          {isAdmin && (
            <button
              type="button"
              data-testid="fleet-db-toggle-auto"
              disabled={togglingAuto || !data}
              onClick={handleToggleAutoCapture}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-white hover:border-[#EA580C] disabled:opacity-50 cursor-pointer"
            >
              {data?.autoCaptureEnabled ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-amber-500" />
                  Pause 2m
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-500" />
                  Resume 2m
                </>
              )}
            </button>
          )}

          <button
            type="button"
            data-testid="fleet-db-export-csv"
            disabled={exportingCsv || (data?.totalRecords ?? 0) === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-white hover:border-emerald-500/50 disabled:opacity-45 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            CSV / Excel
          </button>

          <button
            type="button"
            data-testid="fleet-db-export-pdf"
            disabled={(data?.records.length ?? 0) === 0}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-white hover:border-rose-500/50 disabled:opacity-45 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-rose-500" />
            PDF
          </button>

          <button
            type="button"
            onClick={() => void loadDatabase(false)}
            title="Refresh database table"
            aria-label="Refresh database table"
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] p-1.5 text-slate-600 dark:text-slate-300 hover:border-[#EA580C] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {isAdmin && !confirmClear && (
            <button
              type="button"
              data-testid="fleet-db-clear-trigger"
              disabled={(data?.totalSnapshots ?? 0) === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/5 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}

          {isAdmin && confirmClear && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1">
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                Delete all rows?
              </span>
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearDatabase}
                className="rounded-lg bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                {clearing ? '…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {[
          {
            label: 'Total records',
            value: String(data?.totalRecords ?? 0),
            sub: `${data?.filteredCount ?? 0} matching`,
            tone: 'text-slate-900 dark:text-white',
            testId: 'fleet-db-total-records',
          },
          {
            label: 'Saved cycles',
            value: String(data?.totalSnapshots ?? 0),
            sub: 'Max 180 (6h rolling)',
            tone: 'text-sky-600 dark:text-sky-400',
            testId: 'fleet-db-total-snapshots',
          },
          {
            label: 'Interval',
            value: '2 min',
            sub: `${data?.intervalSec ?? 120} sec server loop`,
            tone: 'text-[#EA580C]',
          },
          {
            label: 'Last saved',
            value: data?.lastCaptureAt
              ? new Date(data.lastCaptureAt).toLocaleTimeString('en-GB', { hour12: false })
              : '—',
            sub: latestSnap ? triggerLabel(latestSnap.trigger) : 'No cycle yet',
            tone: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Real GPS rows',
            value: String(data?.realTrackedRecords ?? 0),
            sub: 'Hardware / mobile / SMS',
            tone: 'text-indigo-600 dark:text-indigo-400',
          },
          {
            label: 'Latest moving',
            value: latestSnap ? `${latestSnap.movingCount} / ${latestSnap.vehicleCount}` : '0 / 0',
            sub: latestSnap ? `${latestSnap.avgSpeedKmh} km/h avg` : 'Waiting for data',
            tone: 'text-amber-600 dark:text-amber-400',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 px-3 py-2 flex items-baseline justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9ca3af] truncate">
                {card.label}
              </div>
              <div className="text-[10px] text-slate-400 truncate">{card.sub}</div>
            </div>
            <div
              data-testid={card.testId}
              className={`text-base font-bold tabular-nums shrink-0 ${card.tone}`}
            >
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Mode Switch + Balanced Single-Row Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2023] p-0.5 shrink-0">
            <button
              type="button"
              data-testid="fleet-db-mode-records"
              onClick={() => setViewMode('records')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition ${
                viewMode === 'records'
                  ? 'bg-[#EA580C] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Records Table
            </button>
            <button
              type="button"
              data-testid="fleet-db-mode-snapshots"
              onClick={() => setViewMode('snapshots')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition ${
                viewMode === 'snapshots'
                  ? 'bg-[#EA580C] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Snapshot Cycles ({data?.totalSnapshots ?? 0})
            </button>
          </div>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              aria-label="Search fleet database records"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plate, driver, iButton, tracker…"
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full xl:w-auto">
          <select
            aria-label="Filter by entity"
            value={filterEntityId}
            onChange={(e) => setFilterEntityId(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="all">All entities</option>
            {entities.map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.code} ({ent.hubCity})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by vehicle"
            value={filterVehicleId}
            onChange={(e) => setFilterVehicleId(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="all">All vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="all">All statuses</option>
            <option value="moving">Moving</option>
            <option value="idle">Idle</option>
            <option value="stopped">Stopped</option>
            <option value="offline">Offline</option>
          </select>

          <select
            aria-label="Filter by capture trigger"
            value={filterTrigger}
            onChange={(e) => setFilterTrigger(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="all">All triggers</option>
            <option value="auto_2min">Auto 2m</option>
            <option value="manual">Manual</option>
            <option value="initial">Initial</option>
          </select>

          <select
            aria-label="Filter by tracking source"
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2 py-1.5 text-xs text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="all">All sources</option>
            <option value="gps_hardware">Hardware GPS</option>
            <option value="mobile_gps">Mobile GPS</option>
            <option value="api_webhook">API Webhook</option>
            <option value="gps_import">File Import</option>
            <option value="simulated">Simulated</option>
          </select>

          {selectedSnapshotId && (
            <button
              type="button"
              onClick={() => setSelectedSnapshotId('')}
              className="inline-flex items-center gap-1 rounded-xl border border-[#EA580C]/40 bg-[#EA580C]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#EA580C] cursor-pointer"
            >
              Cycle: {selectedSnapshotId.slice(-8)} ×
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Records Table View */}
      {viewMode === 'records' && (
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#16181d]/85 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06]">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Recorded telemetry rows ({allRecords.length} loaded
              {data && data.filteredCount > allRecords.length ? ` of ${data.filteredCount}` : ''})
            </span>
            <span className="text-[11px] text-slate-400 tabular-nums">
              Page {safePage} / {totalPages}
            </span>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table
              data-testid="fleet-db-records-table"
              className="w-full text-xs text-left whitespace-nowrap"
            >
              <thead
                className={`sticky top-0 z-10 uppercase text-[10px] tracking-wider ${
                  isDark
                    ? 'bg-[#1b1d22] text-[#9ca3af]'
                    : 'bg-slate-50 text-slate-500'
                }`}
              >
                <tr>
                  <th className="px-3 py-2.5">Recorded At</th>
                  <th className="px-3 py-2.5">Trigger</th>
                  <th className="px-3 py-2.5">License Plate</th>
                  <th className="px-3 py-2.5">Entity</th>
                  <th className="px-3 py-2.5">Driver / iButton</th>
                  <th className="px-3 py-2.5">Source</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Ignition</th>
                  <th className="px-3 py-2.5 text-right">Speed</th>
                  <th className="px-3 py-2.5 text-right">Fuel</th>
                  <th className="px-3 py-2.5 text-right">Battery</th>
                  <th className="px-3 py-2.5 text-right">Odometer</th>
                  <th className="px-3 py-2.5 text-right">GSM / Sats</th>
                  <th className="px-3 py-2.5">GPS Coordinates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                {loading && !data ? (
                  <tr>
                    <td colSpan={14} className="px-4 py-10 text-center text-slate-500">
                      <RefreshCw className="w-4 h-4 inline-block mr-2 animate-spin text-[#EA580C]" />
                      Loading recorded fleet rows…
                    </td>
                  </tr>
                ) : pagedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="px-4 py-10 text-center text-slate-500 dark:text-[#9ca3af]">
                      No database rows match the current filters. Click <strong>Record Now</strong> to capture a snapshot immediately.
                    </td>
                  </tr>
                ) : (
                  pagedRecords.map((rec) => {
                    const st = statusBadge(rec.status);
                    return (
                      <tr
                        key={rec.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-200 tabular-nums">
                          {formatDateTime(rec.recordedAt)}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${triggerBadge(rec.trigger)}`}
                          >
                            {triggerLabel(rec.trigger)}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white">
                            {rec.plate}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {rec.brand} {rec.model}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {rec.entityCode}
                        </td>
                        <td className="px-3 py-2">
                          <div className="text-[11px] font-medium text-slate-800 dark:text-slate-200">
                            {rec.driverName ?? 'Unassigned'}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {rec.iButtonSerial ?? 'No key'}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${sourceBadge(rec.trackingSource)}`}
                          >
                            {sourceDisplayLabel(rec.trackingSource)}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${st.cls}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-semibold ${
                              rec.ignitionOn
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {rec.ignitionOn ? 'ON' : 'OFF'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                          {rec.speedKmh} km/h
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {rec.fuelPct}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {rec.batteryPct}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {rec.odometerKm.toLocaleString('en-US')} km
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {rec.gsmSignalPct !== null ? `${rec.gsmSignalPct}%` : '—'}
                          {' / '}
                          {rec.satellites !== null ? `${rec.satellites} sat` : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <a
                            href={buildGoogleMapsPlaceUrl(rec.lat, rec.lng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#1a73e8] dark:text-sky-300 hover:underline tabular-nums"
                          >
                            {rec.lat.toFixed(5)}, {rec.lng.toFixed(5)}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {allRecords.length > PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-black/[0.05] dark:border-white/[0.06] text-xs">
              <span className="text-slate-500 dark:text-[#9ca3af] tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, allRecords.length)} of {allRecords.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Snapshot Cycles View */}
      {viewMode === 'snapshots' && (
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#16181d]/85 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06]">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Captured 2-Minute Snapshot Batches ({data?.snapshots.length ?? 0})
            </span>
            <span className="text-[11px] text-slate-400">
              Click a cycle to inspect its exact rows
            </span>
          </div>
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table
              data-testid="fleet-db-snapshots-table"
              className="w-full text-xs text-left whitespace-nowrap"
            >
              <thead
                className={`sticky top-0 z-10 uppercase text-[10px] tracking-wider ${
                  isDark
                    ? 'bg-[#1b1d22] text-[#9ca3af]'
                    : 'bg-slate-50 text-slate-500'
                }`}
              >
                <tr>
                  <th className="px-4 py-2.5">Captured At</th>
                  <th className="px-4 py-2.5">Trigger</th>
                  <th className="px-4 py-2.5 text-right">Vehicles</th>
                  <th className="px-4 py-2.5 text-right">Moving</th>
                  <th className="px-4 py-2.5 text-right">Idle</th>
                  <th className="px-4 py-2.5 text-right">Stopped</th>
                  <th className="px-4 py-2.5 text-right">Offline</th>
                  <th className="px-4 py-2.5 text-right">Real GPS</th>
                  <th className="px-4 py-2.5 text-right">Avg Speed</th>
                  <th className="px-4 py-2.5 text-right">Avg Fuel</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                {(data?.snapshots ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-slate-500 dark:text-[#9ca3af]">
                      No snapshot cycles saved yet.
                    </td>
                  </tr>
                ) : (
                  (data?.snapshots ?? []).map((snap) => (
                    <tr
                      key={snap.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 tabular-nums">
                        {formatDateTime(snap.recordedAt)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${triggerBadge(snap.trigger)}`}
                        >
                          {triggerLabel(snap.trigger)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                        {snap.vehicleCount}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                        {snap.movingCount}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-amber-600 dark:text-amber-400">
                        {snap.idleCount}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {snap.stoppedCount}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        {snap.offlineCount}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-indigo-600 dark:text-indigo-400">
                        {snap.realTrackedCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {snap.avgSpeedKmh} km/h
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {snap.avgFuelPct}%
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSnapshotId(snap.id);
                            setViewMode('records');
                          }}
                          className="text-[11px] font-semibold text-[#EA580C] hover:underline cursor-pointer"
                        >
                          View rows
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
