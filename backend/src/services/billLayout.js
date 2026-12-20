import { stateLabel, stateOfGstin, toStateCode } from '../utils/gstState.js';
import { rgb, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import QRCode from 'qrcode';

/**
 * Draws the 4-page bill (Tax Invoice - Cash Memo, Form A2, Annexure, FEMA declaration) as vector
 * pages laid out like the money changer's existing printed bill, and fills in the values.
 * No template PDF is needed. Coordinates are in points from the TOP-LEFT of an A4 page;
 * for text, `y` is the middle of the line.
 */

// What was chosen on the bill, else the customer's own state, else ours: the same order the tax is worked out in.
export const placeOfSupplyText = (invoice, company) =>
  invoice.placeOfSupply ||
  stateLabel(toStateCode(invoice.customerSnapshot?.stateCode) || stateOfGstin(invoice.customerSnapshot?.gstinUin)) ||
  company.defaultPlaceOfSupply;

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
const INK = rgb(0, 0, 0);
const VALUE_INK = rgb(0.05, 0.1, 0.35); // filled-in values print in dark blue, like a typed entry
const SHADE = rgb(0.9, 0.92, 0.96);
const MUTED = rgb(0.35, 0.38, 0.45);

const fmtDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' });
};
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = (n) => Number(n || 0).toFixed(2);
// The standard PDF fonts only carry WinAnsi characters.
const safe = (s) => String(s ?? '').replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
// Filled-in values print in capitals on every form, as on the money changer's printed bill.
// Email addresses keep their case.
const upper = (s) => {
  const str = String(s ?? '');
  return str.includes('@') ? str : str.toUpperCase();
};

class Painter {
  constructor(page, fonts, warnings) {
    this.page = page;
    this.f = fonts;
    this.warnings = warnings;
  }
  width(text, size, bold = false) {
    return (bold ? this.f.bold : this.f.regular).widthOfTextAtSize(safe(text), size);
  }
  // Draw text; `align` left/right/center relative to x; trims to maxWidth with "..."
  text(text, x, y, { size = 8, bold = false, align = 'left', maxWidth = 0, color = INK, underline = false } = {}) {
    let str = safe(text).trim();
    if (!str) return 0;
    const font = bold ? this.f.bold : this.f.regular;
    if (maxWidth && font.widthOfTextAtSize(str, size) > maxWidth) {
      this.warnings.push(`Text shortened: "${str.slice(0, 30)}"`);
      while (str.length > 3 && font.widthOfTextAtSize(`${str}...`, size) > maxWidth) str = str.slice(0, -1);
      str += '...';
    }
    const w = font.widthOfTextAtSize(str, size);
    const dx = align === 'right' ? -w : align === 'center' ? -w / 2 : 0;
    const baseline = PAGE_H - y - size * 0.35;
    this.page.drawText(str, { x: x + dx, y: baseline, size, font, color });
    if (underline) this.page.drawLine({ start: { x: x + dx, y: baseline - 1.5 }, end: { x: x + dx + w, y: baseline - 1.5 }, thickness: 0.6, color });
    return w;
  }
  value(text, x, y, opts = {}) {
    return this.text(upper(text), x, y, { size: 8.5, color: VALUE_INK, ...opts });
  }
  // Wrap a value over several lines; returns the number of lines used.
  wrap(text, x, y, maxWidth, { size = 8, lineGap = 9.5, maxLines = 3, color = VALUE_INK, bold = false, align = 'left' } = {}) {
    text = upper(text);
    const words = safe(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (this.width(next, size, bold) > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else cur = next;
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      this.warnings.push(`Text shortened: "${safe(text).slice(0, 30)}"`);
      lines.length = maxLines;
      lines[maxLines - 1] += '...';
    }
    lines.forEach((l, i) => this.text(l, x, y + i * lineGap, { size, color, bold, maxWidth, align }));
    return lines.length;
  }
  line(x1, y1, x2, y2 = y1, thickness = 0.6) {
    this.page.drawLine({ start: { x: x1, y: PAGE_H - y1 }, end: { x: x2, y: PAGE_H - y2 }, thickness, color: INK });
  }
  rect(x1, y1, x2, y2, thickness = 0.8) {
    this.page.drawRectangle({ x: x1, y: PAGE_H - y2, width: x2 - x1, height: y2 - y1, borderColor: INK, borderWidth: thickness });
  }
  // A ruled table: cols = x edges, rows = y edges. Draws the outer box and every cell line.
  grid(cols, rows, thickness = 0.8) {
    rows.forEach((y) => this.line(cols[0], y, cols[cols.length - 1], y, thickness));
    cols.forEach((x) => this.line(x, rows[0], x, rows[rows.length - 1], thickness));
  }
  checkbox(x, y, checked) {
    this.rect(x, y - 3.8, x + 7.6, y + 3.8, 0.7);
    if (checked) this.tick(x + 3.8, y);
  }
  tick(cx, cy) {
    this.page.drawLine({ start: { x: cx - 3, y: PAGE_H - cy }, end: { x: cx - 0.8, y: PAGE_H - cy - 2.6 }, thickness: 1.3, color: VALUE_INK });
    this.page.drawLine({ start: { x: cx - 0.8, y: PAGE_H - cy - 2.6 }, end: { x: cx + 3.6, y: PAGE_H - cy + 3.4 }, thickness: 1.3, color: VALUE_INK });
  }
  // A label followed by a ruled line up to `lineEnd`, with the value written on the line.
  field(label, x, y, lineEnd, value, { size = 9.9, valueOpts = {} } = {}) {
    const w = this.text(label, x, y, { size });
    const start = x + w + 3;
    this.line(start, y + 4.5, lineEnd);
    if (value !== undefined && value !== null && String(value) !== '') {
      this.value(value, start + 3, y - 0.5, { maxWidth: lineEnd - start - 4, ...valueOpts });
    }
    return start;
  }
  async image(pdfDoc, dataUrl, x, yTop, w, h, { resize = true } = {}) {
    if (!dataUrl || !String(dataUrl).startsWith('data:image')) return;
    try {
      const raw = Buffer.from(dataUrl.split(',')[1], 'base64');
      const png = resize ? await sharp(raw).resize(480, 160, { fit: 'inside' }).png().toBuffer() : await sharp(raw).png().toBuffer();
      const img = await pdfDoc.embedPng(png);
      const s = Math.min(w / img.width, h / img.height);
      this.page.drawImage(img, { x, y: PAGE_H - yTop - img.height * s, width: img.width * s, height: img.height * s });
    } catch (err) {
      this.warnings.push(`Signature could not be added: ${err.message}`);
    }
  }
}

// ---------------- Page 1: Tax Invoice - Cash Memo ----------------
// Fields the printed bill shows in capitals, whatever case they were typed in.
const caps = (v) => (v == null || v === '' ? v : String(v).toUpperCase());

const drawTaxInvoice = async (pdfDoc, page, fonts, { invoice, company, warnings, anchors = {} }) => {
  const p = new Painter(page, fonts, warnings);
  const cust = invoice.customerSnapshot || {};
  const L = 7.5; // label size


  // The money changer's own logo, top-left (uploaded in Settings > Company)
  if (company.logo) await p.image(pdfDoc, company.logo, 16, 36, 150, 70, { resize: false });
  p.text('TAX INVOICE - CASH MEMO', 236, 82, { size: 12, bold: true, align: 'center' });
  p.line(14, 120, 579);

  // Left block: the money changer
  const left = [
    ['GSTIN NO.', 127.5, company.gstinNo],
    ['SAC CODE', 139.3, company.sacCode],
    ['STATE CODE', 151, company.stateCode],
    ['COMPANY', 162.8, caps(company.companyName)],
    ['Contact No', 181, company.contactNo],
    ['ADDRESS', 203.4, null],
    ['EMAIL ID', 225.6, company.emailId],
    ['INVOICE NO.', 237.4, invoice.invoiceNumber || 'DRAFT'],
    ['DATE OF INVOICE', 249.2, fmtDate(invoice.invoiceDate)],
    ['MANUAL BILL REF', 260.3, invoice.manualBillRef],
    ['PAN NO', 271.4, company.panNo],
    ['PLACE OF SUPPLY', 282.5, placeOfSupplyText(invoice, company)],
    ['DESCRIPTION OF SERVICE', 293.6, caps(invoice.descriptionOfService || 'Foreign Exchange Services')],
    ['RBI LICENSE NO.', 304.8, company.rbiLicenseNo],
    ['GST REF. NO.', 317.8, company.gstRefNo]
  ];
  left.forEach(([label, y, v]) => {
    p.text(label, 16, y, { size: L, bold: true });
    p.text(':', 114, y, { size: L, bold: true });
    if (v) p.value(v, 122, y, { size: 8, maxWidth: 182, bold: label === 'INVOICE NO.' || label === 'COMPANY' });
  });
  p.wrap(caps(company.address), 122, 203.4, 182, { size: 7.5, lineGap: 8.6, maxLines: 2 });

  // Right block: the customer
  const rx = 310;
  const vx = 410;
  p.text('DETAILS OF PERSON WHOM THE INVOICE IS BILLED', rx, 127.5, { size: L, bold: true });
  const right = [
    ['PARTY NAME', 139.3, invoice.partyName || 'INDIVIDUAL'],
    ['PAX NAME', 151, cust.fullName],
    ['PAN NO.', 162.8, cust.panNumber],
    ['ADDRESS', 181, null],
    ['STATE CODE', 212.6, cust.stateCode],
    ['GSTIN/UIN', 225.6, cust.gstinUin],
    ['CONTACT NO.', 238, cust.mobile],
    ['NATIONALITY', 249.8, cust.nationality],
    ['PASSPORT NO.', 262.2, cust.passportNumber],
    ['COUNTRY TO BE VISITED', 283.8, invoice.countryToVisit],
    ['PURPOSE OF VISIT', 294.3, caps(invoice.purposeOfVisit)],
    ['PAID BY NAME', 305.4, invoice.paidByName || cust.fullName],
    ['PAID BY PAN', 334.2, invoice.paidByPan || cust.panNumber]
  ];
  right.forEach(([label, y, v]) => {
    p.text(label, rx, y, { size: L, bold: true });
    if (v) p.value(v, vx, y, { size: 8, maxWidth: 169, bold: label === 'PARTY NAME' });
  });
  p.wrap(cust.residentialAddress, vx, 181, 169, { size: 7.5, lineGap: 8.6, maxLines: 3 });

  // Currency lines
  const items = invoice.items?.length ? invoice.items : [];
  const ic = [14, 70.6, 155.7, 186.4, 280, 353, 393.7, 510, 580];
  const top = 342.7;
  const headH = 13;
  const rowH = 12.5;
  const nRows = Math.max(1, Math.min(items.length, 4));
  if (items.length > 4) warnings.push('Only the first 4 currency lines fit on the tax invoice');
  const rowsY = [top, top + headH];
  for (let i = 0; i < nRows; i++) rowsY.push(rowsY[rowsY.length - 1] + rowH);
  const totalBottom = rowsY[rowsY.length - 1] + rowH;
  p.grid(ic, rowsY);
  // Total row: one merged cell up to TAXABLE VALUE
  p.line(ic[0], totalBottom, ic[8], totalBottom, 0.8);
  [ic[0], ic[6], ic[7], ic[8]].forEach((x) => p.line(x, rowsY[rowsY.length - 1], x, totalBottom, 0.8));
  ['SR.NO', 'CURRENCY', 'SX', 'PE AMOUNT', 'RATE', 'PER', 'TAXABLE VALUE', 'AMOUNT'].forEach((h, i) => p.text(h, ic[i] + 3, top + headH / 2, { size: 7.5, bold: true }));
  items.slice(0, 4).forEach((it, i) => {
    const y = rowsY[i + 1] + rowH / 2;
    p.value(it.srNo || i + 1, ic[0] + 3, y, { size: 8 });
    p.value(`${it.currency}${it.instrument && it.instrument !== 'CN' ? ` (${it.instrument})` : ''}`, ic[1] + 3, y, { size: 8 });
    p.value(it.si || (invoice.transactionType === 'Purchase' ? 'P' : 'S'), ic[2] + 3, y, { size: 8 });
    p.value(Number(it.peAmount).toLocaleString('en-IN'), ic[4] - 3, y, { size: 8, align: 'right' });
    p.value(it.rate, ic[5] - 3, y, { size: 8, align: 'right' });
    p.value(it.per || 1, ic[6] - 3, y, { size: 8, align: 'right' });
    p.value(plain(it.taxableValue), ic[7] - 3, y, { size: 8, align: 'right' });
    p.value(plain(it.amount), ic[8] - 3, y, { size: 8, align: 'right' });
  });
  const totY = rowsY[rowsY.length - 1] + rowH / 2;
  p.text('Total', ic[6] - 3, totY, { size: 7.5, align: 'right' });
  p.value(plain(items.reduce((s, i) => s + Number(i.taxableValue || 0), 0)), ic[7] - 3, totY, { size: 8, align: 'right' });
  p.value(plain(invoice.baseAmount ?? invoice.grossInr), ic[8] - 3, totY, { size: 8, align: 'right', bold: true });

  // Taxes
  const tTop = totalBottom + 13.5;
  const taxes = invoice.taxes?.length ? invoice.taxes : [];
  const taxRows = Math.max(2, taxes.length);
  const tRows = [tTop, tTop + 13];
  for (let i = 0; i < taxRows; i++) tRows.push(tRows[tRows.length - 1] + 12.5);
  p.grid([14, 510, 580], tRows);
  p.text('TAX CODE DESCRIPTION', 17, tTop + 6.5, { size: 7.5, bold: true });
  p.text('AMOUNT', 513, tTop + 6.5, { size: 7.5, bold: true });
  taxes.forEach((t, i) => {
    const y = tRows[i + 1] + 6.25;
    p.value(t.name, 17, y, { size: 8 });
    p.value(plain(t.amount), 577, y, { size: 8, align: 'right' });
  });
  const tb = tRows[tRows.length - 1];

  const otherCharges = Number(invoice.totalCommission || 0) + Number(invoice.tcs?.amount || 0) + Number(invoice.totalOtherCharges || 0);
  const totals = [
    ['TOTAL TAXES', 8.5, plain(invoice.totalTaxes)],
    ['TOTAL OTHER CHARGES', 25.5, plain(otherCharges)],
    ['R OFF', 41.2, plain(invoice.roundOff)],
    ['TOTAL INVOICE VALUE IN FIGURE', 56.2, money(invoice.totalInvoiceValue)]
  ];
  totals.forEach(([label, dy, v]) => {
    p.text(label, 16, tb + dy, { size: L, bold: true });
    p.value(v, 577, tb + dy, { size: label.startsWith('TOTAL INVOICE') ? 9 : 8, align: 'right', bold: label.startsWith('TOTAL INVOICE') });
  });
  // What makes up "other charges", in small print so the customer can see it
  const parts = [];
  if (invoice.totalCommission) parts.push(`commission ${plain(invoice.totalCommission)}`);
  if (invoice.tcs?.amount) parts.push(`TCS @${invoice.tcs.rate}% ${plain(invoice.tcs.amount)}`);
  if (invoice.totalOtherCharges) parts.push(`other ${plain(invoice.totalOtherCharges)}`);
  if (parts.length) p.value(`(${parts.join(', ')})`, 130, tb + 25.5, { size: 6.5, color: VALUE_INK });
  p.text('TOTAL INVOICE VALUE IN WORDS', 16, tb + 74.5, { size: L, bold: true });
  p.value(invoice.totalInvoiceValueInWords, 160, tb + 74.5, { size: 8, maxWidth: 418 });

  // Electronic reference: one row per way the customer paid / was paid
  const pay = invoice.payment || {};
  const fema = invoice.femaDeclaration?.paymentDetails || {};
  const er = invoice.electronicReference || {};
  const rp = invoice.transactionType === 'Purchase' ? 'P' : 'R';
  const receipts = [
    ['cashInr', 'C', 'CASH', '', '', ''],
    ['cardInr', 'B', 'CARD', '', '', fema.bankNameBranch || ''],
    ['chequeInr', 'B', 'CHQ/DD', fema.chequeDdNo, fema.dated, fema.drawnOn || fema.bankNameBranch],
    ['bankTransferInr', 'B', 'NEFT/RTGS', '', '', fema.bankTransferFrom]
  ]
    .filter(([k]) => Number(pay[k]) > 0)
    .map(([k, cb, code, chq, chqdt, drawn]) => ({ cb, code, amount: pay[k], chq, chqdt, drawn }));
  if (!receipts.length && er.amount) receipts.push({ cb: er.cb, code: er.code, amount: er.amount, chq: er.chqNo, chqdt: er.chqDt, drawn: er.drawnOn });
  p.text('ELECTRONIC REFERENCE NO.', 16, tb + 107.7, { size: L });
  if (invoice.issuedAt || invoice.invoiceNumber) p.value(er.receiptNo || '', 130, tb + 107.7, { size: 8 });
  const ec = [14, 109.9, 190.3, 230.9, 274, 310.7, 351.9, 407.4, 450.6, 516, 580];
  const eTop = tb + 119.7;
  const eRows = [eTop, eTop + 12.5];
  const nReceipts = Math.max(1, Math.min(receipts.length, 4));
  for (let i = 0; i < nReceipts; i++) eRows.push(eRows[eRows.length - 1] + 12.5);
  p.grid(ec, eRows);
  ['Receipt Date', 'Receipt No', 'Bank', 'R/P', 'CB', 'Code', 'Amount', 'Chqno', 'Chqdt', 'Drawnon'].forEach((h, i) => p.text(h, ec[i] + 3, eTop + 6.25, { size: 7.5, bold: true }));
  receipts.slice(0, 4).forEach((r, i) => {
    const y = eRows[i + 1] + 6.25;
    p.value(er.receiptDate || fmtDate(invoice.invoiceDate), ec[0] + 3, y, { size: 7.5 });
    p.value(er.receiptNo || invoice.invoiceNumber || '', ec[1] + 3, y, { size: 7, maxWidth: ec[2] - ec[1] - 5 });
    p.value(er.bank || '', ec[2] + 3, y, { size: 7.5, maxWidth: ec[3] - ec[2] - 5 });
    p.value(rp, ec[3] + 3, y, { size: 7.5 });
    p.value(r.cb, ec[4] + 3, y, { size: 7.5 });
    p.value(r.code, ec[5] + 3, y, { size: 6.5, maxWidth: ec[6] - ec[5] - 4 });
    p.value(plain(r.amount), ec[7] - 3, y, { size: 7.5, align: 'right' });
    p.value(r.chq, ec[7] + 3, y, { size: 7, maxWidth: ec[8] - ec[7] - 5 });
    p.value(r.chqdt, ec[8] + 3, y, { size: 7, maxWidth: ec[9] - ec[8] - 5 });
    p.value(r.drawn, ec[9] + 3, y, { size: 7, maxWidth: ec[10] - ec[9] - 5 });
  });
  const eb = eRows[eRows.length - 1];

  p.line(14, eb + 13.5, 579);
  p.text(`Whether tax is payable under RCM: ${invoice.reverseCharge ? 'Yes' : 'No'}`, 16, eb + 24, { size: 7.5, bold: true });

  // GST e-invoice QR and IRN (B2B bills): in the free space beside the RCM lines
  const ei = invoice.einvoice || {};
  if (ei.status === 'generated' && ei.signedQrCode) {
    const qrPng = await QRCode.toBuffer(ei.signedQrCode, { errorCorrectionLevel: 'L', margin: 1, width: 300 });
    const qr = await pdfDoc.embedPng(qrPng);
    page.drawImage(qr, { x: 525, y: PAGE_H - 112, width: 54, height: 54 });
    anchors.qrLeft = 525;
    p.text(`IRN: ${ei.irn}`, 210, eb + 24, { size: 6 });
    p.text(`Ack No: ${ei.ackNo}  Ack Dt: ${new Date(ei.ackDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}${ei.mode === 'sandbox' ? '  (SANDBOX)' : ''}`, 210, eb + 33, { size: 6 });
  }

  // Signatures
  const sl = eb + 51.5;
  anchors.signatoryTop = sl;
  await p.image(pdfDoc, invoice.signatures?.customerSignature, 40, sl - 15, 110, 14);
  await p.image(pdfDoc, invoice.signatures?.authorisedSignatory, 450, sl - 15, 110, 14);
  p.line(14, sl, 173);
  p.line(429, sl, 580);
  p.text('Signature of customer', 52, sl + 10, { size: 7.5, bold: true });
  p.text('Authorised Signatory', 470, sl + 10, { size: 7.5, bold: true });

  // TCS annexure
  const an = invoice.tcsAnnexure || {};
  p.text('ANNEXURE (Details of the TCS)', 297.6, sl + 61, { size: 15, bold: true, align: 'center' });
  const ac = [14, 43.2, 112.5, 174.6, 242, 310, 376.7, 443.4, 510, 580];
  const aTop = sl + 77;
  p.grid(ac, [aTop, aTop + 19.5, aTop + 38]);
  ['ID', 'Trans Type', 'BillDate', 'Party Code', 'Pan Number', 'Brnch Code', 'Bill Number', 'Bill Amount', 'TCS Collected'].forEach((h, i) =>
    p.text(h, (ac[i] + ac[i + 1]) / 2, aTop + 9.75, { size: 7.5, bold: true, align: 'center' })
  );
  if (invoice.invoiceNumber) {
    const ay = aTop + 28.75;
    const cells = [
      an.id || '1',
      caps(an.transType || invoice.transactionType),
      an.billDate || fmtDate(invoice.invoiceDate),
      an.partyCode || String(invoice.customerId || '').slice(-6).toUpperCase(),
      an.panNumber || cust.panNumber,
      an.branchCode || invoice.branchCode,
      an.billNumber || invoice.invoiceNumber,
      plain(an.billAmount || invoice.grossInr),
      plain(an.tcsCollected ?? invoice.tcs?.amount)
    ];
    cells.forEach((v, i) => p.value(v, (ac[i] + ac[i + 1]) / 2, ay, { size: 7, align: 'center', maxWidth: ac[i + 1] - ac[i] - 4 }));
  }
  anchors.contentBottom = aTop + 38;
  if (aTop + 38 > PAGE_H - 20) warnings.push('Tax invoice page is very full');
};

// ---------------- Page 2: Form A2 ----------------
// Same look as the modern tax invoice, with shaded headings and ruled boxes, but no company header:
// the header is not part of Form A2. The lettered
// fields (a to n) and the declaration keep the wording of the printed form. The LRS limit and
// section 10(5) declarations are on page 4.
const INSTRUMENT_NAMES = { CN: 'Currency notes', CARD: 'Travel card', TC: "Traveller's cheques" };
const sameName = (a, b) => upper(a).replace(/\s+/g, ' ').trim() === upper(b).replace(/\s+/g, ' ').trim();

// One row per currency and instrument, so a long bill still fits on the page.
export const formA2Lines = (items = []) => {
  const byKey = new Map();
  for (const i of items) {
    const instrument = i.instrument || 'CN';
    const key = `${i.currency}|${instrument}`;
    const row = byKey.get(key) || { currency: i.currency, instrument, amount: 0, inr: 0, rates: new Set() };
    row.amount += Number(i.peAmount || 0);
    row.inr += Number(i.amount || 0);
    row.rates.add(`${i.rate}${Number(i.per || 1) > 1 ? ` per ${i.per}` : ''}`);
    byKey.set(key, row);
  }
  return [...byKey.values()].map(({ rates, ...r }) => ({ ...r, rate: rates.size === 1 ? [...rates][0] : 'Various' }));
};

// Whoever pays is the remitter. "Self" is only true when that is the applicant.
export const formA2Remitter = (invoice) => {
  const a2 = invoice.formA2 || {};
  const applicant = invoice.customerSnapshot?.fullName || '';
  const name = a2.remitterName || invoice.paidByName || applicant;
  const self = sameName(name, applicant);
  const given = String(a2.relationship || '').trim();
  return { name, relationship: self ? given || 'Self' : /^self$/i.test(given) ? '' : given };
};

const drawFormA2 = async (pdfDoc, page, fonts, { invoice, company = {}, warnings }) => {
  const p = new Painter(page, fonts, warnings);
  const cust = invoice.customerSnapshot || {};
  const a2 = invoice.formA2 || {};
  const X0 = 24;
  const X1 = 571;
  const MID = 297.6;
  const shade = (x1, y1, x2, y2) => page.drawRectangle({ x: x1, y: PAGE_H - y2, width: x2 - x1, height: y2 - y1, color: SHADE, opacity: 0.85 });
  const section = (y, title, note) => {
    shade(X0, y, X1, y + 15);
    p.rect(X0, y, X1, y + 15, 0.6);
    const w = p.text(title, X0 + 5, y + 7.5, { size: 8.6, bold: true });
    if (note) p.text(note, X0 + 5 + w + 6, y + 7.5, { size: 7, color: MUTED });
    return y + 15;
  };
  // Boxed label and value. Every box prints even when empty, so it can be completed by hand.
  const cell = (x1, x2, y, h, label, value, { lines = 1 } = {}) => {
    p.rect(x1, y, x2, y + h, 0.5);
    const w = p.text(label, x1 + 5, y + (lines > 1 ? 8.5 : h / 2), { size: 7.6 });
    if (value == null || value === '') return;
    const vx = x1 + 5 + w + 5;
    if (lines > 1) p.wrap(value, vx, y + 8.5, x2 - vx - 4, { size: 8.2, lineGap: 9.5, maxLines: lines });
    else p.value(value, vx, y + h / 2, { size: 8.4, maxWidth: x2 - vx - 4 });
  };

  const lines = formA2Lines(invoice.items);
  const summary = lines.map((r) => `${r.currency} ${r.amount.toLocaleString('en-IN')}`).join(', ');
  const rowH = lines.length > 8 ? 9.5 : lines.length > 4 ? 11.5 : 14;
  const H = lines.length > 4 ? 14.5 : 19;
  const gap = lines.length > 4 ? 4 : 7;

  p.text('FORM A2', MID, 64, { size: 13, bold: true, align: 'center' });
  p.text('Application cum Declaration (To be completed by the Applicant)', MID, 77, { size: 8.6, align: 'center' });
  p.text('Application for drawal of foreign exchange', MID, 88, { size: 8.6, bold: true, align: 'center' });
  if (invoice.status === 'draft') p.text('DRAFT - NOT ISSUED', X1, 64, { size: 8, bold: true, align: 'right', color: rgb(0.75, 0.1, 0.1) });
  if (invoice.status === 'reversed') p.text('REVERSED', X1, 64, { size: 9, bold: true, align: 'right', color: rgb(0.75, 0.1, 0.1) });

  let y = section(97, '1. Details of the Applicant');
  const full = (label, value, h = H, opts) => {
    cell(X0, X1, y, h, label, value, opts);
    y += h;
  };
  const pair = (l1, v1, l2, v2) => {
    cell(X0, MID, y, H, l1, v1);
    cell(MID, X1, y, H, l2, v2);
    y += H;
  };
  const travelDate = /^\d{4}-\d{2}-\d{2}$/.test(a2.dateOfTravel || '') ? fmtDate(`${a2.dateOfTravel}T12:00:00+05:30`) : a2.dateOfTravel;
  const remitter = formA2Remitter(invoice);
  full('a) Name:', cust.fullName);
  full('b) Address:', cust.residentialAddress, 24, { lines: 2 });
  full('c) PAN No of traveller:', cust.panNumber);
  pair('d) Passport No:', cust.passportNumber, 'Place of issue:', cust.passportPlaceOfIssue);
  pair('Date of issue:', fmtDate(cust.passportIssueDate), 'Expiry date:', fmtDate(cust.passportExpiryDate));
  pair('e) Nationality:', cust.nationality, 'f) Residential status:', cust.residentialStatus);
  pair('g) E-mail ID:', cust.email, 'h) Mobile No:', cust.mobile);
  pair('i) Country of visit:', invoice.countryToVisit, 'j) Duration (No. of days):', a2.durationDays);
  cell(X0, 345, y, H, 'k) Airline / Ticket No:', a2.airlineTicketNo);
  cell(345, 450, y, H, 'PNR No:', a2.pnrNo);
  cell(450, X1, y, H, 'l) Date of travel:', travelDate);
  y += H;
  pair('m) Remitter name:', remitter.name, 'n) Relationship:', remitter.relationship);

  // 2. What is being bought, straight from the bill
  y = section(y + gap, '2. Details of Foreign Exchange required');
  const fc = [X0, 60, 130, 270, 370, 450, X1];
  const heads = [['Sl. No.', 'center'], ['Currency', 'center'], ['Issued as', 'left'], ['Amount (foreign currency)', 'right'], ['Rate (Rs.)', 'right'], ['Equivalent to Rs.', 'right']];
  const at = (i, al) => (al === 'right' ? fc[i + 1] - 4 : al === 'center' ? (fc[i] + fc[i + 1]) / 2 : fc[i] + 4);
  const edges = [y, y + 13];
  const n = Math.max(1, lines.length);
  for (let i = 0; i < n; i++) edges.push(edges[edges.length - 1] + rowH);
  p.grid(fc, edges, 0.5);
  heads.forEach(([h, al], i) => p.text(h, at(i, al), y + 6.5, { size: 7.2, bold: true, align: al }));
  lines.forEach((r, ri) => {
    const cells = [ri + 1, r.currency, INSTRUMENT_NAMES[r.instrument] || r.instrument, r.amount.toLocaleString('en-IN'), r.rate, money(r.inr)];
    cells.forEach((v, i) => p.value(v, at(i, heads[i][1]), edges[ri + 1] + rowH / 2, { size: rowH < 11 ? 7.4 : 8.2, align: heads[i][1], maxWidth: fc[i + 1] - fc[i] - 6 }));
  });
  y = edges[edges.length - 1];
  p.rect(X0, y, X1, y + 14, 0.5);
  const totalInr = lines.reduce((s, r) => s + r.inr, 0);
  p.text('Total value of foreign exchange (before taxes and charges)', 446, y + 7, { size: 7.4, bold: true, align: 'right' });
  if (lines.length) p.value(money(totalInr), X1 - 4, y + 7, { size: 8.6, bold: true, align: 'right' });
  y += 14;

  // 3. Beneficiary
  y = section(y + gap, '3. Foreign Exchange to be remitted / Draft to be issued', '(fill only for a remittance or draft)');
  full('Fund transferred (currency & amount):', a2.fundTransferred || (a2.beneficiaryName ? summary : ''));
  pair("Beneficiary's name:", a2.beneficiaryName, 'Account / IBAN No:', a2.accountIbanNo);
  full("Beneficiary's address:", a2.beneficiaryAddress);
  pair('Name of the bank:', a2.bankName, 'SWIFT or Sort code:', a2.swiftOrSort);
  full("Address of beneficiary's bank:", a2.bankAddress);
  pair('Transit code:', a2.transitCode, 'BSB code:', a2.bsbCode);

  // 4. Purpose
  y = section(y + gap, '4. Purpose of the transaction', '(all purpose codes are listed on the Annexure, Page 3)');
  const code = a2.purposeCode || 'S0306';
  const known = PURPOSES.find((x) => x.code === code)?.short || '';
  const typed = a2.purposeDescription || '';
  const description = known && typed && !sameName(known, typed) ? `${known} - ${typed}` : known || typed;
  const lc = [X0, 60, 200, 290, X1];
  p.grid(lc, [y, y + 13, y + 28], 0.5);
  ['Sl. No.', 'Whether under LRS (Yes/No)', 'Purpose code', 'Description'].forEach((h, i) => p.text(h, lc[i] + 5, y + 6.5, { size: 7.4, bold: true }));
  ['1', a2.underLrs || 'Yes', code, description].forEach((v, i) => p.value(v, lc[i] + 5, y + 20.5, { size: 8.4, bold: i === 2, maxWidth: lc[i + 1] - lc[i] - 8 }));
  y += 28;

  // 5. Declaration, signed by the applicant
  y = section(y + gap, '5. Declaration by the Applicant', '(under FEMA 1999)');
  const signH = lines.length > 4 ? 68 : 76;
  p.rect(X0, y, X1, y + signH, 0.5);
  const wI = p.text('I,', X0 + 6, y + 11, { size: 8.8 });
  const nameEnd = 218;
  p.line(X0 + 8 + wI, y + 15.5, nameEnd, y + 15.5, 0.5);
  p.value(cust.fullName, X0 + 11 + wI, y + 10.5, { size: 8.4, maxWidth: nameEnd - X0 - wI - 13 });
  p.text('declare that the total amount of foreign exchange remitted/purchased is for the', nameEnd + 4, y + 11, { size: 8.8 });
  p.text('purpose indicated as per Item 2 on Page 3.', X0 + 6, y + 22.5, { size: 8.8 });
  const wD = p.text('Date:', X0 + 6, y + signH - 9, { size: 8 });
  p.value(a2.declarationDate || fmtDate(invoice.invoiceDate), X0 + 10 + wD, y + signH - 9, { size: 8.4 });
  p.line(160, y + signH - 16, 372, y + signH - 16, 0.5);
  p.text('Signature of natural guardian (only if the applicant is a minor)', 266, y + signH - 9, { size: 7, align: 'center' });
  await p.image(pdfDoc, invoice.signatures?.customerSignature, 420, y + signH - 39, 120, 22);
  p.line(400, y + signH - 16, X1 - 8, y + signH - 16, 0.5);
  p.text('Signature of Customer', (400 + X1 - 8) / 2, y + signH - 9, { size: 8, bold: true, align: 'center' });
  y += signH;

  // 6. Office use. No AD code is printed: a money changer is identified by its RBI licence.
  y = section(y + gap, '6. For office use only', '(to be filled in by the Authorised Dealer / Money Changer)');
  const oMid = 360;
  const oH = 14.5;
  const oTop = y;
  const branch = [invoice.branchCode, company.ffmcPlace].filter(Boolean).join(', ');
  [
    ['Bill / Form No:', invoice.invoiceNumber || 'DRAFT', 'Date:', fmtDate(invoice.invoiceDate)],
    ['RBI Licence No:', company.rbiLicenseNo, 'Branch:', branch]
  ].forEach(([l1, v1, l2, v2]) => {
    cell(X0, 215, y, oH, l1, v1);
    cell(215, oMid, y, oH, l2, v2);
    y += oH;
  });
  cell(X0, oMid, y, 24, 'Currency & amount:', summary, { lines: 2 });
  y += 24;
  cell(X0, oMid, y, oH, 'Equivalent to Rs.:', lines.length ? money(totalInr) : '');
  y += oH;
  p.rect(oMid, oTop, X1, y, 0.5);
  p.text(`For ${upper(company.companyName)}`, (oMid + X1) / 2, oTop + 8, { size: 7, bold: true, align: 'center', maxWidth: X1 - oMid - 8 });
  await p.image(pdfDoc, invoice.signatures?.authorisedSignatory, 405, y - 40, 120, 22);
  p.line(oMid + 20, y - 15, X1 - 20, y - 15, 0.5);
  p.text('Authorised Signatory', (oMid + X1) / 2, y - 7, { size: 7.6, align: 'center' });
  if (y > PAGE_H - 12) warnings.push('Form A2 page is very full');
};

// ---------------- Page 3: Annexure (purpose codes) ----------------
export const PURPOSES = [
  { group: 'Travel', code: 'S0301', text: 'Business Travel', short: 'Business travel' },
  { code: 'S0303', text: 'Travel for pilgrimage', short: 'Pilgrimage' },
  { code: 'S0304', text: 'Travel for Medical treatment', short: 'Medical treatment' },
  { code: 'S0305', text: 'Travel for education (Including fees, hostel expenses etc..)', short: 'Education' },
  { code: 'S0306', text: ['Other travel (including holiday trips and payment for settling international', 'credit cards transactions)'], short: 'Other travel' },
  { group: ['Personal Cultural and', 'Recreational Services'], code: 'S1101', text: ['Film Shooting (Audio visual and related services like Motion picture and', 'video production, distribution and projection services)'], short: 'Film shooting' },
  { code: 'S1107', text: 'Education (e., fees for correspondence courses abroad)', short: 'Correspondence courses' },
  { code: 'S1099', text: 'Other services not included elsewhere', short: 'Other services' }
];
const OTHER_PURPOSES = [
  'a. Emigration Consultancy Fees',
  'b. Emigration Fees',
  'c. Fee for participation in global conferences and specialized training',
  'd. Remittance for participation in international events/competitions',
  '    (towards training, sponsorship and prize money)',
  'e. Remittance under educational tie up',
  'f. Remittance towards fees for examinations held in India and abroad',
  '    and additional score sheets for GRE, TOEFL etc.,',
  'g. Employment and processing, assessment fees for overseas job',
  '    applications',
  'h. Skills/credential assessment fees for intending migrants',
  'i. Visa Fees',
  'j. Processing fees for registration of documents as required by',
  '    Portuguese/other Governments',
  'k. Registration/Subscription/Membership fees to International',
  '    Organizations',
  'l. Disbursement of crew wages'
];

const drawAnnexure = (page, fonts, { invoice, warnings }) => {
  const p = new Painter(page, fonts, warnings);
  const anx = invoice.annexure || {};
  const code = invoice.formA2?.purposeCode || '';
  p.text('Annexure', 55.6, 63.4, { size: 9, bold: true });
  const c = [45.8, 160.2, 215.8, 528.4, 548];
  const rows = [72, 103.3, 121, 140.6, 161.5, 183, 212.6, 243.3, 263, 282.5, 475.5];
  p.grid(c, rows, 0.9);
  p.text('Purpose Group Name', 52, 87.6, { size: 8, bold: true });
  p.text('Purpose', 165, 83.5, { size: 8, bold: true });
  p.text('Code', 165, 92, { size: 8, bold: true });
  p.text('Description', 221, 87.6, { size: 8, bold: true });
  PURPOSES.forEach((pp, i) => {
    const y1 = rows[i + 1];
    const y2 = rows[i + 2];
    const mid = (y1 + y2) / 2;
    const groups = [].concat(pp.group || []);
    groups.forEach((g, k) => p.text(g, 52, mid - ((groups.length - 1) * 9.4) / 2 + k * 9.4, { size: 8.2, bold: true }));
    p.text(pp.code, 165, mid, { size: 8.4, bold: true });
    const t = [].concat(pp.text);
    t.forEach((line, k) => p.text(line, 221, mid - ((t.length - 1) * 9.4) / 2 + k * 9.4, { size: 8.3, bold: true }));
    if (pp.code === code) p.tick(538.2, mid);
  });
  OTHER_PURPOSES.forEach((line, i) => p.text(line.trim(), line.startsWith(' ') ? 241.5 : 233, 301 + i * 9.6, { size: 8.3, bold: true }));
  p.text('Additional Information declared by the Applicant', 297.6, 495, { size: 10, bold: true, align: 'center' });
  p.text('1. Details of foreign exchange required: (Specify currency & Amount)', 34, 522, { size: 10, bold: true });
  const notes = anx.currencyNotes || (invoice.items || []).filter((i) => (i.instrument || 'CN') === 'CN').map((i) => `${i.currency} ${Number(i.peAmount).toLocaleString('en-IN')}`).join(', ');
  const cards = anx.travelCard || (invoice.items || []).filter((i) => i.instrument === 'CARD').map((i) => `${i.currency} ${Number(i.peAmount).toLocaleString('en-IN')}`).join(', ');
  p.field('a) Currency Notes:', 34, 541.5, 561, notes);
  p.field('b) Travel card:', 34, 562.4, 561, cards);
  p.line(34, 577, 561, 577, 1.4);
  p.text('2. Purpose of Travel: (tick appropriate purpose)', 34, 593, { size: 10, bold: true });
  const cb = anx.purposeCheckboxes || {};
  [
    ['leisureTravel', 'Leisure Travel', 36, 610],
    ['higherStudies', 'Higher Studies', 36, 624.6],
    ['employment', 'Employment*', 36, 639],
    ['emigration', 'Emigration*', 36, 652.7],
    ['medicalTreatment', 'Medical Treatment abroad', 36, 667],
    ['filmShooting', 'Film Shooting', 307, 610],
    ['crewWages', 'Disbursement of Crew Wages', 307, 624.6],
    ['others', 'Others (Specify)', 307, 639]
  ].forEach(([k, label, x, y]) => {
    p.checkbox(x, y, Boolean(cb[k]));
    p.text(label, x + 12, y, { size: 9.6 });
  });
  p.line(304, 654, 566);
  p.value(cb.othersSpecify, 310, 649, { maxWidth: 250 });
  p.text('Name and address of the hospital where the treatment is proposed to be undertaken:', 49, 679, { size: 9.6 });
  p.line(34, 703, 566);
  p.line(34, 719.4, 566);
  p.wrap(anx.hospitalNameAddress, 38, 697.5, 525, { size: 8.5, lineGap: 16.4, maxLines: 2 });
  p.text('I undertake to submit statement of expenses incurred for medical treatment, with necessary supporting, as stipulated by', 34, 740, { size: 9.6 });
  p.text('Reserve Bank of India within 15 days of my return to India.', 34, 752, { size: 9.6 });
  p.line(34, 765, 566, 765, 1.4);
  p.text('*iii & iv Foreign exchange to be released only prior to first departure from India (reload of cards not allowed)', 34, 777, { size: 9.6, bold: true });
};

// ---------------- Page 4: FEMA declaration ----------------
const drawFema = async (pdfDoc, page, fonts, { invoice, company, lrsHistory = [], warnings }) => {
  const p = new Painter(page, fonts, warnings);
  const cust = invoice.customerSnapshot || {};
  const fema = invoice.femaDeclaration || {};
  const pay = fema.paymentDetails || {};
  const S = 9.8;
  const x = 25;
  p.text('Declaration under section 10 (5) of FEMA 1999', 297.6, 50.4, { size: 11.5, bold: true, align: 'center', underline: true });
  [
    'I hereby declare that the transaction, the details of which are specifically mentioned above and the purpose thereof will not',
    'involve and is not designed for the purpose of any contravention or evasion of the provisions of the Foreign Exchange',
    'Management Act 1999 or any rule, regulation, notification, direction or order issued there under.'
  ].forEach((t, i) => p.text(t, x, 76.5 + i * 12.8, { size: S }));
  p.text('2. Details of the remittances made/transactions effected under the LRS in the current financial year (April-March)', x, 129, { size: S });

  // LRS history: this customer's earlier purchases this year (from our own books)
  const c = [25, 67.4, 106.6, 161.5, 573];
  const rowsShown = lrsHistory.length > 2 ? 1 : Math.max(1, lrsHistory.length);
  const rowH = 26.8 / rowsShown;
  const rows = [143, 176.6];
  for (let i = 0; i < rowsShown; i++) rows.push(rows[rows.length - 1] + rowH);
  p.grid(c, rows, 0.9);
  p.text('Sl.', 29, 154, { size: S, bold: true });
  p.text('No', 29, 165, { size: S, bold: true });
  p.text('Date', 74, 159.8, { size: S, bold: true });
  p.text('Amount', 112, 159.8, { size: S, bold: true });
  p.text('Name and Address of AD Branch/FFMC through which the transaction has been', 166, 154, { size: S, bold: true });
  p.text('effected', 166, 165, { size: S, bold: true });
  const ffmc = `${company.companyName || ''}, ${company.address || ''}`;
  if (lrsHistory.length > 2) {
    const total = lrsHistory.reduce((s, h) => s + Number(h.usd || 0), 0);
    const y = rows[1] + rowH / 2;
    p.value(`1-${lrsHistory.length}`, 29, y, { size: 7.5 });
    p.value(`${fmtDate(lrsHistory[0].date)} on`, 69, y, { size: 6.5 });
    p.value(`USD ${Math.round(total).toLocaleString('en-IN')}`, 109, y, { size: 7 });
    p.value(`${lrsHistory.length} purchases from ${ffmc}`, 165, y, { size: 7, maxWidth: 404 });
  } else if (lrsHistory.length) {
    lrsHistory.forEach((h, i) => {
      const y = rows[i + 1] + rowH / 2;
      p.value(i + 1, 29, y, { size: 7.5 });
      p.value(fmtDate(h.date), 69, y, { size: 6.8 });
      p.value(`USD ${Math.round(h.usd).toLocaleString('en-IN')}`, 109, y, { size: 7 });
      p.value(`${h.invoiceNumber}, ${ffmc}`, 165, y, { size: 7, maxWidth: 404 });
    });
  } else {
    p.value('NIL', 165, rows[1] + rowH / 2, { size: 8 });
  }

  [
    '3. The total amount of foreign exchange purchased from or remitted through, all sources in India during this financial year',
    'including this application is within USD 2,50,000 the annual limit prescribed by Reserve Bank of India for the said purpose',
    'and certify that the foreign exchange will not be used for prohibited purposes.'
  ].forEach((t, i) => p.text(t, x, 220.5 + i * 12.6, { size: S }));
  p.text('4. The address appearing on my Passport is my correct permanent address OR I am submitting separate address proof.', x, 273.4, { size: S });
  p.text('5. I am neither a Politically Exposed Person (PEP) nor related to any of the PEPs.', x, 295.6, { size: S });
  p.text('Declaration by Foreign Passport Holder', x, 321.8, { size: S, bold: true });

  // 6. Only for a foreign passport holder
  const foreign = cust.nationality && !/^indian?$/i.test(String(cust.nationality).trim());
  // 6. lines are laid out by measuring, so the right edge lines up like the printed form
  const w6 = p.text('6. I.', x, 344.7, { size: S });
  const tail = '(Country name) Passport';
  const tailW = p.width(tail, S);
  p.text(tail, 573, 344.7, { size: S, align: 'right' });
  const holder = ', holder of';
  const hW = p.width(holder, S);
  const l1s = x + w6 + 4;
  const l1e = 222;
  p.line(l1s, 349, l1e);
  p.text(holder, l1e + 1, 344.7, { size: S });
  p.line(l1e + hW + 5, 349, 573 - tailW - 4);
  const wNo = p.text('No.', x, 357.7, { size: S });
  p.line(x + wNo + 4, 362, 220);
  p.text('(hereby declare that I am permanently resident in India and not availing of', 224, 357.7, { size: S });
  p.text('facilities for remittance of my Salary, Savings etc., abroad in terms of the existing regulations under FEMA 1999.', x, 370.8, { size: S });
  if (foreign) {
    p.value(cust.fullName, l1s + 3, 343.5, { size: 8, maxWidth: l1e - l1s - 4 });
    p.value(cust.nationality, l1e + hW + 8, 343.5, { size: 8, maxWidth: 573 - tailW - l1e - hW - 14 });
    p.value(cust.passportNumber, x + wNo + 7, 356.5, { size: 8, maxWidth: 160 });
  }
  p.line(25, 397, 573, 397, 1.2);

  p.text('Payment details', x, 416.6, { size: 12, bold: true });
  const mid = 299.5;
  const end = 571;
  const cashInr = pay.cash || (Number(invoice.payment?.cashInr) > 0 ? `Rs. ${money(invoice.payment.cashInr)}` : '');
  p.field('a) Cash', x, 440, mid, cashInr, { size: S });
  p.field('PAN No: (Remitter)', 304, 440, end, pay.remitterPan || invoice.paidByPan || cust.panNumber, { size: S });
  p.field('b) Cheque/DD No:', x, 469, mid, pay.chequeDdNo || (Number(invoice.payment?.chequeInr) > 0 ? `(Rs. ${money(invoice.payment.chequeInr)})` : ''), { size: S });
  p.field('(Bank Name & Branch)', 304, 469, end, pay.bankNameBranch, { size: S });
  p.field('Dated', x, 491, mid, pay.dated, { size: S });
  p.field('drawn on', 304, 491, end, pay.drawnOn, { size: S });
  p.field('c) Credit/Debit Card No:', x, 515, mid, pay.cardNo || (Number(invoice.payment?.cardInr) > 0 ? `(Rs. ${money(invoice.payment.cardInr)})` : ''), { size: S });
  // Fill the obvious ones from the bill so the counter doesn't have to type them
  const payer = invoice.paidByName || cust.fullName || '';
  p.field('Name of card holder', 304, 515, end, pay.cardHolderName || (Number(invoice.payment?.cardInr) > 0 ? payer : ''), { size: S });
  p.field('d) Bank transfer from account of:', x, 541.5, end, pay.bankTransferFrom || (Number(invoice.payment?.bankTransferInr) > 0 ? `${payer} (Rs. ${money(invoice.payment.bankTransferInr)})` : ''), { size: S });
  p.line(25, 565, 573);
  const wd1 = p.text('Date:', x, 596, { size: S });
  p.value(fema.declarationDate || fmtDate(invoice.invoiceDate), x + wd1 + 5, 595.6, { size: 8.5 });
  p.text('Signature of Customer', 571, 596, { size: S, align: 'right' });
  await p.image(pdfDoc, invoice.signatures?.customerSignature, 470, 570, 100, 20);
  p.line(25, 605, 573);

  p.text('Certificate by the Full-Fledged Money Changer', 297.6, 623, { size: 10.5, bold: true, align: 'center', underline: true });
  p.text('This is to certify that the remittance is not being made by /to ineligible entities and that the remittance is in conformity with', x, 648.8, { size: S });
  p.text('the instructions issued by the Reserve Bank from time to time under the scheme.', x, 661.8, { size: S });
  p.line(25, 685, 573);
  const w = p.text('Name and designation of the authorized official:', x, 703, { size: S });
  p.value(fema.ffmcOfficialNameDesignation || company.ffmcOfficialName, x + w + 6, 702.6, { size: 8, maxWidth: 540 - w });
  const wd2 = p.text('Date:', x, 747, { size: S });
  p.value(fema.ffmcDate || fmtDate(invoice.invoiceDate), x + wd2 + 5, 746.6, { size: 8.5 });
  const wp = p.text('Place:', 260, 747, { size: S });
  p.value(fema.ffmcPlace || company.ffmcPlace, 260 + wp + 5, 746.6, { size: 8.5 });
  // The printed form says "Signature of Customer" here too; it is where the FFMC official signs.
  p.text('Signature of Customer', 571, 747, { size: S, align: 'right' });
  await p.image(pdfDoc, invoice.signatures?.ffmcOfficialSignature || invoice.signatures?.authorisedSignatory, 470, 720, 100, 20);
};

// A large, faint company logo with the company name under it, drawn first so it sits behind the bill.
// Falls back to the name alone when no logo is uploaded (Settings > Company).
const WATERMARK_OPACITY = 0.08;
const drawWatermark = async (pdfDoc, page, fonts, company, warnings) => {
  const name = safe(String(company.companyName || '').toUpperCase()).trim();
  const cx = PAGE_W / 2;
  let nameY = PAGE_H / 2; // pdf-lib y, from the bottom
  if (company.logo && String(company.logo).startsWith('data:image')) {
    try {
      const raw = Buffer.from(company.logo.split(',')[1], 'base64');
      // Flatten onto white so a transparent logo washes out evenly; colours are kept, like a printed watermark.
      const png = await sharp(raw).resize(900, 900, { fit: 'inside' }).flatten({ background: '#ffffff' }).trim().png().toBuffer();
      const img = await pdfDoc.embedPng(png);
      const s = Math.min(330 / img.width, 300 / img.height);
      const w = img.width * s;
      const h = img.height * s;
      const top = PAGE_H / 2 + h / 2 + 100;
      page.drawImage(img, { x: cx - w / 2, y: top - h, width: w, height: h, opacity: WATERMARK_OPACITY, blendMode: 'Multiply' });
      nameY = top - h - 40;
    } catch (err) {
      warnings.push(`Logo watermark could not be added: ${err.message}`);
    }
  }
  if (!name) return;
  let size = 56;
  while (size > 18 && fonts.bold.widthOfTextAtSize(name, size) > PAGE_W - 70) size -= 2;
  const w = fonts.bold.widthOfTextAtSize(name, size);
  page.drawText(name, { x: cx - w / 2, y: nameY, size, font: fonts.bold, color: rgb(0.1, 0.25, 0.55), opacity: WATERMARK_OPACITY });
};

// ---------------- Corporate bill: Bill of Supply - Cash Memo ----------------
// Bill to another FFMC / AD / RMC, as one A4 page: company header, supplier and billed-to boxes,
// currency table, totals, receipt details, signatures and the TCS annexure, over a faint logo watermark.
// It is a Bill of Supply: inter se sale/purchase of foreign currency amongst authorised dealers is GST-exempt.
/**
 * The one-page cash memo layout. kind 'bos': the corporate Bill of Supply (GST-exempt dealer trade).
 * kind 'tax': the same clean layout as a retail Tax Invoice (the "Modern" bill template), with GST.
 */
const drawCashMemo = (kind) => async (pdfDoc, page, fonts, { invoice, company, warnings, anchors = {} }) => {
  const tax = kind === 'tax';
  // A bulk trade with an individual or corporate (not a dealer) carries GST.
  const gst = tax || Number(invoice.totalTaxes || 0) > 0;
  const p = new Painter(page, fonts, warnings);
  const party = invoice.partySnapshot || {};
  const cust = invoice.customerSnapshot || {};
  const isSale = invoice.transactionType !== 'Purchase';
  const X0 = 24;
  const X1 = 571;
  const shade = (x1, y1, x2, y2) => page.drawRectangle({ x: x1, y: PAGE_H - y2, width: x2 - x1, height: y2 - y1, color: SHADE, opacity: 0.85 });
  // A table with a shaded header row; cols are x edges, heads are [label, align].
  const table = (cols, top, heads, rows, { headH = 14, rowH = 13, size = 7.8 } = {}) => {
    const n = Math.max(1, rows.length);
    shade(cols[0], top, cols[cols.length - 1], top + headH);
    const edges = [top, top + headH];
    for (let i = 0; i < n; i++) edges.push(edges[edges.length - 1] + rowH);
    p.grid(cols, edges, 0.6);
    const at = (i, al) => (al === 'right' ? cols[i + 1] - 4 : al === 'center' ? (cols[i] + cols[i + 1]) / 2 : cols[i] + 4);
    heads.forEach(([h, al], i) => p.text(h, at(i, al), top + headH / 2, { size: 7.2, bold: true, align: al }));
    rows.forEach((r, ri) =>
      r.forEach((v, i) => {
        if (v === '' || v == null) return;
        const al = heads[i][1];
        p.value(v, at(i, al), edges[ri + 1] + rowH / 2, { size, align: al, maxWidth: cols[i + 1] - cols[i] - 6 });
      })
    );
    return edges[edges.length - 1];
  };

  await drawWatermark(pdfDoc, page, fonts, company, warnings);

  // Header: logo left, company centred, bill title under it
  if (company.logo) await p.image(pdfDoc, company.logo, X0, 26, 84, 64, { resize: false });
  const cx = 335;
  p.text(upper(company.companyName), cx, 36, { size: 14, bold: true, align: 'center', maxWidth: 400 });
  let hy = 51;
  if (company.licenceCategory) {
    p.text(upper(company.licenceCategory), cx, hy, { size: 8.5, bold: true, align: 'center', maxWidth: 400, color: MUTED });
    hy += 11;
  }
  hy += (p.wrap(company.address, cx, hy, 400, { size: 8, lineGap: 9.5, maxLines: 2, color: INK, align: 'center' }) - 1) * 9.5 + 10;
  const contact = [company.contactNo && `Ph: ${company.contactNo}`, company.emailId && `Email: ${company.emailId}`].filter(Boolean).join('   |   ');
  if (contact) p.text(contact, cx, hy, { size: 7.5, align: 'center', maxWidth: 400 });
  p.line(X0, 98, X1, 98, 1.2);
  // Bulk dealer trades print as a Purchase Memo or a Sell Memo (a GST Bill of Supply).
  p.text(tax ? 'TAX INVOICE - CASH MEMO' : isSale ? 'SELL MEMO' : 'PURCHASE MEMO', 297.6, 110, { size: 12, bold: true, align: 'center' });
  p.text(tax ? (isSale ? '(Sale of foreign currency)' : '(Purchase of foreign currency)') : `(${gst ? 'Tax Invoice' : 'Bill of Supply'} - Bulk ${isSale ? 'Sale' : 'Purchase'} of foreign currency)`, 297.6, 122, { size: 7, align: 'center', color: MUTED });
  if (invoice.status === 'draft') p.text('DRAFT - NOT ISSUED', X1, 110, { size: 8, bold: true, align: 'right', color: rgb(0.75, 0.1, 0.1) });
  if (invoice.status === 'reversed') p.text('REVERSED', X1, 110, { size: 9, bold: true, align: 'right', color: rgb(0.75, 0.1, 0.1) });

  // Strip: the four things people look for first
  const sTop = 132;
  const sc = [X0, 161, 298, 435, X1];
  const when = invoice.issuedAt || invoice.invoiceDate;
  const time = when ? new Date(when).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '';
  shade(X0, sTop, X1, sTop + 12);
  p.grid(sc, [sTop, sTop + 12, sTop + 27], 0.6);
  [
    ['INVOICE NO.', invoice.invoiceNumber || 'DRAFT'],
    ['DATE & TIME', `${fmtDate(invoice.invoiceDate)} ${time}`.trim()],
    ['PLACE OF SUPPLY', invoice.placeOfSupply || [party.stateCode, party.state].filter(Boolean).join(' ') || placeOfSupplyText(invoice, company)],
    ['MANUAL BILL REF', invoice.manualBillRef]
  ].forEach(([h, v], i) => {
    p.text(h, sc[i] + 5, sTop + 6, { size: 6.8, bold: true, color: MUTED });
    if (v) p.value(v, sc[i] + 5, sTop + 19.5, { size: 8.5, bold: i === 0, maxWidth: sc[i + 1] - sc[i] - 9 });
  });

  // Supplier and billed-to boxes
  const bTop = sTop + 35;
  const mid = 297.6;
  const boxRow = (x, labelW, w, y, label, value, lines = 1, bold = false) => {
    p.text(label, x, y, { size: 7, bold: true });
    p.text(':', x + labelW - 6, y, { size: 7, bold: true });
    const used = value ? p.wrap(value, x + labelW, y, w - labelW, { size: 7.8, lineGap: 9, maxLines: lines, bold }) : 1;
    return y + 11.5 + (used - 1) * 9;
  };
  // The retail tax invoice prints every field of the classic bill, filled in or not, so nothing is missing.
  const leftRows = tax ? [
    ['GSTIN', company.gstinNo],
    ['PAN', company.panNo],
    ['STATE CODE', company.stateCode],
    ['SAC CODE', company.sacCode || '997157'],
    ['COMPANY', company.companyName, 2, true],
    ['ADDRESS', company.address, 3],
    ['CONTACT NO.', company.contactNo],
    ['EMAIL ID', company.emailId],
    ['RBI LICENCE NO.', company.rbiLicenseNo],
    ['RBI LOCATION', company.rbiLocation || company.ffmcPlace],
    ['GST REF. NO.', company.gstRefNo],
    ...(company.cinNo ? [['CIN', company.cinNo]] : []),
    ['DESCRIPTION OF SERVICE', invoice.descriptionOfService || 'Foreign Exchange Services', 2]
  ] : [
    ['GSTIN', company.gstinNo],
    ['PAN', company.panNo],
    ['STATE CODE', company.stateCode],
    ['SAC CODE', company.sacCode || '997157'],
    ['RBI LICENCE NO.', company.rbiLicenseNo],
    ['RBI LOCATION', company.rbiLocation || company.ffmcPlace],
    ['GST REF. NO.', company.gstRefNo],
    ['CIN', company.cinNo],
    ['SERVICE', invoice.descriptionOfService || 'Foreign Exchange Services']
  ].filter(([, v]) => v);
  const rightRows = tax ? [
    ['PARTY NAME', invoice.partySnapshot?.partyName || (invoice.entity === 'Corporate' ? 'CORPORATE' : 'INDIVIDUAL'), 1, true],
    ['PAX NAME', cust.fullName, 2, true],
    ['PAN NO.', cust.panNumber],
    ['ADDRESS', cust.residentialAddress, 3],
    ['STATE CODE', cust.stateCode],
    ['GSTIN / UIN', cust.gstinUin],
    ['CONTACT NO.', cust.mobile],
    ['NATIONALITY', cust.nationality],
    ['PASSPORT NO.', cust.passportNumber],
    ['COUNTRY TO BE VISITED', invoice.countryToVisit],
    ['PURPOSE OF VISIT', invoice.purposeOfVisit],
    ['PAID BY NAME', invoice.paidByName || cust.fullName],
    ['PAID BY PAN', invoice.paidByPan || cust.panNumber]
  ] : [
    ...(party.partyType === 'AD_CAT_I'
      ? [
          ['BANK NAME', party.partyName || cust.fullName, 2, true],
          ['BRANCH', party.branchName],
          ['IFSC', party.ifsc],
          ['SWIFT / BIC', party.swiftCode],
          ['AD CODE', party.adCode],
          ['AD LICENCE NO.', party.rbiLicenseNo],
          ['PAN', party.panNumber],
          ['GSTIN / UIN', party.gstinUin],
          ['ADDRESS', party.address, 3],
          ['STATE', [party.state, party.stateCode && `(Code ${party.stateCode})`].filter(Boolean).join(' ')],
          ['CONTACT', [party.contactPerson, party.contactNo].filter(Boolean).join(', ')]
        ].filter(([, v], i) => i === 0 || v)
      : [
          ['PARTY NAME', party.partyName || cust.fullName, 2, true],
          ['PARTY CODE', party.partyCode],
          ['CONTACT PERSON', party.contactPerson || cust.fullName],
          ['PAN', party.panNumber || cust.panNumber],
          ['GSTIN / UIN', party.gstinUin],
          ['RBI LICENCE / ID', party.rbiLicenseNo],
          ['ADDRESS', party.address || cust.residentialAddress, 3],
          ['STATE', [party.state, party.stateCode && `(Code ${party.stateCode})`].filter(Boolean).join(' ')],
          ['CONTACT NO.', party.contactNo || cust.mobile]
        ])
  ];
  let ly = bTop + 24;
  const labelW = tax ? 108 : 92;
  leftRows.forEach(([l, v, n, b]) => { ly = boxRow(X0 + 6, labelW, mid - X0 - 14, ly, l, v, n, b); });
  let ry = bTop + 24;
  rightRows.forEach(([l, v, n, b]) => { ry = boxRow(mid + 8, labelW, X1 - mid - 14, ry, l, v, n, b); });
  const bBottom = Math.max(ly, ry) + 1;
  shade(X0, bTop, X1, bTop + 14);
  p.rect(X0, bTop, X1, bBottom, 0.6);
  p.line(X0, bTop + 14, X1, bTop + 14);
  p.line(mid, bTop, mid, bBottom);
  p.text('SUPPLIER (MONEY CHANGER)', X0 + 6, bTop + 7, { size: 7.4, bold: true });
  p.text(isSale ? 'BILLED TO (BUYER)' : 'PURCHASED FROM (SELLER)', mid + 8, bTop + 7, { size: 7.4, bold: true });

  // Currency lines
  const items = invoice.items || [];
  const maxRows = 8;
  if (items.length > maxRows) warnings.push(`Only the first ${maxRows} currency lines fit on the bill`);
  const cTop = bBottom + 10;
  const itemRows = items.slice(0, maxRows).map((it, i) => [
    it.srNo || i + 1,
    `${it.currency}${it.instrument && it.instrument !== 'CN' ? ` (${it.instrument})` : ''}`,
    it.si || (isSale ? 'SELL' : 'BUY'),
    money(it.peAmount),
    Number(it.rate || 0).toFixed(4),
    it.per || 1,
    ...(tax ? [money(it.taxableValue ?? it.amount)] : []),
    money(it.amount)
  ]);
  const cEnd = tax
    ? table(
        [X0, 50, 130, 166, 250, 322, 352, 460, X1],
        cTop,
        [['SR', 'center'], ['CURRENCY', 'left'], ['TYPE', 'center'], ['FX AMOUNT', 'right'], ['RATE (INR)', 'right'], ['PER', 'right'], ['TAXABLE VALUE', 'right'], ['INR AMOUNT', 'right']],
        [
          ...itemRows,
          ['', 'TOTAL', '', '', '', '', money(items.reduce((s, it) => s + Number(it.taxableValue ?? it.amount ?? 0), 0)), money(invoice.baseAmount ?? invoice.grossInr)]
        ],
        { rowH: 14, size: 8.3 }
      )
    : table(
        [X0, 54, 150, 196, 290, 370, 410, X1],
        cTop,
        [['SR', 'center'], ['CURRENCY', 'left'], ['TYPE', 'center'], ['FX AMOUNT', 'right'], ['RATE (INR)', 'right'], ['PER', 'right'], ['INR AMOUNT', 'right']],
        itemRows,
        { rowH: 14, size: 8.3 }
      );

  // Totals box (right) and amount in words + settlement (left)
  const tTop = cEnd + 8;
  const tx0 = 370;
  const otherCharges = Number(invoice.totalCommission || 0) + Number(invoice.totalOtherCharges || 0) + Number(invoice.tcs?.amount || 0);
  const charges = tax ? [
    ['Sub Total', invoice.grossInr ?? invoice.baseAmount],
    ['Taxable Value', invoice.gstTaxableValue || 0],
    ['Total Taxes', invoice.totalTaxes || 0],
    ...[
      ['  Service Charge', invoice.totalCommission || 0],
      ['  Other Charges', invoice.totalOtherCharges || 0],
      [`  TCS${invoice.tcs?.rate ? ` @ ${invoice.tcs.rate}%` : ''}`, invoice.tcs?.amount || 0]
    ].filter(([, v]) => Number(v) !== 0),
    ['Total Other Charges', otherCharges],
    ['Round Off', invoice.roundOff || 0]
  ] : [
    ['Sub Total', invoice.grossInr ?? invoice.baseAmount],
    ['Taxable Value', (gst ? invoice.gstTaxableValue : invoice.taxableValue) || 0],
    ...(gst && (invoice.taxes || []).length
      ? invoice.taxes.map((t) => [`${t.code || t.name} @ ${t.percentage}%`, t.amount])
      : [['GST', invoice.totalTaxes || 0]]),
    ['Service Charge', invoice.totalCommission || 0],
    ['Other Charges', invoice.totalOtherCharges || 0],
    ['TCS', invoice.tcs?.amount || 0],
    ['Round Off', invoice.roundOff || 0]
  ].filter(([l, v], i) => i < 2 || Number(v) !== 0);
  let ty = tTop;
  charges.forEach(([l, v]) => {
    p.text(l, tx0 + 6, ty + 7, { size: 7.6 });
    p.value(money(v), X1 - 6, ty + 7, { size: 8.3, align: 'right' });
    ty += 13;
  });
  shade(tx0, ty, X1, ty + 17);
  p.text(isSale ? 'TOTAL RECEIVABLE (INR)' : 'TOTAL PAYABLE (INR)', tx0 + 6, ty + 8.5, { size: 7.8, bold: true });
  p.value(money(invoice.totalInvoiceValue), X1 - 6, ty + 8.5, { size: 10, align: 'right', bold: true });
  ty += 17;
  p.rect(tx0, tTop, X1, ty, 0.6);
  p.line(tx0, ty - 17, X1, ty - 17);

  const er = invoice.electronicReference || {};
  const pay = invoice.payment || {};
  p.text('AMOUNT IN WORDS', X0, tTop + 7, { size: 7, bold: true, color: MUTED });
  const wl = p.wrap(invoice.totalInvoiceValueInWords, X0, tTop + 19, tx0 - X0 - 14, { size: 8.3, lineGap: 10, maxLines: 3, bold: true });
  let wy = tTop + 19 + wl * 10 + 6;
  const byAccount = Number(pay.bankTransferInr) > 0 || Number(pay.chequeInr) > 0;
  const mode = byAccount ? 'ACCOUNT' : Number(pay.cardInr) > 0 ? 'CARD' : 'CASH';
  p.text('SETTLEMENT MODE', X0, wy, { size: 7, bold: true, color: MUTED });
  p.value(mode, X0 + 78, wy, { size: 8 });
  wy += 11;
  p.text('TAX UNDER RCM', X0, wy, { size: 7, bold: true, color: MUTED });
  p.value(invoice.reverseCharge ? 'YES' : 'NO', X0 + 78, wy, { size: 8 });
  if (invoice.remark) {
    wy += 11;
    p.text('REMARK', X0, wy, { size: 7, bold: true, color: MUTED });
    p.value(invoice.remark, X0 + 78, wy, { size: 8, maxWidth: tx0 - X0 - 92 });
  }

  // Tax code description: each GST line, as on the classic bill
  if (tax) {
    const taxLines = invoice.taxes || [];
    wy = table(
      [X0, 214, 270, tx0 - 14],
      wy + 10,
      [['TAX CODE DESCRIPTION', 'left'], ['RATE', 'right'], ['AMOUNT', 'right']],
      [
        ...(taxLines.length ? taxLines : [{ name: 'GST', percentage: '', amount: 0 }]).map((t) => [t.name || t.code, t.percentage !== '' && t.percentage != null ? `${t.percentage}%` : '', money(t.amount)]),
        ['TOTAL TAXES', '', money(invoice.totalTaxes || 0)]
      ],
      { headH: 13, rowH: 12, size: 7.6 }
    ) - 8;
  }

  // Receipt / payment details: one row per way the INR side was settled
  const fema = invoice.femaDeclaration?.paymentDetails || {};
  const receipts = [
    ['cashInr', 'C', 'CASH', '', '', ''],
    ['cardInr', 'B', 'CARD', '', '', fema.bankNameBranch || ''],
    ['chequeInr', 'B', 'CHQ/DD', fema.chequeDdNo || er.chqNo, fema.dated || er.chqDt, fema.drawnOn || er.drawnOn],
    ['bankTransferInr', 'B', 'NEFT/RTGS', '', '', fema.bankTransferFrom || er.drawnOn]
  ]
    .filter(([k]) => Number(pay[k]) > 0)
    .map(([k, cb, code, chq, chqdt, drawn]) => ({ cb, code, amount: pay[k], chq, chqdt, drawn }));
  if (!receipts.length && er.amount) receipts.push({ cb: er.cb, code: er.code, amount: er.amount, chq: er.chqNo, chqdt: er.chqDt, drawn: er.drawnOn });
  const rTop = Math.max(ty, wy + 8) + 12;
  p.text('RECEIPT / PAYMENT DETAILS', X0, rTop, { size: 7.4, bold: true });
  const erNo = er.referenceNo || er.utr || er.receiptNo || '';
  p.text('ELECTRONIC REFERENCE NO.', 300, rTop, { size: 7, bold: true, color: MUTED });
  if (erNo && (invoice.issuedAt || invoice.invoiceNumber)) p.value(erNo, 412, rTop, { size: 7.8, maxWidth: X1 - 414 });
  const rEnd = table(
    [X0, 84, 170, 230, 256, 280, 334, 400, 452, 500, X1],
    rTop + 7,
    [['Date', 'left'], ['Receipt No', 'left'], ['Bank', 'left'], ['R/P', 'center'], ['CB', 'center'], ['Mode', 'left'], ['Amount', 'right'], ['Chq No', 'left'], ['Chq Dt', 'left'], ['Drawn On', 'left']],
    receipts.slice(0, 3).map((r) => [
      er.receiptDate || fmtDate(invoice.invoiceDate),
      er.receiptNo || invoice.invoiceNumber || '',
      er.bank || '',
      isSale ? 'R' : 'P',
      r.cb,
      r.code,
      money(r.amount),
      r.chq,
      r.chqdt,
      r.drawn
    ]),
    { size: 7.3 }
  );

  // Declarations
  let ny = rEnd + 12;
  p.text('* Please count the amount received before leaving the counter. The company will not accept any liability for shortage thereafter.', X0, ny, { size: 6.6 });
  ny += 9;
  p.text(
    gst
      ? 'GST is charged on the value of supply worked out under Rule 32(2)(b) of the CGST Rules, 2017.'
      : 'Exempt supply: inter se sale / purchase of foreign currency amongst authorised dealers (Notification 12/2017-CT(Rate), Sl. No. 27).',
    X0, ny, { size: 6.6 }
  );

  // Signatures
  const sl = ny + 46;
  anchors.signatoryTop = sl;
  await p.image(pdfDoc, invoice.signatures?.customerSignature, 44, sl - 22, 120, 20);
  await p.image(pdfDoc, invoice.signatures?.authorisedSignatory, 440, sl - 22, 120, 20);
  p.line(X0, sl, 184);
  p.line(411, sl, X1);
  p.text(isSale ? "Receiver's Signature" : "Supplier's Signature", 104, sl + 9, { size: 7.6, bold: true, align: 'center' });
  p.text('Stamp', 297.6, sl + 9, { size: 7.6, align: 'center', color: MUTED });
  p.text(`For ${upper(company.companyName)}`, 491, sl + 9, { size: 7, bold: true, align: 'center', maxWidth: 170 });
  p.text('Authorised Signatory', 491, sl + 19, { size: 7.6, align: 'center' });

  // TCS annexure
  const an = invoice.tcsAnnexure || {};
  const aTop = sl + 40;
  p.text('ANNEXURE (Details of the TCS)', 297.6, aTop, { size: 11, bold: true, align: 'center' });
  const aEnd = table(
    [X0, 50, 112, 170, 228, 296, 356, 438, 504, X1],
    aTop + 10,
    [['ID', 'center'], ['Trans Type', 'center'], ['Bill Date', 'center'], ['Party Code', 'center'], ['PAN Number', 'center'], ['Branch Code', 'center'], ['Bill Number', 'center'], ['Bill Amount', 'center'], ['TCS Collected', 'center']],
    invoice.invoiceNumber
      ? [[
          an.id || '1',
          upper(an.transType || invoice.transactionType),
          an.billDate || fmtDate(invoice.invoiceDate),
          an.partyCode || (tax ? String(invoice.customerId || '').slice(-6).toUpperCase() : party.partyCode),
          an.panNumber || (tax ? cust.panNumber : party.panNumber),
          an.branchCode || invoice.branchCode,
          an.billNumber || invoice.invoiceNumber,
          money(an.billAmount || invoice.grossInr),
          money(an.tcsCollected ?? invoice.tcs?.amount)
        ]]
      : [],
    { size: 7 }
  );
  anchors.contentBottom = aEnd;
  if (aEnd > PAGE_H - 20) warnings.push(`${tax ? 'Tax invoice' : 'Bill of supply'} page is very full`);
};
const drawBillOfSupply = drawCashMemo('bos');

const STAMP_SIZES = { small: 64, medium: 84, large: 108 };
// Every stamp prints at 80% of the size worked out below, including where space limits it.
const STAMP_SCALE = 0.8;

// Top-left corner of the stamp, in points from the top-left of the A4 page.
// On page 1 the bottom spots sit under the TCS table; the stamp shrinks if that space is small.
export const stampBox = (position, pageKey, wanted, anchors = {}) => {
  const margin = 28;
  let size = wanted * STAMP_SCALE;
  const bottomEdge = PAGE_H - 14;
  if (position !== 'signatory' && position !== 'top-right' && pageKey === 'page1' && anchors.contentBottom) {
    size = Math.max(40, Math.min(wanted, bottomEdge - anchors.contentBottom - 6)) * STAMP_SCALE;
  }
  const bottomY = bottomEdge - size;
  const box = (x, y) => ({ x, y, size });
  if (position === 'signatory') {
    if (pageKey === 'page1' && anchors.signatoryTop) return box(504 - size / 2, anchors.signatoryTop - size * 0.55);
    if (pageKey === 'page4') return box(500 - size / 2, 740 - size);
    return box(PAGE_W - margin - size, bottomY);
  }
  if (position === 'bottom-left') return box(margin, bottomY);
  if (position === 'bottom-center') return box((PAGE_W - size) / 2, bottomY);
  if (position === 'top-right' && pageKey === 'page1' && anchors.qrLeft) {
    // Keep clear of the e-invoice QR code, which must stay scannable.
    size = Math.min(wanted, 64) * STAMP_SCALE;
    return box(anchors.qrLeft - 6 - size, 8);
  }
  if (position === 'top-right') return box(PAGE_W - margin - size, 26);
  return box(PAGE_W - margin - size, bottomY);
};

// Draws the company stamp, if one is set. Slightly see-through, like ink.
export const drawStamp = async (pdfDoc, page, pageKey, company, anchors, warnings = []) => {
  if (!company?.stamp || !String(company.stamp).startsWith('data:image')) return;
  if ((company.stampPages || 'first') === 'first' && pageKey !== 'page1') return;
  try {
    const raw = Buffer.from(company.stamp.split(',')[1], 'base64');
    const img = await pdfDoc.embedPng(await sharp(raw).png().toBuffer());
    const box = stampBox(company.stampPosition || 'signatory', pageKey, STAMP_SIZES[company.stampSize] || STAMP_SIZES.medium, anchors);
    const size = box.size;
    const s = Math.min(size / img.width, size / img.height);
    const w = img.width * s;
    const h = img.height * s;
    page.drawImage(img, { x: box.x + (size - w) / 2, y: PAGE_H - box.y - size + (size - h) / 2, width: w, height: h, opacity: 0.88 });
  } catch (err) {
    warnings.push('Company stamp could not be added: ' + err.message);
  }
};

export const embedBillFonts = async (pdfDoc) => ({
  regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
  bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold)
});

export const PAGE_DRAWERS = {
  page1: drawTaxInvoice,
  page2: drawFormA2,
  page3: async (pdfDoc, page, fonts, ctx) => drawAnnexure(page, fonts, ctx),
  page4: drawFema,
  bos: drawBillOfSupply,
  memo: drawCashMemo('tax') // page 1 in the "Modern" retail bill template
};

// Bill templates a company can choose from (Advanced, Bill template). Page 1 of a retail bill changes;
// Form A2, the Annexure and the FEMA declaration keep their fixed RBI layouts.
export const BILL_TEMPLATES = {
  retail: [
    { id: 'classic', name: 'Classic', description: 'The full RBI-style Tax Invoice - Cash Memo, laid out like the pre-printed bill book.' },
    { id: 'modern', name: 'Modern', description: 'A cleaner one-page cash memo with shaded tables, a logo watermark and GST shown line by line.' }
  ],
  corporate: [
    { id: 'modern', name: 'Modern', description: 'Bill of Supply - Cash Memo for trades with other dealers (GST-exempt).' }
  ]
};
export const retailPage1Drawer = (company) => (company?.billTemplate?.retail === 'modern' ? PAGE_DRAWERS.memo : PAGE_DRAWERS.page1);
