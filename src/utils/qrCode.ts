import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  buildInventoryQrPayload,
  type InventoryItem,
  type InventoryQrConfig,
} from '../data/inventoryStock';

export async function renderQrSvgString(
  payload: string,
  qrConfig: Pick<InventoryQrConfig, 'errorCorrection' | 'sizePx'>
): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: qrConfig.errorCorrection,
    margin: 1,
    width: qrConfig.sizePx,
    color: {
      dark: '#111317',
      light: '#FFFFFF',
    },
  });
}

export async function renderQrPngDataUrl(
  payload: string,
  qrConfig: Pick<InventoryQrConfig, 'errorCorrection' | 'sizePx'>
): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: qrConfig.errorCorrection,
    margin: 2,
    width: Math.max(qrConfig.sizePx * 2, 320),
    color: {
      dark: '#111317',
      light: '#FFFFFF',
    },
  });
}

export function getBrowserOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://app.sensorium-cafm.local';
}

export async function downloadItemQrSvg(
  item: InventoryItem,
  qrConfig: InventoryQrConfig,
  originUrl = getBrowserOrigin()
): Promise<void> {
  const payload = buildInventoryQrPayload(item, qrConfig, originUrl);
  const svg = await renderQrSvgString(payload, qrConfig);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${item.sku.toLowerCase()}-qr.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function downloadItemQrPng(
  item: InventoryItem,
  qrConfig: InventoryQrConfig,
  organizationName = 'SENSORIUM CAFM',
  originUrl = getBrowserOrigin()
): Promise<void> {
  const payload = buildInventoryQrPayload(item, qrConfig, originUrl);
  const qrDataUrl = await renderQrPngDataUrl(payload, qrConfig);

  // Render a crisp labeled sticker PNG on canvas
  const img = new Image();
  img.src = qrDataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load QR image for PNG export.'));
  });

  const width = 440;
  const lines: string[] = [];
  if (qrConfig.showOrgName && organizationName) lines.push(organizationName.toUpperCase());
  if (qrConfig.showSku) lines.push(`SKU: ${item.sku}`);
  if (qrConfig.showName) lines.push(item.name.slice(0, 42));
  if (qrConfig.showLocation) lines.push(item.location);
  if (qrConfig.showCategory) lines.push(item.category);
  if (qrConfig.showThreshold) lines.push(`Min Threshold: ${item.minThreshold}`);
  if (qrConfig.customFooter.trim()) lines.push(qrConfig.customFooter.trim());

  const qrSize = 260;
  const textBlockHeight = Math.max(40, lines.length * 24 + 20);
  const height = 40 + qrSize + 16 + textBlockHeight + 20;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallbackLink = document.createElement('a');
    fallbackLink.href = qrDataUrl;
    fallbackLink.download = `${item.sku.toLowerCase()}-qr.png`;
    document.body.appendChild(fallbackLink);
    fallbackLink.click();
    document.body.removeChild(fallbackLink);
    return;
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, width - 16, height - 16);

  ctx.drawImage(img, (width - qrSize) / 2, 28, qrSize, qrSize);

  ctx.textAlign = 'center';
  let y = 28 + qrSize + 28;
  lines.forEach((line, idx) => {
    if (idx === 0 && qrConfig.showOrgName) {
      ctx.font = '700 13px sans-serif';
      ctx.fillStyle = '#EA580C';
    } else if (line.startsWith('SKU:')) {
      ctx.font = '700 18px monospace';
      ctx.fillStyle = '#111317';
    } else if (qrConfig.showName && line === item.name.slice(0, 42)) {
      ctx.font = '600 15px sans-serif';
      ctx.fillStyle = '#1E293B';
    } else {
      ctx.font = '500 13px sans-serif';
      ctx.fillStyle = '#64748B';
    }
    ctx.fillText(line, width / 2, y);
    y += 23;
  });

  const finalDataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = finalDataUrl;
  link.download = `${item.sku.toLowerCase()}-label.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadQrPrintSheetPdf(
  entries: Array<{ item: InventoryItem; copies: number }>,
  qrConfig: InventoryQrConfig,
  organizationName = 'SENSORIUM CAFM',
  originUrl = getBrowserOrigin()
): Promise<void> {
  const flatItems: InventoryItem[] = [];
  for (const entry of entries) {
    const count = Math.max(1, Math.min(24, Math.round(entry.copies || 1)));
    for (let i = 0; i < count; i++) {
      flatItems.push(entry.item);
    }
  }
  if (flatItems.length === 0) return;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const cols = 3;
  const rowsPerPage = 4;
  const perPage = cols * rowsPerPage;
  const marginX = 12;
  const marginY = 12;
  const gapX = 6;
  const gapY = 6;
  const cardW = (210 - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = (297 - marginY * 2 - gapY * (rowsPerPage - 1)) / rowsPerPage;

  const dataUrlCache = new Map<string, string>();
  for (const item of flatItems) {
    if (!dataUrlCache.has(item.id)) {
      const payload = buildInventoryQrPayload(item, qrConfig, originUrl);
      const dataUrl = await renderQrPngDataUrl(payload, qrConfig);
      dataUrlCache.set(item.id, dataUrl);
    }
  }

  flatItems.forEach((item, index) => {
    if (index > 0 && index % perPage === 0) {
      doc.addPage();
    }
    const slot = index % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    let cursorY = y + 6;
    if (qrConfig.showOrgName && organizationName) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(234, 88, 12);
      doc.text(organizationName.toUpperCase().slice(0, 28), x + cardW / 2, cursorY, {
        align: 'center',
      });
      cursorY += 3;
    }

    const qrSizeMm = 28;
    const qrDataUrl = dataUrlCache.get(item.id);
    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', x + (cardW - qrSizeMm) / 2, cursorY, qrSizeMm, qrSizeMm);
    }
    cursorY += qrSizeMm + 5;

    if (qrConfig.showSku) {
      doc.setFont('courier', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(17, 19, 23);
      doc.text(item.sku.slice(0, 22), x + cardW / 2, cursorY, { align: 'center' });
      cursorY += 4.2;
    }

    if (qrConfig.showName) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(item.name.slice(0, 32), x + cardW / 2, cursorY, { align: 'center' });
      cursorY += 3.8;
    }

    const meta: string[] = [];
    if (qrConfig.showLocation && item.location) meta.push(item.location);
    if (qrConfig.showCategory && item.category) meta.push(item.category);
    if (qrConfig.showThreshold) meta.push(`Min:${item.minThreshold}`);
    if (meta.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(meta.join(' · ').slice(0, 40), x + cardW / 2, cursorY, { align: 'center' });
      cursorY += 3.5;
    }

    if (qrConfig.customFooter.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(148, 163, 184);
      doc.text(qrConfig.customFooter.trim().slice(0, 38), x + cardW / 2, y + cardH - 3.5, {
        align: 'center',
      });
    }
  });

  doc.save(`fieldnote-qr-labels-${new Date().toISOString().slice(0, 10)}.pdf`);
}

