import { jsPDF } from 'jspdf';
import {
  buildInventoryValuationCsv,
  computeInventoryValuationReport,
  type InventoryItem,
  type InventoryMovement,
  type InventoryValuationReport,
} from '../data/inventoryStock';

function formatCurrencyEur(value: number): string {
  return `${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} EUR`;
}

export function downloadInventoryValuationCsv(
  items: InventoryItem[],
  movements: InventoryMovement[],
  generatedAt = new Date().toISOString()
): InventoryValuationReport {
  const report = computeInventoryValuationReport(items, movements, generatedAt);
  const csv = buildInventoryValuationCsv(items, movements, generatedAt);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fieldnote-valuation-turnover-${generatedAt.slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return report;
}

export function downloadInventoryValuationPdf(
  items: InventoryItem[],
  movements: InventoryMovement[],
  organizationName = 'SENSORIUM CAFM',
  generatedAt = new Date().toISOString()
): InventoryValuationReport {
  const report = computeInventoryValuationReport(items, movements, generatedAt);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = 297;
  const pageHeight = 210;
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const dateLabel = generatedAt.slice(0, 16).replace('T', ' ');

  const drawHeaderBanner = () => {
    doc.setFillColor(17, 19, 23);
    doc.rect(0, 0, pageWidth, 22, 'F');
    doc.setFillColor(234, 88, 12);
    doc.rect(0, 22, pageWidth, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(234, 88, 12);
    doc.text(organizationName.toUpperCase().slice(0, 48), marginX, 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Inventory Valuation & Stock Turnover Report', marginX, 16);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(`Generated: ${dateLabel} UTC`, pageWidth - marginX, 16, { align: 'right' });
  };

  drawHeaderBanner();

  // KPI Strip
  let y = 29;
  const kpiGap = 4;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiCards = [
    {
      label: 'TOTAL ASSET VALUATION',
      value: formatCurrencyEur(report.totalValuationEur),
      sub: `${report.totalSkus} SKUs · ${report.totalUnits} total units`,
    },
    {
      label: 'STOCK TURNOVER RATIO',
      value: `${report.overallTurnoverRatio.toFixed(2)}x`,
      sub: `Issued: ${report.totalUnitsOut} units · Restocked: ${report.totalUnitsIn} units`,
    },
    {
      label: 'DISPATCHED OUT VALUE',
      value: formatCurrencyEur(report.totalDispatchedValueEur),
      sub: `Across ${movements.length} recorded movements`,
    },
    {
      label: 'REPLENISHMENT ALERTS',
      value: `${report.lowOrOutCount} SKUs`,
      sub: 'Items at or below minimum threshold',
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, y, kpiW, 19, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 3.5, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(17, 19, 23);
    doc.text(card.value, x + 3.5, y + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(card.sub.slice(0, 44), x + 3.5, y + 16.5);
  });

  y += 26;

  // Category Breakdown Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(17, 19, 23);
  doc.text('Category Valuation & Turnover Breakdown', marginX, y);
  y += 3.5;

  const catCols = [
    { label: 'Category', width: 66, align: 'left' as const },
    { label: 'SKUs', width: 22, align: 'right' as const },
    { label: 'Units', width: 24, align: 'right' as const },
    { label: 'Valuation', width: 38, align: 'right' as const },
    { label: 'Share', width: 22, align: 'right' as const },
    { label: 'Units In', width: 25, align: 'right' as const },
    { label: 'Units Out', width: 25, align: 'right' as const },
    { label: 'Dispatched Val', width: 31, align: 'right' as const },
    { label: 'Turnover', width: 20, align: 'right' as const },
  ];

  const drawCatHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    let cx = marginX + 2;
    catCols.forEach((col) => {
      const tx = col.align === 'right' ? cx + col.width - 3 : cx;
      doc.text(col.label, tx, y + 4.4, { align: col.align });
      cx += col.width;
    });
    y += 6.5;
  };

  drawCatHeader();
  report.categories.forEach((cat, idx) => {
    if (y > pageHeight - 28) {
      doc.addPage();
      drawHeaderBanner();
      y = 29;
      drawCatHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentWidth, 6, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    const vals = [
      cat.category.slice(0, 32),
      String(cat.skuCount),
      String(cat.totalUnits),
      formatCurrencyEur(cat.totalValueEur),
      `${cat.shareOfTotalPct.toFixed(1)}%`,
      String(cat.unitsIn),
      String(cat.unitsOut),
      formatCurrencyEur(cat.dispatchedValueEur),
      `${cat.turnoverRatio.toFixed(2)}x`,
    ];
    let cx = marginX + 2;
    catCols.forEach((col, cIdx) => {
      const tx = col.align === 'right' ? cx + col.width - 3 : cx;
      doc.text(vals[cIdx], tx, y + 4.2, { align: col.align });
      cx += col.width;
    });
    y += 6;
  });

  y += 7;
  if (y > pageHeight - 40) {
    doc.addPage();
    drawHeaderBanner();
    y = 29;
  }

  // SKU Detail Section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(17, 19, 23);
  doc.text('SKU Asset Valuation & Stock Turnover Ledger', marginX, y);
  y += 3.5;

  const itemCols = [
    { label: 'SKU', width: 29, align: 'left' as const },
    { label: 'Part Name', width: 63, align: 'left' as const },
    { label: 'Category', width: 32, align: 'left' as const },
    { label: 'Status', width: 22, align: 'left' as const },
    { label: 'Qty', width: 15, align: 'right' as const },
    { label: 'Unit Cost', width: 24, align: 'right' as const },
    { label: 'Valuation', width: 28, align: 'right' as const },
    { label: 'Share', width: 16, align: 'right' as const },
    { label: 'In / Out', width: 21, align: 'right' as const },
    { label: 'Turnover', width: 23, align: 'right' as const },
  ];

  const drawItemHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    let cx = marginX + 2;
    itemCols.forEach((col) => {
      const tx = col.align === 'right' ? cx + col.width - 3 : cx;
      doc.text(col.label, tx, y + 4.4, { align: col.align });
      cx += col.width;
    });
    y += 6.5;
  };

  drawItemHeader();
  report.rows.forEach((row, idx) => {
    if (y > pageHeight - 16) {
      doc.addPage();
      drawHeaderBanner();
      y = 29;
      drawItemHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, contentWidth, 6, 'F');
    }

    const vals = [
      row.sku.slice(0, 15),
      row.name.slice(0, 33),
      row.category.slice(0, 18),
      row.status,
      String(row.currentQty),
      `${row.unitCostEur.toFixed(2)} EUR`,
      formatCurrencyEur(row.valuationEur),
      `${row.shareOfTotalPct.toFixed(1)}%`,
      `+${row.unitsIn} / -${row.unitsOut}`,
      `${row.turnoverRatio.toFixed(2)}x`,
    ];

    let cx = marginX + 2;
    itemCols.forEach((col, cIdx) => {
      doc.setFont(cIdx === 0 || cIdx >= 4 ? 'courier' : 'helvetica', cIdx === 0 || cIdx === 6 ? 'bold' : 'normal');
      doc.setFontSize(7.2);
      if (cIdx === 3 && row.status === 'Out of Stock') {
        doc.setTextColor(190, 18, 60);
      } else if (cIdx === 3 && row.status === 'Low Stock') {
        doc.setTextColor(180, 83, 9);
      } else if (cIdx === 3) {
        doc.setTextColor(21, 128, 61);
      } else {
        doc.setTextColor(30, 41, 59);
      }
      const tx = col.align === 'right' ? cx + col.width - 3 : cx;
      doc.text(vals[cIdx], tx, y + 4.2, { align: col.align });
      cx += col.width;
    });
    y += 6;
  });

  // Footer pagination on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${organizationName} · Valuation & Stock Turnover Audit`,
      marginX,
      pageHeight - 6
    );
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 6, {
      align: 'right',
    });
  }

  doc.save(`fieldnote-valuation-turnover-${generatedAt.slice(0, 10)}.pdf`);
  return report;
}
