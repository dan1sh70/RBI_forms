import crypto from 'crypto';
import StockLedger from '../models/StockLedger.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import { AppError } from '../utils/AppError.js';
import { assertDayOpen } from './dayCloseService.js';
import { assertBranchExists } from './branchService.js';

const CATEGORY_SUFFIX = {
  public: 'public',
  ad_ffmc: 'ad_ffmc',
  rmc: 'rmc',
  franchisee: 'franchisee'
};

// Which ledger category a bill line posts to.
export const categoryFor = (transactionType, counterpartyType = 'public') => {
  if (counterpartyType === 'foreign_correspondent') {
    return transactionType === 'Sale' ? 'export' : 'import';
  }
  const suffix = CATEGORY_SUFFIX[counterpartyType] || 'public';
  return `${transactionType === 'Sale' ? 'sale' : 'purchase'}_${suffix}`;
};

export const getBalance = async ({ branchCode, currencyCode, instrument = 'CN', asOf = null }) => {
  const match = {
    branchCode: String(branchCode).toUpperCase(),
    currencyCode: String(currencyCode).toUpperCase(),
    instrument
  };
  if (asOf) match.entryDate = { $lte: new Date(asOf) };
  const [row] = await StockLedger.aggregate([
    { $match: match },
    { $group: { _id: null, qtyIn: { $sum: '$qtyIn' }, qtyOut: { $sum: '$qtyOut' } } }
  ]);
  return row ? Math.round((row.qtyIn - row.qtyOut) * 100) / 100 : 0;
};

export const getBalances = async ({ branchCode = null } = {}) => {
  const match = branchCode ? { branchCode: String(branchCode).toUpperCase() } : {};
  const rows = await StockLedger.aggregate([
    { $match: match },
    {
      $group: {
        _id: { branchCode: '$branchCode', currencyCode: '$currencyCode', instrument: '$instrument' },
        qtyIn: { $sum: '$qtyIn' },
        qtyOut: { $sum: '$qtyOut' }
      }
    },
    { $sort: { '_id.branchCode': 1, '_id.currencyCode': 1, '_id.instrument': 1 } }
  ]);
  return rows.map((r) => ({
    branchCode: r._id.branchCode,
    currencyCode: r._id.currencyCode,
    instrument: r._id.instrument,
    qtyIn: r.qtyIn,
    qtyOut: r.qtyOut,
    balance: Math.round((r.qtyIn - r.qtyOut) * 100) / 100
  }));
};

const assertCurrencyKnown = async (code) => {
  if (!(await CurrencyConfig.exists({ code }))) throw new AppError(`Unknown currency: ${code || '(blank)'}. Add it under Settings, Currencies first.`, 400);
};

const syncCachedBalance = async (currencyCode, delta) => {
  if (!delta) return;
  await CurrencyConfig.updateOne({ code: currencyCode }, { $inc: { stockBalance: delta } });
};

/**
 * Check every outgoing line has enough stock. Lines for the same currency and instrument are
 * added together first, so two USD lines can't each pass on their own and overdraw together.
 */
export const assertStockAvailable = async ({ branchCode, items }) => {
  const need = new Map();
  for (const item of items) {
    const key = `${item.currency}|${item.instrument || 'CN'}`;
    need.set(key, (need.get(key) || 0) + Number(item.peAmount || 0));
  }
  for (const [key, qty] of need) {
    const [currencyCode, instrument] = key.split('|');
    const balance = await getBalance({ branchCode, currencyCode, instrument });
    if (balance < qty) {
      throw new AppError(
        `Not enough ${currencyCode} ${instrument} stock at ${branchCode}: balance ${balance}, needed ${qty}`,
        400
      );
    }
  }
};

export const postInvoiceToLedger = async (invoice, user) => {
  const category = categoryFor(invoice.transactionType, invoice.counterpartyType);
  const isOut = invoice.transactionType === 'Sale';
  const entries = invoice.items.map((item) => ({
    branchCode: invoice.branchCode,
    currencyCode: item.currency,
    instrument: item.instrument || 'CN',
    entryDate: invoice.invoiceDate,
    category,
    qtyIn: isOut ? 0 : item.peAmount,
    qtyOut: isOut ? item.peAmount : 0,
    rate: item.rate,
    inrValue: item.amount,
    invoiceId: invoice._id,
    narration: `${invoice.invoiceNumber} ${invoice.customerSnapshot?.fullName || ''}${invoice.backdate?.isBackdated ? ' [late entry]' : ''}`.trim(),
    createdBy: user?._id
  }));
  await StockLedger.insertMany(entries);
  for (const e of entries) await syncCachedBalance(e.currencyCode, e.qtyIn - e.qtyOut);
};

// Contra entries that undo an issued bill. The original entries stay for the audit trail.
export const reverseInvoiceInLedger = async (invoice, user, when = new Date()) => {
  const original = await StockLedger.find({ invoiceId: invoice._id, category: { $ne: 'reversal' } });
  const entries = original.map((e) => ({
    branchCode: e.branchCode,
    currencyCode: e.currencyCode,
    instrument: e.instrument,
    entryDate: when,
    category: 'reversal',
    qtyIn: e.qtyOut,
    qtyOut: e.qtyIn,
    rate: e.rate,
    inrValue: e.inrValue,
    invoiceId: invoice._id,
    narration: `Reversal of ${invoice.invoiceNumber}`,
    createdBy: user?._id
  }));
  if (entries.length) await StockLedger.insertMany(entries);
  for (const e of entries) await syncCachedBalance(e.currencyCode, e.qtyIn - e.qtyOut);
  return entries.length;
};

export const transferStock = async ({ fromBranch, toBranch, currencyCode, instrument = 'CN', quantity, rate = 0, date = new Date(), narration = '', user }) => {
  const from = String(fromBranch || '').toUpperCase();
  const to = String(toBranch || '').toUpperCase();
  const code = String(currencyCode || '').toUpperCase();
  const qty = Number(quantity);
  if (!from || !to || from === to) throw new AppError('Choose two different branches', 400);
  if (!code || !(qty > 0)) throw new AppError('Currency and a positive quantity are required', 400);
  await assertCurrencyKnown(code);
  await assertBranchExists(from);
  await assertBranchExists(to);
  await assertDayOpen(from, date);
  await assertDayOpen(to, date);
  const balance = await getBalance({ branchCode: from, currencyCode: code, instrument });
  if (balance < qty) throw new AppError(`Not enough ${code} ${instrument} at ${from}: balance ${balance}`, 400);

  const transferId = `TRF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const base = { currencyCode: code, instrument, entryDate: new Date(date), rate, inrValue: Math.round(qty * rate * 100) / 100, transferId, createdBy: user?._id };
  await StockLedger.insertMany([
    { ...base, branchCode: from, category: 'transfer_out', qtyOut: qty, narration: narration || `Transfer to ${to}` },
    { ...base, branchCode: to, category: 'transfer_in', qtyIn: qty, narration: narration || `Transfer from ${from}` }
  ]);
  return transferId;
};

export const postOpeningStock = async ({ branchCode, currencyCode, instrument = 'CN', quantity, rate = 0, date = new Date(), narration = '', user }) => {
  const qty = Number(quantity);
  if (!qty) throw new AppError('Quantity is required', 400);
  await assertBranchExists(branchCode);
  await assertDayOpen(branchCode, date);
  const code = String(currencyCode || '').toUpperCase();
  await assertCurrencyKnown(code);
  const entry = await StockLedger.create({
    branchCode: String(branchCode).toUpperCase(),
    currencyCode: code,
    instrument,
    entryDate: new Date(date),
    category: 'opening',
    qtyIn: qty > 0 ? qty : 0,
    qtyOut: qty < 0 ? -qty : 0,
    rate,
    inrValue: Math.round(Math.abs(qty) * rate * 100) / 100,
    narration: narration || (qty > 0 ? 'Opening stock' : 'Stock adjustment'),
    createdBy: user?._id
  });
  await syncCachedBalance(code, qty);
  return entry;
};
