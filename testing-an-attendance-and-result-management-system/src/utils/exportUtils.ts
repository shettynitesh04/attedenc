import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export function exportTableToPdf(params: {
  title: string;
  subtitle: string;
  metadata?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
  summarySections?: Array<{ heading: string; body: string }>;
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(params.title, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(params.subtitle, 14, 25);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);

  let yPos = 36;
  if (params.metadata && params.metadata.length > 0) {
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    for (const m of params.metadata) {
      doc.text(`${m.label}: ${m.value}`, 14, yPos);
      yPos += 5;
    }
    yPos += 2;
  }

  autoTable(doc, {
    startY: yPos,
    head: [params.columns],
    body: params.rows,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  if (params.summarySections && params.summarySections.length > 0) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? yPos + 20;
    let sy = finalY + 10;
    for (const sec of params.summarySections) {
      if (sy > 265) {
        doc.addPage();
        sy = 18;
      }
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(sec.heading, 14, sy);
      sy += 5;
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      const wrapped = doc.splitTextToSize(sec.body, 182);
      doc.text(wrapped, 14, sy);
      sy += wrapped.length * 4.5 + 4;
    }
  }

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export function exportSheetsToExcel(params: {
  sheets: Array<{
    name: string;
    rows: Array<Record<string, string | number | boolean | null>>;
    colWidths?: number[];
  }>;
  filename: string;
}) {
  const wb = XLSX.utils.book_new();
  for (const s of params.sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length > 0 ? s.rows : [{ Info: 'No records' }]);
    if (s.colWidths) {
      ws['!cols'] = s.colWidths.map((wch) => ({ wch }));
    } else if (s.rows.length > 0) {
      const keys = Object.keys(s.rows[0]);
      ws['!cols'] = keys.map((k) => ({ wch: Math.max(14, Math.min(44, k.length + 6)) }));
    }
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`);
}
