import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  FLEET_ALERT_TYPE_LABELS,
  FLEET_ZONE_CATEGORY_LABELS,
  type FleetAlert,
  type FleetAlertChannel,
  type FleetAlertRule,
  type FleetAlertSeverity,
  type FleetAlertType,
  type FleetZone,
  type FleetZoneCategory,
  type FleetZoneKind,
} from '../../data/geoFlotte';
import { buildGoogleMapsPlaceUrl } from '../../utils/googleMapsLinks';

interface FleetZonesAlertsTabProps {
  zones: FleetZone[];
  alertRules: FleetAlertRule[];
  alerts: FleetAlert[];
  isAdmin: boolean;
  onSetAlertStatus: (alertId: string, status: 'open' | 'acknowledged' | 'resolved') => Promise<void>;
  onToggleRule: (ruleId: string, enabled: boolean) => Promise<void>;
  onCreateRule: (payload: {
    name: string;
    type: FleetAlertType;
    severity: FleetAlertSeverity;
    thresholdLabel: string;
    channels: FleetAlertChannel[];
    recipients: string;
    messageTemplate: string;
  }) => Promise<void>;
  onCreateZone: (payload: {
    name: string;
    kind: FleetZoneKind;
    category: FleetZoneCategory;
    speedLimitKmh: number;
    centerLat: number;
    centerLng: number;
    radiusKm: number;
  }) => Promise<void>;
  onDeleteZone: (zoneId: string) => Promise<void>;
}

export function FleetZonesAlertsTab({
  zones,
  alertRules,
  alerts,
  isAdmin,
  onSetAlertStatus,
  onToggleRule,
  onCreateRule,
  onCreateZone,
  onDeleteZone,
}: FleetZonesAlertsTabProps) {
  const [zoneName, setZoneName] = useState('');
  const [zoneKind, setZoneKind] = useState<FleetZoneKind>('circle');
  const [zoneCategory, setZoneCategory] = useState<FleetZoneCategory>('worksite');
  const [zoneSpeed, setZoneSpeed] = useState(50);
  const [zoneLat, setZoneLat] = useState(48.85);
  const [zoneLng, setZoneLng] = useState(2.35);
  const [zoneRadius, setZoneRadius] = useState(35);

  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<FleetAlertType>('overspeed');
  const [ruleSeverity, setRuleSeverity] = useState<FleetAlertSeverity>('high');
  const [ruleThreshold, setRuleThreshold] = useState('90 km/h');
  const [ruleRecipients, setRuleRecipients] = useState('ops@global-fleet.io');
  const [ruleChannels, setRuleChannels] = useState<FleetAlertChannel[]>(['email', 'sms']);

  const toggleChannel = (ch: FleetAlertChannel) => {
    setRuleChannels((prev) =>
      prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
    );
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneName.trim()) return;
    await onCreateZone({
      name: zoneName.trim(),
      kind: zoneKind,
      category: zoneCategory,
      speedLimitKmh: zoneSpeed,
      centerLat: zoneLat,
      centerLng: zoneLng,
      radiusKm: zoneRadius,
    });
    setZoneName('');
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    await onCreateRule({
      name: ruleName.trim(),
      type: ruleType,
      severity: ruleSeverity,
      thresholdLabel: ruleThreshold.trim() || 'Custom',
      channels: ruleChannels.length > 0 ? ruleChannels : ['email'],
      recipients: ruleRecipients,
      messageTemplate: `${ruleName.trim()} detected on {plate}.`,
    });
    setRuleName('');
  };

  return (
    <div className="space-y-4">
      {/* Live Alerts Feed */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#111317] dark:text-white inline-flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[#EA580C]" />
            Active alerts ({alerts.filter((a) => a.status !== 'resolved').length} open)
          </h3>
          <span className="text-[11px] text-slate-500">
            Connected channels: Email · SMS · WhatsApp (webhook ready)
          </span>
        </div>

        <div className="space-y-2">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="rounded-xl border border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.03] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      alert.severity === 'critical'
                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                        : alert.severity === 'high'
                        ? 'bg-orange-500/20 text-orange-600 dark:text-orange-300'
                        : alert.severity === 'medium'
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        : 'bg-sky-500/20 text-sky-600 dark:text-sky-300'
                    }`}
                  >
                    {alert.severity}
                  </span>
                  <span className="font-mono font-bold text-[#111317] dark:text-white">
                    {alert.vehiclePlate}
                  </span>
                  <span className="text-slate-500">{FLEET_ALERT_TYPE_LABELS[alert.type]}</span>
                  {alert.driverName && (
                    <span className="text-[11px] text-slate-500">· {alert.driverName}</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                  {alert.message}
                </p>
                <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                  {new Date(alert.createdAt).toLocaleString('en-US')} · Channels: {alert.channelsSent.join(', ')}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {alert.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => onSetAlertStatus(alert.id, 'acknowledged')}
                    className="px-2.5 py-1 rounded-lg border border-amber-400/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[11px] font-semibold"
                  >
                    Acknowledge
                  </button>
                )}
                {alert.status !== 'resolved' ? (
                  <button
                    type="button"
                    onClick={() => onSetAlertStatus(alert.id, 'resolved')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Resolve
                  </button>
                ) : (
                  <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-semibold">
                    Resolved
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Zones Geofencing */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#111317] dark:text-white inline-flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-500" />
            Geofence zones ({zones.length})
          </h3>

          <div className="space-y-2">
            {zones.map((z) => (
              <div
                key={z.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#111317] dark:text-white truncate">
                    {z.name}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {FLEET_ZONE_CATEGORY_LABELS[z.category]} · {z.kind} · Limit {z.speedLimitKmh} km/h · Radius {z.radiusKm} km
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={buildGoogleMapsPlaceUrl(z.centerLat, z.centerLng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open ${z.name} in Google Maps`}
                    aria-label={`Open ${z.name} in Google Maps`}
                    className="p-1.5 rounded-lg hover:bg-[#1a73e8]/15 text-[#1a73e8] dark:text-sky-300"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onDeleteZone(z.id)}
                      aria-label={`Delete ${z.name}`}
                      className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {isAdmin && (
            <form onSubmit={handleAddZone} className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5 text-xs">
              <div className="font-semibold text-slate-700 dark:text-slate-200">New zone</div>
              <input
                type="text"
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="Zone name (e.g. Brussels North Depot)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <select
                  value={zoneKind}
                  onChange={(e) => setZoneKind(e.target.value as FleetZoneKind)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="circle">Circle</option>
                  <option value="polygon">Polygon</option>
                </select>
                <select
                  value={zoneCategory}
                  onChange={(e) => setZoneCategory(e.target.value as FleetZoneCategory)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="city">Urban zone</option>
                  <option value="worksite">Worksite</option>
                  <option value="industrial">Industrial site</option>
                  <option value="depot">Depot / Port</option>
                </select>
                <input
                  type="number"
                  min={10}
                  max={140}
                  value={zoneSpeed}
                  onChange={(e) => setZoneSpeed(Number(e.target.value))}
                  aria-label="Speed limit km/h"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] font-mono"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={zoneLat}
                  onChange={(e) => setZoneLat(Number(e.target.value))}
                  aria-label="Center latitude"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  value={zoneLng}
                  onChange={(e) => setZoneLng(Number(e.target.value))}
                  aria-label="Center longitude"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] font-mono"
                />
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={zoneRadius}
                  onChange={(e) => setZoneRadius(Number(e.target.value))}
                  aria-label="Radius in km"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317] font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={!zoneName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white font-semibold hover:bg-sky-700 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add zone
              </button>
            </form>
          )}
        </div>

        {/* Alert Rules */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#161920] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#111317] dark:text-white">
            Configurable alert rules ({alertRules.length})
          </h3>

          <div className="space-y-2">
            {alertRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#111317] dark:text-white truncate">
                    {rule.name}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {rule.thresholdLabel} · {rule.channels.join(' / ')} · {rule.recipients.length} recip.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => onToggleRule(rule.id, !rule.enabled)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold disabled:opacity-50 ${
                    rule.enabled
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-500/15 text-slate-500'
                  }`}
                >
                  {rule.enabled ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>

          {isAdmin && (
            <form onSubmit={handleAddRule} className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5 text-xs">
              <div className="font-semibold text-slate-700 dark:text-slate-200">New rule</div>
              <input
                type="text"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="e.g. Worksite speed > 40 km/h"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as FleetAlertType)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
                >
                  {(Object.keys(FLEET_ALERT_TYPE_LABELS) as FleetAlertType[]).map((t) => (
                    <option key={t} value={t}>
                      {FLEET_ALERT_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                <select
                  value={ruleSeverity}
                  onChange={(e) => setRuleSeverity(e.target.value as FleetAlertSeverity)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
                <input
                  type="text"
                  value={ruleThreshold}
                  onChange={(e) => setRuleThreshold(e.target.value)}
                  placeholder="Threshold"
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['email', 'sms', 'whatsapp'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => toggleChannel(ch)}
                    className={`px-2.5 py-1 rounded-md border text-[10px] font-semibold uppercase ${
                      ruleChannels.includes(ch)
                        ? 'border-[#EA580C] bg-[#EA580C]/15 text-[#EA580C]'
                        : 'border-slate-200 dark:border-white/10 text-slate-500'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
                <input
                  type="text"
                  value={ruleRecipients}
                  onChange={(e) => setRuleRecipients(e.target.value)}
                  placeholder="comma-separated recipients"
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111317]"
                />
              </div>
              <button
                type="submit"
                disabled={!ruleName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#C2410C] disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Create rule
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
