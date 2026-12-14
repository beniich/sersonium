import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Barcode,
  Building2,
  Check,
  Download,
  FileDown,
  Layers,
  Lock,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  type InventoryCategoryConfig,
  type InventoryItem,
  type InventoryMovement,
  type InventoryQrErrorCorrection,
  type InventoryQrPayloadMode,
  type InventorySettings,
  type InventoryWarehouseConfig,
  buildDefaultInventorySettings,
  buildInventoryQrPayload,
  generateNextSku,
  normalizeInventorySettings,
} from '../../data/inventoryStock';
import type { OrgMember } from '../../data/organizations';
import { inventoryApi } from '../../services/orbitApiClient';
import { downloadItemQrPng, downloadItemQrSvg, getBrowserOrigin } from '../../utils/qrCode';
import { QrLabelCard } from './QrCodeGraphic';

interface InventorySettingsViewProps {
  settings: InventorySettings;
  items: InventoryItem[];
  currentUser: OrgMember | null;
  organizationName?: string;
  onSettingsChange: (settings: InventorySettings) => void;
  onItemsChange: (items: InventoryItem[]) => void;
  onMovementsChange: (movements: InventoryMovement[]) => void;
  onBackToInventory: () => void;
  onOpenScanner: () => void;
  onOpenPrintSheet: () => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
  onAuthError?: (status: number, message: string) => boolean;
}

type SettingsTab = 'categories' | 'warehouses' | 'rules' | 'qr';

export function InventorySettingsView({
  settings,
  items,
  currentUser,
  organizationName = 'SENSORIUM CAFM',
  onSettingsChange,
  onItemsChange,
  onMovementsChange,
  onBackToInventory,
  onOpenScanner,
  onOpenPrintSheet,
  onNotify,
  onAuthError,
}: InventorySettingsViewProps) {
  const isSuperadmin = currentUser?.role === 'Owner';
  const normalizedSettings = useMemo(() => normalizeInventorySettings(settings), [settings]);

  const [activeTab, setActiveTab] = useState<SettingsTab>('categories');
  const [draft, setDraft] = useState<InventorySettings>(() =>
    structuredClone(normalizedSettings)
  );
  const [busy, setBusy] = useState<'save' | 'reset' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [initialCatNames, setInitialCatNames] = useState<Record<string, string>>(() =>
    Object.fromEntries(normalizedSettings.categories.map((c) => [c.id, c.name]))
  );
  const [initialWhNames, setInitialWhNames] = useState<Record<string, string>>(() =>
    Object.fromEntries(normalizedSettings.warehouses.map((w) => [w.id, w.name]))
  );

  // Add Category form
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatThreshold, setNewCatThreshold] = useState(
    String(normalizedSettings.defaultMinThreshold)
  );

  // Add Warehouse form
  const [newWhName, setNewWhName] = useState('');
  const [newWhBins, setNewWhBins] = useState('Rack 1, Rack 2');

  // Preview item for QR Studio
  const [previewItemId, setPreviewItemId] = useState<string>(() => items[0]?.id ?? '');

  useEffect(() => {
    setDraft(structuredClone(normalizedSettings));
    setInitialCatNames(
      Object.fromEntries(normalizedSettings.categories.map((c) => [c.id, c.name]))
    );
    setInitialWhNames(
      Object.fromEntries(normalizedSettings.warehouses.map((w) => [w.id, w.name]))
    );
  }, [normalizedSettings]);

  const previewItem = useMemo(() => {
    const found = items.find((i) => i.id === previewItemId) ?? items[0];
    if (found) return found;
    return {
      id: 'inv-preview',
      sku: generateNextSku(items, draft.skuRule, draft.categories[0]?.code),
      name: 'Sample Industrial Component',
      category: draft.defaultCategory,
      quantity: 20,
      minThreshold: draft.defaultMinThreshold,
      unitCostEur: 45,
      location: draft.defaultWarehouse,
      supplier: 'Default Supplier',
      updatedAt: '2026-12-10 10:00',
    } satisfies InventoryItem;
  }, [items, previewItemId, draft]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(normalizedSettings),
    [draft, normalizedSettings]
  );

  const itemsCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.category, (map.get(item.category) ?? 0) + 1);
    }
    return map;
  }, [items]);

  const locationOptions = useMemo(() => {
    const out: string[] = [];
    for (const wh of draft.warehouses.filter((w) => w.active)) {
      if (wh.bins.length === 0) {
        out.push(wh.name);
      } else {
        for (const bin of wh.bins) {
          out.push(`${wh.name} - ${bin}`);
        }
      }
    }
    return out;
  }, [draft.warehouses]);

  const handleApiFailure = (err: unknown, fallback: string) => {
    const errObj = err as { status?: number; message?: string };
    const message = errObj?.message || fallback;
    if (errObj?.status && onAuthError?.(errObj.status, message)) return;
    onNotify('error', message);
  };

  const handleSaveSettings = async () => {
    if (!isSuperadmin) {
      onNotify('error', 'Only the Workspace Owner can save Stock & QR settings.');
      return;
    }
    if (draft.categories.length === 0 || draft.warehouses.length === 0) {
      onNotify('error', 'At least one category and one warehouse are required.');
      return;
    }

    const categoryRenames = draft.categories
      .map((c) => {
        const orig = initialCatNames[c.id];
        return orig && orig !== c.name.trim() ? { from: orig, to: c.name.trim() } : null;
      })
      .filter((x): x is { from: string; to: string } => x !== null);

    const warehouseRenames = draft.warehouses
      .map((w) => {
        const orig = initialWhNames[w.id];
        return orig && orig !== w.name.trim() ? { from: orig, to: w.name.trim() } : null;
      })
      .filter((x): x is { from: string; to: string } => x !== null);

    setBusy('save');
    try {
      const res = await inventoryApi.updateSettings({
        categories: draft.categories,
        warehouses: draft.warehouses,
        defaultCategory: draft.defaultCategory,
        defaultWarehouse: draft.defaultWarehouse,
        defaultMinThreshold: draft.defaultMinThreshold,
        requireWorkOrderOnOut: draft.requireWorkOrderOnOut,
        skuRule: draft.skuRule,
        qrConfig: draft.qrConfig,
        categoryRenames,
        warehouseRenames,
      });
      onSettingsChange(res.settings);
      onItemsChange(res.items);
      onMovementsChange(res.movements);
      onNotify('success', 'Stock & QR settings saved and applied across workspace.');
    } catch (err) {
      handleApiFailure(err, 'Failed to save stock settings.');
    } finally {
      setBusy(null);
    }
  };

  const handleResetDefaults = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setBusy('reset');
    try {
      const res = await inventoryApi.resetSettings();
      onSettingsChange(res.settings);
      onItemsChange(res.items);
      onMovementsChange(res.movements);
      setConfirmReset(false);
      onNotify('success', 'Stock & QR settings reset to factory defaults.');
    } catch (err) {
      handleApiFailure(err, 'Failed to reset stock settings.');
    } finally {
      setBusy(null);
    }
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) {
      onNotify('error', 'Category name is required.');
      return;
    }
    if (draft.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      onNotify('error', `Category "${name}" already exists.`);
      return;
    }
    const code =
      newCatCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) ||
      name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() ||
      'CAT';
    const nextCat: InventoryCategoryConfig = {
      id: `cat-${Date.now()}`,
      code,
      name,
      defaultMinThreshold: Math.max(0, Number.parseInt(newCatThreshold, 10) || draft.defaultMinThreshold),
      active: true,
      order: draft.categories.length + 1,
    };
    setDraft((prev) => ({
      ...prev,
      categories: [...prev.categories, nextCat],
    }));
    setNewCatCode('');
    setNewCatName('');
  };

  const handleMoveCategory = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.categories.length) return;
    const next = [...draft.categories];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setDraft((prev) => ({
      ...prev,
      categories: next.map((c, pos) => ({ ...c, order: pos + 1 })),
    }));
  };

  const handleAddWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newWhName.trim();
    if (!name) {
      onNotify('error', 'Warehouse name is required.');
      return;
    }
    if (draft.warehouses.some((w) => w.name.toLowerCase() === name.toLowerCase())) {
      onNotify('error', `Warehouse "${name}" already exists.`);
      return;
    }
    const bins = newWhBins
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const nextWh: InventoryWarehouseConfig = {
      id: `wh-${Date.now()}`,
      name,
      bins: bins.length > 0 ? bins : ['Rack 1'],
      active: true,
    };
    setDraft((prev) => ({
      ...prev,
      warehouses: [...prev.warehouses, nextWh],
    }));
    setNewWhName('');
  };

  const sampleSkuPreview = useMemo(
    () => generateNextSku(items, draft.skuRule, draft.categories[0]?.code),
    [items, draft.skuRule, draft.categories]
  );

  const samplePayloadPreview = useMemo(
    () => buildInventoryQrPayload(previewItem, draft.qrConfig, getBrowserOrigin()),
    [previewItem, draft.qrConfig]
  );

  return (
    <div
      data-testid="inventory-settings-view"
      className="w-full min-w-0 space-y-4 max-w-7xl mx-auto pb-8 text-[#111317] dark:text-[#e8eaed]"
    >
      {/* Top Action Header */}
      <div className="bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToInventory}
            aria-label="Back to Stock & Inventory"
            className="mt-0.5 p-2 rounded-xl bg-slate-100 dark:bg-[#141619] hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#EA580C]">
              Stock Referential &amp; QR Studio
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#111317] dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-[#EA580C] shrink-0" />
              <span>Stock &amp; QR Code Settings</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configure stock categories, warehouses, reorder thresholds, SKU prefixes, and printable QR label templates.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenScanner}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#141619] hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <ScanLine className="w-3.5 h-3.5 text-[#EA580C]" />
            <span>Open Scanner</span>
          </button>

          <button
            type="button"
            onClick={onOpenPrintSheet}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#141619] hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print QR Sheet</span>
          </button>

          {isSuperadmin && (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleResetDefaults()}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  confirmReset
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white dark:bg-[#141619] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{confirmReset ? 'Confirm Reset' : 'Reset Defaults'}</span>
              </button>

              <button
                type="button"
                disabled={busy !== null || !isDirty}
                onClick={() => void handleSaveSettings()}
                data-testid="save-inventory-settings-button"
                className="px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy === 'save' ? 'Saving...' : 'Save Settings'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role Notice / Unsaved Indicator */}
      {!isSuperadmin && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Read-only mode ({currentUser?.role ?? 'Member'}). Only the Workspace Owner can save Stock &amp; QR rule changes.
          </span>
        </div>
      )}

      {isDirty && isSuperadmin && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-700/40 text-xs text-[#C2410C] dark:text-orange-300 flex items-center justify-between gap-2"
        >
          <span>You have unsaved Stock &amp; QR configuration changes.</span>
          <button
            type="button"
            onClick={() => setDraft(structuredClone(normalizedSettings))}
            className="font-semibold underline cursor-pointer"
          >
            Discard changes
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Stock configuration sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08]"
      >
        {(
          [
            { id: 'categories', label: 'Categories & Thresholds', icon: Layers },
            { id: 'warehouses', label: 'Warehouses & Bins', icon: Building2 },
            { id: 'rules', label: 'SKU & Policy Rules', icon: Barcode },
            { id: 'qr', label: 'QR Code Studio & Labels', icon: QrCode },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`inventory-settings-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#EA580C] text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111317] dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CATEGORIES & THRESHOLDS */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Stock Categories ({draft.categories.length})
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Renames propagate to existing inventory items on save
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] rounded-xl overflow-hidden">
              {draft.categories.map((cat, idx) => {
                const count = itemsCountByCategory.get(cat.name) ?? 0;
                return (
                  <div
                    key={cat.id}
                    className="p-3 bg-white dark:bg-[#1e2023] flex flex-wrap items-center gap-2.5 text-xs"
                  >
                    <input
                      type="text"
                      aria-label={`Category code for ${cat.name}`}
                      disabled={!isSuperadmin}
                      value={cat.code}
                      onChange={(e) => {
                        const code = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
                        setDraft((prev) => ({
                          ...prev,
                          categories: prev.categories.map((c) =>
                            c.id === cat.id ? { ...c, code } : c
                          ),
                        }));
                      }}
                      className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 font-mono font-bold text-center"
                    />
                    <input
                      type="text"
                      aria-label={`Category name ${cat.name}`}
                      disabled={!isSuperadmin}
                      value={cat.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          categories: prev.categories.map((c) =>
                            c.id === cat.id ? { ...c, name } : c
                          ),
                        }));
                      }}
                      className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 font-medium"
                    />
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor={`cat-min-${cat.id}`}
                        className="text-[11px] text-slate-500 dark:text-slate-400"
                      >
                        Min:
                      </label>
                      <input
                        id={`cat-min-${cat.id}`}
                        type="number"
                        min="0"
                        disabled={!isSuperadmin}
                        value={cat.defaultMinThreshold}
                        onChange={(e) => {
                          const val = Math.max(0, Number.parseInt(e.target.value, 10) || 0);
                          setDraft((prev) => ({
                            ...prev,
                            categories: prev.categories.map((c) =>
                              c.id === cat.id ? { ...c, defaultMinThreshold: val } : c
                            ),
                          }));
                        }}
                        className="w-16 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 tabular-nums text-center"
                      />
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums w-16 text-right">
                      {count} SKUs
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!isSuperadmin}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            categories: prev.categories.map((c) =>
                              c.id === cat.id ? { ...c, active: !c.active } : c
                            ),
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          cat.active
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200/70 dark:bg-white/10 text-slate-500'
                        }`}
                      >
                        {cat.active ? 'Active' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        disabled={!isSuperadmin || idx === 0}
                        onClick={() => handleMoveCategory(idx, -1)}
                        aria-label={`Move ${cat.name} up`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!isSuperadmin || idx === draft.categories.length - 1}
                        onClick={() => handleMoveCategory(idx, 1)}
                        aria-label={`Move ${cat.name} down`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!isSuperadmin || draft.categories.length <= 1}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            categories: prev.categories.filter((c) => c.id !== cat.id),
                          }))
                        }
                        aria-label={`Delete category ${cat.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleAddCategory}
              className="bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-3.5"
            >
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Add Stock Category
              </h3>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="new-cat-code"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Prefix Code
                  </label>
                  <input
                    id="new-cat-code"
                    type="text"
                    disabled={!isSuperadmin}
                    value={newCatCode}
                    onChange={(e) => setNewCatCode(e.target.value)}
                    placeholder="PUMP"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label
                    htmlFor="new-cat-min"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Default Min Threshold
                  </label>
                  <input
                    id="new-cat-min"
                    type="number"
                    min="0"
                    disabled={!isSuperadmin}
                    value={newCatThreshold}
                    onChange={(e) => setNewCatThreshold(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="new-cat-name"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Category Name *
                </label>
                <input
                  id="new-cat-name"
                  type="text"
                  disabled={!isSuperadmin}
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Industrial Pumps"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={!isSuperadmin}
                data-testid="add-stock-category-button"
                className="w-full px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Category</span>
              </button>
            </form>

            <div className="bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Global Defaults
              </h3>
              <div>
                <label
                  htmlFor="def-stock-cat"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Default New Item Category
                </label>
                <select
                  id="def-stock-cat"
                  disabled={!isSuperadmin}
                  value={draft.defaultCategory}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, defaultCategory: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                >
                  {draft.categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="def-stock-min"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Fallback Reorder Alert Threshold
                </label>
                <input
                  id="def-stock-min"
                  type="number"
                  min="0"
                  disabled={!isSuperadmin}
                  value={draft.defaultMinThreshold}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultMinThreshold: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WAREHOUSES & BINS */}
      {activeTab === 'warehouses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Warehouses &amp; Storage Racks ({draft.warehouses.length})
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Separate racks / bins with commas
              </span>
            </div>

            <div className="space-y-3">
              {draft.warehouses.map((wh) => (
                <div
                  key={wh.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/80 dark:border-white/[0.08] space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Warehouse name ${wh.name}`}
                      disabled={!isSuperadmin}
                      value={wh.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          warehouses: prev.warehouses.map((w) =>
                            w.id === wh.id ? { ...w, name } : w
                          ),
                        }));
                      }}
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 font-semibold"
                    />
                    <button
                      type="button"
                      disabled={!isSuperadmin}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          warehouses: prev.warehouses.map((w) =>
                            w.id === wh.id ? { ...w, active: !w.active } : w
                          ),
                        }))
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        wh.active
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200/70 dark:bg-white/10 text-slate-500'
                      }`}
                    >
                      {wh.active ? 'Active' : 'Inactive'}
                    </button>
                    <button
                      type="button"
                      disabled={!isSuperadmin || draft.warehouses.length <= 1}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          warehouses: prev.warehouses.filter((w) => w.id !== wh.id),
                        }))
                      }
                      aria-label={`Delete warehouse ${wh.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor={`wh-bins-${wh.id}`}
                      className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Racks / Bins
                    </label>
                    <input
                      id={`wh-bins-${wh.id}`}
                      type="text"
                      disabled={!isSuperadmin}
                      value={wh.bins.join(', ')}
                      onChange={(e) => {
                        const bins = e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        setDraft((prev) => ({
                          ...prev,
                          warehouses: prev.warehouses.map((w) =>
                            w.id === wh.id ? { ...w, bins } : w
                          ),
                        }));
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 font-mono text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleAddWarehouse}
              className="bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-3.5"
            >
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Add Warehouse
              </h3>
              <div>
                <label
                  htmlFor="new-wh-name"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Warehouse Name *
                </label>
                <input
                  id="new-wh-name"
                  type="text"
                  disabled={!isSuperadmin}
                  value={newWhName}
                  onChange={(e) => setNewWhName(e.target.value)}
                  placeholder="e.g. Warehouse C"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="new-wh-bins"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Storage Bins / Racks
                </label>
                <input
                  id="new-wh-bins"
                  type="text"
                  disabled={!isSuperadmin}
                  value={newWhBins}
                  onChange={(e) => setNewWhBins(e.target.value)}
                  placeholder="Rack 1, Rack 2, Bay A"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={!isSuperadmin}
                data-testid="add-warehouse-button"
                className="w-full px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Warehouse</span>
              </button>
            </form>

            <div className="bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Default Stock Location
              </h3>
              <div>
                <label
                  htmlFor="def-stock-loc"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Default Location for New Parts
                </label>
                <select
                  id="def-stock-loc"
                  disabled={!isSuperadmin}
                  value={draft.defaultWarehouse}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, defaultWarehouse: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                >
                  {!locationOptions.includes(draft.defaultWarehouse) && (
                    <option value={draft.defaultWarehouse}>{draft.defaultWarehouse}</option>
                  )}
                  {locationOptions.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SKU PREFIX & MOVEMENT POLICY */}
      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#111317] dark:text-white">
              SKU Prefix &amp; Auto-Numbering Format
            </h3>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.08] cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[#111317] dark:text-white">
                  Auto-generate SKU when left blank
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Uses category code (or global prefix below) plus incremented numeric sequence
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!isSuperadmin}
                checked={draft.skuRule.autoGenerate}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    skuRule: { ...prev.skuRule, autoGenerate: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-[#EA580C]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="sku-prefix-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Fallback Prefix
                </label>
                <input
                  id="sku-prefix-input"
                  type="text"
                  disabled={!isSuperadmin}
                  value={draft.skuRule.prefix}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      skuRule: {
                        ...prev.skuRule,
                        prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10),
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono uppercase"
                />
              </div>

              <div>
                <label
                  htmlFor="sku-separator-select"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Separator
                </label>
                <select
                  id="sku-separator-select"
                  disabled={!isSuperadmin}
                  value={draft.skuRule.separator}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      skuRule: {
                        ...prev.skuRule,
                        separator: e.target.value as '-' | '/' | '_',
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono"
                >
                  <option value="-">Hyphen (-)</option>
                  <option value="_">Underscore (_)</option>
                  <option value="/">Slash (/)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sku-pad-select"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Sequence Digits
                </label>
                <select
                  id="sku-pad-select"
                  disabled={!isSuperadmin}
                  value={draft.skuRule.padLength}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      skuRule: {
                        ...prev.skuRule,
                        padLength: Number.parseInt(e.target.value, 10) || 4,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs font-mono tabular-nums"
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} digits
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Next Auto-Generated SKU Preview:</span>
              <code className="font-mono font-bold text-sm text-[#EA580C] tabular-nums">
                {sampleSkuPreview}
              </code>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#111317] dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#EA580C]" />
              <span>Movement Governance</span>
            </h3>

            <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.08] cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[#111317] dark:text-white">
                  Require Work Order (WO-) on OUT Movements
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Enforces work-order or purchase-order traceability whenever stock is dispatched via Quick Issue, Movement modal, or QR Scan.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!isSuperadmin}
                checked={draft.requireWorkOrderOnOut}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    requireWorkOrderOnOut: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#EA580C] mt-0.5"
              />
            </label>
          </div>
        </div>
      )}

      {/* TAB 4: QR CODE STUDIO & LABEL DESIGNER */}
      {activeTab === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Configuration Column */}
          <div className="lg:col-span-7 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#111317] dark:text-white">
              QR Code Payload &amp; Label Template
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="qr-payload-mode"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Encoded Payload Format
                </label>
                <select
                  id="qr-payload-mode"
                  disabled={!isSuperadmin}
                  value={draft.qrConfig.payloadMode}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      qrConfig: {
                        ...prev.qrConfig,
                        payloadMode: e.target.value as InventoryQrPayloadMode,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value="uri">Deep-Link URL (?stockSku=...)</option>
                  <option value="sku">Raw SKU Only</option>
                  <option value="json">Structured JSON Metadata</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="qr-ecc-level"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Error Correction Level
                </label>
                <select
                  id="qr-ecc-level"
                  disabled={!isSuperadmin}
                  value={draft.qrConfig.errorCorrection}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      qrConfig: {
                        ...prev.qrConfig,
                        errorCorrection: e.target.value as InventoryQrErrorCorrection,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value="L">L · Low (7% recovery)</option>
                  <option value="M">M · Standard (15% recovery)</option>
                  <option value="Q">Q · High (25% recovery)</option>
                  <option value="H">H · Industrial Max (30% recovery)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                <label htmlFor="qr-size-range">Preview &amp; SVG Base Size</label>
                <span className="font-mono tabular-nums text-[#EA580C]">
                  {draft.qrConfig.sizePx}px
                </span>
              </div>
              <input
                id="qr-size-range"
                type="range"
                min="112"
                max="240"
                step="8"
                disabled={!isSuperadmin}
                value={draft.qrConfig.sizePx}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    qrConfig: {
                      ...prev.qrConfig,
                      sizePx: Number.parseInt(e.target.value, 10) || 168,
                    },
                  }))
                }
                className="w-full accent-[#EA580C]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Fields Displayed on Printed Labels
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {(
                  [
                    { key: 'showOrgName', label: 'Organization Name' },
                    { key: 'showSku', label: 'SKU Code' },
                    { key: 'showName', label: 'Part Name' },
                    { key: 'showLocation', label: 'Warehouse / Bin' },
                    { key: 'showCategory', label: 'Category' },
                    { key: 'showThreshold', label: 'Min Threshold' },
                  ] as const
                ).map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={!isSuperadmin}
                      checked={Boolean(draft.qrConfig[field.key])}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          qrConfig: {
                            ...prev.qrConfig,
                            [field.key]: e.target.checked,
                          },
                        }))
                      }
                      className="w-3.5 h-3.5 accent-[#EA580C]"
                    />
                    <span className="truncate">{field.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="qr-custom-footer"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
              >
                Label Footer Text
              </label>
              <input
                id="qr-custom-footer"
                type="text"
                disabled={!isSuperadmin}
                value={draft.qrConfig.customFooter}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    qrConfig: {
                      ...prev.qrConfig,
                      customFooter: e.target.value,
                    },
                  }))
                }
                placeholder="e.g. Scan to open Stock Sheet & IN/OUT"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs"
              />
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Sample Encoded Payload
              </div>
              <code className="block p-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200/80 dark:border-white/10 text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all">
                {samplePayloadPreview}
              </code>
            </div>
          </div>

          {/* Right Live Preview Column */}
          <div className="lg:col-span-5 bg-white dark:bg-[#1e2023] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                Live QR Label Preview
              </h3>
              {items.length > 0 && (
                <select
                  aria-label="Select sample item for QR preview"
                  value={previewItem.id}
                  onChange={(e) => setPreviewItemId(e.target.value)}
                  className="max-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-[11px] font-mono"
                >
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.sku}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex justify-center p-4 rounded-2xl bg-slate-100/80 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06]">
              <QrLabelCard
                item={previewItem}
                qrConfig={draft.qrConfig}
                organizationName={organizationName}
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void downloadItemQrPng(previewItem, draft.qrConfig, organizationName)}
                className="px-3.5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG Label</span>
              </button>
              <button
                type="button"
                onClick={() => void downloadItemQrSvg(previewItem, draft.qrConfig)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#141619] hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>SVG Code</span>
              </button>
              <button
                type="button"
                onClick={onOpenPrintSheet}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Open A4 Sheet</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
