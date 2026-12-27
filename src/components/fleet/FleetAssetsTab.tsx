import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Gauge,
  Plus,
  Route,
  Wrench,
  X,
} from 'lucide-react';
import {
  FLEET_VEHICLE_TYPE_LABELS,
  type FleetDriver,
  type FleetEntity,
  type FleetMissionOrder,
  type FleetReservation,
  type FleetVehicle,
} from '../../data/geoFlotte';

interface FleetAssetsTabProps {
  vehicles: FleetVehicle[];
  entities: FleetEntity[];
  drivers: FleetDriver[];
  reservations: FleetReservation[];
  missions: FleetMissionOrder[];
  isAdmin: boolean;
  onRecalibrateOdometer: (vehicleId: string, odometerKm: number) => Promise<void>;
  onCreateReservation: (payload: {
    vehicleId: string;
    requesterName: string;
    purpose: string;
    startDate: string;
    endDate: string;
  }) => Promise<void>;
  onDecideReservation: (
    reservationId: string,
    status: 'approved' | 'rejected',
    note?: string
  ) => Promise<void>;
  onCreateMission: (payload: {
    vehicleId: string;
    driverName: string;
    destination: string;
    departureDate: string;
    returnDate: string;
    objective: string;
  }) => Promise<void>;
}

function isDueSoon(dateStr: string): boolean {
  const diffDays = (new Date(dateStr).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  return diffDays <= 35;
}

export function FleetAssetsTab({
  vehicles,
  entities,
  drivers,
  reservations,
  missions,
  isAdmin,
  onRecalibrateOdometer,
  onCreateReservation,
  onDecideReservation,
  onCreateMission,
}: FleetAssetsTabProps) {
  const [editingOdoId, setEditingOdoId] = useState<string | null>(null);
  const [odoValue, setOdoValue] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const [resVehicleId, setResVehicleId] = useState(vehicles[0]?.id ?? '');
  const [resRequester, setResRequester] = useState('Claire Laurent');
  const [resPurpose, setResPurpose] = useState('');
  const [resStart, setResStart] = useState('2026-12-28');
  const [resEnd, setResEnd] = useState('2026-12-29');

  const [misVehicleId, setMisVehicleId] = useState(vehicles[0]?.id ?? '');
  const [misDriver, setMisDriver] = useState(drivers[0]?.fullName ?? '');
  const [misDest, setMisDest] = useState('');
  const [misStart, setMisStart] = useState('2026-12-29');
  const [misEnd, setMisEnd] = useState('2026-12-30');
  const [misObj, setMisObj] = useState('');

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);

  const maintenanceDue = useMemo(
    () =>
      vehicles.filter(
        (v) =>
          v.nextOilChangeKm - v.odometerKm <= 800 ||
          isDueSoon(v.insuranceDueDate) ||
          isDueSoon(v.inspectionDueDate)
      ),
    [vehicles]
  );

  const saveOdometer = async (vehicleId: string) => {
    const parsed = Number(odoValue);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setBusy(true);
    try {
      await onRecalibrateOdometer(vehicleId, Math.round(parsed));
      setEditingOdoId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resVehicleId || !resPurpose.trim() || !resRequester.trim()) return;
    setBusy(true);
    try {
      await onCreateReservation({
        vehicleId: resVehicleId,
        requesterName: resRequester.trim(),
        purpose: resPurpose.trim(),
        startDate: resStart,
        endDate: resEnd,
      });
      setResPurpose('');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!misVehicleId || !misDest.trim() || !misObj.trim()) return;
    setBusy(true);
    try {
      await onCreateMission({
        vehicleId: misVehicleId,
        driverName: misDriver.trim() || 'Assigned driver',
        destination: misDest.trim(),
        departureDate: misStart,
        returnDate: misEnd,
        objective: misObj.trim(),
      });
      setMisDest('');
      setMisObj('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Alert banner for maintenance / documents */}
      {maintenanceDue.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{maintenanceDue.length}</strong> vehicle(s) have an upcoming due date (oil change, insurance, or technical inspection).
            </span>
          </div>
          <span className="text-[11px] opacity-80">Automatic reminders active</span>
        </div>
      )}

      {/* Vehicles registry with odometer recalibration */}
      <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-black/[0.05] dark:border-white/[0.06]">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#EA580C]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Vehicle files, due dates &amp; odometer recalibration ({vehicles.length})
            </h3>
          </div>
          {!isAdmin && (
            <span className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
              Odometer recalibration is restricted to administrators
            </span>
          )}
        </div>
        <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#1b1d22] text-slate-500 dark:text-[#9ca3af] uppercase text-[10px]">
              <tr>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Entity</th>
                <th className="px-4 py-2.5">Odometer</th>
                <th className="px-4 py-2.5">Oil change</th>
                <th className="px-4 py-2.5">Insurance</th>
                <th className="px-4 py-2.5">Inspection</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
              {vehicles.slice(0, 20).map((v) => {
                const entity = entityMap.get(v.entityId);
                const oilLeft = v.nextOilChangeKm - v.odometerKm;
                const insSoon = isDueSoon(v.insuranceDueDate);
                const inspSoon = isDueSoon(v.inspectionDueDate);
                return (
                  <tr key={v.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {v.plate}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                        {v.brand} {v.model} · {FLEET_VEHICLE_TYPE_LABELS[v.type]}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {entity?.code ?? v.entityId}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-medium text-slate-900 dark:text-white">
                      {editingOdoId === v.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={odoValue}
                            onChange={(e) => setOdoValue(e.target.value)}
                            className="w-24 rounded-lg border border-slate-300 dark:border-white/20 bg-white dark:bg-[#1e2023] px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => saveOdometer(v.id)}
                            className="rounded-lg bg-emerald-600 p-1 text-white hover:bg-emerald-700 cursor-pointer"
                            aria-label="Save odometer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOdoId(null)}
                            className="rounded-lg bg-slate-200 dark:bg-white/10 p-1 text-slate-700 dark:text-white cursor-pointer"
                            aria-label="Cancel"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        `${v.odometerKm.toLocaleString('en-US')} km`
                      )}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      <span
                        className={
                          oilLeft <= 800
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {oilLeft <= 0 ? 'Due' : `in ${oilLeft.toLocaleString('en-US')} km`}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      <span
                        className={
                          insSoon
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {v.insuranceDueDate}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      <span
                        className={
                          inspSoon
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {v.inspectionDueDate}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => {
                          setEditingOdoId(v.id);
                          setOdoValue(String(v.odometerKm));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-white/90 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Gauge className="w-3 h-3" />
                        Recalibrate
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reservations & Mission orders */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Reservations */}
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#EA580C]" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              Reservation Schedule &amp; Approval
            </h4>
          </div>

          <form onSubmit={handleCreateReservation} className="grid grid-cols-2 gap-2">
            <select
              value={resVehicleId}
              onChange={(e) => setResVehicleId(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.brand}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={resRequester}
              onChange={(e) => setResRequester(e.target.value)}
              placeholder="Requester"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={resStart}
              onChange={(e) => setResStart(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={resEnd}
              onChange={(e) => setResEnd(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={resPurpose}
              onChange={(e) => setResPurpose(e.target.value)}
              placeholder="Reservation purpose..."
              className="col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || !resPurpose.trim()}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Submit reservation
            </button>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto pt-1">
            {reservations.map((res) => (
              <div
                key={res.id}
                className="rounded-xl border border-black/[0.05] dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {res.vehiclePlate} · {res.requesterName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                    {res.purpose}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                    {res.startDate} → {res.endDate}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {res.status === 'pending' && isAdmin ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onDecideReservation(res.id, 'approved', 'Approved by Admin')}
                        className="rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecideReservation(res.id, 'rejected', 'Rejected')}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        Reject
                      </button>
                    </>
                  ) : (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        res.status === 'approved'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                          : res.status === 'rejected'
                          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                      }`}
                    >
                      {res.status === 'approved'
                        ? 'Approved'
                        : res.status === 'rejected'
                        ? 'Rejected'
                        : 'Pending'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Mission Orders */}
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Route className="w-4 h-4 text-[#EA580C]" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              Mission orders
            </h4>
          </div>

          <form onSubmit={handleCreateMission} className="grid grid-cols-2 gap-2">
            <select
              value={misVehicleId}
              onChange={(e) => setMisVehicleId(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.brand}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={misDriver}
              onChange={(e) => setMisDriver(e.target.value)}
              placeholder="Driver"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={misDest}
              onChange={(e) => setMisDest(e.target.value)}
              placeholder="Route (e.g. Paris → Rotterdam)"
              className="col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={misStart}
              onChange={(e) => setMisStart(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={misEnd}
              onChange={(e) => setMisEnd(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={misObj}
              onChange={(e) => setMisObj(e.target.value)}
              placeholder="Mission objective..."
              className="col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || !misDest.trim() || !misObj.trim()}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-semibold text-white dark:text-[#111317] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Issue mission order
            </button>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto pt-1">
            {missions.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-black/[0.05] dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#EA580C]">
                    {m.reference}
                  </span>
                  <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-[#9ca3af]">
                    {m.status === 'active'
                      ? 'Active'
                      : m.status === 'completed'
                      ? 'Completed'
                      : 'Planned'}
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                  {m.destination} · {m.vehiclePlate}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                  {m.driverName} — {m.objective}
                </div>
                <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                  {m.departureDate} → {m.returnDate}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
