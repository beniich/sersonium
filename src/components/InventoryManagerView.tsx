import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Box,
  Check,
  DollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  ScanLine,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  UploadCloud,
  Warehouse,
  X,
} from 'lucide-react';
import {
  INVENTORY_CATEGORIES,
  buildDefaultInventorySettings,
  buildInventoryCsv,
  computeInventoryKpis,
  computeInventoryStatus,
  filterInventoryItems,
  findInventoryItemByScan,
  generateNextSku,
  type InventoryCategory,
  type InventoryItem,
  type InventoryItemStatus,
  type InventoryMovement,
  type InventoryMovementKind,
  type InventorySettings,
} from '../data/inventoryStock';
import type { OrgMember } from '../data/organizations';
import { inventoryApi } from '../services/apiClient';
import {
  downloadInventoryValuationCsv,
  downloadInventoryValuationPdf,
} from '../utils/inventoryReports';
import { InventoryQrModal } from './InventoryQrModal';
import { InventoryQrScannerModal } from './InventoryQrScannerModal';

interface InventoryManagerViewProps {
  items: InventoryItem[];
  movements: InventoryMovement[];
  settings?: InventorySettings;
  currentUser: OrgMember | null;
  organizationName?: string;
  initialScannedSku?: string | null;
  onConsumeInitialScannedSku?: () => void;
  initialOpenScanner?: boolean;
  onConsumeInitialOpenScanner?: () => void;
  initialOpenPrintSheet?: boolean;
  onConsumeInitialOpenPrintSheet?: () => void;
  onOpenSettings?: () => void;
  onOpenIngestion?: (targetId: string, mode?: 'import' | 'field') => void;
  onItemsChange: (items: InventoryItem[]) => void;
  onMovementsChange: (movements: InventoryMovement[]) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
  onAuthError?: (status: number, message: string) => boolean;
}

type InventorySubTab = 'register' | 'movements';

export function InventoryManagerView({
  items,
  movements,
  settings: propSettings,
  currentUser,
  organizationName = 'SENSORIUM CAFM',
  initialScannedSku = null,
  onConsumeInitialScannedSku,
  initialOpenScanner = false,
  onConsumeInitialOpenScanner,
  initialOpenPrintSheet = false,
  onConsumeInitialOpenPrintSheet,
  onOpenSettings,
  onOpenIngestion,
  onItemsChange,
  onMovementsChange,
  onNotify,
  onAuthError,
}: InventoryManagerViewProps) {
  const settings = useMemo(
    () => propSettings ?? buildDefaultInventorySettings(),
    [propSettings]
  );

  const [subTab, setSubTab] = useState<InventorySubTab>('register');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<InventoryCategory | 'All'>('All');
  const [selectedStatus, setSelectedStatus] = useState<InventoryItemStatus | 'All'>('All');
  const [movementSearch, setMovementSearch] = useState('');

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  // QR Label / Sheet & Scanner modal states
  const [qrModalState, setQrModalState] = useState<{
    mode: 'single' | 'sheet';
    item: InventoryItem | null;
  } | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerInitialItem, setScannerInitialItem] = useState<InventoryItem | null>(null);

  // Add / Edit Item Modal state
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<InventoryCategory>('HVAC Spare Parts');
  const [formQuantity, setFormQuantity] = useState('20');
  const [formMinThreshold, setFormMinThreshold] = useState('5');
  const [formUnitCost, setFormUnitCost] = useState('50.00');
  const [formLocation, setFormLocation] = useState('Warehouse A');
  const [formSupplier, setFormSupplier] = useState('Default Supplier');

  // Stock Movement Modal state
  const [movementTarget, setMovementTarget] = useState<InventoryItem | null>(null);
  const [movementKind, setMovementKind] = useState<InventoryMovementKind>('IN');
  const [movementQty, setMovementQty] = useState('5');
  const [movementReason, setMovementReason] = useState('');
  const [movementWoRef, setMovementWoRef] = useState('');
  const [isSavingMovement, setIsSavingMovement] = useState(false);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of settings.categories) {
      if (c.active) set.add(c.name);
    }
    if (set.size === 0) {
      for (const fallback of INVENTORY_CATEGORIES) set.add(fallback);
    }
    for (const item of items) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [settings.categories, items]);

  const warehouseOptions = useMemo(() => {
    const out: string[] = [];
    for (const wh of settings.warehouses) {
      if (!wh.active) continue;
      out.push(wh.name);
      for (const bin of wh.bins) {
        out.push(`${wh.name} · ${bin}`);
      }
    }
    return out;
  }, [settings.warehouses]);

  const filteredItems = useMemo(
    () => filterInventoryItems(items, searchQuery, selectedCategory, selectedStatus),
    [items, searchQuery, selectedCategory, selectedStatus]
  );

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter(
      (m) =>
        m.sku.toLowerCase().includes(q) ||
        m.itemName.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q) ||
        m.actorName.toLowerCase().includes(q) ||
        (m.workOrderRef ?? '').toLowerCase().includes(q)
    );
  }, [movements, movementSearch]);

  const kpis = useMemo(() => computeInventoryKpis(items, movements), [items, movements]);

  // Keep selectedIds pruned to existing items
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(items.map((i) => i.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  // Deep-link ?stockSku=... or external QR scan handler
  useEffect(() => {
    if (!initialScannedSku) return;
    if (items.length === 0) return;
    const found = findInventoryItemByScan(items, initialScannedSku);
    if (found) {
      setScannerInitialItem(found);
      setIsScannerOpen(true);
    } else {
      setScannerInitialItem(null);
      setIsScannerOpen(true);
      onNotify('error', `Scanned code "${initialScannedSku}" did not match any stock item.`);
    }
    onConsumeInitialScannedSku?.();
  }, [initialScannedSku, items, onConsumeInitialScannedSku, onNotify]);

  useEffect(() => {
    if (!initialOpenScanner) return;
    setScannerInitialItem(null);
    setIsScannerOpen(true);
    onConsumeInitialOpenScanner?.();
  }, [initialOpenScanner, onConsumeInitialOpenScanner]);

  useEffect(() => {
    if (!initialOpenPrintSheet) return;
    setQrModalState({ mode: 'sheet', item: items[0] ?? null });
    onConsumeInitialOpenPrintSheet?.();
  }, [initialOpenPrintSheet, items, onConsumeInitialOpenPrintSheet]);

  const handleApiError = (err: unknown, fallback: string) => {
    const errObj = err as { status?: number; message?: string };
    const message = errObj?.message || fallback;
    if (errObj?.status && onAuthError?.(errObj.status, message)) {
      return;
    }
    onNotify('error', message);
  };

  const resolveCategoryThreshold = (categoryName: string): number => {
    const cfg = settings.categories.find(
      (c) => c.name.toLowerCase() === categoryName.toLowerCase()
    );
    return cfg ? cfg.defaultMinThreshold : settings.defaultMinThreshold;
  };

  const autoSkuPreview = useMemo(() => {
    if (!settings.skuRule.autoGenerate) return '';
    const catCfg = settings.categories.find(
      (c) => c.name.toLowerCase() === formCategory.toLowerCase()
    );
    return generateNextSku(items, settings.skuRule, catCfg?.code);
  }, [items, settings, formCategory]);

  const openCreateModal = () => {
    const defaultCat = availableCategories[0] ?? 'HVAC Spare Parts';
    setEditingItem(null);
    setFormSku('');
    setFormName('');
    setFormCategory(defaultCat);
    setFormQuantity('20');
    setFormMinThreshold(String(resolveCategoryThreshold(defaultCat)));
    setFormUnitCost('50.00');
    setFormLocation(settings.defaultWarehouse || 'Warehouse A');
    setFormSupplier('Default Supplier');
    setIsItemModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setFormSku(item.sku);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormQuantity(String(item.quantity));
    setFormMinThreshold(String(item.minThreshold));
    setFormUnitCost(item.unitCostEur.toFixed(2));
    setFormLocation(item.location);
    setFormSupplier(item.supplier);
    setIsItemModalOpen(true);
  };

  const openMovementModal = (item: InventoryItem, defaultKind: InventoryMovementKind = 'IN') => {
    setMovementTarget(item);
    setMovementKind(defaultKind);
    setMovementQty(defaultKind === 'OUT' ? '1' : '5');
    setMovementReason('');
    setMovementWoRef('');
  };

  const handleQuickAdjust = async (item: InventoryItem, delta: number) => {
    if (delta < 0 && item.quantity === 0) {
      onNotify('error', `${item.sku} is already at 0 units.`);
      return;
    }
    if (delta < 0 && settings.requireWorkOrderOnOut) {
      openMovementModal(item, 'OUT');
      return;
    }
    setBusyItemId(item.id);
    try {
      const res = await inventoryApi.adjust(item.id, {
        delta,
        kind: delta > 0 ? 'IN' : 'OUT',
        reason:
          delta > 0
            ? `Quick restock (+${delta}) by ${currentUser?.name ?? 'Operator'}`
            : `Quick issue (${delta}) by ${currentUser?.name ?? 'Operator'}`,
      });
      onItemsChange(res.items);
      onMovementsChange(res.movements);
      onNotify('success', `${item.sku} stock updated to ${res.item.quantity} units.`);
    } catch (err) {
      handleApiError(err, 'Failed to adjust stock quantity.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = formName.trim();
    if (name.length < 2) {
      onNotify('error', 'Part name must be at least 2 characters.');
      return;
    }

    const quantity = Math.max(0, Number.parseInt(formQuantity, 10) || 0);
    const minThreshold = Math.max(0, Number.parseInt(formMinThreshold, 10) || 0);
    const unitCostEur = Math.max(0, Number.parseFloat(formUnitCost) || 0);
    const sku = formSku.trim().toUpperCase();
    const location = formLocation.trim() || settings.defaultWarehouse || 'Warehouse A';
    const supplier = formSupplier.trim() || 'General Supplier';

    setIsSavingItem(true);
    try {
      if (editingItem) {
        const res = await inventoryApi.update(editingItem.id, {
          sku: sku || editingItem.sku,
          name,
          category: formCategory,
          quantity,
          minThreshold,
          unitCostEur,
          location,
          supplier,
        });
        onItemsChange(res.items);
        onMovementsChange(res.movements);
        onNotify('success', `Updated ${res.item.name} (${res.item.sku}).`);
      } else {
        const res = await inventoryApi.create({
          sku,
          name,
          category: formCategory,
          quantity,
          minThreshold,
          unitCostEur,
          location,
          supplier,
        });
        onItemsChange(res.items);
        onMovementsChange(res.movements);
        onNotify('success', `Added ${res.item.name} (${res.item.sku}) to stock register.`);
      }
      setIsItemModalOpen(false);
      setEditingItem(null);
    } catch (err) {
      handleApiError(err, 'Unable to save inventory item.');
    } finally {
      setIsSavingItem(false);
    }
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementTarget) return;
    const rawQty = Number.parseInt(movementQty, 10);
    if (!Number.isFinite(rawQty) || rawQty === 0) {
      onNotify('error', 'Please enter a non-zero quantity.');
      return;
    }
    if (
      movementKind === 'OUT' &&
      settings.requireWorkOrderOnOut &&
      !movementWoRef.trim()
    ) {
      onNotify(
        'error',
        'A Work Order reference (e.g. WO-2026-101) is required for OUT movements.'
      );
      return;
    }

    const delta =
      movementKind === 'OUT'
        ? -Math.abs(rawQty)
        : movementKind === 'IN'
          ? Math.abs(rawQty)
          : rawQty;

    setIsSavingMovement(true);
    try {
      const res = await inventoryApi.adjust(movementTarget.id, {
        delta,
        kind: movementKind,
        reason:
          movementReason.trim() ||
          (movementKind === 'OUT'
            ? 'Issued for CAFM maintenance'
            : movementKind === 'IN'
              ? 'Warehouse stock replenishment'
              : 'Physical inventory count adjustment'),
        workOrderRef: movementWoRef.trim() || null,
      });
      onItemsChange(res.items);
      onMovementsChange(res.movements);
      setMovementTarget(null);
      onNotify(
        'success',
        `Logged ${movementKind} movement for ${res.item.sku} (new qty: ${res.item.quantity}).`
      );
    } catch (err) {
      handleApiError(err, 'Failed to record stock movement.');
    } finally {
      setIsSavingMovement(false);
    }
  };

  const handleDeleteItem = async (item: InventoryItem) => {
    if (confirmDeleteId !== item.id) {
      setConfirmDeleteId(item.id);
      return;
    }
    setBusyItemId(item.id);
    try {
      const res = await inventoryApi.remove(item.id);
      onItemsChange(res.items);
      onMovementsChange(res.movements);
      setConfirmDeleteId(null);
      onNotify('success', `Removed ${item.name} (${item.sku}) from stock register.`);
    } catch (err) {
      handleApiError(err, 'Failed to delete inventory item.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = buildInventoryCsv(filteredItems);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fieldnote-stock-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('success', `Exported ${filteredItems.length} stock items to CSV.`);
  };

  const handleExportValuationCsv = () => {
    const scopeItems = hasActiveFilters ? filteredItems : items;
    if (scopeItems.length === 0) {
      onNotify('error', 'No inventory items available to generate valuation report.');
      return;
    }
    const report = downloadInventoryValuationCsv(scopeItems, movements);
    onNotify(
      'success',
      `Exported Valuation & Turnover CSV (${report.totalSkus} SKUs · ${report.totalValuationEur.toLocaleString('en-US', { style: 'currency', currency: 'EUR' })} · ${report.overallTurnoverRatio.toFixed(2)}x turnover).`
    );
  };

  const handleExportValuationPdf = () => {
    const scopeItems = hasActiveFilters ? filteredItems : items;
    if (scopeItems.length === 0) {
      onNotify('error', 'No inventory items available to generate valuation PDF.');
      return;
    }
    const report = downloadInventoryValuationPdf(scopeItems, movements, organizationName);
    onNotify(
      'success',
      `Generated Valuation & Turnover PDF (${report.totalSkus} SKUs · ${report.totalValuationEur.toLocaleString('en-US', { style: 'currency', currency: 'EUR' })} · ${report.overallTurnoverRatio.toFixed(2)}x turnover).`
    );
  };

  const sheetItems = useMemo(() => {
    if (selectedIds.size > 0) {
      return items.filter((i) => selectedIds.has(i.id));
    }
    return filteredItems;
  }, [items, filteredItems, selectedIds]);

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((i) => selectedIds.has(i.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredItems.map((i) => i.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const projectedQty = useMemo(() => {
    if (!movementTarget) return 0;
    const raw = Number.parseInt(movementQty, 10);
    if (!Number.isFinite(raw)) return movementTarget.quantity;
    const delta =
      movementKind === 'OUT' ? -Math.abs(raw) : movementKind === 'IN' ? Math.abs(raw) : raw;
    return Math.max(0, movementTarget.quantity + delta);
  }, [movementTarget, movementKind, movementQty]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || selectedCategory !== 'All' || selectedStatus !== 'All';

  return (
    <div
      data-testid="inventory-manager-view"
      className="w-full min-w-0 space-y-5 max-w-7xl mx-auto pb-6 text-[#111317] dark:text-[#e8eaed]"
    >
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-[#1e2023] p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] shadow-xs">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#EA580C] mb-1">
            CAFM &amp; CMMS Logistics · QR Enabled
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111317] dark:text-white flex items-center gap-2.5">
            <Warehouse className="w-6 h-6 text-[#EA580C] shrink-0" />
            <span>Spare Parts &amp; Stock Manager</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Persistent multi-warehouse spare parts register, QR asset tagging, and work-order movement ledger.
          </p>
        </div>
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setScannerInitialItem(null);
              setIsScannerOpen(true);
            }}
            data-testid="open-qr-scanner-button"
            className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-[#111317] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <ScanLine className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>Scan QR</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setQrModalState({
                mode: 'sheet',
                item: sheetItems[0] ?? items[0] ?? null,
              })
            }
            disabled={sheetItems.length === 0}
            data-testid="open-qr-sheet-button"
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] disabled:opacity-40 border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>
              Print QR Sheet
              {selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
            </span>
          </button>

          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              data-testid="open-inventory-settings-button"
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>QR Settings</span>
            </button>
          )}

          {onOpenIngestion && (
            <button
              type="button"
              onClick={() => onOpenIngestion('native:inventory-items', 'import')}
              data-testid="open-ingestion-from-inventory-button"
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Import</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            data-testid="export-inventory-csv-button"
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#8E929C]" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            data-testid="add-stock-item-button"
            className="px-3.5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-[#1e2023] p-5 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Total SKUs in Stock</span>
            <Package className="w-4 h-4 text-[#EA580C]" />
          </div>
          <div className="text-2xl font-bold text-[#111317] dark:text-white tabular-nums">
            {kpis.totalItemsCount} SKUs
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            {kpis.totalUnitsCount} total units · {kpis.warehousesCount} locations
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSubTab('register');
            setSelectedStatus(selectedStatus === 'Low Stock' ? 'All' : 'Low Stock');
          }}
          className="text-left bg-white dark:bg-[#1e2023] p-5 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] hover:border-amber-500/40 shadow-xs space-y-2 transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Stock Alerts (Low / Out)</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-[#111317] dark:text-white tabular-nums">
            {kpis.alertItemsCount} items
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
            {kpis.lowStockCount} low stock, {kpis.outOfStockCount} out of stock
          </div>
        </button>

        <div className="bg-white dark:bg-[#1e2023] p-5 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Total Inventory Asset Value</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-[#111317] dark:text-white tabular-nums">
            {kpis.totalValueEur.toLocaleString('en-US', { style: 'currency', currency: 'EUR' })}
          </div>
          <div className="text-[11px] text-slate-400 font-medium">
            Valued at current unit cost
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSubTab(subTab === 'movements' ? 'register' : 'movements')}
          className="text-left bg-white dark:bg-[#1e2023] p-5 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] hover:border-sky-500/40 shadow-xs space-y-2 transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Suppliers &amp; Movements</span>
            <Truck className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-[#111317] dark:text-white tabular-nums">
            {kpis.suppliersCount} suppliers
          </div>
          <div className="text-[11px] text-sky-600 dark:text-sky-400 font-medium">
            {kpis.movementsCount} stock movements logged
          </div>
        </button>
      </div>

      {/* Sub-Tabs & Filters Toolbar */}
      <div className="bg-white dark:bg-[#1e2023] p-4 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Stock manager views"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'register'}
              onClick={() => setSubTab('register')}
              data-testid="inventory-tab-register"
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === 'register'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Stock Register ({filteredItems.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'movements'}
              onClick={() => setSubTab('movements')}
              data-testid="inventory-tab-movements"
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === 'movements'
                  ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Movements Ledger ({movements.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && subTab === 'register' && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer mr-1"
              >
                Clear {selectedIds.size} selected
              </button>
            )}
            {subTab === 'register' && hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                  setSelectedStatus('All');
                }}
                className="text-xs font-medium text-[#EA580C] hover:underline cursor-pointer mr-1"
              >
                Clear filters
              </button>
            )}

            <button
              type="button"
              onClick={handleExportValuationCsv}
              disabled={items.length === 0}
              data-testid="export-valuation-csv-button"
              title="Export Inventory Valuation & Stock Turnover Report (CSV)"
              aria-label="Export Inventory Valuation and Stock Turnover CSV"
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] disabled:opacity-40 border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Valuation CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportValuationPdf}
              disabled={items.length === 0}
              data-testid="export-valuation-pdf-button"
              title="Export Inventory Valuation & Stock Turnover Report (PDF)"
              aria-label="Export Inventory Valuation and Stock Turnover PDF"
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#16181d] hover:bg-slate-200 dark:hover:bg-white/[0.08] disabled:opacity-40 border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-[#e2e2e6] text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>Valuation PDF</span>
            </button>
          </div>
        </div>

        {subTab === 'register' ? (
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
            <div className="relative w-full md:flex-1 md:max-w-md min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search inventory items"
                placeholder="Search by SKU, part name, supplier or location..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value as InventoryCategory | 'All')}
                aria-label="Filter by category"
                className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <option value="All">All Categories</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value as InventoryItemStatus | 'All')}
                aria-label="Filter by stock status"
                className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <option value="All">All Stock Status</option>
                <option value="In Stock">In Stock</option>
                <option value="Low Stock">Low Stock</option>
                <option value="Out of Stock">Out of Stock</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
            <div className="relative w-full md:flex-1 md:max-w-md min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={movementSearch}
                onChange={(e) => setMovementSearch(e.target.value)}
                aria-label="Search stock movements"
                placeholder="Filter movements by SKU, work order WO-, operator or note..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Showing {filteredMovements.length} of {movements.length} recorded movements
            </span>
          </div>
        )}
      </div>

      {/* Main Content Table */}
      {subTab === 'register' ? (
        <div className="w-full min-w-0 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] shadow-xs overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[820px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-[#141619]/80 border-b border-slate-200/80 dark:border-white/[0.08] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 pl-4 pr-2 w-8">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all visible inventory items"
                      className="rounded border-slate-300 dark:border-white/20 accent-[#EA580C] cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-4">Part / SKU</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4 text-center">Stock Qty</th>
                  <th className="py-3.5 px-4 text-right">Unit Cost</th>
                  <th className="py-3.5 px-4 text-right">Total Value</th>
                  <th className="py-3.5 px-4">Location</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04] text-xs">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No matching inventory items found.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const status = computeInventoryStatus(item.quantity, item.minThreshold);
                    const totalVal = item.quantity * item.unitCostEur;
                    const isBusy = busyItemId === item.id;
                    const isConfirmingDelete = confirmDeleteId === item.id;
                    const isSelected = selectedIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        data-testid={`inventory-row-${item.sku}`}
                        className={`transition ${
                          isSelected
                            ? 'bg-orange-50/50 dark:bg-orange-950/20'
                            : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.02]'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(item.id)}
                            aria-label={`Select ${item.name}`}
                            className="rounded border-slate-300 dark:border-white/20 accent-[#EA580C] cursor-pointer"
                          />
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#111317] dark:text-white flex items-center gap-2">
                            <Box className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                            <span>{item.name}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">{item.sku}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {item.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="inline-flex flex-col items-center">
                            <span
                              data-testid={`inventory-qty-${item.sku}`}
                              className="font-bold text-sm text-[#111317] dark:text-white tabular-nums"
                            >
                              {item.quantity}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full mt-0.5 whitespace-nowrap ${
                                status === 'In Stock'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : status === 'Low Stock'
                                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                    : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {status} (Min: {item.minThreshold})
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.unitCostEur.toFixed(2)} €
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-[#111317] dark:text-white whitespace-nowrap">
                          {totalVal.toLocaleString('en-US', { style: 'currency', currency: 'EUR' })}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400">
                          {item.location}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400">
                          {item.supplier}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickAdjust(item, -1)}
                              aria-label={`Decrease stock (-1) for ${item.name}`}
                              title={
                                settings.requireWorkOrderOnOut
                                  ? 'Issue stock (WO ref required)'
                                  : 'Issue 1 unit (-1)'
                              }
                              className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/20 disabled:opacity-40 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickAdjust(item, 5)}
                              aria-label={`Restock (+5) for ${item.name}`}
                              title="Quick restock (+5)"
                              className="w-7 h-7 rounded-lg bg-orange-100 dark:bg-orange-950/60 text-[#EA580C] hover:bg-orange-200 dark:hover:bg-orange-900/60 disabled:opacity-40 flex items-center justify-center font-bold text-xs cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setQrModalState({ mode: 'single', item })
                              }
                              data-testid={`qr-item-${item.sku}`}
                              aria-label={`QR label for ${item.name}`}
                              title="View / Download / Print QR Label"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#EA580C] hover:bg-orange-50 dark:hover:bg-orange-950/40 transition cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openMovementModal(item, 'IN')}
                              aria-label={`Log stock movement for ${item.name}`}
                              title="Log stock movement (IN / OUT / ADJUST)"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#EA580C] hover:bg-orange-50 dark:hover:bg-orange-950/40 transition cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${item.name}`}
                              title="Edit item details"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {isConfirmingDelete ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteItem(item)}
                                aria-label={`Confirm delete ${item.name}`}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-semibold hover:bg-rose-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteItem(item)}
                                aria-label={`Delete ${item.name}`}
                                title="Delete item"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="w-full min-w-0 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] shadow-xs overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[780px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-[#141619]/80 border-b border-slate-200/80 dark:border-white/[0.08] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4">Timestamp</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4">Part / SKU</th>
                  <th className="py-3.5 px-4 text-center">Delta</th>
                  <th className="py-3.5 px-4 text-center">Balance</th>
                  <th className="py-3.5 px-4">WO / PO Ref</th>
                  <th className="py-3.5 px-4">Reason</th>
                  <th className="py-3.5 px-4">Operator</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04] text-xs">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((mov) => (
                    <tr
                      key={mov.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition"
                    >
                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {mov.createdAt.replace('T', ' ').slice(0, 16)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            mov.kind === 'IN'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : mov.kind === 'OUT'
                                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                : 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {mov.kind === 'IN' ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : mov.kind === 'OUT' ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowLeftRight className="w-3 h-3" />
                          )}
                          <span>{mov.kind}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#111317] dark:text-white">
                          {mov.itemName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{mov.sku}</div>
                      </td>
                      <td
                        className={`py-3.5 px-4 text-center font-mono font-bold tabular-nums ${
                          mov.delta >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {mov.delta >= 0 ? `+${mov.delta}` : mov.delta}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {mov.previousQty} → <strong className="text-[#111317] dark:text-white">{mov.newQty}</strong>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {mov.workOrderRef ?? '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400">
                        {mov.reason}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {mov.actorName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD / EDIT ITEM MODAL */}
      {isItemModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-item-modal-title"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => !isSavingItem && setIsItemModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#1a1c1f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
              <h3
                id="inventory-item-modal-title"
                className="text-base font-bold text-[#111317] dark:text-white flex items-center gap-2"
              >
                <Package className="w-5 h-5 text-[#EA580C]" />
                <span>{editingItem ? 'Edit Stock Item' : 'Add New Inventory Item'}</span>
              </h3>
              <button
                type="button"
                aria-label="Close item dialog"
                onClick={() => setIsItemModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 flex items-center justify-center hover:bg-slate-200 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveItem(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="inv-part-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Part Name *
                  </label>
                  <input
                    id="inv-part-name"
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Ball Bearing 6204"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inv-sku-code"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    SKU Code
                  </label>
                  <input
                    id="inv-sku-code"
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder={
                      !editingItem && autoSkuPreview
                        ? `Auto: ${autoSkuPreview}`
                        : 'Auto if empty'
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="inv-category"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="inv-category"
                    value={formCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setFormCategory(nextCat);
                      if (!editingItem) {
                        setFormMinThreshold(String(resolveCategoryThreshold(nextCat)));
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="inv-quantity"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {editingItem ? 'Quantity' : 'Initial Quantity'}
                  </label>
                  <input
                    id="inv-quantity"
                    type="number"
                    min="0"
                    value={formQuantity}
                    onChange={(e) => setFormQuantity(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="inv-min-threshold"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Min Threshold
                  </label>
                  <input
                    id="inv-min-threshold"
                    type="number"
                    min="0"
                    value={formMinThreshold}
                    onChange={(e) => setFormMinThreshold(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inv-unit-cost"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Unit Cost (€)
                  </label>
                  <input
                    id="inv-unit-cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={formUnitCost}
                    onChange={(e) => setFormUnitCost(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inv-location"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Warehouse / Bin
                  </label>
                  <input
                    id="inv-location"
                    type="text"
                    list="inv-warehouse-options"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  />
                  <datalist id="inv-warehouse-options">
                    {warehouseOptions.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label
                  htmlFor="inv-supplier"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Supplier Name
                </label>
                <input
                  id="inv-supplier"
                  type="text"
                  value={formSupplier}
                  onChange={(e) => setFormSupplier(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSavingItem}
                  onClick={() => setIsItemModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/5 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingItem}
                  data-testid="save-inventory-item-button"
                  className="px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold transition shadow-sm cursor-pointer"
                >
                  {isSavingItem ? 'Saving...' : editingItem ? 'Update Item' : 'Save Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STOCK MOVEMENT MODAL */}
      {movementTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-movement-modal-title"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => !isSavingMovement && setMovementTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1a1c1f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
              <h3
                id="inventory-movement-modal-title"
                className="text-base font-bold text-[#111317] dark:text-white flex items-center gap-2"
              >
                <ArrowLeftRight className="w-5 h-5 text-[#EA580C]" />
                <span>Log Stock Movement</span>
              </h3>
              <button
                type="button"
                aria-label="Close movement dialog"
                onClick={() => setMovementTarget(null)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 flex items-center justify-center hover:bg-slate-200 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06] text-xs space-y-1">
              <div className="font-bold text-[#111317] dark:text-white">{movementTarget.name}</div>
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="font-mono">{movementTarget.sku}</span>
                <span className="tabular-nums">
                  Current: <strong>{movementTarget.quantity}</strong> → New:{' '}
                  <strong className="text-[#EA580C]">{projectedQty}</strong>
                </span>
              </div>
            </div>

            <form onSubmit={(e) => void handleSubmitMovement(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="mov-kind"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Movement Type
                  </label>
                  <select
                    id="mov-kind"
                    value={movementKind}
                    onChange={(e) => setMovementKind(e.target.value as InventoryMovementKind)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  >
                    <option value="IN">IN · Replenish (+)</option>
                    <option value="OUT">OUT · Dispatch (-)</option>
                    <option value="ADJUST">ADJUST · Count (+/-)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="mov-qty"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Quantity
                  </label>
                  <input
                    id="mov-qty"
                    type="number"
                    required
                    value={movementQty}
                    onChange={(e) => setMovementQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="mov-wo-ref"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Work Order / PO Reference
                  {movementKind === 'OUT' && settings.requireWorkOrderOnOut && (
                    <span className="text-[#EA580C] ml-1">* (Required by Stock Policy)</span>
                  )}
                </label>
                <input
                  id="mov-wo-ref"
                  type="text"
                  required={movementKind === 'OUT' && settings.requireWorkOrderOnOut}
                  value={movementWoRef}
                  onChange={(e) => setMovementWoRef(e.target.value)}
                  placeholder="e.g. WO-2026-1120 or PO-449"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="mov-reason"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Reason / Notes
                </label>
                <input
                  id="mov-reason"
                  type="text"
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  placeholder="Optional delivery note or maintenance reason"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSavingMovement}
                  onClick={() => setMovementTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/5 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMovement}
                  className="px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold transition shadow-sm cursor-pointer"
                >
                  {isSavingMovement ? 'Logging...' : 'Record Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR LABEL VIEWER & A4 PRINT SHEET MODAL */}
      {qrModalState && (
        <InventoryQrModal
          mode={qrModalState.mode}
          activeItem={qrModalState.item}
          sheetItems={sheetItems}
          qrConfig={settings.qrConfig}
          organizationName={organizationName}
          onClose={() => setQrModalState(null)}
          onOpenScannerForItem={(item) => {
            setQrModalState(null);
            setScannerInitialItem(item);
            setIsScannerOpen(true);
          }}
          onNotify={onNotify}
        />
      )}

      {/* TRIPLE-MODE QR SCANNER & QUICK ACTION SHEET MODAL */}
      {isScannerOpen && (
        <InventoryQrScannerModal
          items={items}
          settings={settings}
          currentUser={currentUser}
          initialItem={scannerInitialItem}
          onItemsChange={onItemsChange}
          onMovementsChange={onMovementsChange}
          onEditItem={(item) => {
            setIsScannerOpen(false);
            openEditModal(item);
          }}
          onNotify={onNotify}
          onAuthError={onAuthError}
          onClose={() => {
            setIsScannerOpen(false);
            setScannerInitialItem(null);
          }}
        />
      )}
    </div>
  );
}
