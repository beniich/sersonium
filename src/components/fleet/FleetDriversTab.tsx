import React, { useMemo, useState } from 'react';
import {
  Ban,
  KeyRound,
  Lock,
  Search,
  ShieldAlert,
  Unlock,
  UserCheck,
} from 'lucide-react';
import type {
  FleetDriver,
  FleetEntity,
  FleetIButtonKey,
  FleetVehicle,
} from '../../data/geoFlotte';

interface FleetDriversTabProps {
  drivers: FleetDriver[];
  iButtons: FleetIButtonKey[];
  vehicles: FleetVehicle[];
  entities: FleetEntity[];
  iButtonCapacity: number;
  isAdmin: boolean;
  onAssignKey: (serial: string, driverId: string) => Promise<void>;
  onRevokeKey: (serial: string, note: string) => Promise<void>;
  onOpenLockModal: (vehicle: FleetVehicle) => void;
}

export function FleetDriversTab({
  drivers,
  iButtons,
  vehicles,
  entities,
  iButtonCapacity,
  isAdmin,
  onAssignKey,
  onRevokeKey,
  onOpenLockModal,
}: FleetDriversTabProps) {
  const [query, setQuery] = useState('');
  const [assignSerial, setAssignSerial] = useState('');
  const [assignDriverId, setAssignDriverId] = useState(drivers[0]?.id ?? '');
  const [busy, setBusy] = useState(false);

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const keylessVehicles = useMemo(
    () => vehicles.filter((v) => !v.iButtonSerial),
    [vehicles]
  );

  const filteredDrivers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.badgeCode.toLowerCase().includes(q) ||
        (d.iButtonSerial ?? '').toLowerCase().includes(q)
    );
  }, [drivers, query]);

  const assignedCount = iButtons.filter((k) => k.status === 'assigned').length;
  const availableCount = iButtons.filter((k) => k.status === 'available').length;
  const revokedCount = iButtons.filter((k) => k.status === 'revoked').length;

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSerial.trim() || !assignDriverId) return;
    setBusy(true);
    try {
      await onAssignKey(assignSerial.trim().toUpperCase(), assignDriverId);
      setAssignSerial('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* iButton Capacity Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'iButton key capacity', value: `${iButtonCapacity.toLocaleString('en-US')}+` },
          { label: 'Assigned keys', value: assignedCount },
          { label: 'Available (active batch)', value: availableCount },
          { label: 'Revoked / lost', value: revokedCount },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-3.5"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className="text-xl font-bold font-mono text-[#111317] dark:text-white mt-0.5">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Keyless Start Alert Banner */}
      {keylessVehicles.length > 0 && (
        <div className="rounded-2xl border border-rose-400/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-200">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <div>
              <strong>{keylessVehicles.length} vehicle(s) without an assigned iButton key</strong> —{' '}
              {keylessVehicles.map((v) => v.plate).join(', ')}
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onOpenLockModal(keylessVehicles[0])}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              <Lock className="w-3.5 h-3.5" /> Inspect / block
            </button>
          )}
        </div>
      )}

      {/* Assign Key Form (Admin) */}
      {isAdmin && (
        <form
          onSubmit={handleAssignSubmit}
          className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              iButton serial number (e.g. 01-AB12-90F4C2)
            </label>
            <input
              type="text"
              value={assignSerial}
              onChange={(e) => setAssignSerial(e.target.value)}
              placeholder="01-XXXX-XXXXXX"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] text-xs font-mono"
            />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Assigned driver
            </label>
            <select
              value={assignDriverId}
              onChange={(e) => setAssignDriverId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] text-xs"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} ({d.badgeCode})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={busy || !assignSerial.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#C2410C] disabled:opacity-50"
          >
            <KeyRound className="w-3.5 h-3.5" /> Assign key
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Drivers List */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#111317] dark:text-white inline-flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#EA580C]" />
              Drivers ({filteredDrivers.length})
            </h3>
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, badge, or key…"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white dark:bg-[#161920] border-b border-slate-200 dark:border-white/10 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2 pr-2">Driver</th>
                  <th className="py-2 pr-2">Entity</th>
                  <th className="py-2 pr-2">iButton key</th>
                  <th className="py-2 pr-2 text-right">Eco-score</th>
                  <th className="py-2 text-right">Infractions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {filteredDrivers.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-[#111317] dark:text-white">{d.fullName}</div>
                      <div className="text-[10px] font-mono text-slate-500">{d.badgeCode}</div>
                    </td>
                    <td className="py-2.5 pr-2 text-slate-600 dark:text-slate-300">
                      {entityMap.get(d.entityId)?.code ?? '—'}
                    </td>
                    <td className="py-2.5 pr-2 font-mono text-[11px]">
                      {d.iButtonSerial ? (
                        <span className="text-emerald-600 dark:text-emerald-300">{d.iButtonSerial}</span>
                      ) : (
                        <span className="text-rose-500">Unassigned</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-right font-mono font-semibold text-[#111317] dark:text-white">
                      {d.ecoScore}/100
                    </td>
                    <td className="py-2.5 text-right font-mono">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          d.totalInfractions >= 3
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : d.totalInfractions > 0
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        {d.totalInfractions}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Remote Restart-Inhibitor Panel + Recent Keys */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-purple-400/30 bg-purple-500/5 p-4 space-y-2.5">
            <h3 className="text-sm font-bold text-[#111317] dark:text-white inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-purple-500" />
              Secure Restart Inhibitor
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Strict safety policy: engine cutoff while moving is strictly prohibited. The command
              is only accepted at zero speed (0 km/h), by an authorized administrator, with double
              confirmation and audit trail logging.
            </p>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {vehicles.slice(0, 8).map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#111317] border border-slate-200/80 dark:border-white/[0.08] px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-[#111317] dark:text-white">
                      {v.plate}
                    </span>{' '}
                    <span className="text-[10px] font-mono text-slate-500">
                      {v.speedKmh} km/h
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => onOpenLockModal(v)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold disabled:opacity-45 ${
                      v.lockStatus === 'locked'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                    }`}
                  >
                    {v.lockStatus === 'locked' ? (
                      <>
                        <Unlock className="w-3 h-3" /> Unlock
                      </>
                    ) : (
                      <>
                        <Lock className="w-3 h-3" /> Block
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              iButton key registry (latest entries)
            </h3>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {iButtons.slice(0, 14).map((key) => {
                const holder = key.driverId ? driverMap.get(key.driverId) : null;
                return (
                  <div
                    key={key.serial}
                    className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-white/[0.05] last:border-0"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-semibold text-[#111317] dark:text-white">
                        {key.serial}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {holder ? holder.fullName : key.note ?? 'Available'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          key.status === 'assigned'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : key.status === 'revoked'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {key.status === 'assigned'
                          ? 'Active'
                          : key.status === 'revoked'
                          ? 'Revoked'
                          : 'Free'}
                      </span>
                      {isAdmin && key.status !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() => onRevokeKey(key.serial, 'Manual admin revocation')}
                          aria-label={`Revoke key ${key.serial}`}
                          className="p-1 rounded hover:bg-rose-500/15 text-rose-500"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
