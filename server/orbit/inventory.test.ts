import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createAppServer } from '../server';
import { flushStore, resetMemoryCacheForTests } from './store';
import { closeKvStore } from './services/redisStore';

const STORE_FILE = path.resolve(process.cwd(), 'data/orchestrator-store.json');

test('Stock & Inventory API: CRUD, stock movements, validation, tenant isolation & persistence', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated request is rejected
    const unauth = await fetch(`${baseUrl}/api/v1/inventory`);
    assert.equal(unauth.status, 401);

    // 2. Register Tenant A
    const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Salma Logistics',
        email: 'salma@stock-a.test',
        password: 'Password!123',
        organizationName: 'Logistics Alpha',
      }),
    });
    assert.equal(regA.status, 201);
    const authA = (await regA.json()) as {
      accessToken: string;
      csrfToken: string;
    };

    const headersA = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authA.accessToken}`,
      'x-csrf-token': authA.csrfToken,
    };

    // 3. Initial /api/state includes seeded inventory & movements
    const stateRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` },
    });
    assert.equal(stateRes.status, 200);
    const stateBody = (await stateRes.json()) as {
      inventory: Array<{ sku: string }>;
      inventoryMovements: Array<{ id: string }>;
    };
    assert.ok(Array.isArray(stateBody.inventory) && stateBody.inventory.length >= 7);
    assert.ok(Array.isArray(stateBody.inventoryMovements) && stateBody.inventoryMovements.length >= 3);

    // 4. Validation error on missing name
    const badCreate = await fetch(`${baseUrl}/api/v1/inventory`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ name: 'X', quantity: 5 }),
    });
    assert.equal(badCreate.status, 400);

    // 5. Create new spare part -> creates item + initial IN movement
    const createRes = await fetch(`${baseUrl}/api/v1/inventory`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        sku: 'VALVE-TH-99',
        name: 'Thermal Valve Actuator',
        category: 'HVAC Spare Parts',
        quantity: 15,
        minThreshold: 5,
        unitCostEur: 95,
        location: 'Warehouse A - Bay 9',
        supplier: 'Siemens Building Tech',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = (await createRes.json()) as {
      item: { id: string; sku: string; quantity: number };
      movements: Array<{ itemId: string; delta: number; kind: string }>;
      kpis: { totalItemsCount: number };
    };
    assert.equal(createdBody.item.sku, 'VALVE-TH-99');
    assert.equal(createdBody.item.quantity, 15);
    assert.equal(createdBody.kpis.totalItemsCount, 8);
    assert.ok(
      createdBody.movements.some(
        (m) => m.itemId === createdBody.item.id && m.delta === 15 && m.kind === 'IN'
      )
    );

    const itemId = createdBody.item.id;

    // 6. Zero adjustment returns 400
    const badAdj = await fetch(`${baseUrl}/api/v1/inventory/${itemId}/adjust`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ delta: 0 }),
    });
    assert.equal(badAdj.status, 400);

    // 7. Adjust stock +5 with work order reference
    const addAdj = await fetch(`${baseUrl}/api/v1/inventory/${itemId}/adjust`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        delta: 5,
        kind: 'IN',
        reason: 'Supplier delivery #884',
        workOrderRef: 'PO-2026-884',
      }),
    });
    assert.equal(addAdj.status, 200);
    const addAdjBody = (await addAdj.json()) as {
      item: { quantity: number };
      movement: { previousQty: number; newQty: number; workOrderRef: string | null };
    };
    assert.equal(addAdjBody.item.quantity, 20);
    assert.equal(addAdjBody.movement.previousQty, 15);
    assert.equal(addAdjBody.movement.newQty, 20);
    assert.equal(addAdjBody.movement.workOrderRef, 'PO-2026-884');

    // 8. Edit item metadata
    const patchRes = await fetch(`${baseUrl}/api/v1/inventory/${itemId}`, {
      method: 'PATCH',
      headers: headersA,
      body: JSON.stringify({
        location: 'Central Depot - Bay 2',
        minThreshold: 6,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = (await patchRes.json()) as {
      item: { location: string; minThreshold: number };
    };
    assert.equal(patchBody.item.location, 'Central Depot - Bay 2');
    assert.equal(patchBody.item.minThreshold, 6);

    // 9. Tenant B isolation check
    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Tenant B Ops',
        email: 'ops@stock-b.test',
        password: 'Password!123',
        organizationName: 'Logistics Beta',
      }),
    });
    assert.equal(regB.status, 201);
    const authB = (await regB.json()) as { accessToken: string };
    const getB = await fetch(`${baseUrl}/api/v1/inventory`, {
      headers: { Authorization: `Bearer ${authB.accessToken}` },
    });
    assert.equal(getB.status, 200);
    const bodyB = (await getB.json()) as { items: Array<{ id: string }> };
    assert.equal(bodyB.items.some((i) => i.id === itemId), false);

    // 10. Cold reload persistence check
    await flushStore();
    resetMemoryCacheForTests();
    const reloadRes = await fetch(`${baseUrl}/api/v1/inventory`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` },
    });
    assert.equal(reloadRes.status, 200);
    const reloadBody = (await reloadRes.json()) as {
      items: Array<{ id: string; quantity: number; location: string }>;
      movements: Array<{ itemId: string; workOrderRef: string | null }>;
    };
    const persisted = reloadBody.items.find((i) => i.id === itemId);
    assert.ok(persisted);
    assert.equal(persisted.quantity, 20);
    assert.equal(persisted.location, 'Central Depot - Bay 2');
    assert.ok(
      reloadBody.movements.some((m) => m.itemId === itemId && m.workOrderRef === 'PO-2026-884')
    );

    // 11. Delete item
    const delRes = await fetch(`${baseUrl}/api/v1/inventory/${itemId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${authA.accessToken}`,
        'x-csrf-token': authA.csrfToken,
      },
    });
    assert.equal(delRes.status, 200);
    const delBody = (await delRes.json()) as {
      ok: boolean;
      items: Array<{ id: string }>;
    };
    assert.equal(delBody.ok, true);
    assert.equal(delBody.items.some((i) => i.id === itemId), false);

    // 12. Stock Settings & QR Config: fetch defaults, update as Owner, verify SKU auto-gen + policy + reload
    const getSettingsRes = await fetch(`${baseUrl}/api/v1/inventory/settings`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` },
    });
    assert.equal(getSettingsRes.status, 200);
    const settingsPayload = (await getSettingsRes.json()) as {
      settings: {
        categories: Array<{ id: string; code: string; name: string; defaultMinThreshold: number; active: boolean; order: number }>;
        warehouses: Array<{ id: string; name: string; bins: string[]; active: boolean }>;
        defaultCategory: string;
        defaultWarehouse: string;
        defaultMinThreshold: number;
        requireWorkOrderOnOut: boolean;
        skuRule: { prefix: string; separator: '-' | '/' | '_'; padLength: number; autoGenerate: boolean };
        qrConfig: {
          payloadMode: 'sku' | 'uri' | 'json';
          errorCorrection: 'L' | 'M' | 'Q' | 'H';
          sizePx: number;
          showName: boolean;
          showSku: boolean;
          showLocation: boolean;
          showCategory: boolean;
          showThreshold: boolean;
          showOrgName: boolean;
          customFooter: string;
        };
      };
      isSuperadmin: boolean;
    };
    assert.equal(settingsPayload.isSuperadmin, true);
    assert.ok(settingsPayload.settings.categories.length >= 5);

    const updatedCats = [
      ...settingsPayload.settings.categories.map((c) =>
        c.name === 'Electrical' ? { ...c, name: 'Electrical & Automation' } : c
      ),
      {
        id: 'cat-custom',
        code: 'PUMP',
        name: 'Industrial Pumps',
        defaultMinThreshold: 4,
        active: true,
        order: 6,
      },
    ];
    const updateSettingsRes = await fetch(`${baseUrl}/api/v1/inventory/settings`, {
      method: 'PUT',
      headers: headersA,
      body: JSON.stringify({
        categories: updatedCats,
        warehouses: settingsPayload.settings.warehouses,
        defaultCategory: 'Industrial Pumps',
        defaultWarehouse: 'Warehouse A - Rack 1',
        defaultMinThreshold: 7,
        requireWorkOrderOnOut: true,
        skuRule: { prefix: 'STK', separator: '-', padLength: 4, autoGenerate: true },
        qrConfig: {
          ...settingsPayload.settings.qrConfig,
          payloadMode: 'json',
          errorCorrection: 'H',
          customFooter: 'Bay QR Verification',
        },
        categoryRenames: [{ from: 'Electrical', to: 'Electrical & Automation' }],
      }),
    });
    assert.equal(updateSettingsRes.status, 200);
    const updatedSettingsBody = (await updateSettingsRes.json()) as {
      settings: { qrConfig: { payloadMode: string; customFooter: string }; requireWorkOrderOnOut: boolean };
      items: Array<{ sku: string; category: string }>;
    };
    assert.equal(updatedSettingsBody.settings.qrConfig.payloadMode, 'json');
    assert.equal(updatedSettingsBody.settings.qrConfig.customFooter, 'Bay QR Verification');
    assert.equal(updatedSettingsBody.settings.requireWorkOrderOnOut, true);
    // Renamed category propagated onto ELEC-BRK-32
    assert.equal(
      updatedSettingsBody.items.find((i) => i.sku === 'ELEC-BRK-32')?.category,
      'Electrical & Automation'
    );

    // 13. Auto-generated SKU respects new category code + padding when sku omitted
    const autoSkuRes = await fetch(`${baseUrl}/api/v1/inventory`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        sku: '',
        name: 'Centrifugal Booster Pump 4kW',
        category: 'Industrial Pumps',
        quantity: 6,
        unitCostEur: 320,
        location: 'Warehouse A - Rack 1',
        supplier: 'Grundfos',
      }),
    });
    assert.equal(autoSkuRes.status, 201);
    const autoSkuBody = (await autoSkuRes.json()) as {
      item: { id: string; sku: string; minThreshold: number };
    };
    assert.match(autoSkuBody.item.sku, /^PUMP-\d{4}$/);

    // 14. requireWorkOrderOnOut blocks OUT movement without workOrderRef
    const blockedOut = await fetch(`${baseUrl}/api/v1/inventory/${autoSkuBody.item.id}/adjust`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ delta: -1, kind: 'OUT' }),
    });
    assert.equal(blockedOut.status, 400);

    // With WO ref succeeds
    const validOut = await fetch(`${baseUrl}/api/v1/inventory/${autoSkuBody.item.id}/adjust`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({ delta: -1, kind: 'OUT', workOrderRef: 'WO-2026-990' }),
    });
    assert.equal(validOut.status, 200);

    // 15. Settings survive cold reload from disk
    await flushStore();
    resetMemoryCacheForTests();
    const stateAfterReload = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${authA.accessToken}` },
    });
    assert.equal(stateAfterReload.status, 200);
    const stateJson = (await stateAfterReload.json()) as {
      inventorySettings: {
        qrConfig: { payloadMode: string; customFooter: string };
        requireWorkOrderOnOut: boolean;
      };
    };
    assert.equal(stateJson.inventorySettings.qrConfig.payloadMode, 'json');
    assert.equal(stateJson.inventorySettings.qrConfig.customFooter, 'Bay QR Verification');
    assert.equal(stateJson.inventorySettings.requireWorkOrderOnOut, true);
  } finally {
    await flushStore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeKvStore();
    resetMemoryCacheForTests();
    if (originalRaw !== null) {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    } else {
      await fs.rm(STORE_FILE, { force: true });
    }
  }
});
