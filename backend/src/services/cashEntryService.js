import Branch from '../models/Branch.js';
import CashEntry from '../models/CashEntry.js';
import InvoiceCounter from '../models/InvoiceCounter.js';
import { ENTRY_TYPES, EXPENSE_MODES, categoryOf } from '../config/cashCategories.js';
import { AppError } from '../utils/AppError.js';
import { assertDayOpen } from './dayCloseService.js';
import { fyOf } from './fyLockService.js';
import { assertCan } from './permissions.js';
import { istDayEnd, istDayStart, toIstYmd } from './reportService.js';

const text = (v, max = 300) => String(v ?? '').trim().slice(0, max);

// CI/2026-27/0001: one series per kind of entry and financial year, on the same counter table as bills.
const nextVoucherNo = async (type, date) => {
  const { prefix } = ENTRY_TYPES[type];
  const fy = fyOf(date);
  const counter = await InvoiceCounter.findOneAndUpdate(
    { financialYear: `${fy}/${prefix}` },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return `${prefix}/${fy}/${String(counter.sequence).padStart(4, '0')}`;
};

export const createCashEntry = async (body, user) => {
  const def = ENTRY_TYPES[body.type];
  if (!def) throw new AppError('Choose cash in, cash out or expense', 400);
  const category = def.categories.find((c) => c.id === body.category);
  if (!category) throw new AppError('Choose what this entry is for', 400);

  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError('Enter an amount more than zero', 400);

  const mode = body.type === 'expense' ? body.mode || 'Cash' : 'Cash';
  if (!EXPENSE_MODES.includes(mode)) throw new AppError('Choose how the expense was paid', 400);

  const note = text(body.note);
  if (category.needsNote && note.length < 3) throw new AppError(`Write a short note for "${category.label}"`, 400);

  const own = text(user.branchCode).toUpperCase();
  const branchCode = text(body.branchCode).toUpperCase() || own;
  assertCan(user, 'cash.entry', branchCode);
  if (branchCode !== own && !(await Branch.exists({ code: branchCode }))) throw new AppError(`Branch ${branchCode} was not found`, 400);

  const now = new Date();
  const today = toIstYmd(now);
  const day = text(body.date) || today;
  const dayStart = istDayStart(day);
  if (Number.isNaN(dayStart.getTime())) throw new AppError('Enter a valid date', 400);
  if (day > today) throw new AppError('The date cannot be in the future', 400);
  // The opening balance comes before everything else that day; an earlier day's entry sits at noon.
  const entryDate = category.id === 'opening' ? dayStart : day === today ? now : new Date(dayStart.getTime() + 12 * 3600e3);
  await assertDayOpen(branchCode, entryDate);

  return CashEntry.create({
    voucherNo: await nextVoucherNo(body.type, entryDate),
    type: body.type,
    category: category.id,
    amount,
    mode,
    entryDate,
    party: text(body.party, 120),
    referenceNo: text(body.referenceNo, 60),
    note,
    branchCode,
    createdBy: user._id
  });
};

export const cancelCashEntry = async (id, reason, user) => {
  const why = text(reason);
  if (why.length < 3) throw new AppError('Give a reason for cancelling this entry', 400);
  const entry = await CashEntry.findById(id);
  if (!entry) throw new AppError('Entry not found', 404);
  assertCan(user, 'cash.cancel', entry.branchCode);
  if (entry.status === 'cancelled') throw new AppError('This entry is already cancelled', 409);
  await assertDayOpen(entry.branchCode, entry.entryDate);
  Object.assign(entry, { status: 'cancelled', cancelReason: why, cancelledAt: new Date(), cancelledBy: user._id });
  return entry.save();
};

export const entryMatch = ({ from, to, branchCode, type }) => {
  const match = {};
  if (from || to) match.entryDate = {};
  if (from) match.entryDate.$gte = istDayStart(from);
  if (to) match.entryDate.$lt = istDayEnd(to);
  if (branchCode) match.branchCode = String(branchCode).toUpperCase();
  if (type) match.type = type;
  return match;
};

/** Live entries of a period, oldest first: what the books are built from. */
export const entriesBetween = (q) => CashEntry.find({ ...entryMatch(q), status: 'active' }).sort({ entryDate: 1, createdAt: 1 }).lean();

/** What an entry does to the cash drawer and to the bank account (plus is money in). */
export const movesOf = (e) => {
  if (e.type === 'cash_in') return { cash: e.amount, bank: e.category === 'bank_withdrawal' ? -e.amount : 0 };
  if (e.type === 'cash_out') return { cash: -e.amount, bank: e.category === 'bank_deposit' ? e.amount : 0 };
  return e.mode === 'Cash' ? { cash: -e.amount, bank: 0 } : { cash: 0, bank: -e.amount };
};

export const describeEntry = (e) => [categoryOf(e)?.label || e.category, e.party, e.note].filter(Boolean).join(' - ');
