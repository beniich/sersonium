import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import {
  buildInventoryQrPayload,
  type InventoryItem,
  type InventoryQrConfig,
} from '../../data/inventoryStock';
import { getBrowserOrigin } from '../../utils/qrCode';

interface QrCodeSvgProps {
  payload: string;
  errorCorrection?: InventoryQrConfig['errorCorrection'];
  size?: number;
  title?: string;
  className?: string;
}

export function QrCodeSvg({
  payload,
  errorCorrection = 'M',
  size = 148,
  title = 'Inventory QR Code',
  className = '',
}: QrCodeSvgProps) {
  const { pathD, viewBoxSize } = useMemo(() => {
    try {
      const qr = QRCode.create(payload || 'EMPTY', {
        errorCorrectionLevel: errorCorrection,
      });
      const modSize = qr.modules.size;
      const quiet = 2;
      let d = '';
      for (let r = 0; r < modSize; r++) {
        for (let c = 0; c < modSize; c++) {
          if (qr.modules.get(r, c)) {
            d += `M${c + quiet},${r + quiet}h1v1h-1z`;
          }
        }
      }
      return { pathD: d, viewBoxSize: modSize + quiet * 2 };
    } catch {
      return { pathD: '', viewBoxSize: 25 };
    }
  }, [payload, errorCorrection]);

  return (
    <svg
      role="img"
      aria-label={title}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      width={size}
      height={size}
      className={`bg-white rounded-md shrink-0 ${className}`}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#FFFFFF" />
      <path d={pathD} fill="#111317" />
    </svg>
  );
}

interface QrLabelCardProps {
  item: InventoryItem;
  qrConfig: InventoryQrConfig;
  organizationName?: string;
  compact?: boolean;
}

export function QrLabelCard({
  item,
  qrConfig,
  organizationName = 'SENSORIUM CAFM',
  compact = false,
}: QrLabelCardProps) {
  const payload = useMemo(
    () => buildInventoryQrPayload(item, qrConfig, getBrowserOrigin()),
    [item, qrConfig]
  );

  const renderSize = compact ? Math.min(qrConfig.sizePx, 112) : Math.min(qrConfig.sizePx, 196);

  const metaParts: string[] = [];
  if (qrConfig.showLocation && item.location) metaParts.push(item.location);
  if (qrConfig.showCategory && item.category) metaParts.push(item.category);
  if (qrConfig.showThreshold) metaParts.push(`Min: ${item.minThreshold}`);

  return (
    <div className="bg-white text-[#111317] border border-slate-300 rounded-xl p-3.5 flex flex-col items-center text-center gap-2 print:rounded-lg print:border-slate-400 print:break-inside-avoid">
      {qrConfig.showOrgName && (
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA580C] truncate max-w-full">
          {organizationName}
        </div>
      )}

      <QrCodeSvg
        payload={payload}
        errorCorrection={qrConfig.errorCorrection}
        size={renderSize}
        title={`QR code for ${item.sku} - ${item.name}`}
      />

      {qrConfig.showSku && (
        <div className="font-mono font-bold text-xs sm:text-sm tracking-tight text-[#111317] tabular-nums">
          {item.sku}
        </div>
      )}

      {qrConfig.showName && (
        <div className="text-xs font-semibold text-slate-800 leading-snug line-clamp-2 max-w-[210px]">
          {item.name}
        </div>
      )}

      {metaParts.length > 0 && (
        <div className="text-[11px] text-slate-500 leading-tight max-w-[220px]">
          {metaParts.join(' · ')}
        </div>
      )}

      {qrConfig.customFooter.trim() && (
        <div className="text-[10px] text-slate-400 border-t border-slate-200 pt-1.5 w-full truncate">
          {qrConfig.customFooter.trim()}
        </div>
      )}
    </div>
  );
}
