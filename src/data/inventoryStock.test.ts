import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultInventorySettings,
  buildInventoryCsv,
  buildInventoryQrPayload,
  buildInventoryValuationCsv,
  buildSeedInventory,
  buildSeedInventoryMovements,
  computeInventoryKpis,
  computeInventoryStatus,
  computeInventoryValuationReport,
  filterInventoryItems,
  findInventoryItemByScan,
  generateNextSku,
  normalizeBarcodeInput,
  normalizeInventorySettings,
  parseScannedQrPayload,
} from './inventoryStock';

test('computeInventoryStatus categorizes In Stock, Low Stock, and Out of Stock accurately', () => {
  assert.equal(computeInventoryStatus(0, 5), 'Out of Stock');
  assert.equal(computeInventoryStatus(-2, 5), 'Out of Stock');
  assert.equal(computeInventoryStatus(5, 5), 'Low Stock');
  assert.equal(computeInventoryStatus(3, 5), 'Low Stock');
  assert.equal(computeInventoryStatus(6, 5), 'In Stock');
});

test('buildSeedInventory attaches tenantId and computes accurate KPIs', () => {
  const items = buildSeedInventory('org-test');
  const movements = buildSeedInventoryMovements('org-test');
  assert.ok(items.length >= 7);
  assert.ok(items.every((item) => item.tenantId === 'org-test'));

  const kpis = computeInventoryKpis(items, movements);
  assert.equal(kpis.totalItemsCount, items.length);
  assert.equal(kpis.alertItemsCount, kpis.lowStockCount + kpis.outOfStockCount);
  assert.ok(kpis.totalValueEur > 0);
  assert.equal(kpis.movementsCount, movements.length);
});

test('filterInventoryItems filters by query, category, and stock status', () => {
  const items = buildSeedInventory('org-test');
  const hvacMatches = filterInventoryItems(items, 'HEPA', 'HVAC Spare Parts', 'In Stock');
  assert.equal(hvacMatches.length, 1);
  assert.equal(hvacMatches[0].sku, 'HVAC-FLT-01');

  const lowStockMatches = filterInventoryItems(items, '', 'All', 'Low Stock');
  assert.ok(lowStockMatches.length >= 2);
});

test('buildInventoryCsv neutralizes spreadsheet formulas and formats quotes safely', () => {
  const items = buildSeedInventory('org-test');
  items[0] = { ...items[0], name: '=HYPERLINK("bad"), Valve "Pro"' };
  const csv = buildInventoryCsv(items);
  assert.ok(csv.startsWith('SKU,Part Name,Category'));
  assert.ok(csv.includes('"\'=HYPERLINK(""bad""), Valve ""Pro"""'));
});

test('normalizeInventorySettings preserves custom rules and sanitizes bounds', () => {
  const defaults = buildDefaultInventorySettings('2026-12-10T10:00:00.000Z');
  assert.equal(defaults.categories.length, 5);
  assert.equal(defaults.warehouses.length, 4);
  assert.equal(defaults.qrConfig.payloadMode, 'uri');

  const normalized = normalizeInventorySettings({
    defaultMinThreshold: -10,
    skuRule: { prefix: 'stk-9!', separator: '_', padLength: 10, autoGenerate: true },
    qrConfig: {
      payloadMode: 'json',
      errorCorrection: 'H',
      sizePx: 999,
      showName: true,
      showSku: true,
      showLocation: false,
      showCategory: true,
      showThreshold: true,
      showOrgName: false,
      customFooter: 'Bay Scan',
    },
  });

  assert.equal(normalized.defaultMinThreshold, 0);
  assert.equal(normalized.skuRule.prefix, 'STK9');
  assert.equal(normalized.skuRule.separator, '_');
  assert.equal(normalized.skuRule.padLength, 6);
  assert.equal(normalized.qrConfig.payloadMode, 'json');
  assert.equal(normalized.qrConfig.sizePx, 320);
  assert.equal(normalized.qrConfig.showLocation, false);
});

test('generateNextSku builds unique incremented SKUs honoring prefix, separator, and padding', () => {
  const items = buildSeedInventory('org-test');
  const nextSku = generateNextSku(
    items,
    { prefix: 'STK', separator: '-', padLength: 4, autoGenerate: true },
    'HVAC'
  );
  assert.equal(nextSku, 'HVAC-0008');

  const customNext = generateNextSku(
    [...items, { sku: 'STK_0008' }],
    { prefix: 'STK', separator: '_', padLength: 4, autoGenerate: true }
  );
  assert.equal(customNext, 'STK_0009');
});

test('buildInventoryQrPayload, parseScannedQrPayload, and findInventoryItemByScan round-trip all 3 formats', () => {
  const items = buildSeedInventory('org-test');
  const target = items[0];

  const uriPayload = buildInventoryQrPayload(target, { payloadMode: 'uri' }, 'https://cafm.example.com');
  assert.equal(uriPayload, 'https://cafm.example.com/?stockSku=HVAC-FLT-01');
  assert.equal(findInventoryItemByScan(items, uriPayload)?.id, target.id);

  const jsonPayload = buildInventoryQrPayload(target, { payloadMode: 'json' });
  assert.equal(findInventoryItemByScan(items, jsonPayload)?.id, target.id);

  const skuPayload = buildInventoryQrPayload(target, { payloadMode: 'sku' });
  assert.equal(skuPayload, 'HVAC-FLT-01');
  assert.equal(findInventoryItemByScan(items, `SKU:${skuPayload}`)?.id, target.id);
  assert.equal(parseScannedQrPayload('  ').sku, null);
  assert.equal(findInventoryItemByScan(items, 'NON-EXISTENT-SKU'), null);
});

test('legacy barcode scanner normalization strips AIM headers, wedge prefixes, and matches hyphenless SKUs and item barcodes', () => {
  const items = buildSeedInventory('org-test');
  items[1] = { ...items[1], barcode: '3760123456789' };

  const aimNormalized = normalizeBarcodeInput('\u0002]C1HVACFLT01\r\n');
  assert.equal(aimNormalized.strippedPrefix, ']C1');
  assert.equal(aimNormalized.normalized, 'HVACFLT01');

  assert.equal(findInventoryItemByScan(items, ']C1HVACFLT01')?.sku, 'HVAC-FLT-01');
  assert.equal(findInventoryItemByScan(items, 'CODE128:ELEC-BRK-32')?.sku, 'ELEC-BRK-32');
  assert.equal(findInventoryItemByScan(items, ']E03760123456789')?.sku, 'ELEC-BRK-32');

  // Respect stripSymbologyPrefix: false when disabled by operator
  assert.equal(
    findInventoryItemByScan(items, ']C1HVAC-FLT-01', { stripSymbologyPrefix: false }),
    null
  );
});

test('computeInventoryValuationReport & buildInventoryValuationCsv compute accurate valuation, turnover ratio, and category rollups', () => {
  const items = buildSeedInventory('org-test');
  const movements = buildSeedInventoryMovements('org-test', Date.UTC(2026, 11, 10, 12, 0, 0));
  const report = computeInventoryValuationReport(items, movements, '2026-12-10T12:00:00.000Z');

  assert.equal(report.totalSkus, items.length);
  assert.equal(report.totalUnitsIn, 20);
  assert.equal(report.totalUnitsOut, 6);
  assert.ok(report.totalValuationEur > 0);
  assert.ok(report.totalDispatchedValueEur > 0);
  assert.ok(report.categories.length >= 4);

  // PLMB-VAL-50: currentQty=3, movement OUT -2 -> start=5, avg=4, turnover = 2 / 4 = 0.50
  const plmbRow = report.rows.find((r) => r.sku === 'PLMB-VAL-50');
  assert.ok(plmbRow);
  assert.equal(plmbRow.valuationEur, 630);
  assert.equal(plmbRow.unitsOut, 2);
  assert.equal(plmbRow.averageStockUnits, 4);
  assert.equal(plmbRow.turnoverRatio, 0.5);
  assert.equal(plmbRow.dispatchedValueEur, 420);

  // Formula-injection safety in valuation CSV
  const poisoned = [...items];
  poisoned[0] = { ...poisoned[0], name: '=SUM(A1:A5)' };
  const csv = buildInventoryValuationCsv(poisoned, movements, '2026-12-10T12:00:00.000Z');
  assert.ok(csv.includes('Inventory Valuation & Stock Turnover'));
  assert.ok(csv.includes('Category Summary,SKUs,Total Units'));
  assert.ok(csv.includes("'=SUM(A1:A5)"));
});
