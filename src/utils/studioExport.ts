import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { StudioArtifact } from '../types/agent';

function sanitizeDownloadBase(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9àâäéèêëïîôöùûüç-]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'sensorium-livrable'
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportArtifactsToDocx(
  artifacts: StudioArtifact[],
  baseName?: string
): Promise<void> {
  if (artifacts.length === 0) return;

  const children: Array<Paragraph | Table> = [];

  artifacts.forEach((art, artIndex) => {
    if (artIndex > 0) {
      children.push(new Paragraph({ text: '', pageBreakBefore: true }));
    }

    if (art.organizationHeader) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: art.organizationHeader.toUpperCase(),
              bold: true,
              size: 18,
              color: '0066FF',
            }),
          ],
          spacing: { after: 80 },
        })
      );
    }

    children.push(
      new Paragraph({
        text: art.documentTitle,
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 120 },
      })
    );

    if (art.subtitle) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: art.subtitle,
              italics: true,
              size: 20,
              color: '6B7280',
            }),
          ],
          spacing: { after: 220 },
        })
      );
    }

    for (const section of art.sections) {
      children.push(
        new Paragraph({
          text: section.heading,
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 },
        })
      );

      if (section.type === 'paragraph' && section.body) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: section.body, size: 22 })],
            spacing: { after: 120 },
          })
        );
      }

      if (section.type === 'bullets' && section.items && section.items.length > 0) {
        for (const item of section.items) {
          children.push(
            new Paragraph({
              text: item,
              bullet: { level: 0 },
              spacing: { after: 60 },
            })
          );
        }
      }

      if (section.type === 'key_value' && section.pairs && section.pairs.length > 0) {
        const kvRows = section.pairs.map(
          (pair) =>
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 35, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: pair.label, bold: true, size: 20 })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 65, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: pair.value, size: 20 })],
                    }),
                  ],
                }),
              ],
            })
        );
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: kvRows,
            borders: {
              top: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
              bottom: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
              insideVertical: { style: BorderStyle.SINGLE, size: 1, color: 'E5E7EB' },
            },
          })
        );
      }

      if (section.type === 'table' && section.columns && section.columns.length > 0) {
        const headerRow = new TableRow({
          children: section.columns.map(
            (col) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: col, bold: true, size: 20 })],
                  }),
                ],
              })
          ),
        });

        const dataRows = (section.rows ?? []).map(
          (row) =>
            new TableRow({
              children: section.columns!.map((_, colIdx) => {
                const cellVal = row[colIdx] ?? '';
                return new TableCell({
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: cellVal, size: 19 })],
                    }),
                  ],
                });
              }),
            })
        );

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...dataRows],
          })
        );
      }
    }
  });

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  const name = sanitizeDownloadBase(baseName || artifacts[0].tabTitle);
  triggerBlobDownload(blob, `${name}.docx`);
}

export function exportArtifactsToPdf(
  artifacts: StudioArtifact[],
  baseName?: string
): void {
  if (artifacts.length === 0) return;

  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;

  artifacts.forEach((art, artIndex) => {
    if (artIndex > 0) {
      pdf.addPage();
    }
    let y = 48;

    const ensureSpace = (needed: number) => {
      if (y + needed > pageHeight - 54) {
        pdf.addPage();
        y = 48;
      }
    };

    if (art.organizationHeader) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(0, 102, 255);
      pdf.text(art.organizationHeader.toUpperCase(), margin, y);
      y += 16;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.setTextColor(17, 24, 39);
    const titleLines = pdf.splitTextToSize(art.documentTitle, maxWidth) as string[];
    pdf.text(titleLines, margin, y);
    y += titleLines.length * 19 + 4;

    if (art.subtitle) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(107, 114, 128);
      const subLines = pdf.splitTextToSize(art.subtitle, maxWidth) as string[];
      pdf.text(subLines, margin, y);
      y += subLines.length * 13 + 12;
    } else {
      y += 8;
    }

    for (const section of art.sections) {
      ensureSpace(36);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(0, 102, 255);
      pdf.text(section.heading, margin, y);
      y += 16;

      if (section.type === 'paragraph' && section.body) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(31, 41, 55);
        const lines = pdf.splitTextToSize(section.body, maxWidth) as string[];
        for (const line of lines) {
          ensureSpace(14);
          pdf.text(line, margin, y);
          y += 14;
        }
        y += 6;
      }

      if (section.type === 'bullets' && section.items && section.items.length > 0) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(31, 41, 55);
        for (const item of section.items) {
          const lines = pdf.splitTextToSize(`• ${item}`, maxWidth - 8) as string[];
          for (const line of lines) {
            ensureSpace(14);
            pdf.text(line, margin + 6, y);
            y += 14;
          }
        }
        y += 6;
      }

      if (section.type === 'key_value' && section.pairs && section.pairs.length > 0) {
        autoTable(pdf, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [['Champ', 'Valeur']],
          body: section.pairs.map((p) => [p.label, p.value]),
          styles: { fontSize: 9, cellPadding: 5 },
          headStyles: { fillColor: [17, 24, 39], textColor: 255 },
          theme: 'grid',
        });
        y = ((pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 14;
      }

      if (section.type === 'table' && section.columns && section.columns.length > 0) {
        autoTable(pdf, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [section.columns],
          body: (section.rows ?? []).map((r) =>
            section.columns!.map((_, idx) => r[idx] ?? '')
          ),
          styles: { fontSize: 8.5, cellPadding: 4.5 },
          headStyles: { fillColor: [0, 102, 255], textColor: 255 },
          theme: 'striped',
        });
        y = ((pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 14;
      }
    }
  });

  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(156, 163, 175);
    pdf.text(
      `SENSORIUM Studio · Page ${i} / ${totalPages}`,
      pageWidth - margin,
      pageHeight - 24,
      { align: 'right' }
    );
  }

  const name = sanitizeDownloadBase(baseName || artifacts[0].tabTitle);
  pdf.save(`${name}.pdf`);
}
