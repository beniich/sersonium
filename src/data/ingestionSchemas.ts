import { SENSORIUM_RUBRIQUES } from './sensoriumCatalog';

export type IngestionChannel =
  | 'field_mobile'
  | 'file_import'
  | 'ai_extract'
  | 'api_webhook';

export type IngestionAdapterKind =
  | 'cafm_claim'
  | 'inventory_item'
  | 'inventory_movement'
  | 'asset_360'
  | 'telemetry_reading'
  | 'field_intervention'
  | 'generic_service';

export type DuplicatePolicy = 'skip' | 'update' | 'create';

export type IngestionFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'datetime'
  | 'select'
  | 'boolean'
  | 'email';

export interface IngestionFieldDef {
  key: string;
  label: string;
  type: IngestionFieldType;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  unit?: string;
  min?: number;
  max?: number;
  aliases?: string[];
  example?: string | number | boolean;
  helpText?: string;
}

export interface IngestionSchema {
  targetId: string;
  adapterKind: IngestionAdapterKind;
  label: string;
  shortLabel: string;
  description: string;
  categoryLabel: string;
  rubriqueId?: string;
  serviceId?: string;
  dedupKeyField?: string;
  supportsPhotos?: boolean;
  supportsGps?: boolean;
  fields: IngestionFieldDef[];
}

export interface IngestionAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  capturedAt: string;
}

export interface IngestionLocation {
  lat: number;
  lng: number;
  accuracyMeters?: number;
  capturedAt: string;
}

export interface ServiceRecord {
  id: string;
  tenantId: string;
  targetId: string;
  adapterKind: IngestionAdapterKind;
  serviceId: string | null;
  rubriqueId: string | null;
  title: string;
  siteName: string;
  building: string;
  floor: string;
  assetTag: string;
  recordedAt: string;
  recordedBy: string;
  recordedById: string;
  sourceChannel: IngestionChannel;
  batchId: string | null;
  idempotencyKey: string | null;
  severity?: 'normal' | 'warning' | 'alert';
  linkedRef?: string | null;
  payload: Record<string, string | number | boolean | null>;
  attachments: IngestionAttachment[];
  location: IngestionLocation | null;
  createdAt: string;
  updatedAt: string;
}

export interface IngestionBatchError {
  rowIndex: number;
  field?: string;
  message: string;
  raw?: Record<string, unknown>;
}

export interface IngestionBatch {
  id: string;
  tenantId: string;
  channel: IngestionChannel;
  targetId: string;
  targetLabel: string;
  actorId: string;
  actorName: string;
  fileName: string | null;
  duplicatePolicy: DuplicatePolicy;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  status: 'completed' | 'partial' | 'failed' | 'dry_run';
  errors: IngestionBatchError[];
  createdRefs: string[];
  createdAt: string;
}

export interface IngestionApiKeyRecord {
  id: string;
  tenantId: string;
  label: string;
  keyPrefix: string;
  keyHash: string;
  allowedTargets: string[]; // ['*'] or explicit targetIds / 'rubrique:<id>'
  status: 'active' | 'revoked';
  expiresAt: string | null;
  lastUsedAt: string | null;
  requestCount: number;
  createdBy: string;
  createdAt: string;
}

export type IngestionApiKeySummary = Omit<IngestionApiKeyRecord, 'keyHash'>;

export interface IngestionRowValidation {
  rowIndex: number;
  valid: boolean;
  normalized: Record<string, string | number | boolean | null>;
  errors: Array<{ field: string; message: string }>;
  warnings: string[];
}

export interface IngestionTargetOption {
  targetId: string;
  label: string;
  shortLabel: string;
  group: 'native' | 'service';
  categoryLabel: string;
  rubriqueId?: string;
  serviceId?: string;
  adapterKind: IngestionAdapterKind;
}

export const NATIVE_TARGET_IDS = {
  CAFM_CLAIMS: 'native:cafm-claims',
  INVENTORY_ITEMS: 'native:inventory-items',
  INVENTORY_MOVEMENTS: 'native:inventory-movements',
  ASSETS_360: 'native:assets-360',
  TELEMETRY_READINGS: 'native:telemetry-readings',
  FIELD_INTERVENTIONS: 'native:field-interventions',
} as const;

export const CHANNEL_LABELS: Record<IngestionChannel, string> = {
  field_mobile: 'Mobile Field',
  file_import: 'File Import',
  ai_extract: 'AI Extraction',
  api_webhook: 'API / Webhook',
};

const COMMON_LOCATION_FIELDS: IngestionFieldDef[] = [
  {
    key: 'siteName',
    label: 'Site / Campus',
    type: 'text',
    placeholder: 'Paris-La Défense Campus',
    aliases: ['site', 'campus', 'etablissement', 'location_site', 'site_name'],
    example: 'Paris-La Défense Campus',
  },
  {
    key: 'building',
    label: 'Building',
    type: 'text',
    placeholder: 'Horizon Tower A',
    aliases: ['batiment', 'immeuble', 'bldg', 'building_name'],
    example: 'Horizon Tower A',
  },
  {
    key: 'floor',
    label: 'Floor / Zone',
    type: 'text',
    placeholder: 'L+04 · AHU Room',
    aliases: ['etage', 'niveau', 'zone', 'local', 'room'],
    example: 'L+04',
  },
  {
    key: 'assetTag',
    label: 'Asset Tag',
    type: 'text',
    placeholder: 'AST-HVAC-AHU-04',
    aliases: ['asset', 'asset_tag', 'tag', 'equipement', 'code_equipement', 'ref_actif'],
    example: 'AST-HVAC-AHU-04',
  },
];

const NATIVE_SCHEMAS: Record<string, IngestionSchema> = {
  [NATIVE_TARGET_IDS.CAFM_CLAIMS]: {
    targetId: NATIVE_TARGET_IDS.CAFM_CLAIMS,
    adapterKind: 'cafm_claim',
    label: 'CAFM Claims & Incidents',
    shortLabel: 'CAFM Incident',
    description: 'Creates or updates tickets in the CAFM console with automatic SLA calculation.',
    categoryLabel: 'Native Field Modules',
    rubriqueId: 'patrimoine-cafm-gmao',
    dedupKeyField: 'reference',
    supportsPhotos: true,
    supportsGps: true,
    fields: [
      {
        key: 'reference',
        label: 'Reference (optional)',
        type: 'text',
        placeholder: 'SR-2026-0450',
        aliases: ['ref', 'ticket', 'numero', 'id_ticket', 'claim_ref'],
        example: '',
        helpText: 'Leave blank to auto-generate the ticket reference.',
      },
      {
        key: 'title',
        label: 'Incident Subject',
        type: 'text',
        required: true,
        placeholder: 'Thermal drift server room L+04',
        aliases: ['titre', 'objet', 'subject', 'summary', 'libelle', 'intitule'],
        example: 'Condensate leak AHU-04',
      },
      {
        key: 'description',
        label: 'Detailed Description',
        type: 'textarea',
        required: true,
        placeholder: 'Field observations, symptoms, measured readings...',
        aliases: ['detail', 'details', 'constat', 'notes', 'commentaire', 'body'],
        example: 'Condensate tray overflowing during morning inspection; drain trap needs clearing.',
      },
      {
        key: 'category',
        label: 'Trade Category',
        type: 'select',
        options: [
          'HVAC & Climate Control',
          'Electrical & Main Switchgear',
          'Plumbing & Piping',
          'Elevators & Access',
          'Fire Safety / FAS',
          'Building Envelope & Civil',
          'IT & BMS / IoT',
          'Cleaning & Soft Services',
        ],
        aliases: ['categorie', 'rubrique', 'lot', 'trade', 'corps_etat'],
        example: 'HVAC & Climate Control',
      },
      {
        key: 'impact',
        label: 'Impact',
        type: 'select',
        options: ['critical', 'high', 'medium', 'low'],
        aliases: ['gravite', 'severity'],
        example: 'high',
      },
      {
        key: 'urgency',
        label: 'Urgency',
        type: 'select',
        options: ['immediate', 'urgent', 'normal', 'planned'],
        aliases: ['priorite_urgence', 'delai'],
        example: 'urgent',
      },
      ...COMMON_LOCATION_FIELDS,
      {
        key: 'assetName',
        label: 'Asset Name',
        type: 'text',
        placeholder: 'Air Handling Unit AHU-04',
        aliases: ['asset_name', 'nom_equipement', 'equipment_name'],
        example: 'Air Handling Unit AHU-04',
      },
      {
        key: 'assigneeTeam',
        label: 'Assigned Team',
        type: 'text',
        placeholder: 'HVAC Team',
        aliases: ['equipe', 'team', 'assignee_team'],
        example: 'HVAC Team',
      },
      {
        key: 'estimatedCostEur',
        label: 'Estimated Cost (€)',
        type: 'number',
        min: 0,
        unit: '€',
        aliases: ['cout', 'cost', 'budget', 'estimated_cost', 'montant'],
        example: 180,
      },
    ],
  },

  [NATIVE_TARGET_IDS.INVENTORY_ITEMS]: {
    targetId: NATIVE_TARGET_IDS.INVENTORY_ITEMS,
    adapterKind: 'inventory_item',
    label: 'Inventory & Spare Parts Catalog',
    shortLabel: 'Stock Catalog',
    description: 'Imports or updates inventory items by SKU (thresholds, bins, suppliers).',
    categoryLabel: 'Native Field Modules',
    rubriqueId: 'patrimoine-cafm-gmao',
    dedupKeyField: 'sku',
    supportsPhotos: false,
    supportsGps: false,
    fields: [
      {
        key: 'sku',
        label: 'SKU Code',
        type: 'text',
        placeholder: 'HVAC-FLT-042',
        aliases: ['code', 'reference', 'ref_article', 'part_number', 'barcode'],
        example: 'HVAC-FLT-042',
        helpText: 'Used as the deduplication key; auto-generated if left blank.',
      },
      {
        key: 'name',
        label: 'Part Name',
        type: 'text',
        required: true,
        placeholder: 'F7 Bag Filter 592x592',
        aliases: ['nom', 'designation', 'article', 'libelle', 'part_name', 'title'],
        example: 'F7 Bag Filter 592x592',
      },
      {
        key: 'category',
        label: 'Category',
        type: 'select',
        options: [
          'HVAC Spare Parts',
          'Electrical',
          'Safety & PPE',
          'Plumbing',
          'Tools & Equipment',
        ],
        aliases: ['categorie', 'famille', 'group'],
        example: 'HVAC Spare Parts',
      },
      {
        key: 'quantity',
        label: 'Quantity',
        type: 'number',
        required: true,
        min: 0,
        aliases: ['qty', 'qte', 'stock', 'quantite'],
        example: 12,
      },
      {
        key: 'minThreshold',
        label: 'Alert Threshold',
        type: 'number',
        min: 0,
        aliases: ['seuil', 'min', 'min_stock', 'min_threshold', 'seuil_min'],
        example: 4,
      },
      {
        key: 'unitCostEur',
        label: 'Unit Price (€)',
        type: 'number',
        min: 0,
        unit: '€',
        aliases: ['prix', 'price', 'unit_cost', 'cout_unitaire', 'pu'],
        example: 38.5,
      },
      {
        key: 'location',
        label: 'Location / Warehouse',
        type: 'text',
        placeholder: 'Warehouse A · Bin B2',
        aliases: ['emplacement', 'magasin', 'entrepot', 'bin', 'warehouse'],
        example: 'Warehouse A · Bin B2',
      },
      {
        key: 'supplier',
        label: 'Supplier',
        type: 'text',
        placeholder: 'Camfil',
        aliases: ['vendor', 'fabricant', 'marque'],
        example: 'Camfil',
      },
    ],
  },

  [NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS]: {
    targetId: NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS,
    adapterKind: 'inventory_movement',
    label: 'Stock Movements (QR / Field)',
    shortLabel: 'Stock Movement',
    description: 'Records an IN, OUT, or ADJUST movement against live spare-parts inventory.',
    categoryLabel: 'Native Field Modules',
    rubriqueId: 'patrimoine-cafm-gmao',
    supportsPhotos: true,
    supportsGps: false,
    fields: [
      {
        key: 'sku',
        label: 'Part SKU Code',
        type: 'text',
        required: true,
        placeholder: 'Scan QR or enter SKU',
        aliases: ['code', 'reference', 'part_number', 'barcode'],
        example: 'HVAC-FLT-001',
      },
      {
        key: 'kind',
        label: 'Movement Type',
        type: 'select',
        required: true,
        options: ['OUT', 'IN', 'ADJUST'],
        aliases: ['type', 'mouvement', 'sens', 'direction'],
        example: 'OUT',
      },
      {
        key: 'quantity',
        label: 'Quantity',
        type: 'number',
        required: true,
        min: 1,
        aliases: ['qty', 'qte', 'delta', 'quantite'],
        example: 2,
      },
      {
        key: 'workOrderRef',
        label: 'Work Order / Ticket',
        type: 'text',
        placeholder: 'WO-2026-8841',
        aliases: ['wo', 'ot', 'work_order', 'bon_travail', 'ticket', 'reference'],
        example: 'WO-2026-8841',
      },
      {
        key: 'reason',
        label: 'Reason / Notes',
        type: 'text',
        placeholder: 'Filter replacement AHU-04',
        aliases: ['motif', 'commentaire', 'notes', 'description'],
        example: 'Filter replacement AHU-04',
      },
    ],
  },

  [NATIVE_TARGET_IDS.ASSETS_360]: {
    targetId: NATIVE_TARGET_IDS.ASSETS_360,
    adapterKind: 'asset_360',
    label: 'Equipment & 360° Asset Records',
    shortLabel: 'Equipment / Asset',
    description: 'Catalogs or updates technical equipment inventory (QR tags, warranties, serial numbers).',
    categoryLabel: 'Native Field Modules',
    rubriqueId: 'fiche-actif-360',
    serviceId: 'fiche-actif-360-svc-1',
    dedupKeyField: 'assetTag',
    supportsPhotos: true,
    supportsGps: true,
    fields: [
      {
        key: 'assetTag',
        label: 'Asset / QR Tag',
        type: 'text',
        required: true,
        placeholder: 'AST-HVAC-AHU-04',
        aliases: ['tag', 'code', 'code_actif', 'asset_id', 'ref'],
        example: 'AST-HVAC-AHU-04',
      },
      {
        key: 'title',
        label: 'Equipment Name',
        type: 'text',
        required: true,
        placeholder: 'Air Handling Unit AHU-04',
        aliases: ['nom', 'name', 'designation', 'libelle', 'asset_name'],
        example: 'Air Handling Unit AHU-04',
      },
      {
        key: 'category',
        label: 'Technical Family',
        type: 'select',
        options: ['HVAC', 'HV/LV Electrical', 'Plumbing', 'Elevators', 'Fire Safety', 'BMS / IoT', 'Access & Video', 'Other'],
        aliases: ['categorie', 'famille', 'lot', 'type'],
        example: 'HVAC',
      },
      {
        key: 'siteName',
        label: 'Site / Campus',
        type: 'text',
        required: true,
        placeholder: 'Paris-La Défense Campus',
        aliases: ['site', 'campus', 'site_name'],
        example: 'Paris-La Défense Campus',
      },
      {
        key: 'building',
        label: 'Building',
        type: 'text',
        placeholder: 'Horizon Tower A',
        aliases: ['batiment', 'immeuble'],
        example: 'Horizon Tower A',
      },
      {
        key: 'floor',
        label: 'Floor / Room',
        type: 'text',
        placeholder: 'L+04',
        aliases: ['etage', 'niveau', 'local', 'zone'],
        example: 'L+04',
      },
      {
        key: 'manufacturer',
        label: 'Manufacturer',
        type: 'text',
        placeholder: 'Daikin / Schneider / Carrier',
        aliases: ['marque', 'fabricant', 'brand', 'oem'],
        example: 'Carrier',
      },
      {
        key: 'model',
        label: 'Model',
        type: 'text',
        placeholder: '39HQ-1208',
        aliases: ['modele', 'ref_modele'],
        example: '39HQ-1208',
      },
      {
        key: 'serialNumber',
        label: 'Serial Number',
        type: 'text',
        placeholder: 'SN-2024-99812',
        aliases: ['serie', 'serial', 'sn', 'numero_serie'],
        example: 'SN-2024-99812',
      },
      {
        key: 'status',
        label: 'Operational Status',
        type: 'select',
        options: ['In Service', 'Maintenance', 'Degraded', 'Out of Service'],
        aliases: ['etat', 'statut'],
        example: 'In Service',
      },
      {
        key: 'warrantyEndsAt',
        label: 'Warranty End',
        type: 'date',
        aliases: ['garantie', 'warranty', 'fin_garantie'],
        example: '2028-06-30',
      },
      {
        key: 'nextInspectionAt',
        label: 'Next Inspection',
        type: 'date',
        aliases: ['controle', 'inspection', 'prochain_controle'],
        example: '2027-03-15',
      },
    ],
  },

  [NATIVE_TARGET_IDS.TELEMETRY_READINGS]: {
    targetId: NATIVE_TARGET_IDS.TELEMETRY_READINGS,
    adapterKind: 'telemetry_reading',
    label: 'Readings & Telemetry (IoT / Energy)',
    shortLabel: 'Reading / Meter',
    description: 'Submits manual meter readings or BMS/IoT sensor measurements with threshold detection.',
    categoryLabel: 'Native Field Modules',
    rubriqueId: 'supervision-iot-gtb',
    serviceId: 'supervision-iot-gtb-svc-1',
    supportsPhotos: true,
    supportsGps: true,
    fields: [
      {
        key: 'title',
        label: 'Measurement Point / Meter',
        type: 'text',
        required: true,
        placeholder: 'North server room temperature',
        aliases: ['nom', 'compteur', 'sensor', 'capteur', 'point', 'meter', 'libelle'],
        example: 'North Main Switchgear Meter',
      },
      {
        key: 'metric',
        label: 'Measured Metric',
        type: 'select',
        required: true,
        options: ['Electricity', 'Water', 'Gas', 'Temperature', 'Humidity', 'Pressure', 'CO2', 'Vibration', 'Run Hours', 'Other'],
        aliases: ['metrique', 'type', 'grandeur', 'parameter'],
        example: 'Electricity',
      },
      {
        key: 'value',
        label: 'Recorded Value',
        type: 'number',
        required: true,
        aliases: ['valeur', 'index', 'reading', 'mesure', 'val'],
        example: 48291.4,
      },
      {
        key: 'unit',
        label: 'Unit',
        type: 'text',
        required: true,
        placeholder: 'kWh, m³, °C, bar, ppm...',
        aliases: ['unite', 'uom'],
        example: 'kWh',
      },
      {
        key: 'minThreshold',
        label: 'Min Threshold (Alert)',
        type: 'number',
        aliases: ['seuil_min', 'min', 'low_limit'],
        example: 0,
      },
      {
        key: 'maxThreshold',
        label: 'Max Threshold (Alert)',
        type: 'number',
        aliases: ['seuil_max', 'max', 'high_limit'],
        example: 60000,
      },
      {
        key: 'recordedAt',
        label: 'Reading Date / Time',
        type: 'datetime',
        aliases: ['date', 'timestamp', 'horodatage', 'recorded_at', 'measured_at'],
        example: '2026-12-19T08:30',
      },
      ...COMMON_LOCATION_FIELDS,
      {
        key: 'notes',
        label: 'Notes',
        type: 'textarea',
        placeholder: 'Index verified on LCD display...',
        aliases: ['note', 'commentaire', 'remarque'],
        example: 'Nominal weekly reading.',
      },
    ],
  },

  [NATIVE_TARGET_IDS.FIELD_INTERVENTIONS]: {
    targetId: NATIVE_TARGET_IDS.FIELD_INTERVENTIONS,
    adapterKind: 'field_intervention',
    label: 'Intervention Reports',
    shortLabel: 'Intervention',
    description: 'Logs a field intervention (preventive or corrective), duration, parts used, and final verdict.',
    categoryLabel: 'Native Field Modules',
    rubriqueId: 'patrimoine-cafm-gmao',
    serviceId: 'patrimoine-cafm-gmao-svc-8',
    supportsPhotos: true,
    supportsGps: true,
    fields: [
      {
        key: 'title',
        label: 'Intervention Title',
        type: 'text',
        required: true,
        placeholder: 'Quarterly preventive maintenance AHU-04',
        aliases: ['titre', 'objet', 'intitule', 'name', 'subject'],
        example: 'Quarterly servicing AHU-04',
      },
      {
        key: 'workOrderRef',
        label: 'Ticket / Work Order',
        type: 'text',
        placeholder: 'SR-2026-0418 or WO-2026-8841',
        aliases: ['wo', 'ot', 'ticket', 'reference', 'ref', 'bon'],
        example: 'SR-2026-0418',
      },
      {
        key: 'kind',
        label: 'Type',
        type: 'select',
        required: true,
        options: ['Preventive', 'Corrective', 'Regulatory Inspection', 'Round / Inspection', 'Commissioning'],
        aliases: ['type', 'nature'],
        example: 'Preventive',
      },
      {
        key: 'outcome',
        label: 'Outcome',
        type: 'select',
        required: true,
        options: ['Resolved / Compliant', 'Minor Reservation', 'Part to Order', 'Non-Compliant / Escalation'],
        aliases: ['resultat', 'statut', 'status', 'verdict'],
        example: 'Resolved / Compliant',
      },
      {
        key: 'durationMinutes',
        label: 'Duration (min)',
        type: 'number',
        min: 1,
        unit: 'min',
        aliases: ['duree', 'duration', 'temps', 'minutes'],
        example: 75,
      },
      {
        key: 'partsUsed',
        label: 'Parts Consumed',
        type: 'text',
        placeholder: '2× HVAC-FLT-001',
        aliases: ['pieces', 'parts', 'materiel', 'consommables'],
        example: '2× F7 Filter',
      },
      {
        key: 'actionsTaken',
        label: 'Work Completed & Diagnostics',
        type: 'textarea',
        required: true,
        placeholder: 'Filter replacement, coil cleaning, belt tension check...',
        aliases: ['actions', 'description', 'rapport', 'notes', 'constat', 'travaux'],
        example: 'Cleaned condensate tray, checked supply probes, load test passed.',
      },
      ...COMMON_LOCATION_FIELDS,
    ],
  },
};

const RUBRIQUE_EXTRA_FIELDS: Record<string, IngestionFieldDef[]> = {
  'jumeau-numerique-bim': [
    { key: 'bimModelRef', label: 'IFC / BIM Model', type: 'text', placeholder: 'IFC-TOWER-A-v3', aliases: ['ifc', 'bim', 'modele'], example: 'IFC-TOWER-A-v3' },
    { key: 'bimGuid', label: 'BIM Object GUID', type: 'text', placeholder: '2O2Fr$t4X7Zf8NOew3FNr2', aliases: ['guid', 'object_id'], example: '2O2Fr$t4X7Zf8NOew3FNr2' },
    { key: 'levelStatus', label: 'Sync Status', type: 'select', options: ['Up to date', 'Deviation detected', 'To survey'], example: 'Up to date' },
  ],
  'efficacite-energetique': [
    { key: 'energyType', label: 'Utility / Energy', type: 'select', options: ['Electricity', 'Gas', 'District Heating', 'Cooling', 'Water'], example: 'Electricity' },
    { key: 'consumption', label: 'Consumption', type: 'number', required: true, aliases: ['conso', 'value', 'valeur', 'kwh'], example: 1420 },
    { key: 'unit', label: 'Unit', type: 'text', required: true, placeholder: 'kWh / MWh / m³', example: 'kWh' },
    { key: 'period', label: 'Period', type: 'text', placeholder: '2026-12', aliases: ['periode', 'mois'], example: '2026-12' },
  ],
  'conformite-dora-iso': [
    { key: 'standard', label: 'Framework', type: 'select', options: ['DORA', 'ISO 27001', 'ISO 41001', 'Fire Safety Code', 'Environmental Permit', 'Other'], example: 'DORA' },
    { key: 'controlRef', label: 'Control Code', type: 'text', placeholder: 'DORA-ART24-03', aliases: ['controle', 'clause', 'code'], example: 'DORA-ART24-03' },
    { key: 'verdict', label: 'Compliance', type: 'select', required: true, options: ['Compliant', 'Observation', 'Minor non-compliance', 'Major non-compliance'], example: 'Compliant' },
    { key: 'dueDate', label: 'Action Due Date', type: 'date', aliases: ['echeance', 'deadline'], example: '2027-02-28' },
  ],
  'securite-physique-controle': [
    { key: 'eventKind', label: 'Event Type', type: 'select', required: true, options: ['Patrol Round', 'Door / Badge Anomaly', 'Camera Offline', 'Intrusion Alarm', 'Extinguisher Check'], example: 'Patrol Round' },
    { key: 'deviceRef', label: 'Reader / Camera', type: 'text', placeholder: 'CAM-EXT-02', aliases: ['camera', 'lecteur', 'badgeuse'], example: 'CAM-EXT-02' },
    { key: 'severity', label: 'Severity', type: 'select', options: ['normal', 'warning', 'alert'], example: 'normal' },
  ],
  'erp-financier-budget': [
    { key: 'vendor', label: 'Vendor / Contractor', type: 'text', aliases: ['fournisseur', 'prestataire'], example: 'Engie Solutions' },
    { key: 'invoiceRef', label: 'Invoice / Quote #', type: 'text', aliases: ['facture', 'devis', 'invoice'], example: 'INV-2026-1094' },
    { key: 'amountEur', label: 'Net Amount (€)', type: 'number', required: true, unit: '€', aliases: ['montant', 'amount', 'total', 'cout'], example: 1250 },
    { key: 'costCenter', label: 'Cost Center', type: 'text', placeholder: 'OPEX-HVAC-01', aliases: ['imputation', 'budget'], example: 'OPEX-HVAC-01' },
  ],
  'zero-trust-ztna': [
    { key: 'zone', label: 'ZTNA Segment / Zone', type: 'text', placeholder: 'OT-BMS-VLAN40', example: 'OT-BMS-VLAN40' },
    { key: 'posture', label: 'Posture Status', type: 'select', options: ['Verified', 'Degraded', 'Blocked'], example: 'Verified' },
  ],
  'gouvernance-sla-qualite': [
    { key: 'contractRef', label: 'Contract / Vendor', type: 'text', placeholder: 'CTR-HVAC-2026', example: 'CTR-HVAC-2026' },
    { key: 'scorePct', label: 'Quality / SLA Score (%)', type: 'number', min: 0, max: 100, unit: '%', example: 98.5 },
    { key: 'verdict', label: 'Assessment', type: 'select', options: ['Met', 'Watchlist', 'Penalty'], example: 'Met' },
  ],
};

function buildGenericServiceSchema(serviceId: string): IngestionSchema | null {
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    const svc = rubrique.services.find((s) => s.id === serviceId);
    if (!svc) continue;
    const extra = RUBRIQUE_EXTRA_FIELDS[rubrique.id] ?? [
      {
        key: 'status',
        label: 'Status',
        type: 'select' as const,
        options: ['Nominal', 'To Verify', 'Alert', 'Closed'],
        aliases: ['statut', 'etat', 'state'],
        example: 'Nominal',
      },
      {
        key: 'metricValue',
        label: 'Measured Value (opt.)',
        type: 'number' as const,
        aliases: ['valeur', 'value', 'score', 'mesure'],
        example: '',
      },
      {
        key: 'metricUnit',
        label: 'Unit (opt.)',
        type: 'text' as const,
        placeholder: '%, ms, kWh, units...',
        aliases: ['unite', 'unit'],
        example: '',
      },
    ];

    return {
      targetId: `service:${svc.id}`,
      adapterKind: 'generic_service',
      label: svc.name,
      shortLabel: svc.name,
      description: svc.summary,
      categoryLabel: rubrique.title,
      rubriqueId: rubrique.id,
      serviceId: svc.id,
      supportsPhotos: true,
      supportsGps: true,
      fields: [
        {
          key: 'title',
          label: 'Label / Subject',
          type: 'text',
          required: true,
          placeholder: `Entry for ${svc.name}`,
          aliases: ['titre', 'nom', 'name', 'objet', 'subject', 'libelle'],
          example: `Field check — ${svc.name}`,
        },
        ...extra,
        {
          key: 'recordedAt',
          label: 'Date / Time',
          type: 'datetime',
          aliases: ['date', 'timestamp', 'horodatage', 'recorded_at'],
          example: '2026-12-19T09:00',
        },
        ...COMMON_LOCATION_FIELDS,
        {
          key: 'notes',
          label: 'Notes / Details',
          type: 'textarea',
          placeholder: 'Additional details collected on site...',
          aliases: ['note', 'commentaire', 'description', 'details', 'remarque'],
          example: 'Data captured during technical inspection.',
        },
      ],
    };
  }
  return null;
}

export function resolveIngestionSchema(targetId: string): IngestionSchema | null {
  const trimmed = (targetId || '').trim();
  if (!trimmed) return null;
  if (NATIVE_SCHEMAS[trimmed]) return NATIVE_SCHEMAS[trimmed];
  if (trimmed.startsWith('service:')) {
    return buildGenericServiceSchema(trimmed.slice('service:'.length));
  }
  // Allow bare service id fallback
  return buildGenericServiceSchema(trimmed);
}

export function getNativeIngestionSchemas(): IngestionSchema[] {
  return Object.values(NATIVE_SCHEMAS);
}

export function listIngestionTargets(): IngestionTargetOption[] {
  const natives: IngestionTargetOption[] = Object.values(NATIVE_SCHEMAS).map((s) => ({
    targetId: s.targetId,
    label: s.label,
    shortLabel: s.shortLabel,
    group: 'native',
    categoryLabel: s.categoryLabel,
    rubriqueId: s.rubriqueId,
    serviceId: s.serviceId,
    adapterKind: s.adapterKind,
  }));

  const services: IngestionTargetOption[] = [];
  for (const rubrique of SENSORIUM_RUBRIQUES) {
    for (const svc of rubrique.services) {
      services.push({
        targetId: `service:${svc.id}`,
        label: svc.name,
        shortLabel: svc.name,
        group: 'service',
        categoryLabel: rubrique.title,
        rubriqueId: rubrique.id,
        serviceId: svc.id,
        adapterKind: 'generic_service',
      });
    }
  }

  return [...natives, ...services];
}

export function mapServiceIdToPreferredTarget(serviceId: string): string {
  if (serviceId === 'patrimoine-cafm-gmao-svc-3') return NATIVE_TARGET_IDS.CAFM_CLAIMS;
  if (serviceId === 'patrimoine-cafm-gmao-svc-7') return NATIVE_TARGET_IDS.INVENTORY_ITEMS;
  if (serviceId === 'patrimoine-cafm-gmao-svc-8') return NATIVE_TARGET_IDS.FIELD_INTERVENTIONS;
  if (serviceId === 'fiche-actif-360-svc-1' || serviceId === 'patrimoine-cafm-gmao-svc-1') {
    return NATIVE_TARGET_IDS.ASSETS_360;
  }
  if (serviceId === 'supervision-iot-gtb-svc-1') return NATIVE_TARGET_IDS.TELEMETRY_READINGS;
  return `service:${serviceId}`;
}

export function normalizeHeaderToken(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function autoMapColumns(
  headers: string[],
  schema: IngestionSchema
): Record<string, string> {
  // Returns map: schemaFieldKey -> sourceHeaderName
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeaderToken(h) }));
  const usedHeaders = new Set<string>();

  for (const field of schema.fields) {
    const candidates = new Set<string>([
      normalizeHeaderToken(field.key),
      normalizeHeaderToken(field.label),
      ...(field.aliases ?? []).map(normalizeHeaderToken),
    ]);

    // 1. Exact match
    const exact = normalizedHeaders.find(
      (h) => !usedHeaders.has(h.raw) && candidates.has(h.norm)
    );
    if (exact) {
      mapping[field.key] = exact.raw;
      usedHeaders.add(exact.raw);
      continue;
    }

    // 2. Partial contains match (for headers like "Quantité (pièces)")
    const partial = normalizedHeaders.find(
      (h) =>
        !usedHeaders.has(h.raw) &&
        h.norm.length >= 3 &&
        Array.from(candidates).some(
          (c) => c.length >= 3 && (h.norm.includes(c) || c.includes(h.norm))
        )
    );
    if (partial) {
      mapping[field.key] = partial.raw;
      usedHeaders.add(partial.raw);
    }
  }

  return mapping;
}

export function validateAndNormalizeRow(
  schema: IngestionSchema,
  rawRow: Record<string, unknown>,
  rowIndex: number
): IngestionRowValidation {
  const normalized: Record<string, string | number | boolean | null> = {};
  const errors: Array<{ field: string; message: string }> = [];
  const warnings: string[] = [];

  for (const field of schema.fields) {
    const rawVal = rawRow[field.key];
    const isEmpty =
      rawVal === undefined ||
      rawVal === null ||
      (typeof rawVal === 'string' && rawVal.trim() === '');

    if (isEmpty) {
      if (field.required) {
        errors.push({ field: field.key, message: `Missing required field: ${field.label}` });
      }
      normalized[field.key] = null;
      continue;
    }

    if (field.type === 'number') {
      const cleaned =
        typeof rawVal === 'string'
          ? rawVal.replace(/\s+/g, '').replace(',', '.').replace(/[€%]/g, '')
          : rawVal;
      const num = typeof cleaned === 'number' ? cleaned : Number(cleaned);
      if (!Number.isFinite(num)) {
        errors.push({ field: field.key, message: `${field.label} must be a valid number.` });
        normalized[field.key] = null;
        continue;
      }
      if (typeof field.min === 'number' && num < field.min) {
        errors.push({ field: field.key, message: `${field.label} must be ≥ ${field.min}.` });
      }
      if (typeof field.max === 'number' && num > field.max) {
        errors.push({ field: field.key, message: `${field.label} must be ≤ ${field.max}.` });
      }
      normalized[field.key] = num;
      continue;
    }

    if (field.type === 'boolean') {
      if (typeof rawVal === 'boolean') {
        normalized[field.key] = rawVal;
      } else {
        const str = String(rawVal).trim().toLowerCase();
        if (['true', '1', 'oui', 'yes', 'vrai'].includes(str)) normalized[field.key] = true;
        else if (['false', '0', 'non', 'no', 'faux'].includes(str)) normalized[field.key] = false;
        else {
          errors.push({ field: field.key, message: `${field.label} must be yes/no.` });
          normalized[field.key] = null;
        }
      }
      continue;
    }

    const str = String(rawVal).trim().slice(0, field.type === 'textarea' ? 2500 : 300);

    if (field.type === 'select' && field.options && field.options.length > 0) {
      const matched = field.options.find(
        (opt) => normalizeHeaderToken(opt) === normalizeHeaderToken(str)
      );
      if (matched) {
        normalized[field.key] = matched;
      } else if (field.required) {
        errors.push({
          field: field.key,
          message: `Invalid value for ${field.label} ("${str}"). Expected: ${field.options.join(', ')}.`,
        });
        normalized[field.key] = str;
      } else {
        warnings.push(`${field.label}: value "${str}" is outside the standard list (kept).`);
        normalized[field.key] = str;
      }
      continue;
    }

    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
      errors.push({ field: field.key, message: `Invalid email address for ${field.label}.` });
    }

    if (field.type === 'date' || field.type === 'datetime') {
      const parsed = Date.parse(str);
      if (Number.isNaN(parsed)) {
        warnings.push(`${field.label}: date "${str}" not recognized, kept as text.`);
        normalized[field.key] = str;
      } else {
        normalized[field.key] =
          field.type === 'date'
            ? new Date(parsed).toISOString().slice(0, 10)
            : new Date(parsed).toISOString();
      }
      continue;
    }

    normalized[field.key] = str;
  }

  // Keep any extra unmapped custom metadata safely (flat primitives, max 20 keys)
  const knownKeys = new Set(schema.fields.map((f) => f.key));
  let extraCount = 0;
  for (const [k, v] of Object.entries(rawRow)) {
    if (knownKeys.has(k) || extraCount >= 20) continue;
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      const safeKey = k.trim().slice(0, 60);
      if (safeKey) {
        normalized[safeKey] = typeof v === 'string' ? v.trim().slice(0, 500) : v;
        extraCount += 1;
      }
    }
  }

  return {
    rowIndex,
    valid: errors.length === 0,
    normalized,
    errors,
    warnings,
  };
}

/**
 * Escapes a CSV cell and neutralizes spreadsheet formula injection prefixes (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: unknown, delimiter = ';'): string {
  if (value === undefined || value === null) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const needsQuotes =
    str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r');
  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTemplateCsv(schema: IngestionSchema, delimiter = ';'): string {
  const headers = schema.fields.map((f) => escapeCsvCell(f.key, delimiter)).join(delimiter);
  const exampleRow = schema.fields
    .map((f) => escapeCsvCell(f.example ?? '', delimiter))
    .join(delimiter);
  // Include UTF-8 BOM so French Excel opens accents cleanly
  return `\uFEFF${headers}\n${exampleRow}\n`;
}

export function buildTemplateJson(schema: IngestionSchema): string {
  const sample: Record<string, unknown> = {};
  for (const field of schema.fields) {
    if (field.example !== undefined && field.example !== '') {
      sample[field.key] = field.example;
    }
  }
  return JSON.stringify([sample], null, 2);
}

export function buildErrorsCsv(errors: IngestionBatchError[], delimiter = ';'): string {
  const rawKeys = Array.from(
    new Set(errors.flatMap((e) => (e.raw ? Object.keys(e.raw) : [])))
  ).slice(0, 25);
  const headers = ['row', 'field', 'error', ...rawKeys]
    .map((h) => escapeCsvCell(h, delimiter))
    .join(delimiter);
  const lines = errors.map((e) => {
    const base = [e.rowIndex + 1, e.field ?? '', e.message];
    const extras = rawKeys.map((k) => (e.raw ? e.raw[k] ?? '' : ''));
    return [...base, ...extras].map((c) => escapeCsvCell(c, delimiter)).join(delimiter);
  });
  return `\uFEFF${[headers, ...lines].join('\n')}\n`;
}

export function recordsToCsv(records: ServiceRecord[], delimiter = ';'): string {
  const payloadKeys = Array.from(
    new Set(records.flatMap((r) => Object.keys(r.payload ?? {})))
  ).slice(0, 30);
  const baseHeaders = [
    'id',
    'recordedAt',
    'title',
    'sourceChannel',
    'recordedBy',
    'siteName',
    'building',
    'floor',
    'assetTag',
    'severity',
  ];
  const allHeaders = [...baseHeaders, ...payloadKeys];
  const headerLine = allHeaders.map((h) => escapeCsvCell(h, delimiter)).join(delimiter);
  const rows = records.map((r) => {
    const base = [
      r.id,
      r.recordedAt,
      r.title,
      CHANNEL_LABELS[r.sourceChannel] ?? r.sourceChannel,
      r.recordedBy,
      r.siteName,
      r.building,
      r.floor,
      r.assetTag,
      r.severity ?? 'normal',
    ];
    const extra = payloadKeys.map((k) => r.payload?.[k] ?? '');
    return [...base, ...extra].map((c) => escapeCsvCell(c, delimiter)).join(delimiter);
  });
  return `\uFEFF${[headerLine, ...rows].join('\n')}\n`;
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'Owner' || role === 'Admin';
}

export function canSubmitFieldRole(role?: string | null): boolean {
  return role === 'Owner' || role === 'Admin' || role === 'Operator' || role === 'Member';
}
