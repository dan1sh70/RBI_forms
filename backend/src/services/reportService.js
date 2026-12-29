import StockLedger from '../models/StockLedger.js';
import Invoice from '../models/Invoice.js';
import { BULK_TYPES, bulkTypeFor } from '../models/CorporateParty.js';
import { AppError } from '../utils/AppError.js';

// Business days are Indian days. Dates come in as YYYY-MM-DD and are turned into IST day bounds.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const istDayStart = (ymd) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) throw new AppError('Dates must be in YYYY-MM-DD format', 400);
  return new Date(Date.parse(`${ymd}T00:00:00Z`) - IST_OFFSET_MS);
};
export const istDayEnd = (ymd) => new Date(istDayStart(ymd).getTime() + 24 * 60 * 60 * 1000);
export const toIstYmd = (date = new Date()) => new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

// FLM 1 / FLM 8 line each ledger category rolls up into.
export const SUMMARY_LINE = {
  purchase_public: 'purchasePublic',
  purchase_ad_ffmc: 'purchaseAdMc',
  purchase_rmc: 'purchaseAdMc',
  purchase_franchisee: 'purchaseAdMc',
  import: 'purchaseImport',
  transfer_in: 'transferIn',
  sale_public: 'salePublic',
  sale_ad_ffmc: 'saleAdFfmc',
  sale_rmc: 'saleAdFfmc',
  sale_franchisee: 'saleAdFfmc',
  export: 'saleExport',
  transfer_out: 'transferOut'
};

export const SUMMARY_ROWS = [
  { key: 'opening', label: 'I. Opening Balance' },
  { key: 'purchasePublic', label: 'II. Add Purchases: (A) Purchases from the public' },
  { key: 'purchaseAdMc', label: '(B) Purchases from Authorised Dealers, Money Changers and Franchisees' },
  { key: 'purchaseImport', label: '(C) Import from abroad for replenishment of stock' },
  { key: 'totalPurchases', label: 'Total Purchases (A+B+C)', total: true },
  { key: 'transferIn', label: 'III. Stock transfer from branches' },
  { key: 'totalIn', label: 'Total (I + II + III)', total: true },
  { key: 'salePublic', label: 'IV. Less Sales: (A) Sales to the public' },
  { key: 'saleAdFfmc', label: '(B) Sales to Authorised Dealers / Full Fledged Money Changers' },
  { key: 'saleExport', label: '(C) Despatched abroad for realisation' },
  { key: 'totalSales', label: 'Total Sales (A+B+C)', total: true },
  { key: 'transferOut', label: 'V. Stock transfer to branches' },
  { key: 'writtenOff', label: 'Written off / adjustments' },
  { key: 'totalOut', label: 'Total (IV + V)', total: true },
  { key: 'closing', label: 'VI. Closing Balance (I + II + III - IV - V)', total: true }
];

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
// purchaseInr / saleInr ride along for the new-format FLM 8 / quarterly CN summary (INR value of the period's deals).
const emptyColumn = () => ({ ...Object.fromEntries(SUMMARY_ROWS.map((r) => [r.key, 0])), purchaseInr: 0, saleInr: 0 });
const PURCHASE_LINES = new Set(['purchasePublic', 'purchaseAdMc', 'purchaseImport']);
const SALE_LINES = new Set(['salePublic', 'saleAdFfmc', 'saleExport']);
const addInr = (c, line, inr) => {
  if (PURCHASE_LINES.has(line)) c.purchaseInr += inr;
  if (SALE_LINES.has(line)) c.saleInr += inr;
};

/**
 * Currency-wise movement summary for a period: the engine behind FLM 1 (one day) and
 * FLM 8 (one month). Reversals are netted against the line the original bill posted to,
 * so a reversed sale simply disappears from "sales" rather than showing as a purchase.
 */
export const movementSummary = async ({ from, to, branchCode = null, instrument = 'CN' }) => {
  const fromDate = istDayStart(from);
  const toDate = istDayEnd(to);
  const base = { instrument };
  if (branchCode) base.branchCode = String(branchCode).toUpperCase();

  const [openingRows, periodEntries] = await Promise.all([
    StockLedger.aggregate([
      { $match: { ...base, entryDate: { $lt: fromDate } } },
      { $group: { _id: '$currencyCode', bal: { $sum: { $subtract: ['$qtyIn', '$qtyOut'] } } } }
    ]),
    StockLedger.find({ ...base, entryDate: { $gte: fromDate, $lt: toDate } }).lean()
  ]);

  // Where did each reversed bill originally post?
  const reversedInvoiceIds = [...new Set(periodEntries.filter((e) => e.category === 'reversal' && e.invoiceId).map((e) => String(e.invoiceId)))];
  const originals = reversedInvoiceIds.length
    ? await StockLedger.find({ invoiceId: { $in: reversedInvoiceIds }, category: { $ne: 'reversal' } }).select('invoiceId category').lean()
    : [];
  const originalCategory = new Map(originals.map((o) => [String(o.invoiceId), o.category]));

  const columns = {};
  const col = (code) => (columns[code] ||= emptyColumn());
  openingRows.forEach((r) => {
    col(r._id).opening = r.bal;
  });

  for (const e of periodEntries) {
    const c = col(e.currencyCode);
    if (e.category === 'opening') {
      // Opening stock entered during the period counts as an addition; a negative one is a write-off.
      c.opening += e.qtyIn;
      c.writtenOff += e.qtyOut;
      continue;
    }
    if (e.category === 'reversal') {
      const line = SUMMARY_LINE[originalCategory.get(String(e.invoiceId))];
      if (!line) continue;
      // A reversal moves stock the opposite way to the original, so it reduces that line.
      c[line] -= e.qtyIn + e.qtyOut;
      addInr(c, line, -(e.inrValue || 0));
      continue;
    }
    const line = SUMMARY_LINE[e.category];
    if (line) {
      c[line] += e.qtyIn + e.qtyOut;
      addInr(c, line, e.inrValue || 0);
    }
  }

  for (const c of Object.values(columns)) {
    c.totalPurchases = c.purchasePublic + c.purchaseAdMc + c.purchaseImport;
    c.totalIn = c.opening + c.totalPurchases + c.transferIn;
    c.totalSales = c.salePublic + c.saleAdFfmc + c.saleExport;
    c.totalOut = c.totalSales + c.transferOut + c.writtenOff;
    c.closing = c.totalIn - c.totalOut;
    for (const k of Object.keys(c)) c[k] = r2(c[k]);
  }

  const currencies = Object.keys(columns)
    .filter((code) => Object.values(columns[code]).some((v) => v !== 0))
    .sort();
  return { from, to, branchCode: branchCode || 'ALL', instrument, currencies, rows: SUMMARY_ROWS, columns };
};

// Bills for the registers. Reversed bills are listed (marked) but left out of totals.
const PURCHASE_COUNTERPARTIES = {
  public: ['public'],
  dealers: ['ad_ffmc', 'rmc', 'franchisee', 'foreign_correspondent']
};

export const transactionRegister = async ({ from, to, branchCode = null, transactionType = 'Sale', party = 'public', instruments = null, format = 'detail', minUsd = null }) => {
  const match = {
    status: { $in: ['issued', 'reversed'] },
    invoiceDate: { $gte: istDayStart(from), $lt: istDayEnd(to) }
  };
  // transactionType / party 'all' widen the register (used by the "Transactions above USD" listing).
  if (transactionType !== 'all') match.transactionType = transactionType;
  if (party !== 'all') match.counterpartyType = { $in: PURCHASE_COUNTERPARTIES[party] || PURCHASE_COUNTERPARTIES.public };
  if (minUsd !== null) match.usdEquivalent = { $gte: Number(minUsd) };
  if (branchCode) match.branchCode = String(branchCode).toUpperCase();
  const invoices = await Invoice.find(match).sort({ invoiceDate: 1, invoiceNumber: 1 }).populate('customerId').lean();

  const rows = [];
  for (const inv of invoices) {
    const cust = inv.customerId || {};
    const snap = inv.customerSnapshot || {};
    // Bulk bills are with a party (bank / company / corporate) rather than a walk-in customer.
    const ps = inv.partyId ? inv.partySnapshot || {} : null;
    for (const item of inv.items || []) {
      if (instruments && !instruments.includes(item.instrument || 'CN')) continue;
      rows.push({
        date: toIstYmd(inv.invoiceDate),
        invoiceId: String(inv._id),
        billNo: inv.invoiceNumber,
        billKind: inv.billKind || 'tax_invoice',
        // Older bulk bills have no bulkType saved: work it out from direction and party type.
        bulkType: BULK_TYPES[inv.bulkType || (ps ? bulkTypeFor(inv.transactionType, ps.partyType) : '')]?.label || '',
        branchCode: inv.branchCode,
        status: inv.status,
        transactionType: inv.transactionType,
        usdEquivalent: inv.usdEquivalent || 0,
        name: ps ? ps.partyName : snap.fullName,
        address: ps ? ps.address : snap.residentialAddress,
        pan: ps ? ps.panNumber : snap.panNumber,
        passportOrId: ps ? ps.rbiLicenseNo || ps.gstinUin || '' : snap.passportNumber || [cust.otherIdType, cust.otherIdNumber].filter(Boolean).join(' '),
        nationality: ps ? '' : snap.nationality,
        countryToVisit: inv.countryToVisit,
        purposeCode: inv.formA2?.purposeCode || '',
        purpose: inv.purposeOfVisit || inv.formA2?.purposeDescription || '',
        durationDays: inv.formA2?.durationDays || '',
        ticketNo: inv.formA2?.airlineTicketNo || '',
        dateOfTravel: inv.formA2?.dateOfTravel || '',
        counterpartyType: inv.counterpartyType,
        currency: item.currency,
        instrument: item.instrument || 'CN',
        foreignAmount: item.peAmount,
        rate: item.rate,
        inrAmount: item.amount,
        paymentMode: paymentModeOf(inv),
        // A back-dated bill always says so in the register, with the day it was really keyed in.
        lateEntry: Boolean(inv.backdate?.isBackdated),
        remarks: [
          inv.backdate?.isBackdated ? `Late entry, keyed in ${toIstYmd(inv.backdate.enteredAt || inv.createdAt)}` : '',
          inv.status === 'reversed' ? `Reversed: ${inv.reversal?.reason || ''}` : inv.remark || ''
        ].filter(Boolean).join('; ')
      });
    }
  }

  const live = rows.filter((r) => r.status !== 'reversed');
  const groupBy = (keyFn) => {
    const m = new Map();
    for (const r of live) {
      const k = keyFn(r);
      const g = m.get(k) || { key: k, count: 0, foreignAmount: 0, inrAmount: 0 };
      g.count += 1;
      g.foreignAmount = r2(g.foreignAmount + r.foreignAmount);
      g.inrAmount = r2(g.inrAmount + r.inrAmount);
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)));
  };

  return {
    from,
    to,
    branchCode: branchCode || 'ALL',
    transactionType,
    party,
    format,
    rows: format === 'detail' ? rows : undefined,
    summary: format === 'summary' ? groupBy((r) => `${r.currency} ${r.instrument}`) : undefined,
    purposeWise: format === 'purpose' ? groupBy((r) => `${r.purposeCode || '-'} ${r.purpose || ''}`.trim()) : undefined,
    totals: { bills: new Set(live.map((r) => r.billNo)).size, lines: live.length, inrAmount: r2(live.reduce((s, r) => s + r.inrAmount, 0)) }
  };
};

const paymentModeOf = (inv) => {
  const p = inv.femaDeclaration?.paymentDetails || {};
  const modes = [];
  // The bill's own payment split, where it has one (bulk bills always do).
  const split = inv.payment || {};
  if (split.cashInr > 0) modes.push('Cash');
  if (split.chequeInr > 0) modes.push('Cheque/DD');
  if (split.cardInr > 0) modes.push('Card');
  if (split.bankTransferInr > 0) modes.push('Bank transfer');
  if (modes.length) return modes.join(', ');
  if (p.cash) modes.push('Cash');
  if (p.chequeDdNo) modes.push('Cheque/DD');
  if (p.cardNo) modes.push('Card');
  if (p.bankTransferFrom) modes.push('Bank transfer');
  return modes.join(', ');
};

/**
 * RBI para 12(i): sales of notes to the public in a quarter should be at least 75% of
 * purchases of notes from other FFMCs / ADs in that quarter. Measured in INR.
 */
export const salesToPurchaseRatio = async ({ from, to, branchCode = null }) => {
  const match = { instrument: 'CN', entryDate: { $gte: istDayStart(from), $lt: istDayEnd(to) } };
  if (branchCode) match.branchCode = String(branchCode).toUpperCase();
  const entries = await StockLedger.find({ ...match, category: { $in: ['sale_public', 'purchase_ad_ffmc', 'reversal'] } }).lean();
  const revIds = entries.filter((e) => e.category === 'reversal').map((e) => e.invoiceId);
  const orig = new Map(
    (await StockLedger.find({ invoiceId: { $in: revIds }, category: { $ne: 'reversal' } }).select('invoiceId category').lean()).map((o) => [String(o.invoiceId), o.category])
  );
  let sales = 0;
  let purchases = 0;
  for (const e of entries) {
    const cat = e.category === 'reversal' ? orig.get(String(e.invoiceId)) : e.category;
    const sign = e.category === 'reversal' ? -1 : 1;
    if (cat === 'sale_public') sales += sign * e.inrValue;
    if (cat === 'purchase_ad_ffmc') purchases += sign * e.inrValue;
  }
  const ratio = purchases > 0 ? r2((sales / purchases) * 100) : null;
  return { from, to, branchCode: branchCode || 'ALL', salesToPublicInr: r2(sales), purchasesFromAdFfmcInr: r2(purchases), ratioPercent: ratio, meetsRequirement: ratio === null ? true : ratio >= 75 };
};
