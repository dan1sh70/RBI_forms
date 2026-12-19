import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Prints any report table (see reportExport.js for the shape) as a formal statement:
 * company letterhead, title band, a boxed strip of branch / period / licence details, a ruled table,
 * then notes, a signatory block and a footer on every page.
 *
 * Nothing in a cell is ever cut short: text wraps on to more lines, figures keep their full width, and
 * a statement with more currencies than fit across the page carries on over further pages.
 */

const A4 = [595.28, 841.89];
const M = 30;
const FOOT = 30; // room kept for the footer
const PAD = 3.5;

const hex = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
const NAVY = hex('#1b2559');
const INK = hex('#161e44');
const MUTED = hex('#5b6684');
const FAINT = hex('#98a2b8');
const RULE = hex('#d5dbe8');
const HEAD = hex('#e6eaf7');
const ZEBRA = hex('#f7f9fd');
const SUBTOTAL = hex('#eef1f9');
const TOTAL = hex('#dde3f4');
const WHITE = rgb(1, 1, 1);

// The standard PDF fonts only carry Latin characters.
const safe = (s) =>
  String(s ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\xFF]/g, (ch) => ch.normalize('NFD')) // an accent the font lacks is dropped, the letter kept
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
const fmtNum = (v) => (typeof v === 'number' ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v ?? '');
export const displayDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v).split('-').reverse().join('/') : v ?? '');
const cellText = (c, v) => safe(c.number ? fmtNum(v) : c.date ? displayDate(v) : v);

// "II. Add Purchases" prints with its number in a gutter, so lines without one align under the text.
const splitNumeral = (label) => {
  const m = /^([IVX]+\.)\s+(.*)$/.exec(label);
  return m ? [m[1], m[2]] : ['', label];
};
const GUTTER = 2.1; // times the font size

export const toPdf = async (table) => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const head = table.statement || {};
  const co = head.company || {};
  pdf.setTitle(safe(table.title));
  if (co.name) pdf.setAuthor(safe(co.name));

  const wordsOf = (text) => text.split(' ').filter(Boolean);
  const wrap = (text, f, size, width) => {
    const lines = [];
    let cur = '';
    for (let word of wordsOf(text)) {
      const next = cur ? `${cur} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) <= width) {
        cur = next;
        continue;
      }
      if (cur) lines.push(cur);
      // A single word wider than the column is broken across lines.
      while (word.length > 1 && f.widthOfTextAtSize(word, size) > width) {
        let n = word.length - 1;
        while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > width) n -= 1;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      cur = word;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  };

  // ---- Column widths, worked out from what is really in the cells ----
  const isLabel = (c) => c.key === 'label';
  const isFixed = (c) => c.number || c.date || c.nowrap || c.align === 'right';
  const measure = (c, size) => {
    const hs = size - 0.3;
    const headMin = Math.max(...wordsOf(safe(c.label)).map((w) => bold.widthOfTextAtSize(w, hs)), 0);
    let natural = headMin;
    let min = headMin;
    for (const row of [...table.rows, ...(table.totalsRow && c.number ? [table.totalsRow] : [])]) {
      const text = cellText(c, row[c.key]);
      if (!text) continue;
      natural = Math.max(natural, bold.widthOfTextAtSize(text, size));
      if (!isFixed(c)) min = Math.max(min, ...wordsOf(text).map((w) => font.widthOfTextAtSize(w, size)));
    }
    const extra = PAD * 2 + 0.5 + (isLabel(c) ? size * GUTTER : 0);
    if (isFixed(c)) return { min: natural + extra, natural: natural + extra };
    const floor = isLabel(c) ? 190 : 0;
    return { min: Math.max(Math.min(min, 110), Math.min(natural, floor)) + extra, natural: natural + extra };
  };
  const tryWidths = (columns, size, usable) => {
    const ms = columns.map((c) => measure(c, size));
    // One column per currency: keep them all the same width.
    if (isLabel(columns[0])) {
      const same = Math.max(0, ...ms.slice(1).map((m) => m.natural), 62);
      ms.slice(1).forEach((m) => Object.assign(m, { min: same, natural: same }));
    }
    const min = ms.reduce((s, m) => s + m.min, 0);
    const want = ms.reduce((s, m) => s + m.natural - m.min, 0);
    const room = usable - min;
    const grow = want > 0 ? Math.max(0, Math.min(1, room / want)) : 1;
    let widths = ms.map((m) => m.min + (m.natural - m.min) * grow);
    const used = widths.reduce((s, w) => s + w, 0);
    // Spread what is left over evenly.
    widths = widths.map((w) => w * (usable / used));
    return { widths, fits: room >= 0, comfortable: room >= 0 && grow >= 0.3 };
  };

  const numeric = table.columns.filter((c) => c.number).length;
  const portrait = table.columns.length <= 9 && tryWidths(table.columns, 8.5, A4[0] - M * 2).fits;
  const [W, H] = portrait ? A4 : [A4[1], A4[0]];
  const usable = W - M * 2;
  const sizes = portrait ? [8.5] : [8.5, 8, 7.5, 7, 6.5, 6];
  let size = sizes.find((s) => tryWidths(table.columns, s, usable).comfortable) || sizes.find((s) => tryWidths(table.columns, s, usable).fits);
  let parts = [table.columns];
  if (!size) {
    size = 6;
    // One column per currency and too many of them: carry on over further pages, repeating the particulars.
    if (isLabel(table.columns[0]) && numeric === table.columns.length - 1) {
      size = 7.5;
      const [label, ...cur] = table.columns;
      const widest = Math.max(...cur.map((c) => measure(c, size).min));
      const per = Math.max(1, Math.floor((usable - measure(label, size).min) / widest));
      parts = [];
      for (let i = 0; i < cur.length; i += per) parts.push([label, ...cur.slice(i, i + per)]);
    }
  }

  let page;
  let y; // distance from the top of the page
  const text = (str, x, top, { f = font, s = size, color = INK, align = 'left', width = 0 } = {}) => {
    const t = safe(str);
    if (!t) return;
    const w = f.widthOfTextAtSize(t, s);
    const dx = align === 'right' ? width - w : align === 'center' ? (width - w) / 2 : 0;
    page.drawText(t, { x: x + dx, y: H - top - s * 0.76, size: s, font: f, color });
  };
  const rect = (x, top, w, h, opts) => page.drawRectangle({ x, y: H - top - h, width: w, height: h, ...opts });
  const line = (x1, t1, x2, t2, thickness = 0.4, color = RULE) =>
    page.drawLine({ start: { x: x1, y: H - t1 }, end: { x: x2, y: H - t2 }, thickness, color });

  // ---- Letterhead, title band and details strip ----
  let logo = null;
  if (co.logo) {
    try {
      logo = await pdf.embedPng(Buffer.from(String(co.logo).split(',')[1], 'base64'));
    } catch {
      logo = null; // an unreadable logo never stops a statement
    }
  }
  const letterhead = () => {
    y = M - 4;
    let x = M;
    let logoBottom = y;
    if (logo) {
      const k = Math.min(110 / logo.width, 44 / logo.height);
      page.drawImage(logo, { x, y: H - y - logo.height * k, width: logo.width * k, height: logo.height * k });
      x += logo.width * k + 12;
      logoBottom = y + logo.height * k + 8;
    }
    if (co.name) {
      for (const l of wrap(safe(co.name), bold, 14, W - M - x)) {
        text(l, x, y, { f: bold, s: 14, color: NAVY });
        y += 17;
      }
    }
    for (const l of [co.category, co.address].filter(Boolean).flatMap((v) => wrap(safe(v), font, 8, W - M - x))) {
      text(l, x, y, { s: 8, color: MUTED });
      y += 11;
    }
    y = Math.max(y + 4, logoBottom);

    rect(M, y, usable, 22, { color: NAVY });
    text(table.title, M, y + 7, { f: bold, s: 10.5, color: WHITE, align: 'center', width: usable });
    y += 22;

    const meta = [...(co.licence ? [['RBI Licence No.', co.licence]] : []), ...(head.meta || [])];
    if (meta.length) {
      const perRow = portrait && meta.length > 3 ? 2 : Math.min(meta.length, 5);
      for (let i = 0; i < meta.length; i += perRow) {
        const cells = meta.slice(i, i + perRow);
        const cw = usable / cells.length;
        const wrapped = cells.map(([, v]) => wrap(safe(v), bold, 8.5, cw - 14));
        const h = 19 + Math.max(...wrapped.map((l) => l.length)) * 10.5;
        rect(M, y, usable, h, { color: WHITE, borderColor: RULE, borderWidth: 0.6 });
        cells.forEach(([label], j) => {
          const cx = M + j * cw;
          if (j) line(cx, y, cx, y + h, 0.6);
          text(label, cx + 7, y + 6, { s: 6.8, color: MUTED });
          wrapped[j].forEach((l, k) => text(l, cx + 7, y + 16 + k * 10.5, { f: bold, s: 8.5 }));
        });
        y += h;
      }
    } else {
      for (const l of table.subtitle || []) {
        y += 4;
        text(l, M, y, { s: 8, color: MUTED });
        y += 8;
      }
    }
    y += 10;
  };
  const shortHead = () => {
    y = M - 4;
    text(table.title, M, y, { f: bold, s: 9.5, color: NAVY });
    text(co.name, M, y, { s: 8, color: MUTED, align: 'right', width: usable });
    y += 14;
    line(M, y, W - M, y, 1, NAVY);
    y += 8;
  };

  // ---- The table ----
  let columns;
  let widths;
  let tableTop;
  const lh = size * 1.22;
  const vpad = size <= 7 ? 2.6 : 3.4;
  const frame = () => {
    if (tableTop === null) return;
    rect(M, tableTop, usable, y - tableTop, { borderColor: NAVY, borderWidth: 0.7 });
    tableTop = null;
  };
  const headerRow = () => {
    const hs = size - 0.3;
    tableTop = y;
    const top = y;
    const cells = columns.map((c, i) => wrap(safe(c.label), bold, hs, widths[i] - PAD * 2));
    const grouped = columns.some((c) => c.group);
    const bandH = grouped ? lh + vpad * 2 : 0;
    const h = Math.max(...cells.map((l) => l.length)) * lh + vpad * 2 + 1;
    rect(M, top, usable, h + bandH, { color: HEAD });
    let x = M;
    for (let i = 0; i < columns.length; ) {
      // Columns that belong together (Purchases, Sales) share one heading above them.
      const g = columns[i].group;
      let n = 1;
      while (g && columns[i + n]?.group === g) n += 1;
      const gw = widths.slice(i, i + n).reduce((s, w) => s + w, 0);
      if (i) line(x, top, x, top + bandH + h, 0.4, RULE);
      if (g) {
        text(g, x, top + vpad, { f: bold, s: hs, color: NAVY, align: 'center', width: gw });
        line(x, top + bandH, x + gw, top + bandH, 0.4, FAINT);
      }
      let cx = x;
      for (let k = i; k < i + n; k += 1) {
        if (k > i) line(cx, top + bandH, cx, top + bandH + h, 0.4, RULE);
        const c = columns[k];
        const alignTop = g ? top + bandH : top;
        const boxH = g ? h : h + bandH;
        const t0 = alignTop + (boxH - cells[k].length * lh) / 2 + 0.6;
        cells[k].forEach((l, j) =>
          text(l, cx + PAD, t0 + j * lh, { f: bold, s: hs, color: NAVY, align: c.number || c.align === 'right' ? 'right' : 'left', width: widths[k] - PAD * 2 })
        );
        cx += widths[k];
      }
      x += gw;
      i += n;
    }
    y = top + bandH + h;
    line(M, y, W - M, y, 0.9, NAVY);
  };
  const newPage = (first = false) => {
    if (page) frame();
    page = pdf.addPage([W, H]);
    if (first) letterhead();
    else shortHead();
  };
  const bottom = H - M - FOOT + 10;

  const drawRow = (row, { kind = '', stripe = false } = {}) => {
    const strong = kind === 'total' || kind === 'grand' || row._bold;
    const f = strong ? bold : font;
    const struck = row.status === 'reversed';
    const color = struck ? MUTED : INK;
    // In a totals row the words may run across the empty cells beside them.
    const cells = [];
    for (let i = 0; i < columns.length; i += 1) {
      const c = columns[i];
      const value = cellText(c, row[c.key]);
      let span = widths[i];
      let n = 1;
      if (kind === 'grand' && !c.number && value) {
        while (i + n < columns.length && !cellText(columns[i + n], row[columns[i + n].key])) {
          span += widths[i + n];
          n += 1;
        }
      }
      const numeral = isLabel(c) ? splitNumeral(value) : null;
      const indent = numeral ? size * GUTTER : 0;
      cells.push({ c, i, numeral, indent, span, lines: wrap(numeral ? numeral[1] : value, f, size, span - PAD * 2 - indent + 0.2) });
      i += n - 1;
    }
    const h = Math.max(...cells.map((k) => k.lines.length)) * lh + vpad * 2;
    if (y + h > bottom) {
      newPage();
      headerRow();
    }
    const top = y;
    const fill = kind === 'grand' ? TOTAL : strong ? SUBTOTAL : stripe ? ZEBRA : null;
    if (fill) rect(M, top, usable, h, { color: fill });
    for (const { c, i, numeral, indent, span, lines } of cells) {
      const x = M + widths.slice(0, i).reduce((s, w) => s + w, 0);
      if (i) line(x, top, x, top + h, 0.4, RULE);
      if (numeral?.[0]) text(numeral[0], x + PAD, top + vpad + 0.6, { f, color });
      const right = c.number || c.align === 'right';
      // Nil figures are printed lighter, so the real movements stand out.
      const tone = !strong && c.number && row[c.key] === 0 ? FAINT : color;
      lines.forEach((l, j) => {
        const t = top + vpad + 0.6 + j * lh;
        text(l, x + PAD + indent, t, { f, color: tone, align: right ? 'right' : 'left', width: span - PAD * 2 - indent });
        if (struck && l && c.key !== 'remarks') {
          const w = f.widthOfTextAtSize(l, size);
          const sx = right ? x + span - PAD - w : x + PAD + indent;
          line(sx, t + size * 0.46, sx + w, t + size * 0.46, 0.5, MUTED);
        }
      });
    }
    y = top + h;
    if (kind === 'grand') line(M, top, W - M, top, 0.9, NAVY);
    else if (strong) line(M, top, W - M, top, 0.5, FAINT);
    line(M, y, W - M, y, 0.35, RULE);
  };

  tableTop = null;
  parts.forEach((cols, p) => {
    columns = cols;
    ({ widths } = tryWidths(cols, size, usable));
    // Further currencies follow on the same page when the whole block still fits there.
    if (p && y + 40 + lh + vpad * 2 + table.rows.length * (lh * 1.2 + vpad * 2) < bottom) y += 16;
    else newPage(p === 0);
    if (parts.length > 1) {
      text(`Currencies ${cols[1].label} to ${cols[cols.length - 1].label} (part ${p + 1} of ${parts.length})`, M, y, { s: 8, color: MUTED });
      y += 13;
    }
    headerRow();
    const ledger = isLabel(cols[0]);
    table.rows.forEach((row, i) =>
      drawRow(row, { kind: ledger && i === table.rows.length - 1 && row._bold ? 'grand' : row._bold ? 'total' : '', stripe: !ledger && i % 2 === 1 })
    );
    if (!table.rows.length) {
      text('NIL', M, y + 8, { f: bold, s: 9, color: MUTED, align: 'center', width: usable });
      y += 25;
    }
    if (table.totalsRow) drawRow(table.totalsRow, { kind: 'grand' });
    frame();
  });

  // ---- Notes and signatory ----
  const notes = (head.notes || []).flatMap((n) => wrap(safe(n), font, 7.5, usable));
  const signH = 78;
  if (y + notes.length * 10 + 8 + signH > bottom) newPage();
  y += 8;
  for (const n of notes) {
    text(n, M, y, { s: 7.5, color: MUTED });
    y += 10;
  }
  if (co.name) {
    y += 12;
    const boxW = Math.min(230, usable / 2);
    const sx = W - M - boxW;
    text(`Place: ${safe(co.place)}`, M, y + 33, { s: 8.5 });
    text('Date:', M, y + 47, { s: 8.5 });
    line(M + 26, y + 55, M + 120, y + 55, 0.5, FAINT);
    wrap(safe(`For ${co.name}`), bold, 8.5, boxW).slice(0, 2).forEach((l, i) => text(l, sx, y + i * 10, { f: bold, s: 8.5, align: 'center', width: boxW }));
    line(sx + 10, y + 43, sx + boxW - 10, y + 43, 0.6, INK);
    text('Authorised Signatory', sx, y + 47, { s: 8.5, align: 'center', width: boxW });
    text(co.official, sx, y + 58, { s: 7.5, color: MUTED, align: 'center', width: boxW });
  }

  const stamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    const t = H - M + 3;
    line(M, t - 5, W - M, t - 5, 0.4, RULE);
    text(`${safe(table.title)}  |  Generated on ${stamp} IST`, M, t, { s: 7, color: MUTED });
    text(`Page ${i + 1} of ${pages.length}`, M, t, { s: 7, color: MUTED, align: 'right', width: usable });
  });
  return Buffer.from(await pdf.save());
};
