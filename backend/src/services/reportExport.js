import ExcelJS from 'exceljs';

export { toPdf } from './reportPdf.js';

/**
 * Every report is turned into one generic shape before export:
 *   { title, subtitle: [lines], columns: [{ key, label, width, align, number }], rows: [{...}], totalsRow? }
 * so Excel and PDF share one code path. The PDF (reportPdf.js) also reads:
 *   statement: { company: { name, address, category, licence, logo, official, place }, meta: [[label, value]], notes: [lines] }
 *   column.date (YYYY-MM-DD shown as DD/MM/YYYY), column.nowrap, column.group (shared heading above the column)
 */

export const toExcel = async (table) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HoldOnn';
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
