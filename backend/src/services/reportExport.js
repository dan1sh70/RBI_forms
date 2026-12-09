import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Every report is turned into one generic shape before export:
 *   { title, subtitle: [lines], columns: [{ key, label, width, align, number }], rows: [{...}], totalsRow? }
 * so Excel and PDF share one code path.
 */

const fmtNum = (v) =>
  typeof v === 'number' ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v ?? '';

export const toExcel = async (table) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ForexFlow';
  const ws = wb.addWorksheet(table.sheetName || 'Report', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1 } });
  let r = 1;
  ws.getCell(r, 1).value = table.title;
  ws.getCell(r, 1).font = { bold: true, size: 13 };
  r += 1;
  for (const line of table.subtitle || []) {
    ws.getCell(r, 1).value = line;
    r += 1;
  }
  r += 1;
  const header = ws.getRow(r);
  table.columns.forEach((c, i) => {
    header.getCell(i + 1).value = c.label;
    header.getCell(i + 1).font = { bold: true };
    header.getCell(i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    ws.getColumn(i + 1).width = c.width || 14;
  });
  r += 1;
  const write = (row, bold = false) => {
    const xr = ws.getRow(r);
    table.columns.forEach((c, i) => {
      const cell = xr.getCell(i + 1);
      cell.value = row[c.key] ?? '';
      if (c.number && typeof row[c.key] === 'number') cell.numFmt = '#,##0.00';
      if (bold || row._bold) cell.font = { bold: true };
    });
    r += 1;
  };
  table.rows.forEach((row) => write(row));
  if (table.totalsRow) write(table.totalsRow, true);
  return wb.xlsx.writeBuffer();
};

export const toPdf = async (table) => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 841.89; // A4 landscape
  const H = 595.28;
  const margin = 28;
  const usable = W - margin * 2;
  const totalWidth = table.columns.reduce((s, c) => s + (c.width || 14), 0);
  const colW = table.columns.map((c) => ((c.width || 14) / totalWidth) * usable);
  const size = table.columns.length > 12 ? 6.5 : 7.5;
  const lineH = size + 5;

  let page;
  let y;
  const fit = (text, f, width) => {
    let s = String(text ?? '');
    while (s.length > 1 && f.widthOfTextAtSize(s, size) > width - 4) s = s.slice(0, -1);
    return s;
  };
  const drawRow = (row, f, shade = false) => {
    if (y < margin + lineH) newPage();
    if (shade) page.drawRectangle({ x: margin, y: y - 3, width: usable, height: lineH, color: rgb(0.89, 0.91, 0.94) });
    let x = margin;
    table.columns.forEach((c, i) => {
      const raw = row === null ? c.label : row[c.key];
      const text = fit(row !== null && c.number ? fmtNum(raw) : raw, f, colW[i]);
      const tw = f.widthOfTextAtSize(text, size);
      const tx = c.number || c.align === 'right' ? x + colW[i] - tw - 2 : x + 2;
      page.drawText(text, { x: tx, y, size, font: f, color: rgb(0.06, 0.07, 0.1) });
      x += colW[i];
    });
    page.drawLine({ start: { x: margin, y: y - 3 }, end: { x: W - margin, y: y - 3 }, thickness: 0.3, color: rgb(0.8, 0.82, 0.86) });
    y -= lineH;
  };
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - margin - 4;
    page.drawText(table.title, { x: margin, y, size: 11, font: bold });
    y -= 14;
    for (const line of table.subtitle || []) {
      page.drawText(String(line), { x: margin, y, size: 8, font });
      y -= 11;
    }
    y -= 6;
    drawRow(null, bold, true);
  };
  newPage();
  table.rows.forEach((row) => drawRow(row, row._bold ? bold : font));
  if (table.totalsRow) drawRow(table.totalsRow, bold, true);

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - margin - 50, y: 14, size: 7, font }));
  return Buffer.from(await pdf.save());
};
