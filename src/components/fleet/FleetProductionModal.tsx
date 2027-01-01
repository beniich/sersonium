import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Cpu,
  ExternalLink,
  FileUp,
  KeyRound,
  MessageSquare,
  Plus,
  QrCode,
  Radio,
  SatelliteDish,
  Send,
  ShieldCheck,
  Signal,
  Smartphone,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  FLEET_VEHICLE_TYPE_LABELS,
  type FleetDeviceApiKeySummary,
  type FleetDeviceProtocol,
  type FleetEntity,
  type FleetImportFormat,
  type FleetSimStatus,
  type FleetTenantState,
  type FleetVehicle,
  type FleetVehicleType,
  parseImportedTelemetryPayload,
} from '../../data/geoFlotte';
import { fleetApi } from '../../services/apiClient';

export type FleetProductionSection = 'connectors' | 'hardware' | 'import' | 'keys' | 'vehicles';

interface FleetProductionModalProps {
  fleet: FleetTenantState;
  isAdmin: boolean;
  initialSection?: FleetProductionSection;
  initialVehicleId?: string;
  initialVehicleType?: FleetVehicleType;
  onClose: () => void;
  onFleetUpdate: (next: FleetTenantState) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

const PROTOCOL_OPTIONS: Array<{ value: FleetDeviceProtocol; label: string }> = [
  { value: 'teltonika', label: 'Teltonika FMB/FMC (TCP/Webhook)' },
  { value: 'osmand', label: 'OsmAnd / Traccar Mobile HTTP' },
  { value: 'queclink', label: 'Queclink GL/GV GNSS' },
  { value: 'concox', label: 'Concox / Jimi IoT 4G' },
  { value: 'mobile_app', label: 'Phone Beacon 3G/4G/5G' },
  { value: 'nmea_import', label: 'NMEA / GPX Logger' },
];

const SIM_STATUS_LABELS: Record<FleetSimStatus, string> = {
  active: 'Active 4G/5G',
  roaming: 'International Roaming',
  suspended: 'Suspended',
  offline: 'No Signal',
};

const SAMPLE_SMS =
  'Mobile SMS location: https://maps.google.com/?q=48.8566,2.3522 spd=64 bat=92 gsm=89';
const SAMPLE_NMEA = [
  '$GPGGA,091500,4851.396,N,00221.132,E,1,10,0.9,52.0,M,46.9,M,,*44',
  '$GPRMC,091500,A,4851.396,N,00221.132,E,034.5,084.4,261226,003.1,W*6C',
  '$GPGGA,092000,4852.110,N,00223.400,E,1,11,0.8,54.0,M,46.9,M,,*41',
  '$GPRMC,092000,A,4852.110,N,00223.400,E,038.0,078.0,261226,003.1,W*63',
].join('\n');
const SAMPLE_CSV = [
  'timestamp;lat;lng;vitesse;gsm;battery',
  '2026-12-26T08:30:00Z;45.7640;4.8357;58;86;95',
  '2026-12-26T08:40:00Z;45.7812;4.8641;72;90;94',
  '2026-12-26T08:50:00Z;45.7924;4.8895;0;91;94',
].join('\n');

export function FleetProductionModal({
  fleet,
  isAdmin,
  initialSection = 'connectors',
  initialVehicleId,
  initialVehicleType,
  onClose,
  onFleetUpdate,
  onNotify,
}: FleetProductionModalProps) {
  const defaultVehicleId =
    (initialVehicleId && fleet.vehicles.some((v) => v.id === initialVehicleId)
      ? initialVehicleId
      : fleet.vehicles[0]?.id) ?? '';

  const [activeSection, setActiveSection] = useState<FleetProductionSection>(initialSection);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Device key & QR pairing state
  const [keyLabel, setKeyLabel] = useState('');
  const [keyScopeVehicleId, setKeyScopeVehicleId] = useState<string>('*');
  const [revealedPlainKey, setRevealedPlainKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrVehicleId, setQrVehicleId] = useState<string>(defaultVehicleId);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Hardware & SIM registry state
  const [hwVehicleId, setHwVehicleId] = useState<string>(defaultVehicleId);
  const [hwTrackerSerial, setHwTrackerSerial] = useState('');
  const [hwImei, setHwImei] = useState('');
  const [hwProtocol, setHwProtocol] = useState<FleetDeviceProtocol>('teltonika');
  const [hwSimIccid, setHwSimIccid] = useState('');
  const [hwSimPhone, setHwSimPhone] = useState('');
  const [hwSimCarrier, setHwSimCarrier] = useState('');
  const [hwSimApn, setHwSimApn] = useState('');
  const [hwSimStatus, setHwSimStatus] = useState<FleetSimStatus>('active');
  const [hwCanbus, setHwCanbus] = useState(true);

  // Import & Manual Phone Entry state
  const [importVehicleId, setImportVehicleId] = useState<string>(defaultVehicleId);
  const [importFormat, setImportFormat] = useState<FleetImportFormat | 'auto'>('auto');
  const [importSource, setImportSource] = useState<'gps_import' | 'gps_hardware' | 'mobile_gps'>(
    'gps_import'
  );
  const [importRawText, setImportRawText] = useState('');
  const [importNote, setImportNote] = useState('');
  const [manualVehicleId, setManualVehicleId] = useState<string>(defaultVehicleId);
  const [manualLat, setManualLat] = useState('48.8566');
  const [manualLng, setManualLng] = useState('2.3522');
  const [manualSpeed, setManualSpeed] = useState('64');
  const [manualGsm, setManualGsm] = useState('88');
  const [manualNote, setManualNote] = useState('');

  // Real vehicle registration state
  const [plate, setPlate] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [type, setType] = useState<FleetVehicleType>(initialVehicleType ?? 'fourgon');
  const [entityId, setEntityId] = useState<string>(fleet.entities[0]?.id ?? '');
  const [trackerSerial, setTrackerSerial] = useState('');
  const [newImei, setNewImei] = useState('');
  const [newProtocol, setNewProtocol] = useState<FleetDeviceProtocol>('teltonika');
  const [newSimPhone, setNewSimPhone] = useState('');
  const [newSimIccid, setNewSimIccid] = useState('');
  const [newSimCarrier, setNewSimCarrier] = useState('');
  const [newSimApn, setNewSimApn] = useState('');
  const [hasCanbus, setHasCanbus] = useState(
    initialVehicleType
      ? initialVehicleType === 'camion' || initialVehicleType === 'fourgon'
      : true
  );

  // Diagnostic GPS frame test state
  const [testVehicleId, setTestVehicleId] = useState<string>(defaultVehicleId);
  const [testLat, setTestLat] = useState<string>('48.8566');
  const [testLng, setTestLng] = useState<string>('2.3522');
  const [testSpeed, setTestSpeed] = useState<string>('78');

  const deviceKeys: FleetDeviceApiKeySummary[] = fleet.deviceApiKeys ?? [];
  const simulationEnabled = fleet.simulationEnabled !== false;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain';

  const qrVehicle = useMemo(
    () => fleet.vehicles.find((v) => v.id === qrVehicleId) ?? fleet.vehicles[0],
    [fleet.vehicles, qrVehicleId]
  );
  const hwVehicle = useMemo(
    () => fleet.vehicles.find((v) => v.id === hwVehicleId) ?? fleet.vehicles[0],
    [fleet.vehicles, hwVehicleId]
  );

  // Sync hardware form inputs when selected vehicle changes
  useEffect(() => {
    if (!hwVehicle) return;
    setHwTrackerSerial(hwVehicle.trackerSerial || '');
    setHwImei(hwVehicle.deviceImei || '');
    setHwProtocol(hwVehicle.deviceProtocol || 'teltonika');
    setHwSimIccid(hwVehicle.simIccid || '');
    setHwSimPhone(hwVehicle.simPhoneNumber || '');
    setHwSimCarrier(hwVehicle.simCarrier || '');
    setHwSimApn(hwVehicle.simApn || '');
    setHwSimStatus(hwVehicle.simStatus || 'active');
    setHwCanbus(Boolean(hwVehicle.hasCanbus));
  }, [hwVehicle?.id]);

  const sampleTracker =
    fleet.vehicles.find((v) => v.id === testVehicleId)?.trackerSerial ||
    fleet.vehicles[0]?.trackerSerial ||
    'GT4G-880100';
  const sampleSimPhone =
    fleet.vehicles.find((v) => v.id === testVehicleId)?.simPhoneNumber || '+33740101520';

  const mobileBeaconUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (revealedPlainKey) params.set('key', revealedPlainKey);
    if (qrVehicle) {
      params.set('vehicleId', qrVehicle.id);
      params.set('plate', qrVehicle.plate);
      params.set('tracker', qrVehicle.trackerSerial);
    }
    return `${origin}/?fleetBeacon=1#${params.toString()}`;
  }, [origin, revealedPlainKey, qrVehicle]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(mobileBeaconUrl, { width: 176, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [mobileBeaconUrl]);

  const osmandUrl = useMemo(() => {
    const tokenPlaceholder = revealedPlainKey ?? '<YOUR_GF_LIVE_KEY>';
    return `${origin}/api/orbit-v1/fleet/ingest/osmand?token=${tokenPlaceholder}&id={deviceId}&lat={lat}&lon={lon}&speed={speed}&bearing={heading}&batt={battery}`;
  }, [origin, revealedPlainKey]);

  const webhookCurl = useMemo(() => {
    const tokenPlaceholder = revealedPlainKey ?? '<YOUR_GF_LIVE_KEY>';
    return `curl -X POST "${origin}/api/orbit-v1/fleet/ingest" \\
  -H "Authorization: Bearer ${tokenPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"trackerSerial":"${sampleTracker}","lat":48.8566,"lng":2.3522,"speedKmh":78,"gsmSignalPct":92,"ignitionOn":true}'`;
  }, [origin, revealedPlainKey, sampleTracker]);

  const smsWebhookCurl = useMemo(() => {
    const tokenPlaceholder = revealedPlainKey ?? '<YOUR_GF_LIVE_KEY>';
    return `curl -X POST "${origin}/api/orbit-v1/fleet/ingest/sms" \\
  -H "Authorization: Bearer ${tokenPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"from":"${sampleSimPhone}","text":"GPS Position: https://maps.google.com/?q=48.8566,2.3522 spd=64 bat=91 gsm=88"}'`;
  }, [origin, revealedPlainKey, sampleSimPhone]);

  const importPreview = useMemo(() => {
    if (!importRawText.trim()) return null;
    const targetVeh = importVehicleId
      ? fleet.vehicles.find((v) => v.id === importVehicleId)
      : undefined;
    return parseImportedTelemetryPayload(importRawText, importFormat, {
      vehicleId: targetVeh?.id,
      plate: targetVeh?.plate,
      source: importSource,
    });
  }, [importRawText, importFormat, importVehicleId, importSource, fleet.vehicles]);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onNotify('error', 'Unable to copy to clipboard.');
    }
  };

  const handleToggleMode = async () => {
    setBusy(true);
    try {
      const res = await fleetApi.updateSettings({ simulationEnabled: !simulationEnabled });
      onFleetUpdate(res.fleet);
      onNotify(
        'success',
        !simulationEnabled
          ? 'Demo simulator re-enabled.'
          : 'Live Production mode enabled: only real GPS frames update.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateQrKey = async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const targetLabel = qrVehicle ? `Mobile · ${qrVehicle.plate}` : 'Phone Beacon 4G/5G';
      const res = await fleetApi.createDeviceKey({
        label: targetLabel,
        allowedVehicleIds: qrVehicle ? [qrVehicle.id] : ['*'],
      });
      setRevealedPlainKey(res.plainKey);
      onFleetUpdate(res.fleet);
      onNotify(
        'success',
        `QR code and pairing key generated${qrVehicle ? ` for ${qrVehicle.plate}` : ''}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error generating QR key.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (keyLabel.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await fleetApi.createDeviceKey({
        label: keyLabel.trim(),
        allowedVehicleIds: keyScopeVehicleId === '*' ? ['*'] : [keyScopeVehicleId],
      });
      setRevealedPlainKey(res.plainKey);
      setKeyLabel('');
      onFleetUpdate(res.fleet);
      onNotify('success', 'GPS tracker key generated. Copy it now.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error creating key.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    setBusy(true);
    try {
      const res = await fleetApi.revokeDeviceKey(keyId);
      onFleetUpdate(res.fleet);
      onNotify('success', 'Tracker key revoked.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to revoke key.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHardware = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwVehicle) return;
    setBusy(true);
    try {
      const res = await fleetApi.updateVehicleHardware(hwVehicle.id, {
        trackerSerial: hwTrackerSerial.trim(),
        deviceImei: hwImei.trim() || null,
        deviceProtocol: hwProtocol,
        simIccid: hwSimIccid.trim() || null,
        simPhoneNumber: hwSimPhone.trim() || null,
        simCarrier: hwSimCarrier.trim() || null,
        simApn: hwSimApn.trim() || null,
        simStatus: hwSimStatus,
        hasCanbus: hwCanbus,
      });
      onFleetUpdate(res.fleet);
      onNotify(
        'success',
        `Tracker & SIM card updated on ${res.vehicle.plate}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update hardware.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFileRead = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      setImportRawText(content);
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.gpx')) setImportFormat('gpx');
      else if (lower.endsWith('.kml')) setImportFormat('kml');
      else if (lower.endsWith('.nmea')) setImportFormat('nmea');
      else if (lower.endsWith('.csv')) setImportFormat('csv');
      else if (lower.endsWith('.json') || lower.endsWith('.geojson')) setImportFormat('json');
      else setImportFormat('auto');
      onNotify('success', `File "${file.name}" loaded for preview.`);
    } catch {
      onNotify('error', 'Unable to read this file.');
    }
  };

  const handleSubmitImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importRawText.trim()) return;
    setBusy(true);
    try {
      const res = await fleetApi.importTelemetry({
        vehicleId: importVehicleId || undefined,
        format: importFormat,
        rawText: importRawText,
        source: importSource,
        note: importNote.trim() || undefined,
      });
      onFleetUpdate(res.fleet);
      setImportRawText('');
      setImportNote('');
      onNotify(
        'success',
        `${res.importedCount} ${res.detectedFormat.toUpperCase()} point(s) imported to ${res.vehicle.plate}${
          res.generatedAlerts.length > 0 ? ` (${res.generatedAlerts.length} alert(s))` : ''
        }.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Import rejected.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualPhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    const speedKmh = Number(manualSpeed);
    const gsmSignalPct = Number(manualGsm);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      onNotify('error', 'Invalid GPS coordinates.');
      return;
    }
    setBusy(true);
    try {
      const res = await fleetApi.importTelemetry({
        vehicleId: manualVehicleId,
        lat,
        lng,
        speedKmh: Number.isFinite(speedKmh) ? speedKmh : 0,
        gsmSignalPct: Number.isFinite(gsmSignalPct) ? gsmSignalPct : undefined,
        networkType: 'Phone / SIM entry',
        note: manualNote.trim() || undefined,
        source: 'mobile_gps',
      });
      onFleetUpdate(res.fleet);
      setManualNote('');
      onNotify(
        'success',
        `Position entered and applied to ${res.vehicle.plate} (${lat.toFixed(4)}, ${lng.toFixed(4)}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plate.trim() || !brand.trim() || !model.trim() || !trackerSerial.trim()) return;
    setBusy(true);
    try {
      const res = await fleetApi.createVehicle({
        plate: plate.trim(),
        brand: brand.trim(),
        model: model.trim(),
        type,
        entityId,
        trackerSerial: trackerSerial.trim(),
        deviceImei: newImei.trim() || undefined,
        deviceProtocol: newProtocol,
        simPhoneNumber: newSimPhone.trim() || undefined,
        simIccid: newSimIccid.trim() || undefined,
        simCarrier: newSimCarrier.trim() || undefined,
        simApn: newSimApn.trim() || undefined,
        hasCanbus,
      });
      onFleetUpdate(res.fleet);
      setTestVehicleId(res.vehicle.id);
      setHwVehicleId(res.vehicle.id);
      setImportVehicleId(res.vehicle.id);
      setPlate('');
      setBrand('');
      setModel('');
      setTrackerSerial('');
      setNewImei('');
      setNewSimPhone('');
      setNewSimIccid('');
      setNewSimCarrier('');
      setNewSimApn('');
      onNotify('success', `Vehicle ${res.vehicle.plate} registered with tracker ${res.vehicle.trackerSerial}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Vehicle registration rejected.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendDiagnosticFrame = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(testLat);
    const lng = Number(testLng);
    const speedKmh = Number(testSpeed);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(speedKmh)) {
      onNotify('error', 'Invalid coordinates or speed.');
      return;
    }
    setBusy(true);
    try {
      const res = await fleetApi.checkinTelemetry({
        vehicleId: testVehicleId,
        lat,
        lng,
        speedKmh,
        accuracyM: 6,
        gsmSignalPct: 92,
        satellites: 11,
        ignitionOn: speedKmh > 0,
        source: 'gps_hardware',
      });
      onFleetUpdate(res.fleet);
      const alertInfo =
        res.generatedAlerts.length > 0
          ? ` (${res.generatedAlerts.length} alert(s) triggered)`
          : '';
      onNotify('success', `GPS frame received on ${res.vehicle.plate}${alertInfo}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to send GPS frame.');
    } finally {
      setBusy(false);
    }
  };

  const modalContent = (
    <div
      data-testid="geoflotte-production-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#16181d] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#EA580C] to-amber-500 text-white flex items-center justify-center shrink-0">
              <SatelliteDish className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                GPS Connectors, SIM Cards &amp; Phone Import
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                4G/5G smartphone beacon, GNSS + SIM trackers, SMS gateway, and GPX/NMEA/CSV import.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GPS connectors"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Banner */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <Radio
              className={`w-4 h-4 ${
                simulationEnabled ? 'text-amber-500' : 'text-emerald-500'
              }`}
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {simulationEnabled
                  ? 'Hybrid Mode (Demo Simulator + Real Sources)'
                  : 'Strict Live Production Mode (SIM Trackers, Phones & Imports only)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                Units receiving real GPS frames, SMS, or imports are never overwritten by the simulator.
              </div>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              data-testid="geoflotte-toggle-production-mode"
              disabled={busy}
              onClick={handleToggleMode}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
                simulationEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              {simulationEnabled ? 'Switch to Live Production' : 'Re-enable Demo Simulator'}
            </button>
          )}
        </div>

        {/* Sub-navigation */}
        <div className="px-5 pt-2.5 flex items-center gap-1 overflow-x-auto border-b border-slate-100 dark:border-white/[0.06]">
          {(
            [
              { id: 'connectors', label: 'Phone QR & Streams', icon: Smartphone },
              { id: 'hardware', label: 'Trackers & SIM Cards', icon: Cpu },
              { id: 'import', label: 'Import & Entry', icon: FileUp },
              {
                id: 'keys',
                label: `API Keys (${deviceKeys.filter((k) => k.status === 'active').length})`,
                icon: KeyRound,
              },
              { id: 'vehicles', label: 'New vehicle', icon: Truck },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`geoflotte-prod-tab-${tab.id}`}
                onClick={() => setActiveSection(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
                  active
                    ? 'border-[#EA580C] text-[#EA580C]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {activeSection === 'connectors' && (
            <>
              {/* Direct Phone Connection QR Card */}
              <div className="rounded-xl border border-[#EA580C]/30 bg-[#EA580C]/[0.04] p-4 grid grid-cols-1 md:grid-cols-[1fr_184px] gap-4 items-center">
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <span className="font-bold text-slate-900 dark:text-white">
                      1. Direct Phone Connection (Passwordless 3G/4G/5G GPS Beacon)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Scan this QR code from a driver smartphone to open the standalone mobile beacon and stream live GPS positions, send field notes, or import a GPX/CSV log.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={qrVehicleId}
                      onChange={(e) => setQrVehicleId(e.target.value)}
                      aria-label="Vehicle to pair with phone"
                      className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs"
                    >
                      {fleet.vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plate} — {v.simPhoneNumber || v.trackerSerial}
                        </option>
                      ))}
                    </select>
                    {isAdmin && (
                      <button
                        type="button"
                        data-testid="geoflotte-generate-qr-key"
                        disabled={busy}
                        onClick={handleGenerateQrKey}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EA580C] text-white font-semibold hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {revealedPlainKey ? 'Regenerate QR key' : 'Generate key + QR Code'}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText('beaconUrl', mobileBeaconUrl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] text-[11px] font-medium hover:border-[#EA580C] cursor-pointer"
                    >
                      {copiedId === 'beaconUrl' ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy phone link
                    </button>
                    <a
                      href={mobileBeaconUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] text-[11px] font-medium hover:border-[#EA580C]"
                    >
                      <ExternalLink className="w-3 h-3" /> Open mobile beacon
                    </a>
                    {!revealedPlainKey && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-300">
                        Generate a key to embed the token in the QR code.
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center rounded-xl bg-white p-2.5 border border-slate-200 shadow-xs mx-auto">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="GeoFleet mobile beacon pairing QR code"
                      data-testid="geoflotte-pairing-qr"
                      className="w-40 h-40 object-contain"
                    />
                  ) : (
                    <div className="w-40 h-40 flex items-center justify-center text-[11px] text-slate-400">
                      Generating QR…
                    </div>
                  )}
                  <span className="mt-1 text-[10px] font-mono text-slate-600">
                    {qrVehicle?.plate ?? 'Fleet'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    2. Traccar / OsmAnd Client Endpoint (Android, iOS &amp; compatible trackers)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('osmand', osmandUrl)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] hover:border-[#EA580C] cursor-pointer"
                  >
                    {copiedId === 'osmand' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Copy URL
                  </button>
                </div>
                <pre className="rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[11px] font-mono overflow-x-auto">
                  {osmandUrl}
                </pre>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    3. 4G Tracker JSON Webhook &amp; SMS / SIM Card Gateway
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyText('curl', webhookCurl)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] hover:border-[#EA580C] cursor-pointer"
                    >
                      {copiedId === 'curl' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      cURL JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText('smsCurl', smsWebhookCurl)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] hover:border-[#EA580C] cursor-pointer"
                    >
                      {copiedId === 'smsCurl' ? <Check className="w-3 h-3 text-emerald-500" /> : <MessageSquare className="w-3 h-3" />}
                      cURL SMS SIM
                    </button>
                  </div>
                </div>
                <pre className="rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[11px] font-mono overflow-x-auto">
                  {webhookCurl}
                </pre>
                <pre className="rounded-lg bg-slate-900 text-sky-200 p-2.5 text-[11px] font-mono overflow-x-auto">
                  {smsWebhookCurl}
                </pre>
              </div>

              {/* Live telemetry injection test */}
              <form
                onSubmit={handleSendDiagnosticFrame}
                className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5 space-y-2.5"
              >
                <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
                  Diagnostic &amp; Tracker Frame Test (WebSocket + Geofencing)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={testVehicleId}
                    onChange={(e) => setTestVehicleId(e.target.value)}
                    aria-label="Target vehicle"
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs"
                  >
                    {fleet.vehicles.map((v: FleetVehicle) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} ({v.trackerSerial})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.0001"
                    value={testLat}
                    onChange={(e) => setTestLat(e.target.value)}
                    aria-label="GPS latitude"
                    placeholder="Latitude"
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 font-mono"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    value={testLng}
                    onChange={(e) => setTestLng(e.target.value)}
                    aria-label="GPS longitude"
                    placeholder="Longitude"
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={testSpeed}
                    onChange={(e) => setTestSpeed(e.target.value)}
                    aria-label="Speed km/h"
                    placeholder="Speed km/h"
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="geoflotte-send-test-frame"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send GPS frame to server
                </button>
              </form>
            </>
          )}

          {activeSection === 'hardware' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-3.5">
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Vehicle to configure:
                  </label>
                  <select
                    data-testid="geoflotte-hw-vehicle-select"
                    value={hwVehicleId}
                    onChange={(e) => setHwVehicleId(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 font-mono text-xs"
                  >
                    {fleet.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} — {v.brand} {v.model}
                      </option>
                    ))}
                  </select>
                </div>

                {hwVehicle && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                      <Signal className="w-3.5 h-3.5" />
                      {hwVehicle.networkType || '4G LTE'}
                      {typeof hwVehicle.gsmSignalPct === 'number' ? ` · GSM ${hwVehicle.gsmSignalPct}%` : ''}
                    </span>
                    {typeof hwVehicle.satellites === 'number' && (
                      <span>{hwVehicle.satellites} GNSS sat.</span>
                    )}
                    {hwVehicle.constellationMode && (
                      <span className="font-mono text-sky-600 dark:text-sky-400">
                        {hwVehicle.constellationMode} (GPS:{hwVehicle.gpsSats ?? 0} · GLO:{hwVehicle.glonassSats ?? 0} · GAL:{hwVehicle.galileoSats ?? 0} · BDS:{hwVehicle.beidouSats ?? 0})
                      </span>
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveHardware} className="space-y-3 rounded-xl border border-slate-200 dark:border-white/10 p-4">
                {!isAdmin && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-300">
                    Only an administrator can modify tracker/SIM assignment.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">GPS Tracker Serial No.</span>
                    <input
                      type="text"
                      value={hwTrackerSerial}
                      onChange={(e) => setHwTrackerSerial(e.target.value)}
                      disabled={!isAdmin}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">Tracker IMEI (15 digits)</span>
                    <input
                      type="text"
                      data-testid="geoflotte-hw-imei-input"
                      value={hwImei}
                      onChange={(e) => setHwImei(e.target.value)}
                      disabled={!isAdmin}
                      placeholder="359200100450123"
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">Hardware protocol</span>
                    <select
                      value={hwProtocol}
                      onChange={(e) => setHwProtocol(e.target.value as FleetDeviceProtocol)}
                      disabled={!isAdmin}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                    >
                      {PROTOCOL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">SIM Card Phone No. (MSISDN)</span>
                    <input
                      type="text"
                      data-testid="geoflotte-hw-sim-phone-input"
                      value={hwSimPhone}
                      onChange={(e) => setHwSimPhone(e.target.value)}
                      disabled={!isAdmin}
                      placeholder="+33740101520"
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">SIM Card ICCID</span>
                    <input
                      type="text"
                      value={hwSimIccid}
                      onChange={(e) => setHwSimIccid(e.target.value)}
                      disabled={!isAdmin}
                      placeholder="89014103211118510001"
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">SIM Status</span>
                    <select
                      value={hwSimStatus}
                      onChange={(e) => setHwSimStatus(e.target.value as FleetSimStatus)}
                      disabled={!isAdmin}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                    >
                      {Object.entries(SIM_STATUS_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">SIM Mobile Carrier</span>
                    <input
                      type="text"
                      value={hwSimCarrier}
                      onChange={(e) => setHwSimCarrier(e.target.value)}
                      disabled={!isAdmin}
                      placeholder="Transatel M2M / Orange Business"
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">GPRS/4G Data APN</span>
                    <input
                      type="text"
                      value={hwSimApn}
                      onChange={(e) => setHwSimApn(e.target.value)}
                      disabled={!isAdmin}
                      placeholder="m2m.global.apn"
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>

                  <label className="flex items-center gap-2 pt-5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hwCanbus}
                      onChange={(e) => setHwCanbus(e.target.checked)}
                      disabled={!isAdmin}
                    />
                    CANBUS active
                  </label>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    data-testid="geoflotte-save-hardware"
                    disabled={!isAdmin || busy || !hwTrackerSerial.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#c2410c] disabled:opacity-45 cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5" /> Save tracker &amp; SIM card
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeSection === 'import' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Bulk file / SMS / NMEA / GPX / CSV Import */}
              <form
                onSubmit={handleSubmitImport}
                className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileUp className="w-4 h-4 text-[#EA580C]" />
                    Import GPS file or SMS/SIM message
                  </span>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 hover:border-[#EA580C] text-[11px] font-medium cursor-pointer">
                    Load file
                    <input
                      type="file"
                      accept=".gpx,.kml,.nmea,.txt,.csv,.json,.geojson"
                      onChange={handleImportFileRead}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    data-testid="geoflotte-import-vehicle-select"
                    value={importVehicleId}
                    onChange={(e) => setImportVehicleId(e.target.value)}
                    aria-label="Target vehicle for import"
                    className="min-w-0 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Auto (IMEI / SIM)</option>
                    {fleet.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} ({v.simPhoneNumber || v.trackerSerial})
                      </option>
                    ))}
                  </select>

                  <select
                    value={importFormat}
                    onChange={(e) => setImportFormat(e.target.value as FleetImportFormat | 'auto')}
                    aria-label="Data format"
                    className="min-w-0 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs"
                  >
                    <option value="auto">Auto-detect</option>
                    <option value="gpx">GPX (XML)</option>
                    <option value="kml">KML (Earth)</option>
                    <option value="nmea">NMEA-0183</option>
                    <option value="csv">CSV / Excel</option>
                    <option value="json">JSON / GeoJSON</option>
                    <option value="sms">SMS / Maps Link</option>
                  </select>

                  <select
                    value={importSource}
                    onChange={(e) =>
                      setImportSource(e.target.value as 'gps_import' | 'gps_hardware' | 'mobile_gps')
                    }
                    aria-label="Data source"
                    className="min-w-0 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-2.5 py-1.5 text-xs"
                  >
                    <option value="gps_import">GPS Import</option>
                    <option value="gps_hardware">Tracker / SIM</option>
                    <option value="mobile_gps">Phone</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">Samples:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setImportFormat('auto');
                      setImportRawText(SAMPLE_SMS);
                    }}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/10 hover:border-[#EA580C] cursor-pointer"
                  >
                    Phone SMS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportFormat('auto');
                      setImportRawText(SAMPLE_NMEA);
                    }}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/10 hover:border-[#EA580C] cursor-pointer"
                  >
                    NMEA frames
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportFormat('auto');
                      setImportRawText(SAMPLE_CSV);
                    }}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/10 hover:border-[#EA580C] cursor-pointer"
                  >
                    CSV log
                  </button>
                </div>

                <textarea
                  rows={5}
                  data-testid="geoflotte-import-textarea"
                  value={importRawText}
                  onChange={(e) => setImportRawText(e.target.value)}
                  placeholder="Paste a CSV, GPX, KML export, $GPRMC NMEA sentences, JSON, or a location SMS…"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] p-2.5 font-mono text-[11px]"
                />

                <input
                  type="text"
                  value={importNote}
                  onChange={(e) => setImportNote(e.target.value)}
                  placeholder="Import note / field observation (optional)"
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-1.5 text-xs"
                />

                {importPreview && (
                  <div
                    data-testid="geoflotte-import-preview"
                    className={`rounded-lg border px-3 py-2 text-[11px] tabular-nums ${
                      importPreview.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {importPreview.ok ? (
                      <>
                        Detected format: <strong>{importPreview.detectedFormat.toUpperCase()}</strong> ·{' '}
                        <strong>{importPreview.frames.length}</strong> point(s) ready (latest:{' '}
                        {importPreview.frames[importPreview.frames.length - 1].lat.toFixed(4)},{' '}
                        {importPreview.frames[importPreview.frames.length - 1].lng.toFixed(4)})
                      </>
                    ) : (
                      'error' in importPreview ? importPreview.error : 'Invalid telemetry payload.'
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="geoflotte-submit-import"
                  disabled={busy || !importPreview || !importPreview.ok}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#c2410c] disabled:opacity-45 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" /> Import and update map + history
                </button>
              </form>

              {/* Manual Phone / Operator Entry */}
              <form
                onSubmit={handleManualPhoneSubmit}
                className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-3"
              >
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-sky-500" />
                  Manual entry from phone call / link
                </span>
                <p className="text-[11px] text-slate-500 dark:text-[#9ca3af]">
                  Immediately record a position reported by phone or backup SIM card and add it to the real trip history.
                </p>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-500">Vehicle / SIM Card</span>
                  {fleet.vehicles.length === 0 ? (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
                      <span>No vehicles yet. Create or import a vehicle first.</span>
                      <button
                        type="button"
                        onClick={() => setActiveSection('vehicles')}
                        className="underline font-semibold cursor-pointer"
                      >
                        New vehicle
                      </button>
                    </div>
                  ) : (
                    <select
                      value={manualVehicleId}
                      onChange={(e) => setManualVehicleId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 text-xs"
                    >
                      {fleet.vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plate} — {v.simPhoneNumber || v.trackerSerial}
                        </option>
                      ))}
                    </select>
                  )}
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">Latitude</span>
                    <input
                      type="number"
                      step="0.0001"
                      value={manualLat}
                      onChange={(e) => setManualLat(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">Longitude</span>
                    <input
                      type="number"
                      step="0.0001"
                      value={manualLng}
                      onChange={(e) => setManualLng(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">Speed (km/h)</span>
                    <input
                      type="number"
                      min={0}
                      max={240}
                      value={manualSpeed}
                      onChange={(e) => setManualSpeed(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-500">GSM Signal (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={manualGsm}
                      onChange={(e) => setManualGsm(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-slate-500">Driver / call note</span>
                  <input
                    type="text"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                    placeholder="e.g. Network intervention completed, heading to hub"
                    className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 text-xs"
                  />
                </label>

                <button
                  type="submit"
                  data-testid="geoflotte-submit-manual-entry"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white font-semibold hover:bg-sky-700 disabled:opacity-45 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Save manual position
                </button>
              </form>
            </div>
          )}

          {activeSection === 'keys' && (
            <div className="space-y-3">
              {revealedPlainKey && (
                <div
                  data-testid="geoflotte-revealed-device-key"
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1.5"
                >
                  <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                    New ingestion key (shown once only):
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-lg bg-slate-900 text-emerald-300 px-3 py-1.5 font-mono text-[11px] overflow-x-auto">
                      {revealedPlainKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText('plainKey', revealedPlainKey)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {copiedId === 'plainKey' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              {isAdmin ? (
                <form onSubmit={handleCreateKey} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={keyLabel}
                    onChange={(e) => setKeyLabel(e.target.value)}
                    placeholder="Connector name (e.g. Traccar Server / SMS Gateway)"
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 text-xs"
                  />
                  <select
                    value={keyScopeVehicleId}
                    onChange={(e) => setKeyScopeVehicleId(e.target.value)}
                    aria-label="Authorized vehicle scope"
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 text-xs"
                  >
                    <option value="*">Entire fleet (*)</option>
                    {fleet.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        Restrict to {v.plate}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    data-testid="geoflotte-create-device-key"
                    disabled={busy || keyLabel.trim().length < 2}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#c2410c] disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Generate key
                  </button>
                </form>
              ) : (
                <p className="text-[11px] text-amber-600 dark:text-amber-300">
                  Only an administrator can create or revoke tracker ingestion keys.
                </p>
              )}

              <div className="space-y-2">
                {deviceKeys.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 p-4 text-center text-slate-500">
                    No tracker keys configured. Generate a key to connect a phone, Traccar server, or 4G trackers.
                  </div>
                ) : (
                  deviceKeys.map((k) => (
                    <div
                      key={k.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">{k.label}</span>
                          <span
                            className={`text-[11px] font-medium ${
                              k.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            · {k.status === 'active' ? 'Active' : 'Revoked'}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          {k.keyPrefix} · {k.requestCount} frame(s) ·{' '}
                          {k.allowedVehicleIds.includes('*')
                            ? 'Full fleet'
                            : `${k.allowedVehicleIds.length} vehicle(s)`}{' '}
                          ·{' '}
                          {k.lastUsedAt
                            ? `Last ping ${new Date(k.lastUsedAt).toLocaleString('en-US')}`
                            : 'Never used'}
                        </div>
                      </div>
                      {isAdmin && k.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleRevokeKey(k.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Revoke
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeSection === 'vehicles' && (
            <form onSubmit={handleCreateVehicle} className="space-y-3">
              {!isAdmin && (
                <p className="text-[11px] text-amber-600 dark:text-amber-300">
                  Restricted to Administrator role.
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="License plate (e.g. EV-904-FR)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={trackerSerial}
                  onChange={(e) => setTrackerSerial(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="Tracker serial no. (e.g. TELT-359001)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={newImei}
                  onChange={(e) => setNewImei(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="15-digit IMEI (optional)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="Brand (e.g. Mercedes)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                />
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="Model (e.g. eSprinter)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                />
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as FleetVehicleType)}
                  disabled={!isAdmin}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                >
                  {Object.entries(FLEET_VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <select
                  value={entityId}
                  onChange={(e) => setEntityId(e.target.value)}
                  disabled={!isAdmin}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                >
                  {fleet.entities.map((en: FleetEntity) => (
                    <option key={en.id} value={en.id}>
                      {en.code} — {en.hubCity}
                    </option>
                  ))}
                </select>
                <select
                  value={newProtocol}
                  onChange={(e) => setNewProtocol(e.target.value as FleetDeviceProtocol)}
                  disabled={!isAdmin}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                >
                  {PROTOCOL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newSimPhone}
                  onChange={(e) => setNewSimPhone(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="SIM phone no. (e.g. +33740101599)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={newSimIccid}
                  onChange={(e) => setNewSimIccid(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="SIM card ICCID (optional)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                />
                <input
                  type="text"
                  value={newSimCarrier}
                  onChange={(e) => setNewSimCarrier(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="SIM carrier (e.g. Transatel M2M)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2"
                />
                <input
                  type="text"
                  value={newSimApn}
                  onChange={(e) => setNewSimApn(e.target.value)}
                  disabled={!isAdmin}
                  placeholder="Data APN (e.g. m2m.global.apn)"
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e2023] px-3 py-2 font-mono"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasCanbus}
                  onChange={(e) => setHasCanbus(e.target.checked)}
                  disabled={!isAdmin}
                />
                CANBUS reading enabled (fuel &amp; engine RPM)
              </label>
              <div>
                <button
                  type="submit"
                  data-testid="geoflotte-register-vehicle"
                  disabled={!isAdmin || busy || !plate.trim() || !brand.trim() || !model.trim() || !trackerSerial.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] text-white font-semibold hover:bg-[#c2410c] disabled:opacity-45 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Register vehicle, tracker, and SIM
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
