export type InventoryCategory = string;

export const INVENTORY_CATEGORIES: string[] = [
  'HVAC Spare Parts',
  'Electrical',
  'Safety & PPE',
  'Plumbing',
  'Tools & Equipment',
];

export type InventoryItemStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';

export type InventoryMovementKind = 'IN' | 'OUT' | 'ADJUST';

export interface InventoryItem {
  id: string;
  tenantId?: string;
  sku: string;
  barcode?: string;
  name: string;
  category: InventoryCategory;
  quantity: number;
  minThreshold: number;
  unitCostEur: number;
  location: string;
  supplier: string;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  tenantId: string;
  itemId: string;
  sku: string;
  itemName: string;
  kind: InventoryMovementKind;
  delta: number;
  previousQty: number;
  newQty: number;
  reason: string;
  workOrderRef: string | null;
  actorName: string;
  createdAt: string;
}

export interface InventoryKpis {
  totalItemsCount: number;
  totalUnitsCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  alertItemsCount: number;
  totalValueEur: number;
  suppliersCount: number;
  warehousesCount: number;
  movementsCount: number;
}

export interface InventoryCategoryConfig {
  id: string;
  code: string;
  name: string;
  defaultMinThreshold: number;
  active: boolean;
  order: number;
}

export interface InventoryWarehouseConfig {
  id: string;
  name: string;
  bins: string[];
  active: boolean;
}

export interface InventorySkuRule {
  prefix: string;
  separator: '-' | '/' | '_';
  padLength: number;
  autoGenerate: boolean;
}

export type InventoryQrPayloadMode = 'sku' | 'uri' | 'json';
export type InventoryQrErrorCorrection = 'L' | 'M' | 'Q' | 'H';

export interface InventoryQrConfig {
  payloadMode: InventoryQrPayloadMode;
  errorCorrection: InventoryQrErrorCorrection;
  sizePx: number;
  showName: boolean;
  showSku: boolean;
  showLocation: boolean;
  showCategory: boolean;
  showThreshold: boolean;
  showOrgName: boolean;
  customFooter: string;
}

export interface InventorySettings {
  categories: InventoryCategoryConfig[];
  warehouses: InventoryWarehouseConfig[];
  defaultCategory: string;
  defaultWarehouse: string;
  defaultMinThreshold: number;
  requireWorkOrderOnOut: boolean;
  skuRule: InventorySkuRule;
  qrConfig: InventoryQrConfig;
  updatedAt: string;
  updatedBy: string | null;
}

export const DEFAULT_INVENTORY_CATEGORIES: InventoryCategoryConfig[] = [
  { id: 'cat-hvac', code: 'HVAC', name: 'HVAC Spare Parts', defaultMinThreshold: 10, active: true, order: 1 },
  { id: 'cat-elec', code: 'ELEC', name: 'Electrical', defaultMinThreshold: 8, active: true, order: 2 },
  { id: 'cat-safe', code: 'SAFE', name: 'Safety & PPE', defaultMinThreshold: 5, active: true, order: 3 },
  { id: 'cat-plmb', code: 'PLMB', name: 'Plumbing', defaultMinThreshold: 5, active: true, order: 4 },
  { id: 'cat-tool', code: 'TOOL', name: 'Tools & Equipment', defaultMinThreshold: 3, active: true, order: 5 },
];

export const DEFAULT_INVENTORY_WAREHOUSES: InventoryWarehouseConfig[] = [
  { id: 'wh-a', name: 'Warehouse A', bins: ['Rack 1', 'Rack 2', 'Rack 3', 'Rack 4'], active: true },
  { id: 'wh-b', name: 'Warehouse B', bins: ['Shelf 1', 'Shelf 2', 'Shelf 3'], active: true },
  { id: 'wh-depot', name: 'Central Depot', bins: ['Locker 1', 'Locker 4', 'Bay A'], active: true },
  { id: 'wh-crib', name: 'Tech Tool Crib', bins: ['Cabinet 1', 'Bench 2'], active: true },
];

export function buildDefaultInventorySettings(updatedAt = new Date().toISOString()): InventorySettings {
  return {
    categories: DEFAULT_INVENTORY_CATEGORIES.map((c) => ({ ...c })),
    warehouses: DEFAULT_INVENTORY_WAREHOUSES.map((w) => ({ ...w, bins: [...w.bins] })),
    defaultCategory: 'HVAC Spare Parts',
    defaultWarehouse: 'Warehouse A - Rack 1',
    defaultMinThreshold: 5,
    requireWorkOrderOnOut: false,
    skuRule: {
      prefix: 'STK',
      separator: '-',
      padLength: 4,
      autoGenerate: true,
    },
    qrConfig: {
      payloadMode: 'uri',
      errorCorrection: 'M',
      sizePx: 168,
      showName: true,
      showSku: true,
      showLocation: true,
      showCategory: true,
      showThreshold: false,
      showOrgName: true,
      customFooter: 'Scan to open Stock Sheet & IN/OUT',
    },
    updatedAt,
    updatedBy: null,
  };
}

export function normalizeInventorySettings(
  raw?: Partial<InventorySettings> | null
): InventorySettings {
  const base = buildDefaultInventorySettings();
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const rawCategories =
    Array.isArray(raw.categories) && raw.categories.length > 0 ? raw.categories : base.categories;
  const seenCatNames = new Set<string>();
  const categories: InventoryCategoryConfig[] = [];
  for (let idx = 0; idx < rawCategories.length; idx++) {
    const c = rawCategories[idx];
    const name = typeof c?.name === 'string' ? c.name.trim().slice(0, 64) : '';
    if (!name || seenCatNames.has(name.toLowerCase())) continue;
    seenCatNames.add(name.toLowerCase());
    const rawCode = typeof c?.code === 'string' ? c.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '';
    categories.push({
      id: typeof c?.id === 'string' && c.id.trim() ? c.id.trim() : `cat-${idx + 1}`,
      code: rawCode || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || `C${idx + 1}`,
      name,
      defaultMinThreshold:
        typeof c?.defaultMinThreshold === 'number' && Number.isFinite(c.defaultMinThreshold)
          ? Math.max(0, Math.round(c.defaultMinThreshold))
          : base.defaultMinThreshold,
      active: c?.active !== false,
      order: idx + 1,
    });
  }
  const finalCategories = categories.length > 0 ? categories : base.categories;

  const rawWarehouses =
    Array.isArray(raw.warehouses) && raw.warehouses.length > 0 ? raw.warehouses : base.warehouses;
  const seenWhNames = new Set<string>();
  const warehouses: InventoryWarehouseConfig[] = [];
  for (let idx = 0; idx < rawWarehouses.length; idx++) {
    const w = rawWarehouses[idx];
    const name = typeof w?.name === 'string' ? w.name.trim().slice(0, 64) : '';
    if (!name || seenWhNames.has(name.toLowerCase())) continue;
    seenWhNames.add(name.toLowerCase());
    const bins = Array.isArray(w?.bins)
      ? Array.from(
          new Set(
            w.bins
              .map((b) => (typeof b === 'string' ? b.trim().slice(0, 40) : ''))
              .filter(Boolean)
          )
        )
      : [];
    warehouses.push({
      id: typeof w?.id === 'string' && w.id.trim() ? w.id.trim() : `wh-${idx + 1}`,
      name,
      bins: bins.length > 0 ? bins : ['Rack 1'],
      active: w?.active !== false,
    });
  }
  const finalWarehouses = warehouses.length > 0 ? warehouses : base.warehouses;

  const activeCategoryNames = new Set(finalCategories.map((c) => c.name));
  const defaultCategory =
    typeof raw.defaultCategory === 'string' && activeCategoryNames.has(raw.defaultCategory.trim())
      ? raw.defaultCategory.trim()
      : finalCategories.find((c) => c.active)?.name ?? finalCategories[0].name;

  const firstWh = finalWarehouses.find((w) => w.active) ?? finalWarehouses[0];
  const fallbackWarehouseLoc = firstWh.bins[0] ? `${firstWh.name} - ${firstWh.bins[0]}` : firstWh.name;
  const defaultWarehouse =
    typeof raw.defaultWarehouse === 'string' && raw.defaultWarehouse.trim()
      ? raw.defaultWarehouse.trim().slice(0, 100)
      : fallbackWarehouseLoc;

  const defaultMinThreshold =
    typeof raw.defaultMinThreshold === 'number' && Number.isFinite(raw.defaultMinThreshold)
      ? Math.max(0, Math.round(raw.defaultMinThreshold))
      : base.defaultMinThreshold;

  const rawRule = raw.skuRule ?? base.skuRule;
  const rawPrefix =
    typeof rawRule.prefix === 'string'
      ? rawRule.prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
      : '';
  const sep =
    rawRule.separator === '/' || rawRule.separator === '_' || rawRule.separator === '-'
      ? rawRule.separator
      : '-';
  const padRaw = Number(rawRule.padLength);
  const padLength = Number.isFinite(padRaw) ? Math.min(6, Math.max(2, Math.round(padRaw))) : 4;

  const rawQr = raw.qrConfig ?? base.qrConfig;
  const payloadMode: InventoryQrPayloadMode =
    rawQr.payloadMode === 'sku' || rawQr.payloadMode === 'uri' || rawQr.payloadMode === 'json'
      ? rawQr.payloadMode
      : 'uri';
  const errorCorrection: InventoryQrErrorCorrection =
    rawQr.errorCorrection === 'L' ||
    rawQr.errorCorrection === 'M' ||
    rawQr.errorCorrection === 'Q' ||
    rawQr.errorCorrection === 'H'
      ? rawQr.errorCorrection
      : 'M';
  const sizeRaw = Number(rawQr.sizePx);
  const sizePx = Number.isFinite(sizeRaw) ? Math.min(320, Math.max(96, Math.round(sizeRaw))) : 168;

  return {
    categories: finalCategories,
    warehouses: finalWarehouses,
    defaultCategory,
    defaultWarehouse,
    defaultMinThreshold,
    requireWorkOrderOnOut: Boolean(raw.requireWorkOrderOnOut),
    skuRule: {
      prefix: rawPrefix || 'STK',
      separator: sep,
      padLength,
      autoGenerate: rawRule.autoGenerate !== false,
    },
    qrConfig: {
      payloadMode,
      errorCorrection,
      sizePx,
      showName: rawQr.showName !== false,
      showSku: rawQr.showSku !== false,
      showLocation: rawQr.showLocation !== false,
      showCategory: rawQr.showCategory !== false,
      showThreshold: Boolean(rawQr.showThreshold),
      showOrgName: rawQr.showOrgName !== false,
      customFooter:
        typeof rawQr.customFooter === 'string'
          ? rawQr.customFooter.trim().slice(0, 80)
          : base.qrConfig.customFooter,
    },
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : base.updatedAt,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : null,
  };
}

export function generateNextSku(
  items: Pick<InventoryItem, 'sku'>[],
  rule: InventorySkuRule,
  categoryCode?: string
): string {
  const cleanCode = (categoryCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cleanPrefix = (rule.prefix || 'STK').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'STK';
  const basePrefix = cleanCode || cleanPrefix;
  const sep = rule.separator || '-';
  const pad = Math.min(6, Math.max(2, rule.padLength || 4));
  const fullPrefix = `${basePrefix}${sep}`;

  const existingSkus = new Set(items.map((i) => i.sku.trim().toUpperCase()));
  let maxNum = 0;
  for (const item of items) {
    const upper = item.sku.trim().toUpperCase();
    if (upper.startsWith(fullPrefix)) {
      const tail = upper.slice(fullPrefix.length);
      if (/^\d+$/.test(tail)) {
        maxNum = Math.max(maxNum, Number.parseInt(tail, 10));
      }
    }
  }

  let candidateNum = Math.max(maxNum + 1, items.length + 1);
  let candidate = `${fullPrefix}${String(candidateNum).padStart(pad, '0')}`;
  while (existingSkus.has(candidate)) {
    candidateNum += 1;
    candidate = `${fullPrefix}${String(candidateNum).padStart(pad, '0')}`;
  }
  return candidate;
}

export function buildInventoryQrPayload(
  item: Pick<InventoryItem, 'id' | 'sku' | 'name' | 'location'>,
  qrConfig: Pick<InventoryQrConfig, 'payloadMode'>,
  originUrl = 'https://app.sensorium-cafm.local'
): string {
  if (qrConfig.payloadMode === 'sku') {
    return item.sku;
  }
  if (qrConfig.payloadMode === 'json') {
    return JSON.stringify({
      type: 'sensorium-stock',
      id: item.id,
      sku: item.sku,
      name: item.name,
      loc: item.location,
    });
  }
  const cleanOrigin = originUrl.replace(/\/+$/, '');
  return `${cleanOrigin}/?stockSku=${encodeURIComponent(item.sku)}`;
}

export function canonicalizeScanCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeBarcodeInput(
  rawInput: string,
  options?: { stripSymbologyPrefix?: boolean }
): {
  normalized: string;
  strippedPrefix: string | null;
} {
  // Strip non-printable ASCII control bytes often emitted by serial/HID wedges
  const cleaned = rawInput.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!cleaned) {
    return { normalized: '', strippedPrefix: null };
  }
  if (options?.stripSymbologyPrefix === false) {
    return { normalized: cleaned, strippedPrefix: null };
  }

  let current = cleaned;
  let strippedPrefix: string | null = null;

  // Standard ISO/IEC 15424 AIM Symbology Identifiers (e.g. ]C1, ]E0, ]A0, ]Q1, ]d2)
  const aimMatch = current.match(/^(\][A-Za-z][0-9A-Za-z])(.*)$/);
  if (aimMatch) {
    strippedPrefix = aimMatch[1];
    current = aimMatch[2].trim();
  }

  // Legacy wedge / label textual prefixes
  const labelMatch = current.match(
    /^(BARCODE|CODE128|CODE39|EAN13|EAN8|EAN|UPCA|UPCE|UPC|BC)\s*:\s*(.*)$/i
  );
  if (labelMatch) {
    strippedPrefix = strippedPrefix ? `${strippedPrefix} ${labelMatch[1]}:` : `${labelMatch[1]}:`;
    current = labelMatch[2].trim();
  }

  return { normalized: current, strippedPrefix };
}

export function parseScannedQrPayload(
  rawInput: string,
  options?: { stripSymbologyPrefix?: boolean }
): {
  sku: string | null;
  itemId: string | null;
  raw: string;
  strippedPrefix: string | null;
} {
  const rawTrimmed = rawInput.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!rawTrimmed) {
    return { sku: null, itemId: null, raw: '', strippedPrefix: null };
  }

  const { normalized: trimmed, strippedPrefix } = normalizeBarcodeInput(rawTrimmed, options);
  if (!trimmed) {
    return { sku: null, itemId: null, raw: rawTrimmed, strippedPrefix };
  }

  // 1. JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { sku?: unknown; id?: unknown };
      const sku = typeof parsed.sku === 'string' && parsed.sku.trim() ? parsed.sku.trim() : null;
      const itemId = typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim() : null;
      if (sku || itemId) {
        return { sku, itemId, raw: rawTrimmed, strippedPrefix };
      }
    } catch {
      // Fall through to URL/text checks
    }
  }

  // 2. URL or query parameter containing stockSku= or sku=
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('stockSku=')) {
    try {
      const url = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(`https://placeholder.local/?${trimmed.replace(/^\?/, '')}`);
      const stockSku = url.searchParams.get('stockSku') ?? url.searchParams.get('sku');
      if (stockSku && stockSku.trim()) {
        return { sku: stockSku.trim(), itemId: null, raw: rawTrimmed, strippedPrefix };
      }
    } catch {
      const match = trimmed.match(/[?&]?stockSku=([^&\s]+)/i);
      if (match?.[1]) {
        return {
          sku: decodeURIComponent(match[1]).trim(),
          itemId: null,
          raw: rawTrimmed,
          strippedPrefix,
        };
      }
    }
  }

  // 3. Prefixed SKU:XXXX text
  if (/^SKU\s*:/i.test(trimmed)) {
    const sku = trimmed.replace(/^SKU\s*:/i, '').trim();
    return { sku: sku || null, itemId: null, raw: rawTrimmed, strippedPrefix };
  }

  // 4. Plain SKU, barcode value, or search text
  return { sku: trimmed, itemId: null, raw: rawTrimmed, strippedPrefix };
}

export function findInventoryItemByScan(
  items: InventoryItem[],
  rawInput: string,
  options?: { stripSymbologyPrefix?: boolean }
): InventoryItem | null {
  const parsed = parseScannedQrPayload(rawInput, options);
  if (!parsed.sku && !parsed.itemId) return null;

  if (parsed.itemId) {
    const byId = items.find((i) => i.id === parsed.itemId);
    if (byId) return byId;
  }

  if (parsed.sku) {
    const targetSku = parsed.sku.toLowerCase();
    const exactSku = items.find((i) => i.sku.trim().toLowerCase() === targetSku);
    if (exactSku) return exactSku;

    const exactBarcode = items.find(
      (i) => typeof i.barcode === 'string' && i.barcode.trim().toLowerCase() === targetSku
    );
    if (exactBarcode) return exactBarcode;

    const exactName = items.find((i) => i.name.trim().toLowerCase() === targetSku);
    if (exactName) return exactName;

    // Fallback for legacy 1D barcode guns that strip hyphens/spaces or uppercase inconsistently
    const canonicalTarget = canonicalizeScanCode(parsed.sku);
    if (canonicalTarget.length >= 3) {
      const normalizedSkuMatch = items.find(
        (i) =>
          canonicalizeScanCode(i.sku) === canonicalTarget ||
          (typeof i.barcode === 'string' && canonicalizeScanCode(i.barcode) === canonicalTarget)
      );
      if (normalizedSkuMatch) return normalizedSkuMatch;
    }
  }

  return null;
}

export const INITIAL_INVENTORY_ITEMS: InventoryItem[] = [
  {
    id: 'inv-1',
    sku: 'HVAC-FLT-01',
    name: 'HEPA Air Filter 600x600x50',
    category: 'HVAC Spare Parts',
    quantity: 42,
    minThreshold: 15,
    unitCostEur: 38.5,
    location: 'Warehouse A - Rack 3',
    supplier: 'Carrier & Clim Air France',
    updatedAt: '2026-12-09 10:00',
  },
  {
    id: 'inv-2',
    sku: 'ELEC-BRK-32',
    name: 'Schneider Electric Circuit Breaker 32A C',
    category: 'Electrical',
    quantity: 8,
    minThreshold: 10,
    unitCostEur: 64.2,
    location: 'Warehouse B - Shelf 1',
    supplier: 'Schneider Electric Distribution',
    updatedAt: '2026-12-08 14:20',
  },
  {
    id: 'inv-3',
    sku: 'SAFE-GLV-09',
    name: 'Insulated Electrical Safety Gloves Class 0',
    category: 'Safety & PPE',
    quantity: 24,
    minThreshold: 5,
    unitCostEur: 45.0,
    location: 'Central Depot - Locker 4',
    supplier: 'Securite Direct Pro',
    updatedAt: '2026-12-07 09:15',
  },
  {
    id: 'inv-4',
    sku: 'PLMB-VAL-50',
    name: 'Motorized Ball Valve DN50 PN16',
    category: 'Plumbing',
    quantity: 3,
    minThreshold: 5,
    unitCostEur: 210.0,
    location: 'Warehouse A - Rack 2',
    supplier: 'Danfoss Industrial',
    updatedAt: '2026-12-06 16:00',
  },
  {
    id: 'inv-5',
    sku: 'TOOL-MLT-87',
    name: 'Fluke True-RMS Industrial Multimeter 87V',
    category: 'Tools & Equipment',
    quantity: 6,
    minThreshold: 3,
    unitCostEur: 480.0,
    location: 'Tech Tool Crib',
    supplier: 'Fluke Europe BV',
    updatedAt: '2026-12-05 11:30',
  },
  {
    id: 'inv-6',
    sku: 'HVAC-BELT-A',
    name: 'V-Belt SPA 1200 for Air Handling Unit',
    category: 'HVAC Spare Parts',
    quantity: 18,
    minThreshold: 8,
    unitCostEur: 22.8,
    location: 'Warehouse A - Rack 4',
    supplier: 'Optibelt France',
    updatedAt: '2026-12-04 13:45',
  },
  {
    id: 'inv-7',
    sku: 'ELEC-SEN-02',
    name: 'Pt100 Temperature Sensor Probe 4-20mA',
    category: 'Electrical',
    quantity: 14,
    minThreshold: 6,
    unitCostEur: 85.0,
    location: 'Warehouse B - Shelf 3',
    supplier: 'Endress+Hauser',
    updatedAt: '2026-12-03 09:00',
  },
];

export function computeInventoryStatus(qty: number, min: number): InventoryItemStatus {
  if (qty <= 0) return 'Out of Stock';
  if (qty <= min) return 'Low Stock';
  return 'In Stock';
}

export function formatInventoryTimestamp(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().replace('T', ' ').slice(0, 16);
}

export function buildSeedInventory(tenantId: string, nowMs = Date.now()): InventoryItem[] {
  const updatedAt = formatInventoryTimestamp(nowMs);
  return INITIAL_INVENTORY_ITEMS.map((item) => ({
    ...item,
    tenantId,
    updatedAt: item.updatedAt || updatedAt,
  }));
}

export function buildSeedInventoryMovements(
  tenantId: string,
  nowMs = Date.now()
): InventoryMovement[] {
  return [
    {
      id: 'mov-seed-1',
      tenantId,
      itemId: 'inv-1',
      sku: 'HVAC-FLT-01',
      itemName: 'HEPA Air Filter 600x600x50',
      kind: 'IN',
      delta: 20,
      previousQty: 22,
      newQty: 42,
      reason: 'Monthly HVAC filter replenishment batch',
      workOrderRef: 'PO-2026-814',
      actorName: 'Nadia Benali',
      createdAt: new Date(nowMs - 36 * 3600_000).toISOString(),
    },
    {
      id: 'mov-seed-2',
      tenantId,
      itemId: 'inv-4',
      sku: 'PLMB-VAL-50',
      itemName: 'Motorized Ball Valve DN50 PN16',
      kind: 'OUT',
      delta: -2,
      previousQty: 5,
      newQty: 3,
      reason: 'Dispatched for Chilled Water Riser intervention',
      workOrderRef: 'WO-2026-1092',
      actorName: 'Karim Mansouri',
      createdAt: new Date(nowMs - 18 * 3600_000).toISOString(),
    },
    {
      id: 'mov-seed-3',
      tenantId,
      itemId: 'inv-2',
      sku: 'ELEC-BRK-32',
      itemName: 'Schneider Electric Circuit Breaker 32A C',
      kind: 'OUT',
      delta: -4,
      previousQty: 12,
      newQty: 8,
      reason: 'Switchboard bay B2 preventive replacement',
      workOrderRef: 'WO-2026-1104',
      actorName: 'Marc Lefevre',
      createdAt: new Date(nowMs - 6 * 3600_000).toISOString(),
    },
  ];
}

export function computeInventoryKpis(
  items: InventoryItem[],
  movements: InventoryMovement[] = []
): InventoryKpis {
  let totalUnitsCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let totalValueEur = 0;
  const suppliers = new Set<string>();
  const warehouses = new Set<string>();

  for (const item of items) {
    totalUnitsCount += Math.max(0, item.quantity);
    totalValueEur += Math.max(0, item.quantity) * Math.max(0, item.unitCostEur);
    const sup = item.supplier.trim();
    if (sup) suppliers.add(sup);
    const zone = item.location.split('-')[0]?.trim() || item.location.trim();
    if (zone) warehouses.add(zone);

    const status = computeInventoryStatus(item.quantity, item.minThreshold);
    if (status === 'Low Stock') lowStockCount++;
    if (status === 'Out of Stock') outOfStockCount++;
  }

  return {
    totalItemsCount: items.length,
    totalUnitsCount,
    lowStockCount,
    outOfStockCount,
    alertItemsCount: lowStockCount + outOfStockCount,
    totalValueEur: Math.round(totalValueEur * 100) / 100,
    suppliersCount: suppliers.size,
    warehousesCount: warehouses.size,
    movementsCount: movements.length,
  };
}

export function filterInventoryItems(
  items: InventoryItem[],
  query: string,
  category: InventoryCategory | 'All',
  status: InventoryItemStatus | 'All'
): InventoryItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    const matchQuery =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      item.supplier.toLowerCase().includes(q) ||
      item.location.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q);
    const matchCat = category === 'All' || item.category === category;
    const itemStatus = computeInventoryStatus(item.quantity, item.minThreshold);
    const matchStatus = status === 'All' || itemStatus === status;
    return matchQuery && matchCat && matchStatus;
  });
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildInventoryCsv(items: InventoryItem[]): string {
  const headers = [
    'SKU',
    'Part Name',
    'Category',
    'Quantity',
    'Min Threshold',
    'Status',
    'Unit Cost EUR',
    'Total Value EUR',
    'Location',
    'Supplier',
    'Updated At',
  ];
  const rows = items.map((item) => {
    const status = computeInventoryStatus(item.quantity, item.minThreshold);
    const totalVal = (item.quantity * item.unitCostEur).toFixed(2);
    return [
      item.sku,
      item.name,
      item.category,
      item.quantity,
      item.minThreshold,
      status,
      item.unitCostEur.toFixed(2),
      totalVal,
      item.location,
      item.supplier,
      item.updatedAt,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [headers.join(','), ...rows].join('\n');
}

export interface InventoryValuationItemRow {
  itemId: string;
  sku: string;
  name: string;
  category: string;
  location: string;
  status: InventoryItemStatus;
  currentQty: number;
  minThreshold: number;
  unitCostEur: number;
  valuationEur: number;
  shareOfTotalPct: number;
  unitsIn: number;
  unitsOut: number;
  netAdjust: number;
  dispatchedValueEur: number;
  averageStockUnits: number;
  turnoverRatio: number;
  movementsCount: number;
  lastMovementAt: string | null;
}

export interface InventoryCategoryValuationSummary {
  category: string;
  skuCount: number;
  totalUnits: number;
  totalValueEur: number;
  shareOfTotalPct: number;
  unitsIn: number;
  unitsOut: number;
  dispatchedValueEur: number;
  turnoverRatio: number;
}

export interface InventoryValuationReport {
  generatedAt: string;
  totalSkus: number;
  totalUnits: number;
  totalValuationEur: number;
  totalUnitsIn: number;
  totalUnitsOut: number;
  totalDispatchedValueEur: number;
  overallTurnoverRatio: number;
  lowOrOutCount: number;
  categories: InventoryCategoryValuationSummary[];
  rows: InventoryValuationItemRow[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeInventoryValuationReport(
  items: InventoryItem[],
  movements: InventoryMovement[] = [],
  generatedAt = new Date().toISOString()
): InventoryValuationReport {
  const movementsByItemKey = new Map<string, InventoryMovement[]>();
  for (const mov of movements) {
    const idKey = mov.itemId ? `id:${mov.itemId}` : '';
    const skuKey = mov.sku ? `sku:${mov.sku.trim().toLowerCase()}` : '';
    if (idKey) {
      const list = movementsByItemKey.get(idKey) ?? [];
      list.push(mov);
      movementsByItemKey.set(idKey, list);
    }
    if (skuKey) {
      const list = movementsByItemKey.get(skuKey) ?? [];
      list.push(mov);
      movementsByItemKey.set(skuKey, list);
    }
  }

  let totalUnits = 0;
  let totalValuationEur = 0;
  let totalUnitsIn = 0;
  let totalUnitsOut = 0;
  let totalDispatchedValueEur = 0;
  let totalAverageStockUnits = 0;
  let lowOrOutCount = 0;

  const rawRows: InventoryValuationItemRow[] = items.map((item) => {
    const currentQty = Math.max(0, item.quantity);
    const unitCostEur = Math.max(0, item.unitCostEur);
    const valuationEur = round2(currentQty * unitCostEur);
    const status = computeInventoryStatus(currentQty, item.minThreshold);

    const matchedMap = new Map<string, InventoryMovement>();
    for (const m of movementsByItemKey.get(`id:${item.id}`) ?? []) {
      matchedMap.set(m.id, m);
    }
    for (const m of movementsByItemKey.get(`sku:${item.sku.trim().toLowerCase()}`) ?? []) {
      matchedMap.set(m.id, m);
    }
    const itemMovements = Array.from(matchedMap.values());

    let unitsIn = 0;
    let unitsOut = 0;
    let netAdjust = 0;
    let netDelta = 0;
    let lastMovementAt: string | null = null;

    for (const m of itemMovements) {
      netDelta += m.delta;
      if (m.kind === 'IN') {
        unitsIn += Math.max(0, m.delta);
      } else if (m.kind === 'OUT') {
        unitsOut += Math.abs(m.delta);
      } else {
        netAdjust += m.delta;
      }
      if (!lastMovementAt || m.createdAt > lastMovementAt) {
        lastMovementAt = m.createdAt;
      }
    }

    const estimatedStartQty = Math.max(0, currentQty - netDelta);
    const averageStockUnits =
      estimatedStartQty === 0 && currentQty === 0
        ? unitsOut > 0
          ? round2(Math.max(1, unitsOut))
          : 0
        : round2(Math.max(1, (estimatedStartQty + currentQty) / 2));
    const turnoverRatio =
      averageStockUnits > 0 ? round2(unitsOut / averageStockUnits) : 0;
    const dispatchedValueEur = round2(unitsOut * unitCostEur);

    totalUnits += currentQty;
    totalValuationEur += valuationEur;
    totalUnitsIn += unitsIn;
    totalUnitsOut += unitsOut;
    totalDispatchedValueEur += dispatchedValueEur;
    totalAverageStockUnits += averageStockUnits;
    if (status !== 'In Stock') lowOrOutCount += 1;

    return {
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      location: item.location,
      status,
      currentQty,
      minThreshold: item.minThreshold,
      unitCostEur,
      valuationEur,
      shareOfTotalPct: 0,
      unitsIn,
      unitsOut,
      netAdjust,
      dispatchedValueEur,
      averageStockUnits,
      turnoverRatio,
      movementsCount: itemMovements.length,
      lastMovementAt,
    };
  });

  totalValuationEur = round2(totalValuationEur);
  totalDispatchedValueEur = round2(totalDispatchedValueEur);
  totalAverageStockUnits = round2(totalAverageStockUnits);

  const rows = rawRows
    .map((row) => ({
      ...row,
      shareOfTotalPct:
        totalValuationEur > 0 ? round2((row.valuationEur / totalValuationEur) * 100) : 0,
    }))
    .sort(
      (a, b) =>
        b.valuationEur - a.valuationEur ||
        b.turnoverRatio - a.turnoverRatio ||
        a.sku.localeCompare(b.sku)
    );

  const categoryBuckets = new Map<
    string,
    {
      skuCount: number;
      totalUnits: number;
      totalValueEur: number;
      unitsIn: number;
      unitsOut: number;
      dispatchedValueEur: number;
      avgStockSum: number;
    }
  >();

  for (const row of rows) {
    const cat = row.category || 'Uncategorized';
    const existing = categoryBuckets.get(cat) ?? {
      skuCount: 0,
      totalUnits: 0,
      totalValueEur: 0,
      unitsIn: 0,
      unitsOut: 0,
      dispatchedValueEur: 0,
      avgStockSum: 0,
    };
    existing.skuCount += 1;
    existing.totalUnits += row.currentQty;
    existing.totalValueEur = round2(existing.totalValueEur + row.valuationEur);
    existing.unitsIn += row.unitsIn;
    existing.unitsOut += row.unitsOut;
    existing.dispatchedValueEur = round2(existing.dispatchedValueEur + row.dispatchedValueEur);
    existing.avgStockSum += row.averageStockUnits;
    categoryBuckets.set(cat, existing);
  }

  const categories: InventoryCategoryValuationSummary[] = Array.from(categoryBuckets.entries())
    .map(([category, bucket]) => ({
      category,
      skuCount: bucket.skuCount,
      totalUnits: bucket.totalUnits,
      totalValueEur: bucket.totalValueEur,
      shareOfTotalPct:
        totalValuationEur > 0 ? round2((bucket.totalValueEur / totalValuationEur) * 100) : 0,
      unitsIn: bucket.unitsIn,
      unitsOut: bucket.unitsOut,
      dispatchedValueEur: bucket.dispatchedValueEur,
      turnoverRatio: bucket.avgStockSum > 0 ? round2(bucket.unitsOut / bucket.avgStockSum) : 0,
    }))
    .sort((a, b) => b.totalValueEur - a.totalValueEur || a.category.localeCompare(b.category));

  return {
    generatedAt,
    totalSkus: rows.length,
    totalUnits,
    totalValuationEur,
    totalUnitsIn,
    totalUnitsOut,
    totalDispatchedValueEur,
    overallTurnoverRatio:
      totalAverageStockUnits > 0 ? round2(totalUnitsOut / totalAverageStockUnits) : 0,
    lowOrOutCount,
    categories,
    rows,
  };
}

export function buildInventoryValuationCsv(
  items: InventoryItem[],
  movements: InventoryMovement[] = [],
  generatedAt = new Date().toISOString()
): string {
  const report = computeInventoryValuationReport(items, movements, generatedAt);
  const lines: string[] = [];

  lines.push(
    [
      'Report',
      'Generated At',
      'Total SKUs',
      'Total Units',
      'Total Valuation EUR',
      'Units In',
      'Units Out',
      'Dispatched Value EUR',
      'Overall Turnover Ratio',
      'Low/Out Alerts',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push(
    [
      'Inventory Valuation & Stock Turnover',
      report.generatedAt,
      report.totalSkus,
      report.totalUnits,
      report.totalValuationEur.toFixed(2),
      report.totalUnitsIn,
      report.totalUnitsOut,
      report.totalDispatchedValueEur.toFixed(2),
      report.overallTurnoverRatio.toFixed(2),
      report.lowOrOutCount,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  lines.push('');
  lines.push(
    [
      'Category Summary',
      'SKUs',
      'Total Units',
      'Valuation EUR',
      'Value Share %',
      'Units In',
      'Units Out',
      'Dispatched Value EUR',
      'Turnover Ratio',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  for (const cat of report.categories) {
    lines.push(
      [
        cat.category,
        cat.skuCount,
        cat.totalUnits,
        cat.totalValueEur.toFixed(2),
        cat.shareOfTotalPct.toFixed(1),
        cat.unitsIn,
        cat.unitsOut,
        cat.dispatchedValueEur.toFixed(2),
        cat.turnoverRatio.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push(
    [
      'SKU',
      'Part Name',
      'Category',
      'Location',
      'Status',
      'Current Qty',
      'Min Threshold',
      'Unit Cost EUR',
      'Valuation EUR',
      'Value Share %',
      'Units In',
      'Units Out',
      'Net Adjust',
      'Avg Stock Units',
      'Turnover Ratio',
      'Dispatched Value EUR',
      'Movements',
      'Last Movement',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  for (const row of report.rows) {
    lines.push(
      [
        row.sku,
        row.name,
        row.category,
        row.location,
        row.status,
        row.currentQty,
        row.minThreshold,
        row.unitCostEur.toFixed(2),
        row.valuationEur.toFixed(2),
        row.shareOfTotalPct.toFixed(1),
        row.unitsIn,
        row.unitsOut,
        row.netAdjust,
        row.averageStockUnits.toFixed(2),
        row.turnoverRatio.toFixed(2),
        row.dispatchedValueEur.toFixed(2),
        row.movementsCount,
        row.lastMovementAt ? row.lastMovementAt.slice(0, 16).replace('T', ' ') : '—',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\n');
}
