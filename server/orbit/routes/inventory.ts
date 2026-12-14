import express from 'express';
import { getOrInitTenantWorkspace, loadStore } from '../store.ts';
import {
  INVENTORY_CATEGORIES,
  type InventoryCategory,
  type InventoryCategoryConfig,
  type InventoryMovementKind,
  type InventoryQrConfig,
  type InventorySkuRule,
  type InventoryWarehouseConfig,
  computeInventoryKpis,
  normalizeInventorySettings,
} from '../../../src/data/inventoryStock.ts';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/asyncHandler.ts';
import { requireActiveSubscription } from '../middleware/gates.ts';
import {
  adjustInventoryStockInStore,
  createInventoryItemInStore,
  deleteInventoryItemInStore,
  
  resetInventorySettingsInStore,
  updateInventoryItemInStore,
  updateInventorySettingsInStore,
} from '../claimsInventoryStore.ts';

export const inventoryRouter = express.Router();

inventoryRouter.use(authenticateToken, requireTenant, requireActiveSubscription);

const VALID_MOVEMENT_KINDS = new Set<InventoryMovementKind>(['IN', 'OUT', 'ADJUST']);

inventoryRouter.get(
  '/settings',
  authenticateToken,
  requireTenant,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    res.json({
      settings: normalizeInventorySettings(workspace.inventorySettings),
      isSuperadmin: req.auth!.role === 'Owner',
      role: req.auth!.role,
    });
  })
);

inventoryRouter.put(
  '/settings',
  authenticateToken,
  requireTenant,
  requireRole('Owner'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawCategories = Array.isArray(body.categories)
      ? (body.categories as InventoryCategoryConfig[])
      : [];
    const rawWarehouses = Array.isArray(body.warehouses)
      ? (body.warehouses as InventoryWarehouseConfig[])
      : [];

    if (rawCategories.length === 0) {
      res.status(400).json({ error: 'At least one inventory category is required.' });
      return;
    }
    if (rawWarehouses.length === 0) {
      res.status(400).json({ error: 'At least one warehouse is required.' });
      return;
    }

    const defaultCategory =
      typeof body.defaultCategory === 'string' && body.defaultCategory.trim()
        ? body.defaultCategory.trim().slice(0, 64)
        : rawCategories[0]?.name || INVENTORY_CATEGORIES[0];
    const defaultWarehouse =
      typeof body.defaultWarehouse === 'string' && body.defaultWarehouse.trim()
        ? body.defaultWarehouse.trim().slice(0, 100)
        : rawWarehouses[0]?.name || 'Warehouse A';
    const defaultMinThreshold =
      typeof body.defaultMinThreshold === 'number' && Number.isFinite(body.defaultMinThreshold)
        ? Math.max(0, Math.round(body.defaultMinThreshold))
        : 5;
    const requireWorkOrderOnOut = Boolean(body.requireWorkOrderOnOut);

    const skuRule = (body.skuRule ?? {}) as InventorySkuRule;
    const qrConfig = (body.qrConfig ?? {}) as InventoryQrConfig;

    const categoryRenames = Array.isArray(body.categoryRenames)
      ? (body.categoryRenames as Array<{ from?: unknown; to?: unknown }>)
          .filter(
            (r): r is { from: string; to: string } =>
              typeof r?.from === 'string' && typeof r?.to === 'string'
          )
          .slice(0, 30)
      : [];

    const warehouseRenames = Array.isArray(body.warehouseRenames)
      ? (body.warehouseRenames as Array<{ from?: unknown; to?: unknown }>)
          .filter(
            (r): r is { from: string; to: string } =>
              typeof r?.from === 'string' && typeof r?.to === 'string'
          )
          .slice(0, 30)
      : [];

    const result = await updateInventorySettingsInStore(
      req.auth!.tenantId,
      {
        categories: rawCategories,
        warehouses: rawWarehouses,
        defaultCategory,
        defaultWarehouse,
        defaultMinThreshold,
        requireWorkOrderOnOut,
        skuRule,
        qrConfig,
        categoryRenames,
        warehouseRenames,
      },
      req.auth!.name || 'Workspace Owner',
      req.auth!.sub
    );

    res.json({
      settings: result.settings,
      items: result.items,
      movements: result.movements,
      kpis: computeInventoryKpis(result.items, result.movements),
    });
  })
);

inventoryRouter.post(
  '/settings/reset',
  authenticateToken,
  requireTenant,
  requireRole('Owner'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await resetInventorySettingsInStore(
      req.auth!.tenantId,
      req.auth!.name || 'Workspace Owner',
      req.auth!.sub
    );
    res.json({
      settings: result.settings,
      items: result.items,
      movements: result.movements,
      kpis: computeInventoryKpis(result.items, result.movements),
    });
  })
);

inventoryRouter.get(
  '/',
  authenticateToken,
  requireTenant,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const items = workspace.inventory ?? [];
    const movements = workspace.inventoryMovements ?? [];
    res.json({
      items,
      movements,
      settings: normalizeInventorySettings(workspace.inventorySettings),
      kpis: computeInventoryKpis(items, movements),
    });
  })
);

inventoryRouter.post(
  '/',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length < 2 || name.length > 140) {
      res.status(400).json({ error: 'Part name must be between 2 and 140 characters.' });
      return;
    }

    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const settings = normalizeInventorySettings(workspace.inventorySettings);
    const allowedCategories = new Set<string>([
      ...INVENTORY_CATEGORIES,
      ...settings.categories.map((c) => c.name),
    ]);

    const rawCat = typeof body.category === 'string' ? body.category.trim().slice(0, 64) : '';
    const category: InventoryCategory = allowedCategories.has(rawCat)
      ? rawCat
      : settings.defaultCategory || INVENTORY_CATEGORIES[0];

    const qtyRaw = Number(body.quantity);
    const minRaw = Number(body.minThreshold);
    const costRaw = Number(body.unitCostEur);

    const quantity = Number.isFinite(qtyRaw) ? Math.max(0, Math.round(qtyRaw)) : 0;
    const minThreshold = Number.isFinite(minRaw)
      ? Math.max(0, Math.round(minRaw))
      : settings.defaultMinThreshold;
    const unitCostEur = Number.isFinite(costRaw) ? Math.max(0, costRaw) : 0;

    const sku = typeof body.sku === 'string' ? body.sku.trim().slice(0, 32) : '';
    const location =
      typeof body.location === 'string' && body.location.trim()
        ? body.location.trim().slice(0, 100)
        : settings.defaultWarehouse || 'Warehouse A';
    const supplier =
      typeof body.supplier === 'string' && body.supplier.trim()
        ? body.supplier.trim().slice(0, 120)
        : 'General Supplier';

    const result = await createInventoryItemInStore(
      req.auth!.tenantId,
      {
        sku,
        name,
        category,
        quantity,
        minThreshold,
        unitCostEur,
        location,
        supplier,
      },
      req.auth!.name || 'Workspace Operator',
      req.auth!.sub
    );

    res.status(201).json({
      item: result.item,
      items: result.items,
      movements: result.movements,
      kpis: computeInventoryKpis(result.items, result.movements),
    });
  })
);

inventoryRouter.patch(
  '/:id',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const itemId = String(req.params.id || '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const settings = normalizeInventorySettings(workspace.inventorySettings);
    const allowedCategories = new Set<string>([
      ...INVENTORY_CATEGORIES,
      ...settings.categories.map((c) => c.name),
    ]);

    const updates: Parameters<typeof updateInventoryItemInStore>[2] = {};

    if (typeof body.name === 'string') {
      const trimmed = body.name.trim();
      if (trimmed.length < 2 || trimmed.length > 140) {
        res.status(400).json({ error: 'Part name must be between 2 and 140 characters.' });
        return;
      }
      updates.name = trimmed;
    }
    if (typeof body.sku === 'string' && body.sku.trim()) {
      updates.sku = body.sku.trim().slice(0, 32);
    }
    if (typeof body.category === 'string' && allowedCategories.has(body.category.trim())) {
      updates.category = body.category.trim();
    }
    if (typeof body.quantity === 'number' && Number.isFinite(body.quantity)) {
      updates.quantity = Math.max(0, Math.round(body.quantity));
    }
    if (typeof body.minThreshold === 'number' && Number.isFinite(body.minThreshold)) {
      updates.minThreshold = Math.max(0, Math.round(body.minThreshold));
    }
    if (typeof body.unitCostEur === 'number' && Number.isFinite(body.unitCostEur)) {
      updates.unitCostEur = Math.max(0, body.unitCostEur);
    }
    if (typeof body.location === 'string' && body.location.trim()) {
      updates.location = body.location.trim().slice(0, 100);
    }
    if (typeof body.supplier === 'string' && body.supplier.trim()) {
      updates.supplier = body.supplier.trim().slice(0, 120);
    }

    const result = await updateInventoryItemInStore(
      req.auth!.tenantId,
      itemId,
      updates,
      req.auth!.name || 'Workspace Operator',
      req.auth!.sub
    );

    if (!result.item) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }

    res.json({
      item: result.item,
      items: result.items,
      movements: result.movements,
      kpis: computeInventoryKpis(result.items, result.movements),
    });
  })
);

inventoryRouter.post(
  '/:id/adjust',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const itemId = String(req.params.id || '').trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawDelta = Number(body.delta);

    if (!Number.isFinite(rawDelta) || Math.round(rawDelta) === 0) {
      res.status(400).json({ error: 'Stock adjustment delta must be a non-zero integer.' });
      return;
    }

    const delta = Math.round(rawDelta);
    const kind =
      typeof body.kind === 'string' && VALID_MOVEMENT_KINDS.has(body.kind as InventoryMovementKind)
        ? (body.kind as InventoryMovementKind)
        : undefined;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : undefined;
    const workOrderRef =
      typeof body.workOrderRef === 'string' && body.workOrderRef.trim()
        ? body.workOrderRef.trim().slice(0, 48)
        : null;

    const store = await loadStore();
    const workspace = getOrInitTenantWorkspace(store, req.auth!.tenantId);
    const settings = normalizeInventorySettings(workspace.inventorySettings);
    const isOut = kind === 'OUT' || (!kind && delta < 0);
    if (settings.requireWorkOrderOnOut && isOut && !workOrderRef) {
      res.status(400).json({
        error: 'Work order / PO reference is required for stock OUT movements.',
      });
      return;
    }

    const result = await adjustInventoryStockInStore(
      req.auth!.tenantId,
      itemId,
      { delta, kind, reason, workOrderRef },
      req.auth!.name || 'Workspace Operator',
      req.auth!.sub
    );

    if (!result.item || !result.movement) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }

    res.json({
      item: result.item,
      movement: result.movement,
      items: result.items,
      movements: result.movements,
      kpis: computeInventoryKpis(result.items, result.movements),
    });
  })
);

inventoryRouter.delete(
  '/:id',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const itemId = String(req.params.id || '').trim();
    const result = await deleteInventoryItemInStore(
      req.auth!.tenantId,
      itemId,
      req.auth!.sub
    );
    if (!result.deleted) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }

    res.json({
      ok: true,
      items: result.items,
      movements: result.movements,
      kpis: computeInventoryKpis(result.items, result.movements),
    });
  })
);
