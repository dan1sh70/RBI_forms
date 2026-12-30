import { stateLabel, stateOfGstin, toStateCode } from '../utils/gstState.js';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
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
  // The lines a value takes when wrapped to maxWidth.
  lines(text, maxWidth, { size = 8, bold = false } = {}) {
    const words = safe(upper(text)).split(/\s+/).filter(Boolean);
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
    return lines;
  }
  // Wrap a value over several lines; returns the number of lines used.
  wrap(text, x, y, maxWidth, { size = 8, lineGap = 9.5, maxLines = 3, color = VALUE_INK, bold = false, align = 'left' } = {}) {
    text = upper(text);
    const lines = this.lines(text, maxWidth, { size, bold });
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

// The look shared by pages 2 to 4: shaded section headings over thin ruled boxes, with small labels.
const X0 = 24;
const X1 = 571;
const MID = 297.6;
const boxedForm = (p) => {
  const bar = (y, h = 15) => {
    p.page.drawRectangle({ x: X0, y: PAGE_H - y - h, width: X1 - X0, height: h, color: SHADE, opacity: 0.85 });
    p.rect(X0, y, X1, y + h, 0.6);
    return y + h;
  };
  const section = (y, title, note) => {
    const end = bar(y);
    const w = p.text(title, X0 + 5, y + 7.5, { size: 8.6, bold: true });
    if (note) p.text(note, X0 + 5 + w + 6, y + 7.5, { size: 7, color: MUTED });
    return end;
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
  // A full-width box holding fixed wording, one entry per printed line. Returns the bottom of the box.
  const paragraph = (y, textLines, opts = {}) => {
    const end = y + textLines.length * 11.5 + 8;
    p.rect(X0, y, X1, end, 0.5);
    textLines.forEach((t, i) => p.text(t, X0 + 6, y + 9.75 + i * 11.5, { size: 8.8, ...opts }));
    return end;
  };
  return { bar, section, cell, paragraph };
};

const drawFormA2 = async (pdfDoc, page, fonts, { invoice, company = {}, warnings }) => {
  const p = new Painter(page, fonts, warnings);
  const cust = invoice.customerSnapshot || {};
  const a2 = invoice.formA2 || {};
  const { section, cell } = boxedForm(p);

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
  const { bar, section, cell, paragraph } = boxedForm(p);
  const anx = invoice.annexure || {};
  const code = invoice.formA2?.purposeCode || '';
  p.text('Annexure', MID, 64, { size: 13, bold: true, align: 'center' });

  // Purpose codes, with a tick against the one on Form A2
  const c = [X0, 140, 205, 541, X1];
  const lineGap = 9.6;
  const top = 78;
  const rows = [top, bar(top)];
  ['Purpose Group Name', 'Purpose Code', 'Description'].forEach((h, i) => p.text(h, c[i] + 5, top + 7.5, { size: 7.6, bold: true }));
  PURPOSES.forEach((pp) => {
    const t = [].concat(pp.text);
    const y1 = rows[rows.length - 1];
    const y2 = y1 + (t.length > 1 ? 26 : 17);
    const mid = (y1 + y2) / 2;
    const centred = (list, x, size) => list.forEach((line, k) => p.text(line, x, mid + (k - (list.length - 1) / 2) * lineGap, { size }));
    centred([].concat(pp.group || []), c[0] + 5, 8.2);
    p.text(pp.code, c[1] + 5, mid, { size: 8.2, bold: true });
    centred(t, c[2] + 5, 8.2);
    if (pp.code === code) p.tick((c[3] + c[4]) / 2, mid);
    rows.push(y2);
  });
  const listTop = rows[rows.length - 1];
  OTHER_PURPOSES.forEach((line, i) => p.text(line.trim(), c[2] + (line.startsWith(' ') ? 23 : 14), listTop + 10 + i * lineGap, { size: 8.2 }));
  rows.push(listTop + 20 + (OTHER_PURPOSES.length - 1) * lineGap);
  p.grid(c, rows, 0.5);

  let y = rows[rows.length - 1] + 18;
  p.text('Additional Information declared by the Applicant', MID, y, { size: 10, bold: true, align: 'center' });
  const H = 19;
  const amounts = (instrument) => (invoice.items || []).filter((i) => (i.instrument || 'CN') === instrument).map((i) => `${i.currency} ${Number(i.peAmount).toLocaleString('en-IN')}`).join(', ');
  y = section(y + 11, '1. Details of foreign exchange required:', '(Specify currency & Amount)');
  cell(X0, X1, y, H, 'a) Currency Notes:', anx.currencyNotes || amounts('CN'));
  cell(X0, X1, y + H, H, 'b) Travel card:', anx.travelCard || amounts('CARD'));

  y = section(y + 2 * H + 7, '2. Purpose of Travel:', '(tick appropriate purpose)');
  const cb = anx.purposeCheckboxes || {};
  const option = (x1, x2, row, key, label, span = 1) => {
    p.rect(x1, y + row * H, x2, y + (row + span) * H, 0.5);
    const mid = y + (row + 0.5) * H;
    p.checkbox(x1 + 6, mid, Boolean(cb[key]));
    return x1 + 19 + p.text(label, x1 + 19, mid, { size: 8.2 });
  };
  [
    ['leisureTravel', 'Leisure Travel'],
    ['higherStudies', 'Higher Studies'],
    ['employment', 'Employment*'],
    ['emigration', 'Emigration*'],
    ['medicalTreatment', 'Medical Treatment abroad']
  ].forEach(([key, label], i) => option(X0, MID, i, key, label));
  option(MID, X1, 0, 'filmShooting', 'Film Shooting');
  option(MID, X1, 1, 'crewWages', 'Disbursement of Crew Wages');
  const othersX = option(MID, X1, 2, 'others', 'Others (Specify)', 3) + 6;
  p.wrap(cb.othersSpecify, othersX, y + 2.5 * H, X1 - othersX - 5, { size: 8.2, lineGap: 11, maxLines: 4 });
  y += 5 * H;

  p.rect(X0, y, X1, y + 42, 0.5);
  p.text('Name and address of the hospital where the treatment is proposed to be undertaken:', X0 + 5, y + 9.5, { size: 7.6 });
  p.wrap(anx.hospitalNameAddress, X0 + 5, y + 22, X1 - X0 - 10, { size: 8.4, lineGap: 11, maxLines: 2 });
  y = paragraph(y + 42, [
    'I undertake to submit statement of expenses incurred for medical treatment, with necessary supporting, as stipulated by',
    'Reserve Bank of India within 15 days of my return to India.'
  ]);
  paragraph(y, ['*iii & iv Foreign exchange to be released only prior to first departure from India (reload of cards not allowed)'], { bold: true });
};

// ---------------- Page 4: FEMA declaration ----------------
const drawFema = async (pdfDoc, page, fonts, { invoice, company, lrsHistory = [], warnings, anchors = {} }) => {
  const p = new Painter(page, fonts, warnings);
  const { section, cell, paragraph } = boxedForm(p);
  const cust = invoice.customerSnapshot || {};
  const fema = invoice.femaDeclaration || {};
  const pay = fema.paymentDetails || {};
  const S = 8.8;
  const H = 20;
  const gap = 8;
  p.text('Declaration under section 10 (5) of FEMA 1999', MID, 64, { size: 13, bold: true, align: 'center' });
  let y = paragraph(78, [
    'I hereby declare that the transaction, the details of which are specifically mentioned above and the purpose thereof will not',
    'involve and is not designed for the purpose of any contravention or evasion of the provisions of the Foreign Exchange',
    'Management Act 1999 or any rule, regulation, notification, direction or order issued there under.'
  ]);

  // LRS history: this customer's earlier purchases this year (from our own books)
  y = section(y + gap, '2. Details of the remittances made/transactions effected under the LRS in the current financial year (April-March)');
  const c = [X0, 60, 125, 190, X1];
  const ffmc = `${company.companyName || ''}, ${company.address || ''}`;
  const usd = (n) => `USD ${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
  let history = lrsHistory.map((h, i) => [i + 1, fmtDate(h.date), usd(h.usd), `${h.invoiceNumber}, ${ffmc}`]);
  if (lrsHistory.length > 2) {
    const total = lrsHistory.reduce((s, h) => s + Number(h.usd || 0), 0);
    history = [[`1-${lrsHistory.length}`, `${fmtDate(lrsHistory[0].date)} on`, usd(total), `${lrsHistory.length} purchases from ${ffmc}`]];
  } else if (!lrsHistory.length) history = [['', '', '', 'NIL']];
  const rows = [y, y + 14];
  history.forEach(() => rows.push(rows[rows.length - 1] + H));
  p.grid(c, rows, 0.5);
  ['Sl. No', 'Date', 'Amount', 'Name and Address of AD Branch/FFMC through which the transaction has been effected'].forEach((h, i) => p.text(h, c[i] + 5, y + 7, { size: 7.4, bold: true }));
  history.forEach((cells, ri) => {
    const mid = rows[ri + 1] + H / 2;
    cells.slice(0, 3).forEach((v, i) => p.value(v, c[i] + 5, mid, { size: 7.6, maxWidth: c[i + 1] - c[i] - 8 }));
    // A long address takes a second line instead of being cut.
    const room = X1 - c[3] - 10;
    const long = p.width(upper(cells[3]), 7.6) > room;
    p.wrap(cells[3], c[3] + 5, long ? mid - 4.3 : mid, room, { size: 7.6, lineGap: 8.6, maxLines: 2 });
  });
  y = rows[rows.length - 1];

  y = paragraph(y, [
    '3. The total amount of foreign exchange purchased from or remitted through, all sources in India during this financial year',
    'including this application is within USD 2,50,000 the annual limit prescribed by Reserve Bank of India for the said purpose',
    'and certify that the foreign exchange will not be used for prohibited purposes.'
  ]);
  y = paragraph(y, ['4. The address appearing on my Passport is my correct permanent address OR I am submitting separate address proof.']);
  y = paragraph(y, ['5. I am neither a Politically Exposed Person (PEP) nor related to any of the PEPs.']);

  // 6. Only for a foreign passport holder. The blanks are measured, so the wording fills the box.
  y = section(y + gap, 'Declaration by Foreign Passport Holder');
  const foreign = cust.nationality && !/^indian?$/i.test(String(cust.nationality).trim());
  const x = X0 + 6;
  const right = X1 - 6;
  p.rect(X0, y, X1, y + 50, 0.5);
  const blank = (x1, x2, ly, value) => {
    p.line(x1, ly + 4.5, x2, ly + 4.5, 0.5);
    if (foreign) p.value(value, x1 + 3, ly - 0.5, { size: 8.4, maxWidth: x2 - x1 - 4 });
  };
  const l1 = y + 11;
  const l2 = y + 25.5;
  const nameEnd = 235;
  const w6 = p.text('6. I.', x, l1, { size: S });
  blank(x + w6 + 4, nameEnd, l1, cust.fullName);
  const wHolder = p.text(', holder of', nameEnd + 1, l1, { size: S });
  const wTail = p.text('(Country name) Passport', right, l1, { size: S, align: 'right' });
  blank(nameEnd + wHolder + 5, right - wTail - 4, l1, cust.nationality);
  const wNo = p.text('No.', x, l2, { size: S });
  const wResident = p.text('(hereby declare that I am permanently resident in India and not availing of', right, l2, { size: S, align: 'right' });
  blank(x + wNo + 4, right - wResident - 4, l2, cust.passportNumber);
  p.text('facilities for remittance of my Salary, Savings etc., abroad in terms of the existing regulations under FEMA 1999.', x, y + 40, { size: S });
  y += 50;

  y = section(y + gap, 'Payment details');
  const pair = (label1, v1, label2, v2) => {
    cell(X0, MID, y, H, label1, v1);
    cell(MID, X1, y, H, label2, v2);
    y += H;
  };
  // Fill the obvious ones from the bill so the counter doesn't have to type them
  const paid = invoice.payment || {};
  const rupees = (n) => (Number(n) > 0 ? `Rs. ${money(n)}` : '');
  const bracketed = (n) => (rupees(n) ? `(${rupees(n)})` : '');
  const payer = invoice.paidByName || cust.fullName || '';
  pair('a) Cash', pay.cash || rupees(paid.cashInr), 'PAN No: (Remitter)', pay.remitterPan || invoice.paidByPan || cust.panNumber);
  pair('b) Cheque/DD No:', pay.chequeDdNo || bracketed(paid.chequeInr), '(Bank Name & Branch)', pay.bankNameBranch);
  pair('Dated', pay.dated, 'drawn on', pay.drawnOn);
  pair('c) Credit/Debit Card No:', pay.cardNo || bracketed(paid.cardInr), 'Name of card holder', pay.cardHolderName || (rupees(paid.cardInr) ? payer : ''));
  cell(X0, X1, y, H, 'd) Bank transfer from account of:', pay.bankTransferFrom || (rupees(paid.bankTransferInr) ? `${payer} ${bracketed(paid.bankTransferInr)}` : ''));
  y += H;

  // Date on the left and the signature on the right, over a ruled line
  const signature = async (h, date, image, label) => {
    p.rect(X0, y, X1, y + h, 0.5);
    const w = p.text('Date:', x, y + h - 9, { size: 8 });
    p.value(date, x + w + 4, y + h - 9, { size: 8.4 });
    await p.image(pdfDoc, image, 420, y + h - 39, 120, 22);
    p.line(400, y + h - 16, X1 - 8, y + h - 16, 0.5);
    p.text(label, (400 + X1 - 8) / 2, y + h - 9, { size: 8, bold: true, align: 'center' });
    y += h;
  };
  await signature(50, fema.declarationDate || fmtDate(invoice.invoiceDate), invoice.signatures?.customerSignature, 'Signature of Customer');

  y = section(y + gap, 'Certificate by the Full-Fledged Money Changer');
  y = paragraph(y, [
    'This is to certify that the remittance is not being made by /to ineligible entities and that the remittance is in conformity with',
    'the instructions issued by the Reserve Bank from time to time under the scheme.'
  ]);
  cell(X0, X1, y, H, 'Name and designation of the authorized official:', fema.ffmcOfficialNameDesignation || company.ffmcOfficialName);
  y += H;
  // The money changer's own certificate, so its authorised signatory signs here, not the customer.
  await signature(76, fema.ffmcDate || fmtDate(invoice.invoiceDate), invoice.signatures?.ffmcOfficialSignature || invoice.signatures?.authorisedSignatory, 'Authorised Signatory');
  const wp = p.text('Place:', 200, y - 9, { size: 8 });
  p.value(fema.ffmcPlace || company.ffmcPlace, 204 + wp, y - 9, { size: 8.4, maxWidth: 190 - wp });
  anchors.officialSignLine = y - 16;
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
// Logo size on the bill, set in Settings > Company as a percentage of the normal size.
export const LOGO_SIZE = { min: 50, max: 200, normal: 100 };
export const logoScale = (percent) => Math.min(LOGO_SIZE.max, Math.max(LOGO_SIZE.min, Number(percent) || LOGO_SIZE.normal)) / 100;

// The logo picture without the blank margin around it, or null when there is none or it cannot be read.
// fullWidth / fullHeight are the uploaded picture's own size, which the logo size is worked out from.
const readLogo = async (dataUrl) => {
  if (!dataUrl || !String(dataUrl).startsWith('data:image')) return null;
  try {
    const raw = Buffer.from(String(dataUrl).split(',')[1], 'base64');
    const { width, height } = await sharp(raw).metadata();
    const whole = { src: dataUrl, width, height, fullWidth: width, fullHeight: height };
    try {
      // Flattened first, in its own step: sharp trims before it flattens, and would miss a transparent margin.
      const flat = await sharp(raw).flatten({ background: '#ffffff' }).png().toBuffer();
      const { info } = await sharp(flat).trim({ background: '#ffffff', threshold: 12 }).toBuffer({ resolveWithObject: true });
      if (info.width === width && info.height === height) return whole;
      const area = { left: Math.abs(info.trimOffsetLeft || 0), top: Math.abs(info.trimOffsetTop || 0), width: info.width, height: info.height };
      const png = await sharp(raw).extract(area).png().toBuffer();
      return { ...whole, src: `data:image/png;base64,${png.toString('base64')}`, width: info.width, height: info.height };
    } catch {
      return whole; // an all-white picture has nothing to trim to
    }
  } catch {
    return null;
  }
};

// Where the logo prints: 112 x 82 points at normal size. A taller one first uses the free space above it.
export const logoBox = (logo, scale) => {
  if (!logo) return { w: 0, h: 0, top: 26 };
  const k = Math.min(112 / (logo.fullWidth || logo.width), 82 / (logo.fullHeight || logo.height)) * scale;
  const h = logo.height * k;
  return { w: logo.width * k, h, top: Math.max(10, Math.min(24, 96 - h)) };
};

// How far down the page a cash memo reaches with the logo at this scale.
const cashMemoEnd = async (kind, { invoice, company, scale, logo }) => {
  const scratch = await PDFDocument.create();
  const anchors = {};
  await drawCashMemo(kind)(scratch, scratch.addPage([PAGE_W, PAGE_H]), await embedBillFonts(scratch), {
    invoice: { ...invoice, signatures: {} }, company, warnings: [], anchors, measureAt: scale, logo
  });
  return anchors.contentBottom;
};

/**
 * The one-page cash memo layout. kind 'bos': the corporate Bill of Supply (GST-exempt dealer trade).
 * kind 'tax': the same clean layout as a retail Tax Invoice (the "Modern" bill template), with GST.
 */
const drawCashMemo = (kind) => async (pdfDoc, page, fonts, { invoice, company, warnings, anchors = {}, measureAt = 0, logo }) => {
  const tax = kind === 'tax';
  // measureAt: a trial run at that logo scale, only to learn where the content ends (nothing on it is kept).
  if (logo === undefined) logo = await readLogo(company.logo);
  let scale = measureAt || logoScale(company.logoSize);
  if (!measureAt && logo) {
    // A large logo makes the header taller. On a very full bill it is reduced, never below normal, to stay on one page.
    while (scale > 1 && (await cashMemoEnd(kind, { invoice, company, scale, logo })) > PAGE_H - 20) scale = Math.max(1, scale - 0.1);
  }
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

  if (!measureAt) await drawWatermark(pdfDoc, page, fonts, company, warnings);

  // Header: logo left, company name and details centred under each other, bill title under it.
  // They are centred on the page; when that leaves too little room beside the logo, all of them move to the space beside it.
  const MID = 297.6;
  const box = logoBox(logo, scale);
  const textLeft = logo ? X0 + box.w + 10 : X0;
  const name = upper(company.companyName);
  const phone = company.contactNo && `Ph: ${company.contactNo}`;
  const email = company.emailId && `Email: ${company.emailId}`;
  const contact = [phone, email].filter(Boolean).join('   |   ');
  const midW = 2 * (MID - textLeft);
  const onPage =
    p.width(name, 14, true) <= midW && p.width(upper(company.licenceCategory), 8.5, true) <= midW &&
    p.width(contact, 7.5) <= midW && p.lines(company.address, midW).length <= 3;
  const textW = onPage ? midW : X1 - textLeft;
  const cx = onPage ? MID : textLeft + textW / 2;
  let nameSize = 14;
  while (nameSize > 8 && p.width(name, nameSize, true) > textW) nameSize -= 0.5;
  // Each line as [distance below the name, how to draw it at that height].
  const lines = [[0, (y) => p.text(name, cx, y, { size: nameSize, bold: true, align: 'center', maxWidth: textW })]];
  let next = 15;
  if (company.licenceCategory) {
    lines.push([next, (y) => p.text(upper(company.licenceCategory), cx, y, { size: 8.5, bold: true, align: 'center', maxWidth: textW, color: MUTED })]);
    next += 11;
  }
  const addressLines = Math.min(3, p.lines(company.address, textW).length);
  if (addressLines) {
    lines.push([next, (y) => p.wrap(company.address, cx, y, textW, { size: 8, lineGap: 9.5, color: INK, align: 'center' })]);
    next += addressLines * 9.5 + 0.5;
  }
  for (const line of p.width(contact, 7.5) <= textW ? [contact] : [phone, email]) {
    if (!line) continue;
    lines.push([next, (y) => p.text(line, cx, y, { size: 7.5, align: 'center', maxWidth: textW })]);
    next += 9.5;
  }
  // The logo and the text are level: the shorter of the two is centred on the taller one.
  const above = 6; // from the middle of the name to its top
  const textH = above + next - 5;
  const top = Math.min(logo ? box.top : 28, 28);
  const tallest = Math.max(box.h, textH);
  const nameY = top + (tallest - textH) / 2 + above;
  if (logo && !measureAt) await p.image(pdfDoc, logo.src, X0, top + (tallest - box.h) / 2, box.w, box.h, { resize: false });
  lines.forEach(([dy, drawLine]) => drawLine(nameY + dy));
  const headEnd = top + tallest + (tallest > box.h ? 9 : 6);
  p.line(X0, headEnd, X1, headEnd, 1.2);
  // Bulk dealer trades print as a Purchase Memo or a Sell Memo (a GST Bill of Supply).
  p.text(tax ? 'TAX INVOICE - CASH MEMO' : isSale ? 'SELL MEMO' : 'PURCHASE MEMO', 297.6, headEnd + 12, { size: 12, bold: true, align: 'center' });
  p.text(tax ? (isSale ? '(Sale of foreign currency)' : '(Purchase of foreign currency)') : `(${gst ? 'Tax Invoice' : 'Bill of Supply'} - Bulk ${isSale ? 'Sale' : 'Purchase'} of foreign currency)`, 297.6, headEnd + 24, { size: 7, align: 'center', color: MUTED });
  if (invoice.status === 'draft') p.text('DRAFT - NOT ISSUED', X1, headEnd + 12, { size: 8, bold: true, align: 'right', color: rgb(0.75, 0.1, 0.1) });
  if (invoice.status === 'reversed') p.text('REVERSED', X1, headEnd + 12, { size: 9, bold: true, align: 'right', color: rgb(0.75, 0.1, 0.1) });

  // Strip: the four things people look for first
  const sTop = headEnd + 34;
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
    if (pageKey === 'page4') return box(481.5 - size / 2, (anchors.officialSignLine || 740) - size);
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
  page1: drawCashMemo('tax'), // Tax Invoice - Cash Memo, the one retail bill layout
  page2: drawFormA2,
  page3: async (pdfDoc, page, fonts, ctx) => drawAnnexure(page, fonts, ctx),
  page4: drawFema,
  bos: drawBillOfSupply
};

// Bill templates a company can choose from (Advanced, Bill template). Page 1 of a retail bill changes;
// Form A2, the Annexure and the FEMA declaration keep their fixed RBI layouts.
export const BILL_TEMPLATES = {
  retail: [
    { id: 'modern', name: 'Modern', description: 'A cleaner one-page cash memo with shaded tables, a logo watermark and GST shown line by line.' }
  ],
  corporate: [
    { id: 'modern', name: 'Modern', description: 'Bill of Supply - Cash Memo for trades with other dealers (GST-exempt).' }
  ]
};
// The Classic layout was removed, so every retail bill prints page 1 in the Modern layout.
export const retailPage1Drawer = () => PAGE_DRAWERS.page1;
