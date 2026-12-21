import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlignmentType,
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
import type { RunRecord, StudioArtifactDocument } from '../types/agent';
import type { EnrichedSensoriumService, ServiceStatisticsReport } from './servicesAnalytics';

export function exportServicesPdf(stats: ServiceStatisticsReport, services: EnrichedSensoriumService[]) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(17, 19, 23);
  doc.text('SENSORIUM CAFM PRO — Operational & Service Audit', 14, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(142, 146, 156);
  doc.text(`Generated on ${new Date().toLocaleString()} · ${stats.totalServices} services analyzed`, 14, 27);

  doc.setDrawColor(217, 107, 67);
  doc.setLineWidth(0.5);
  doc.line(14, 32, pageWidth - 14, 32);

  // Summary KPI box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(17, 19, 23);
  doc.text('Executive Summary', 14, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Global SLA Availability: ${stats.availabilityPct}% (${stats.onlineCount}/${stats.totalServices} online)`, 14, 50);
  doc.text(`Median Latency (p50): ${stats.p50LatencyMs} ms  |  Tail Latency (p95): ${stats.p95LatencyMs} ms`, 14, 57);
  doc.text(`Degraded Services: ${stats.degradedCount}  |  Standby Services: ${stats.standbyCount}`, 14, 64);

  // Table of services
  const tableRows = services.slice(0, 80).map((s, idx) => [
    String(idx + 1).padStart(3, '0'),
    s.name,
    s.rubriqueTitle,
    s.status.toUpperCase(),
    `${s.latencyMs}ms`,
    `${s.uptimePct.toFixed(1)}%`,
  ]);

  autoTable(doc, {
    startY: 72,
    head: [['#', 'Service Name', 'Category', 'Status', 'Latency', 'Uptime']],
    body: tableRows,
    theme: 'striped',
    headStyles: { fillColor: [20, 21, 24] },
    styles: { fontSize: 8, cellPadding: 3 },
  });

  doc.save('sensorium-services-audit.pdf');
}

export async function exportServicesDocx(stats: ServiceStatisticsReport, services: EnrichedSensoriumService[]) {
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            text: 'SENSORIUM CAFM PRO — Operational & Service Audit',
            heading: HeadingLevel.TITLE,
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Generated on ${new Date().toLocaleString()} · ${stats.totalServices} services analyzed`,
                italics: true,
                color: '8E929C',
              }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: 'Executive Summary',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Global SLA Availability: ${stats.availabilityPct}% (${stats.onlineCount}/${stats.totalServices} online)\n` }),
              new TextRun({ text: `Median Latency (p50): ${stats.p50LatencyMs} ms | Tail Latency (p95): ${stats.p95LatencyMs} ms\n` }),
              new TextRun({ text: `Degraded Services: ${stats.degradedCount} | Standby Services: ${stats.standbyCount}` }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            text: 'Service Registry Sample',
            heading: HeadingLevel.HEADING_1,
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Service Name')] }),
                  new TableCell({ children: [new Paragraph('Category')] }),
                  new TableCell({ children: [new Paragraph('Status')] }),
                  new TableCell({ children: [new Paragraph('Latency')] }),
                ],
              }),
              ...services.slice(0, 30).map(
                (s) =>
                  new TableRow({
                    children: [
                      new TableCell({ children: [new Paragraph(s.name)] }),
                      new TableCell({ children: [new Paragraph(s.rubriqueTitle)] }),
                      new TableCell({ children: [new Paragraph(s.status)] }),
                      new TableCell({ children: [new Paragraph(`${s.latencyMs}ms`)] }),
                    ],
                  })
              ),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sensorium-services-audit.docx';
  a.click();
  URL.revokeObjectURL(url);
}

export function buildDefaultArtifactsFromRun(run: RunRecord): StudioArtifactDocument[] {
  if (run.artifacts && run.artifacts.length > 0) {
    return run.artifacts;
  }

  const slug = run.agentName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 22) || 'Agent';
  const nowIso = run.timestamp || new Date().toISOString();

  const summaryArtifact: StudioArtifactDocument = {
    id: `art-summary-${run.id}`,
    tabTitle: `Summary_${slug}`,
    docTitle: `OPERATIONAL SUMMARY · ${run.agentName.toUpperCase()}`,
    docType: 'DOCX',
    headerMeta: {
      organization: 'SENSORIUM CAFM · AGENT ORBIT STUDIO',
      department: `${run.groupTitle} Pillar · ${run.model || 'gemini-4-hydrogen'}`,
      reference: run.id,
      subtitle: run.prompt ? `Brief: ${run.prompt}` : `Run on ${new Date(nowIso).toLocaleString()}`,
    },
    sections: [
      {
        id: 'sec-def-1',
        heading: '1. MISSION IDENTIFICATION',
        kind: 'keyValues',
        keyValues: [
          { label: 'AI Agent', value: run.agentName },
          { label: 'Business Pillar', value: run.groupTitle },
          { label: 'Status', value: run.status.toUpperCase() },
          { label: 'Execution Duration', value: `${run.durationMs} ms` },
          { label: 'AI Model', value: run.model || 'gemini-4-hydrogen' },
        ],
      },
      {
        id: 'sec-def-2',
        heading: '2. EXECUTIVE SUMMARY',
        kind: 'paragraph',
        content: run.summary,
      },
    ],
    updatedAt: nowIso,
  };

  const deliverablesArtifact: StudioArtifactDocument = {
    id: `art-deliv-${run.id}`,
    tabTitle: 'Deliverables_Actions',
    docTitle: 'DELIVERABLES & ACTION PLAN',
    docType: 'PDF',
    headerMeta: {
      organization: 'SENSORIUM CAFM · AGENT ORBIT STUDIO',
      department: `${run.agentName} (${run.groupTitle})`,
    },
    sections: [
      {
        id: 'sec-deliv-1',
        heading: '1. STRUCTURED DELIVERABLES',
        kind: 'bullets',
        items:
          run.deliverables && run.deliverables.length > 0
            ? run.deliverables
            : ['Operational summary generated by Agent Orbit'],
      },
      {
        id: 'sec-deliv-2',
        heading: '2. RECOMMENDED NEXT STEPS',
        kind: 'bullets',
        items:
          run.nextActions && run.nextActions.length > 0
            ? run.nextActions
            : ['Continue refining via follow-up instructions in the left pane'],
      },
    ],
    updatedAt: nowIso,
  };

  return [summaryArtifact, deliverablesArtifact];
}

function sanitizeFileSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/gi, '-')
      .replace(/^-|-$/g, '') || 'studio-document'
  );
}

export function exportStudioArtifactPdf(artifact: StudioArtifactDocument, agentName?: string): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxLineWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  if (artifact.headerMeta?.organization) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 86, 179);
    doc.text(artifact.headerMeta.organization, pageWidth / 2, y, { align: 'center', maxWidth: maxLineWidth });
    y += 5;
  }

  if (artifact.headerMeta?.department) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 102, 204);
    doc.text(artifact.headerMeta.department, pageWidth / 2, y, { align: 'center', maxWidth: maxLineWidth });
    y += 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(185, 28, 28);
  const titleLines = doc.splitTextToSize(artifact.docTitle, maxLineWidth) as string[];
  doc.text(titleLines, pageWidth / 2, y, { align: 'center' });
  y += titleLines.length * 6 + 2;

  if (artifact.headerMeta?.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(55, 65, 81);
    const subLines = doc.splitTextToSize(artifact.headerMeta.subtitle, maxLineWidth) as string[];
    doc.text(subLines, pageWidth / 2, y, { align: 'center' });
    y += subLines.length * 4.5 + 3;
  }

  for (const section of artifact.sections) {
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 86, 179);
    doc.text(section.heading, margin, y);
    y += 2;
    doc.setDrawColor(0, 102, 204);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;

    if (section.keyValues && section.keyValues.length > 0) {
      for (const kv of section.keyValues) {
        ensureSpace(12);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(107, 114, 128);
        doc.text(kv.label, margin + 2, y);
        y += 4.2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(17, 24, 39);
        const valLines = doc.splitTextToSize(kv.value, maxLineWidth - 4) as string[];
        for (const line of valLines) {
          ensureSpace(6);
          doc.text(line, margin + 2, y);
          y += 4.6;
        }
        y += 1.5;
      }
    }

    if (section.content) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(31, 41, 55);
      const bodyLines = doc.splitTextToSize(section.content, maxLineWidth) as string[];
      for (const line of bodyLines) {
        ensureSpace(6);
        doc.text(line, margin, y);
        y += 4.8;
      }
      y += 2;
    }

    if (section.items && section.items.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(31, 41, 55);
      for (const item of section.items) {
        const bulletLines = doc.splitTextToSize(`• ${item}`, maxLineWidth - 4) as string[];
        for (const line of bulletLines) {
          ensureSpace(6);
          doc.text(line, margin + 2, y);
          y += 4.8;
        }
      }
      y += 2;
    }

    if (section.table && section.table.headers.length > 0 && section.table.rows.length > 0) {
      ensureSpace(22);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [section.table.headers],
        body: section.table.rows,
        theme: 'grid',
        headStyles: { fillColor: [0, 86, 179], textColor: [255, 255, 255], fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 2.5, textColor: [31, 41, 55] },
      });
      const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
      y = (typeof finalY === 'number' ? finalY : y + 20) + 6;
    }

    y += 2;
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(156, 163, 175);
    doc.text(
      `${agentName ? `${agentName} · ` : ''}${artifact.tabTitle} · Page ${p}/${totalPages}`,
      pageWidth / 2,
      pageHeight - 10,
      { align: 'center' }
    );
  }

  doc.save(`${sanitizeFileSlug(artifact.tabTitle)}.pdf`);
}

export async function exportStudioArtifactDocx(
  artifact: StudioArtifactDocument,
  agentName?: string
): Promise<void> {
  const children: Array<Paragraph | Table> = [];

  if (artifact.headerMeta?.organization) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: artifact.headerMeta.organization,
            bold: true,
            size: 18,
            color: '0056B3',
          }),
        ],
      })
    );
  }

  if (artifact.headerMeta?.department) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: artifact.headerMeta.department,
            size: 18,
            color: '0066CC',
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: artifact.docTitle,
          bold: true,
          size: 30,
          color: 'B91C1C',
        }),
      ],
    })
  );

  if (artifact.headerMeta?.subtitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: artifact.headerMeta.subtitle,
            size: 19,
            color: '374151',
          }),
        ],
      })
    );
  }

  for (const section of artifact.sections) {
    children.push(
      new Paragraph({
        spacing: { before: 220, after: 120 },
        border: {
          bottom: {
            color: '0066CC',
            space: 4,
            style: BorderStyle.SINGLE,
            size: 8,
          },
        },
        children: [
          new TextRun({
            text: section.heading,
            bold: true,
            size: 23,
            color: '0056B3',
          }),
        ],
      })
    );

    if (section.keyValues && section.keyValues.length > 0) {
      for (const kv of section.keyValues) {
        children.push(
          new Paragraph({
            spacing: { before: 80, after: 20 },
            children: [
              new TextRun({
                text: kv.label,
                size: 18,
                color: '6B7280',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 100 },
            children: [
              new TextRun({
                text: kv.value,
                bold: true,
                size: 20,
                color: '111827',
              }),
            ],
          })
        );
      }
    }

    if (section.content) {
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: section.content,
              size: 20,
              color: '1F2937',
            }),
          ],
        })
      );
    }

    if (section.items && section.items.length > 0) {
      for (const item of section.items) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: item,
                size: 20,
                color: '1F2937',
              }),
            ],
          })
        );
      }
    }

    if (section.table && section.table.headers.length > 0 && section.table.rows.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: section.table.headers.map(
                (header) =>
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: header, bold: true, size: 18, color: '0056B3' })],
                      }),
                    ],
                  })
              ),
            }),
            ...section.table.rows.map(
              (row) =>
                new TableRow({
                  children: row.map(
                    (cell) =>
                      new TableCell({
                        children: [
                          new Paragraph({
                            children: [new TextRun({ text: cell, size: 18, color: '1F2937' })],
                          }),
                        ],
                      })
                  ),
                })
            ),
          ],
        })
      );
    }
  }

  if (agentName) {
    children.push(
      new Paragraph({
        spacing: { before: 240 },
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `Generated by ${agentName} · SENSORIUM Agent Orbit Studio`,
            italics: true,
            size: 16,
            color: '9CA3AF',
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileSlug(artifact.tabTitle)}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
