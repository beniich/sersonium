import React, { useMemo } from 'react';
import {
  CalendarClock,
  Download,
  FileSpreadsheet,
  FileText,
  Fuel,
  Gauge,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  computeDriverRanking,
  computeEntityBreakdown,
  type FleetAlert,
  type FleetDriver,
  type FleetEntity,
  type FleetScheduledReport,
  type FleetVehicle,
} from '../../data/geoFlotte';

interface FleetReportsTabProps {
  entities: FleetEntity[];
  vehicles: FleetVehicle[];
  drivers: FleetDriver[];
  alerts: FleetAlert[];
  scheduledReports: FleetScheduledReport[];
  isDark: boolean;
}

export function FleetReportsTab({
  entities,
  vehicles,
  drivers,
  alerts,
  scheduledReports,
  isDark,
}: FleetReportsTabProps) {
  const entityBreakdown = useMemo(
    () => computeEntityBreakdown(entities, vehicles, alerts),
    [entities, vehicles, alerts]
  );

  const driverRanking = useMemo(
    () => computeDriverRanking(drivers, 12),
    [drivers]
  );

  const avgEcoScore = useMemo(() => {
    if (drivers.length === 0) return 0;
    return Math.round(drivers.reduce((s, d) => s + d.ecoScore, 0) / drivers.length);
  }, [drivers]);

  const avgFuelL100 = useMemo(() => {
    if (vehicles.length === 0) return 0;
    return Number(
      (vehicles.reduce((s, v) => s + v.consumptionL100, 0) / vehicles.length).toFixed(1)
    );
  }, [vehicles]);

  const avgUtilizationPct = useMemo(() => {
    if (vehicles.length === 0) return 0;
    const active = vehicles.filter((v) => v.status === 'moving' || v.status === 'idle').length;
    return Number(((active / vehicles.length) * 100).toFixed(1));
  }, [vehicles]);

  const totalEstimatedMonthlyKm = useMemo(
    () => entityBreakdown.reduce((s, e) => s + e.monthlyKm, 0),
    [entityBreakdown]
  );

  const exportCsv = () => {
    const header = [
      'Entity Code',
      'Entity Name',
      'Hub',
      'Vehicles',
      'Active',
      'Availability (%)',
      'Utilization (%)',
      'Avg Fuel (L/100km)',
      'Monthly Mileage (km)',
      'Open Alerts',
    ];
    const rows = entityBreakdown.map((e) => [
      e.code,
      e.name,
      e.hubCity,
      e.vehicleCount,
      e.activeCount,
      e.availabilityPct,
      e.utilizationPct,
      e.avgFuelL100,
      e.monthlyKm,
      e.openAlerts,
    ]);
    const csvBody = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `geofleet-entity-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(15);
    doc.text('GeoFleet — Consolidated Entity & Eco-Driving Report', 40, 42);
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(
      `Issued ${new Date().toLocaleString('en-US')} · Scope: ${vehicles.length} vehicles · Avg fuel ${avgFuelL100} L/100 km · Avg eco-score ${avgEcoScore}/100`,
      40,
      60
    );

    autoTable(doc, {
      startY: 78,
      head: [
        [
          'Entity',
          'Hub',
          'Vehicles',
          'Avail. %',
          'Utilization %',
          'L/100 km',
          'Monthly km',
          'Alerts',
        ],
      ],
      body: entityBreakdown.map((e) => [
        `${e.code} — ${e.name}`,
        e.hubCity,
        String(e.vehicleCount),
        `${e.availabilityPct}%`,
        `${e.utilizationPct}%`,
        String(e.avgFuelL100),
        e.monthlyKm.toLocaleString('en-US'),
        String(e.openAlerts),
      ]),
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: [234, 88, 12] },
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 260;
    doc.setFontSize(12);
    doc.setTextColor(20);
    doc.text('Driver Ranking (Infractions & Eco-Driving)', 40, finalY + 28);

    autoTable(doc, {
      startY: finalY + 38,
      head: [['Driver', 'Badge', 'Eco-score', 'Infractions', 'Distance (km)']],
      body: driverRanking.slice(0, 8).map((d) => [
        d.fullName,
        d.badgeCode,
        `${d.ecoScore} / 100`,
        String(d.totalInfractions),
        d.totalDistanceKm.toLocaleString('en-US'),
      ]),
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: [30, 41, 59] },
    });

    doc.save(`geofleet-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Dashboards &amp; Contractual Reports
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#9ca3af]">
            Breakdown by directorate, department, vehicle, and driver · actual CANBUS or estimated fuel · PDF &amp; Excel exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#282a2d] transition cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Export Excel (CSV)
          </button>
          <button
            type="button"
            onClick={exportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#EA580C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c2410c] transition cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Estimated monthly mileage',
            value: `${totalEstimatedMonthlyKm.toLocaleString('en-US')} km`,
            hint: `${vehicles.length} tracked vehicles`,
            icon: TrendingUp,
            tone: 'text-sky-600 dark:text-sky-400',
          },
          {
            label: 'Average fuel consumption',
            value: `${avgFuelL100} L/100`,
            hint: `${vehicles.filter((v) => v.hasCanbus).length} with CANBUS`,
            icon: Fuel,
            tone: 'text-amber-600 dark:text-amber-400',
          },
          {
            label: 'Average utilization rate',
            value: `${avgUtilizationPct}%`,
            hint: 'Moving + active idle',
            icon: Gauge,
            tone: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Average eco-driving score',
            value: `${avgEcoScore} / 100`,
            hint: `${drivers.reduce((s, d) => s + d.totalInfractions, 0)} cumulative infractions`,
            icon: ShieldAlert,
            tone: 'text-[#EA580C]',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-3.5"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9ca3af]">
                <span>{kpi.label}</span>
                <Icon className={`w-4 h-4 ${kpi.tone}`} />
              </div>
              <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 dark:text-[#6b7280]">
                {kpi.hint}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              Average fuel by entity (L/100 km)
            </h4>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {entityBreakdown.length} entities
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={entityBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="code" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1e2023' : '#ffffff',
                    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="avgFuelL100" name="L/100 km" fill="#EA580C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              Availability &amp; utilization rate (%)
            </h4>
            <span className="text-[11px] text-slate-400">Target ≥ 99%</span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={entityBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="code" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1e2023' : '#ffffff',
                    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="availabilityPct" name="Availability %" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="utilizationPct" name="Utilization %" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom split: driver ranking + scheduled reports */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.05] dark:border-white/[0.06]">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              Driver ranking (infractions &amp; eco-driving)
            </h4>
            <span className="text-[11px] text-slate-400">Top {driverRanking.length}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 dark:bg-white/[0.02] text-slate-500 dark:text-[#9ca3af] uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-2.5">Driver</th>
                  <th className="px-4 py-2.5">Badge</th>
                  <th className="px-4 py-2.5">Eco-score</th>
                  <th className="px-4 py-2.5">Infractions</th>
                  <th className="px-4 py-2.5 text-right">Distance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                {driverRanking.map((drv) => (
                  <tr key={drv.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                      {drv.fullName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-[#9ca3af]">
                      {drv.badgeCode}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                          drv.ecoScore >= 85
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            : drv.ecoScore >= 72
                            ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                            : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
                        }`}
                      >
                        {drv.ecoScore}/100
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                      {drv.totalInfractions}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-[#9ca3af]">
                      {drv.totalDistanceKm.toLocaleString('en-US')} km
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#16181d]/80 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#EA580C]" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#c4c7c9]">
              Scheduled reports
            </h4>
          </div>
          <div className="space-y-2.5">
            {scheduledReports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-black/[0.05] dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                    {rep.name}
                  </span>
                  <span className="shrink-0 rounded-md border border-[#EA580C]/25 bg-[#EA580C]/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#EA580C]">
                    {rep.cadence === 'daily'
                      ? 'Day'
                      : rep.cadence === 'weekly'
                      ? 'Week'
                      : 'Month'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                  {rep.scope} · {rep.format}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                  <span className="truncate max-w-[170px]">{rep.recipients}</span>
                  <button
                    type="button"
                    onClick={rep.format === 'PDF' ? exportPdf : exportCsv}
                    className="inline-flex items-center gap-1 font-medium text-[#EA580C] hover:underline cursor-pointer shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    Generate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
