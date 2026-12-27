import test from 'node:test';
import assert from 'node:assert/strict';
import { SENSORIUM_RUBRIQUES, SENSORIUM_TOTAL_SERVICES } from './sensoriumCatalog';
import {
  NATIVE_TARGET_IDS,
  autoMapColumns,
  buildErrorsCsv,
  buildTemplateCsv,
  canSubmitFieldRole,
  escapeCsvCell,
  getNativeIngestionSchemas,
  isAdminRole,
  listIngestionTargets,
  recordsToCsv,
  resolveIngestionSchema,
  validateAndNormalizeRow,
  type ServiceRecord,
} from './ingestionSchemas';

test('resolves all 6 native schemas and all 128 catalog services', () => {
  const natives = getNativeIngestionSchemas();
  assert.equal(natives.length, 6);
  for (const id of Object.values(NATIVE_TARGET_IDS)) {
    const schema = resolveIngestionSchema(id);
    assert.ok(schema, `Missing native schema for ${id}`);
    assert.ok(schema.fields.length >= 4);
  }

  let serviceCount = 0;
  for (const rub of SENSORIUM_RUBRIQUES) {
    for (const svc of rub.services) {
      serviceCount += 1;
      const schema = resolveIngestionSchema(`service:${svc.id}`);
      assert.ok(schema, `Missing schema for service:${svc.id}`);
      assert.equal(schema.serviceId, svc.id);
      assert.equal(schema.rubriqueId, rub.id);
      assert.equal(schema.adapterKind, 'generic_service');
    }
  }
  assert.equal(serviceCount, SENSORIUM_TOTAL_SERVICES);

  const targets = listIngestionTargets();
  assert.equal(targets.length, 6 + SENSORIUM_TOTAL_SERVICES);
});

test('autoMapColumns matches accented French aliases and avoids duplicate header reuse', () => {
  const schema = resolveIngestionSchema(NATIVE_TARGET_IDS.INVENTORY_ITEMS)!;
  const headers = ['Code', 'Désignation', 'Quantité', 'Seuil min', 'Prix unitaire', 'Magasin'];
  const mapping = autoMapColumns(headers, schema);
  assert.equal(mapping.sku, 'Code');
  assert.equal(mapping.name, 'Désignation');
  assert.equal(mapping.quantity, 'Quantité');
  assert.equal(mapping.minThreshold, 'Seuil min');
  assert.equal(mapping.unitCostEur, 'Prix unitaire');
  assert.equal(mapping.location, 'Magasin');
});

test('validateAndNormalizeRow enforces required fields, numeric parsing, and bounds', () => {
  const schema = resolveIngestionSchema(NATIVE_TARGET_IDS.INVENTORY_ITEMS)!;

  const ok = validateAndNormalizeRow(
    schema,
    { sku: 'FLT-01', name: 'Filtre F7', quantity: '12', unitCostEur: '38,5' },
    0
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized.quantity, 12);
  assert.equal(ok.normalized.unitCostEur, 38.5);

  const bad = validateAndNormalizeRow(
    schema,
    { sku: 'FLT-02', name: '', quantity: '-5' },
    1
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.field === 'name'));
  assert.ok(bad.errors.some((e) => e.field === 'quantity'));
});

test('escapeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.ok(escapeCsvCell('=CMD()').startsWith("'="));
  assert.ok(escapeCsvCell('+1+1').startsWith("'+"));
  assert.ok(escapeCsvCell('-2*3').startsWith("'-"));
  assert.ok(escapeCsvCell('@SUM(A1)').startsWith("'@"));
  assert.ok(escapeCsvCell('a;b').includes('"a;b"'));
});

test('CSV templates, error exports, and record exports include UTF-8 BOM and sanitize formulas', () => {
  const schema = resolveIngestionSchema(NATIVE_TARGET_IDS.INVENTORY_ITEMS)!;
  const tpl = buildTemplateCsv(schema, ';');
  assert.ok(tpl.startsWith('\uFEFF'));
  assert.ok(tpl.includes('sku;name;'));

  const errCsv = buildErrorsCsv(
    [{ rowIndex: 0, field: 'name', message: '=BAD', raw: { name: '+evil' } }],
    ';'
  );
  assert.ok(errCsv.startsWith('\uFEFF'));
  assert.ok(errCsv.includes("'=BAD"));
  assert.ok(errCsv.includes("'+evil"));

  const sampleRecord: ServiceRecord = {
    id: 'rec-1',
    tenantId: 't-1',
    targetId: NATIVE_TARGET_IDS.TELEMETRY_READINGS,
    adapterKind: 'telemetry_reading',
    serviceId: null,
    rubriqueId: null,
    title: '=HYPERLINK("http://x")',
    siteName: 'Site A',
    building: 'B1',
    floor: 'RDC',
    assetTag: 'AST-1',
    recordedAt: '2026-12-19T10:00:00Z',
    recordedBy: 'Alice',
    recordedById: 'u-1',
    sourceChannel: 'field_mobile',
    batchId: null,
    idempotencyKey: null,
    payload: { value: 42 },
    attachments: [],
    location: null,
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
  };
  const recCsv = recordsToCsv([sampleRecord], ';');
  assert.ok(recCsv.includes("'=HYPERLINK"));
});

test('RBAC role helpers distinguish Admin, Field submitter, and Viewer', () => {
  assert.equal(isAdminRole('Owner'), true);
  assert.equal(isAdminRole('Admin'), true);
  assert.equal(isAdminRole('Operator'), false);
  assert.equal(isAdminRole('Member'), false);
  assert.equal(isAdminRole('Viewer'), false);

  assert.equal(canSubmitFieldRole('Owner'), true);
  assert.equal(canSubmitFieldRole('Admin'), true);
  assert.equal(canSubmitFieldRole('Operator'), true);
  assert.equal(canSubmitFieldRole('Member'), true);
  assert.equal(canSubmitFieldRole('Viewer'), false);
  assert.equal(canSubmitFieldRole(null), false);
});
