import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  FileDown,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import {
  buildInventoryQrPayload,
  type InventoryItem,
  type InventoryQrConfig,
} from '../../data/inventoryStock';
import {
  downloadItemQrPng,
  downloadItemQrSvg,
  downloadQrPrintSheetPdf,
  getBrowserOrigin,
} from '../../utils/qrCode';
import { QrLabelCard } from './QrCodeGraphic';

interface InventoryQrModalProps {
  mode: 'single' | 'sheet';
  activeItem: InventoryItem | null;
  sheetItems: InventoryItem[];
  qrConfig: InventoryQrConfig;
  organizationName?: string;
  onClose: () => void;
  onOpenScannerForItem?: (item: InventoryItem) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

export function InventoryQrModal({
  mode: initialMode,
  activeItem,
  sheetItems,
  qrConfig,
  organizationName = 'SENSORIUM CAFM',
  onClose,
  onOpenScannerForItem,
  onNotify,
}: InventoryQrModalProps) {
  const [viewMode, setViewMode] = useState<'single' | 'sheet'>(initialMode);
  const [copiesPerItem, setCopiesPerItem] = useState<number>(1);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const itemsForSheet = useMemo(() => {
    if (sheetItems.length > 0) return sheetItems;
    return activeItem ? [activeItem] : [];
  }, [sheetItems, activeItem]);

  const expandedSheetLabels = useMemo(() => {
    const out: Array<{ item: InventoryItem; key: string }> = [];
    for (const item of itemsForSheet) {
      for (let c = 0; c < copiesPerItem; c++) {
        out.push({ item, key: `${item.id}-${c}` });
      }
    }
    return out;
  }, [itemsForSheet, copiesPerItem]);

  const singlePayload = useMemo(() => {
    if (!activeItem) return '';
    return buildInventoryQrPayload(activeItem, qrConfig, getBrowserOrigin());
  }, [activeItem, qrConfig]);

  const handleDownloadPng = async () => {
    if (!activeItem) return;
    setBusyAction('png');
    try {
      await downloadItemQrPng(activeItem, qrConfig, organizationName);
      onNotify('success', `Downloaded PNG QR label for ${activeItem.sku}.`);
    } catch {
      onNotify('error', 'Failed to export QR PNG.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSvg = async () => {
    if (!activeItem) return;
    setBusyAction('svg');
    try {
      await downloadItemQrSvg(activeItem, qrConfig);
      onNotify('success', `Downloaded SVG QR code for ${activeItem.sku}.`);
    } catch {
      onNotify('error', 'Failed to export QR SVG.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdfSheet = async () => {
    if (itemsForSheet.length === 0) return;
    setBusyAction('pdf');
    try {
      await downloadQrPrintSheetPdf(
        itemsForSheet.map((item) => ({ item, copies: copiesPerItem })),
        qrConfig,
        organizationName
      );
      onNotify(
        'success',
        `Exported A4 PDF sheet (${expandedSheetLabels.length} QR labels).`
      );
    } catch {
      onNotify('error', 'Unable to generate PDF sheet.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBrowserPrint = () => {
    document.body.classList.add('printing-qr-sheet');
    const cleanup = () => {
      document.body.classList.remove('printing-qr-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const handleCopyPayload = async () => {
    if (!singlePayload) return;
    try {
      await navigator.clipboard.writeText(singlePayload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      onNotify('error', 'Clipboard copy unavailable.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-qr-modal-title"
      data-testid="inventory-qr-modal"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-[#1a1c1f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <QrCode className="w-5 h-5 text-[#EA580C] shrink-0" />
            <div className="min-w-0">
              <h3
                id="inventory-qr-modal-title"
                className="text-base font-bold text-[#111317] dark:text-white truncate"
              >
                {viewMode === 'single' && activeItem
                  ? `QR Label · ${activeItem.sku}`
                  : `Printable QR Label Sheet (${expandedSheetLabels.length} labels)`}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Payload: {qrConfig.payloadMode.toUpperCase()} · ECC: {qrConfig.errorCorrection}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeItem && (
              <div
                role="tablist"
                aria-label="QR view mode"
                className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#141619] border border-slate-200/80 dark:border-white/[0.06]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'single'}
                  onClick={() => setViewMode('single')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    viewMode === 'single'
                      ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Single Label
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'sheet'}
                  onClick={() => setViewMode('sheet')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    viewMode === 'sheet'
                      ? 'bg-white dark:bg-[#282a2d] text-[#111317] dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  A4 Print Sheet
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close QR dialog"
              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 text-slate-500 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-white/20 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {viewMode === 'single' && activeItem ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div
                id="qr-print-sheet-printable"
                className="md:col-span-5 flex flex-col items-center justify-center bg-slate-50 dark:bg-[#141619] p-5 rounded-2xl border border-slate-200/80 dark:border-white/[0.08]"
              >
                <QrLabelCard
                  item={activeItem}
                  qrConfig={qrConfig}
                  organizationName={organizationName}
                />
              </div>

              <div className="md:col-span-7 space-y-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Encoded QR Payload
                  </div>
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#141619] border border-slate-200 dark:border-white/10">
                    <code className="text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all flex-1">
                      {singlePayload}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyPayload()}
                      aria-label="Copy QR payload"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#111317] dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                    >
                      {copiedPayload ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-[#141619] p-3.5 rounded-xl border border-slate-200/70 dark:border-white/[0.06]">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Stock Quantity</div>
                    <div className="font-bold text-sm tabular-nums text-[#111317] dark:text-white">
                      {activeItem.quantity} units
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Location</div>
                    <div className="font-semibold text-[#111317] dark:text-white truncate">
                      {activeItem.location}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDownloadPng()}
                    data-testid="download-qr-png-button"
                    className="px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>{busyAction === 'png' ? 'Exporting...' : 'Download PNG'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDownloadSvg()}
                    data-testid="download-qr-svg-button"
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#141619] hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-white inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-4 h-4 text-[#EA580C]" />
                    <span>{busyAction === 'svg' ? 'Exporting...' : 'Download SVG'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBrowserPrint}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Label</span>
                  </button>
                  {onOpenScannerForItem && (
                    <button
                      type="button"
                      onClick={() => onOpenScannerForItem(activeItem)}
                      className="px-3.5 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-2 hover:bg-emerald-500/20 transition cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>Quick IN / OUT</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4" data-testid="qr-print-sheet">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-[#141619] p-3.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08]">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Copies per SKU:
                  </span>
                  <div className="inline-flex items-center gap-1 bg-white dark:bg-[#1e2023] p-1 rounded-lg border border-slate-200 dark:border-white/10">
                    {[1, 2, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setCopiesPerItem(count)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold tabular-nums transition cursor-pointer ${
                          copiesPerItem === count
                            ? 'bg-[#EA580C] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                        }`}
                      >
                        {count}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null || expandedSheetLabels.length === 0}
                    onClick={() => void handleDownloadPdfSheet()}
                    data-testid="download-qr-sheet-pdf-button"
                    className="px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>{busyAction === 'pdf' ? 'Building PDF...' : 'Download A4 PDF'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={expandedSheetLabels.length === 0}
                    onClick={handleBrowserPrint}
                    data-testid="print-qr-sheet-button"
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-white/15 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-white inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Sheet</span>
                  </button>
                </div>
              </div>

              <div
                id="qr-print-sheet-printable"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 p-3 rounded-2xl bg-slate-100/80 dark:bg-[#141619] border border-slate-200/70 dark:border-white/[0.06]"
              >
                {expandedSheetLabels.length === 0 ? (
                  <div className="col-span-full py-10 text-center text-xs text-slate-500">
                    Select one or more inventory items to generate printable QR labels.
                  </div>
                ) : (
                  expandedSheetLabels.map(({ item, key }) => (
                    <QrLabelCard
                      key={key}
                      item={item}
                      qrConfig={qrConfig}
                      organizationName={organizationName}
                      compact
                    />
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
