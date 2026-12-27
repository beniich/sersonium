import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NATIVE_TARGET_IDS } from '../../src/data/ingestionSchemas';
import { SENSORIUM_RUBRIQUES } from '../../src/data/sensoriumCatalog';

let origCwd = '';
let tmpDir = '';
let storeMod: typeof import('./store');
let engineMod: typeof import('./services/ingestionEngine');

const TENANT_A = 'tenant-ingest-test-a';
const TENANT_B = 'tenant-ingest-test-b';

before(async () => {
  origCwd = process.cwd();
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sensorium-ingest-test-'));
  process.chdir(tmpDir);
  storeMod = await import('./store');
  engineMod = await import('./services/ingestionEngine');
  storeMod.resetMemoryCacheForTests();
  await storeMod.withStoreTransaction((tx) => {
    const template = tx.organizations[0];
    tx.organizations.push({
      ...template,
      id: TENANT_A,
      name: 'Ingest Test Org A',
      subscriptionStatus: 'active',
    });
  });
});

after(async () => {
  process.chdir(origCwd);
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('dryRun validates without persisting records or batches', async () => {
  const res = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-1',
    actorName: 'Admin A',
    channel: 'file_import',
    targetId: NATIVE_TARGET_IDS.INVENTORY_ITEMS,
    dryRun: true,
    rows: [
      { payload: { sku: 'TEST-DRY-1', name: 'Filtre test', quantity: 5 } },
      { payload: { sku: 'TEST-DRY-2', name: '', quantity: 2 } },
    ],
  });

  assert.equal(res.batch.status, 'dry_run');
  assert.equal(res.batch.createdCount, 1);
  assert.equal(res.batch.errorCount, 1);

  const batches = await engineMod.listIngestionBatches(TENANT_A);
  assert.equal(batches.length, 0);
});

test('inventory_item upsert honors skip/update policies and inventory_movement adjusts quantity', async () => {
  const createRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-1',
    actorName: 'Admin A',
    channel: 'file_import',
    targetId: NATIVE_TARGET_IDS.INVENTORY_ITEMS,
    rows: [{ payload: { sku: 'INV-UT-01', name: 'Courroie A42', quantity: 10, minThreshold: 3 } }],
  });
  assert.equal(createRes.batch.createdCount, 1);
  assert.equal(createRes.touchedInventory, true);

  const skipRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-1',
    actorName: 'Admin A',
    channel: 'file_import',
    targetId: NATIVE_TARGET_IDS.INVENTORY_ITEMS,
    duplicatePolicy: 'skip',
    rows: [{ payload: { sku: 'INV-UT-01', name: 'Courroie modifiée', quantity: 99 } }],
  });
  assert.equal(skipRes.batch.skippedCount, 1);

  const updateRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-1',
    actorName: 'Admin A',
    channel: 'file_import',
    targetId: NATIVE_TARGET_IDS.INVENTORY_ITEMS,
    duplicatePolicy: 'update',
    rows: [{ payload: { sku: 'INV-UT-01', name: 'Courroie A42 Renforcée', quantity: 14 } }],
  });
  assert.equal(updateRes.batch.updatedCount, 1);

  const moveRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-2',
    actorName: 'Tech A',
    channel: 'field_mobile',
    targetId: NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS,
    rows: [{ payload: { sku: 'INV-UT-01', kind: 'OUT', quantity: 4, workOrderRef: 'WO-100', reason: 'Maintenance' } }],
  });
  assert.equal(moveRes.batch.createdCount, 1);

  const store = await storeMod.loadStore();
  const ws = storeMod.getOrInitTenantWorkspace(store, TENANT_A);
  const item = (ws.inventory ?? []).find((i) => i.sku === 'INV-UT-01');
  assert.ok(item);
  assert.equal(item.quantity, 10);

  const stockRecs = await engineMod.listServiceRecords(TENANT_A, {
    serviceId: 'patrimoine-cafm-gmao-svc-7',
  });
  assert.ok(
    stockRecs.some(
      (r) => r.adapterKind === 'inventory_item' && r.linkedRef === 'INV-UT-01' && r.title.includes('Renforcée')
    )
  );
});

test('cafm_claim creates ticket with SLA and field_intervention links history entry', async () => {
  const claimRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-2',
    actorName: 'Tech A',
    channel: 'field_mobile',
    targetId: NATIVE_TARGET_IDS.CAFM_CLAIMS,
    rows: [
      {
        payload: {
          reference: 'SR-UT-001',
          title: 'Fuite CTA Nord',
          description: 'Condensats débordants sur bac principal.',
          impact: 'high',
          urgency: 'urgent',
        },
      },
    ],
  });
  assert.equal(claimRes.batch.createdCount, 1);
  assert.equal(claimRes.touchedClaims, true);

  const intRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-2',
    actorName: 'Tech A',
    channel: 'field_mobile',
    targetId: NATIVE_TARGET_IDS.FIELD_INTERVENTIONS,
    rows: [
      {
        payload: {
          title: 'Débouchage siphon CTA Nord',
          workOrderRef: 'SR-UT-001',
          kind: 'Corrective',
          outcome: 'Resolved / Compliant',
          actionsTaken: 'Siphon nettoyé et testé.',
        },
      },
    ],
  });
  assert.equal(intRes.batch.createdCount, 1);

  const store = await storeMod.loadStore();
  const ws = storeMod.getOrInitTenantWorkspace(store, TENANT_A);
  const claim = (ws.claims ?? []).find((c) => c.reference === 'SR-UT-001');
  assert.ok(claim);
  assert.ok(claim.slaResolutionDueAt);
  assert.ok(claim.history.some((h) => h.message.includes('Siphon nettoyé')));
});

test('telemetry_reading flags threshold alerts, idempotency blocks duplicates, and generic service isolates tenants', async () => {
  const firstSvc = SENSORIUM_RUBRIQUES[0].services[0];
  const telRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-2',
    actorName: 'Tech A',
    channel: 'api_webhook',
    targetId: NATIVE_TARGET_IDS.TELEMETRY_READINGS,
    rows: [
      {
        idempotencyKey: 'idem-tel-1',
        payload: {
          title: 'Sonde salle serveur',
          metric: 'Température',
          value: 34.5,
          unit: '°C',
          maxThreshold: 28,
        },
      },
    ],
  });
  assert.equal(telRes.batch.createdCount, 1);
  assert.equal(telRes.createdRecords[0]?.severity, 'alert');

  const dupRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-2',
    actorName: 'Tech A',
    channel: 'api_webhook',
    targetId: NATIVE_TARGET_IDS.TELEMETRY_READINGS,
    rows: [
      {
        idempotencyKey: 'idem-tel-1',
        payload: {
          title: 'Sonde salle serveur',
          metric: 'Température',
          value: 34.5,
          unit: '°C',
          maxThreshold: 28,
        },
      },
    ],
  });
  assert.equal(dupRes.batch.skippedCount, 1);
  assert.equal(dupRes.batch.createdCount, 0);

  const svcRes = await engineMod.runIngestionBatch({
    tenantId: TENANT_A,
    actorId: 'u-1',
    actorName: 'Admin A',
    channel: 'file_import',
    targetId: `service:${firstSvc.id}`,
    rows: [{ payload: { title: 'Audit fiche service 1', siteName: 'Campus Paris' } }],
  });
  assert.equal(svcRes.batch.createdCount, 1);
  const createdId = svcRes.createdRecords[0]?.id;
  assert.ok(createdId);

  const recordsA = await engineMod.listServiceRecords(TENANT_A, { serviceId: firstSvc.id });
  assert.ok(recordsA.some((r) => r.id === createdId));

  const recordsB = await engineMod.listServiceRecords(TENANT_B, { serviceId: firstSvc.id });
  assert.equal(recordsB.length, 0);

  const crossDelete = await engineMod.deleteServiceRecord(TENANT_B, createdId, 'attacker');
  assert.equal(crossDelete, false);
});

test('API keys support creation, scope enforcement, authentication, and revocation', async () => {
  const { key, plainKey } = await engineMod.createIngestionApiKey({
    tenantId: TENANT_A,
    label: 'Passerelle GTB',
    allowedTargets: [NATIVE_TARGET_IDS.TELEMETRY_READINGS],
    expiresInDays: 30,
    actorId: 'u-1',
    actorName: 'Admin A',
  });
  assert.ok(plainKey.startsWith('sens_ing_'));
  assert.equal(key.status, 'active');

  const authOk = await engineMod.authenticateIngestionApiKey(plainKey);
  assert.equal(authOk.ok, true);
  if (authOk.ok) {
    assert.equal(authOk.tenantId, TENANT_A);
    assert.equal(engineMod.isTargetAllowedByKey(authOk.key, NATIVE_TARGET_IDS.TELEMETRY_READINGS), true);
    assert.equal(engineMod.isTargetAllowedByKey(authOk.key, NATIVE_TARGET_IDS.INVENTORY_ITEMS), false);
  }

  const revokedOther = await engineMod.revokeIngestionApiKey(TENANT_B, key.id, 'u-b');
  assert.equal(revokedOther, false);

  const revoked = await engineMod.revokeIngestionApiKey(TENANT_A, key.id, 'u-1');
  assert.equal(revoked, true);

  const authAfter = await engineMod.authenticateIngestionApiKey(plainKey);
  assert.equal(authAfter.ok, false);
});
