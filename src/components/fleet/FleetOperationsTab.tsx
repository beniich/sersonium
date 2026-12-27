import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  computeContractualPenalties,
  FLEET_ROLE_LIST,
  FLEET_ROLE_META,
  FLEET_TICKET_CATEGORY_META,
  type FleetAccount,
  type FleetAuditEntry,
  type FleetEntity,
  type FleetInstallationSheet,
  type FleetRole,
  type FleetSupportTicket,
  type FleetVehicle,
} from '../../data/geoFlotte';

interface FleetOperationsTabProps {
  entities: FleetEntity[];
  vehicles: FleetVehicle[];
  installations: FleetInstallationSheet[];
  tickets: FleetSupportTicket[];
  accounts: FleetAccount[];
  auditLogs: FleetAuditEntry[];
  availabilityPct: number;
  availabilityTargetPct: number;
  isAdmin: boolean;
  onCreateTicket: (payload: {
    vehiclePlate: string;
    category: FleetSupportTicket['category'];
    summary: string;
  }) => Promise<void>;
  onUpdateTicketStatus: (
    ticketId: string,
    status: 'open' | 'in_progress' | 'resolved'
  ) => Promise<void>;
  onCreateInstallation: (payload: {
    vehiclePlate: string;
    trackerSerial: string;
    simIccid: string;
    technicianName: string;
    iButtonReaderInstalled: boolean;
    notes: string;
  }) => Promise<void>;
  onCreateAccount: (payload: {
    name: string;
    email: string;
    role: FleetRole;
    entityId: string | null;
    temporaryUntil: string | null;
    hierarchyPath?: string;
  }) => Promise<void>;
  onUpdateAccount: (
    accountId: string,
    payload: { status?: 'active' | 'suspended'; role?: FleetRole }
  ) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
}

export function FleetOperationsTab({
  entities,
  vehicles,
  installations,
  tickets,
  accounts,
  auditLogs,
  availabilityPct,
  availabilityTargetPct,
  isAdmin,
  onCreateTicket,
  onUpdateTicketStatus,
  onCreateInstallation,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
}: FleetOperationsTabProps) {
  const [busy, setBusy] = useState(false);

  const [tktPlate, setTktPlate] = useState(vehicles[0]?.plate ?? '');
  const [tktCat, setTktCat] = useState<FleetSupportTicket['category']>('signal');
  const [tktSummary, setTktSummary] = useState('');

  const [instPlate, setInstPlate] = useState(vehicles[0]?.plate ?? '');
  const [instSerial, setInstSerial] = useState('GT4G-901240');
  const [instSim, setInstSim] = useState('89014103211118512490');
  const [instTech, setInstTech] = useState('Martin Keller');
  const [instNotes, setInstNotes] = useState('');

  const [accName, setAccName] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [accRole, setAccRole] = useState<FleetRole>('entity_head');
  const [accEntityId, setAccEntityId] = useState(entities[0]?.id ?? '');
  const [accTempUntil, setAccTempUntil] = useState('');

  const penalties = useMemo(() => computeContractualPenalties(tickets), [tickets]);
  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tktPlate.trim() || !tktSummary.trim()) return;
    setBusy(true);
    try {
      await onCreateTicket({
        vehiclePlate: tktPlate.trim(),
        category: tktCat,
        summary: tktSummary.trim(),
      });
      setTktSummary('');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInstallation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instPlate.trim() || !instSerial.trim()) return;
    setBusy(true);
    try {
      await onCreateInstallation({
        vehiclePlate: instPlate.trim(),
        trackerSerial: instSerial.trim(),
        simIccid: instSim.trim(),
        technicianName: instTech.trim(),
        iButtonReaderInstalled: true,
        notes: instNotes.trim() || '4G GNSS tracker + iButton reader installation validated.',
      });
      setInstNotes('');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim() || !accEmail.trim()) return;
    setBusy(true);
    try {
      const entity = entities.find((en) => en.id === accEntityId);
      const hierarchyPath = entity
        ? `${entity.direction} > ${entity.department} > ${entity.division} > ${entity.service}`
        : 'Cross-Organization Global Access';
      await onCreateAccount({
        name: accName.trim(),
        email: accEmail.trim(),
        role: accRole,
        entityId: accRole === 'admin' || accRole === 'global' ? null : accEntityId || null,
        temporaryUntil: accTempUntil.trim() || null,
        hierarchyPath,
      });
      setAccName('');
      setAccEmail('');
      setAccTempUntil('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* SLA & Availability KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9ca3af]">
            <span>Monthly availability</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div
            className={`mt-1.5 text-lg font-bold tabular-nums ${
              availabilityPct >= availabilityTargetPct
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {availabilityPct}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Contract target: ≥ {availabilityTargetPct}%
          </div>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9ca3af]">
            <span>Overdue SLA tickets</span>
            <FileWarning className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {penalties.overdueCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            1 or 2 business day SLAs
          </div>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9ca3af]">
            <span>Indicative penalties</span>
            <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {penalties.cappedTotalEur} EUR
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Monthly cap {penalties.monthlyContractCapEur} EUR
          </div>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9ca3af]">
            <span>Active RBAC accounts</span>
            <Users className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {accounts.filter((a) => a.status === 'active').length} / ∞
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Unlimited accounts
          </div>
        </div>
      </div>

      {/* SLA Tickets & Installation Sheets */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              SLA Tickets &amp; Contractual Tracking
            </h4>
            <span className="text-[11px] text-slate-400">{tickets.length} tickets</span>
          </div>

          <form onSubmit={handleCreateTicket} className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={tktPlate}
              onChange={(e) => setTktPlate(e.target.value)}
              placeholder="License plate"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <select
              value={tktCat}
              onChange={(e) => setTktCat(e.target.value as FleetSupportTicket['category'])}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            >
              {Object.entries(FLEET_TICKET_CATEGORY_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label} ({meta.slaDays}d · {meta.penaltyEur} €/d)
                </option>
              ))}
            </select>
            <input
              type="text"
              value={tktSummary}
              onChange={(e) => setTktSummary(e.target.value)}
              placeholder="Describe the issue..."
              className="col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || !tktSummary.trim()}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Open SLA ticket
            </button>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {tickets.map((t) => {
              const overdue = t.status !== 'resolved' && t.elapsedBusinessDays > t.slaBusinessDays;
              return (
                <div
                  key={t.id}
                  className="rounded-xl border border-black/[0.05] dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                        {t.reference}
                      </span>
                      <span className="text-[11px] text-slate-500">{t.vehiclePlate}</span>
                      {overdue && (
                        <span className="rounded-md bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                          Overdue +{(t.elapsedBusinessDays - t.slaBusinessDays) * t.dailyPenaltyEur} EUR
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {t.summary}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {FLEET_TICKET_CATEGORY_META[t.category].label} · SLA {t.slaBusinessDays} business day(s)
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {t.status !== 'resolved' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTicketStatus(
                            t.id,
                            t.status === 'open' ? 'in_progress' : 'resolved'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {t.status === 'open' ? 'Start work' : 'Resolve'}
                      </button>
                    ) : (
                      <span className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                        Resolved
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Installation sheets */}
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#EA580C]" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              4G / iButton Hardware Installation Sheets
            </h4>
          </div>

          <form onSubmit={handleCreateInstallation} className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={instPlate}
              onChange={(e) => setInstPlate(e.target.value)}
              placeholder="License plate"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={instSerial}
              onChange={(e) => setInstSerial(e.target.value)}
              placeholder="Tracker serial no."
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={instSim}
              onChange={(e) => setInstSim(e.target.value)}
              placeholder="SIM ICCID"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={instTech}
              onChange={(e) => setInstTech(e.target.value)}
              placeholder="Technician"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={instNotes}
              onChange={(e) => setInstNotes(e.target.value)}
              placeholder="Technical notes (optional)"
              className="col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || !instPlate.trim() || !instSerial.trim()}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-semibold text-white dark:text-[#111317] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Save installation sheet
            </button>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {installations.map((inst) => (
              <div
                key={inst.id}
                className="rounded-xl border border-black/[0.05] dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                  <span className="font-mono">{inst.vehiclePlate}</span>
                  <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                    {inst.supervisorSigned ? 'Countersigned by Admin' : 'Signed by technician'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#9ca3af] mt-0.5 font-mono">
                  Tracker {inst.trackerSerial} · SIM {inst.simIccid.slice(-8)}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {inst.notes}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Unlimited RBAC Accounts manager */}
      <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#EA580C]" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              RBAC Accounts &amp; Permissions (Unlimited)
            </h4>
          </div>
          <span className="text-[11px] text-slate-400">
            Hierarchy: Directorate &gt; Department &gt; Division &gt; Service
          </span>
        </div>

        <form onSubmit={handleCreateAccount} className="grid grid-cols-1 md:grid-cols-6 gap-2">
          <input
            type="text"
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            placeholder="Full name"
            disabled={!isAdmin}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white disabled:opacity-50"
          />
          <input
            type="email"
            value={accEmail}
            onChange={(e) => setAccEmail(e.target.value)}
            placeholder="email@organization.io"
            disabled={!isAdmin}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white disabled:opacity-50"
          />
          <select
            value={accRole}
            onChange={(e) => setAccRole(e.target.value as FleetRole)}
            disabled={!isAdmin}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white disabled:opacity-50"
          >
            {FLEET_ROLE_LIST.map((r) => (
              <option key={r} value={r}>
                {FLEET_ROLE_META[r].shortLabel}
              </option>
            ))}
          </select>
          <select
            value={accEntityId}
            onChange={(e) => setAccEntityId(e.target.value)}
            disabled={!isAdmin || accRole === 'admin' || accRole === 'global'}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white disabled:opacity-50"
          >
            {entities.map((en) => (
              <option key={en.id} value={en.id}>
                {en.code} — {en.hubCity}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={accTempUntil}
            onChange={(e) => setAccTempUntil(e.target.value)}
            disabled={!isAdmin}
            title="Expiration date (optional temporary access)"
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!isAdmin || busy || !accName.trim() || !accEmail.trim()}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c2410c] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50/80 dark:bg-white/[0.02] text-slate-500 dark:text-[#9ca3af] uppercase text-[10px]">
              <tr>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Scope / Hierarchy</th>
                <th className="px-3 py-2">Expiration</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
              {accounts.map((acc) => {
                const ent = acc.entityId ? entityMap.get(acc.entityId) : null;
                return (
                  <tr key={acc.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03]">
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900 dark:text-white">{acc.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-[#9ca3af]">{acc.email}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${FLEET_ROLE_META[acc.role].badgeClass}`}
                      >
                        {FLEET_ROLE_META[acc.role].shortLabel}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 max-w-[260px] truncate">
                      {ent ? `${ent.code} · ` : ''}
                      {acc.hierarchyPath}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-500 tabular-nums">
                      {acc.temporaryUntil ?? 'Permanent'}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`text-[11px] font-semibold ${
                          acc.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {acc.status === 'active' ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() =>
                          onUpdateAccount(acc.id, {
                            status: acc.status === 'active' ? 'suspended' : 'active',
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-white/90 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
                      >
                        {acc.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => onDeleteAccount(acc.id)}
                        className="inline-flex items-center rounded-lg border border-rose-500/25 p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 cursor-pointer"
                        aria-label={`Delete ${acc.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit log */}
      <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-2.5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
          Immutable Audit Log (Who · What · When)
        </h4>
        <div className="space-y-1.5 max-h-52 overflow-y-auto">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.04] dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] px-3 py-2 text-[11px]"
            >
              <div className="min-w-0">
                <span className="font-semibold text-slate-900 dark:text-white">{log.actor}</span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span className="font-mono text-[#EA580C] font-semibold">{log.action}</span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{log.target}</span>
                <span className="ml-2 text-slate-500 dark:text-[#9ca3af]">{log.details}</span>
              </div>
              <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                {new Date(log.timestamp).toLocaleString('en-US')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
