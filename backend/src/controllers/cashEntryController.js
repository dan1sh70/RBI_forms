import mongoose from 'mongoose';
import CashEntry from '../models/CashEntry.js';
import { ENTRY_TYPES, EXPENSE_MODES, categoryOf } from '../config/cashCategories.js';
import { cancelCashEntry, createCashEntry, entryMatch } from '../services/cashEntryService.js';
import { logAudit } from '../services/auditService.js';
import { can } from '../services/permissions.js';
import { AppError } from '../utils/AppError.js';
import { paging, pageMeta } from '../utils/paging.js';

// Admins pick a branch, or leave it blank for all; everyone else sees their own.
const branchFor = (req) => {
  if (!can(req.user, 'reports.consolidated')) return req.user.branchCode;
  const b = String(req.query.branchCode || '').trim().toUpperCase();
  return b && b !== 'ALL' ? b : null;
};

export const cashEntryOptions = (req, res) => {
  const categories = Object.fromEntries(
    Object.entries(ENTRY_TYPES).map(([type, d]) => [type, d.categories.map(({ id, label, needsNote = false }) => ({ id, label, needsNote }))])
  );
  res.json({ success: true, categories, modes: EXPENSE_MODES });
};

export const listCashEntries = async (req, res, next) => {
  try {
    const { type, from, to, category } = req.query;
    if (type && !Object.hasOwn(ENTRY_TYPES, type)) throw new AppError('Unknown entry type', 400);
    const pg = paging(req.query, 10);
    const period = entryMatch({ from, to, type, branchCode: branchFor(req) });
    const filter = category ? { ...period, category: String(category) } : period;
    const [items, total, groups] = await Promise.all([
      CashEntry.find(filter).sort({ entryDate: -1, createdAt: -1 }).skip(pg.skip).limit(pg.limit).populate('createdBy', 'name').lean(),
      CashEntry.countDocuments(filter),
      // Totals cover the whole period, whichever category is picked in the list.
      CashEntry.aggregate([{ $match: { ...period, status: 'active' } }, { $group: { _id: { type: '$type', category: '$category', cash: { $eq: ['$mode', 'Cash'] } }, amount: { $sum: '$amount' }, count: { $sum: 1 } } }])
    ]);
    const byCategory = new Map();
    const totals = { amount: 0, cash: 0, bank: 0, count: 0 };
    for (const g of groups) {
      const key = `${g._id.type}|${g._id.category}`;
      const row = byCategory.get(key) || { type: g._id.type, category: g._id.category, label: categoryOf(g._id)?.label || g._id.category, amount: 0, count: 0 };
      row.amount += g.amount;
      row.count += g.count;
      byCategory.set(key, row);
      totals.amount += g.amount;
      totals.count += g.count;
      totals[g._id.cash ? 'cash' : 'bank'] += g.amount;
    }
    res.json({
      success: true,
      items: items.map((e) => ({ ...e, categoryLabel: categoryOf(e)?.label || e.category })),
      byCategory: [...byCategory.values()].sort((a, b) => b.amount - a.amount),
      totals,
      ...pageMeta(total, pg)
    });
  } catch (err) {
    next(err);
  }
};

export const addCashEntry = async (req, res, next) => {
  try {
    const entry = await createCashEntry(req.body || {}, req.user);
    const { voucherNo, type, category, amount, mode, branchCode, entryDate } = entry;
    await logAudit({ user: req.user, action: 'CREATE_CASH_ENTRY', resourceType: 'CashEntry', resourceId: entry._id, details: { voucherNo, type, category, amount, mode, branchCode, entryDate }, req });
    res.status(201).json({ success: true, entry });
  } catch (err) {
    next(err);
  }
};

export const cancelEntry = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Entry not found', 404);
    const entry = await cancelCashEntry(req.params.id, req.body?.reason, req.user);
    await logAudit({ user: req.user, action: 'CANCEL_CASH_ENTRY', resourceType: 'CashEntry', resourceId: entry._id, details: { voucherNo: entry.voucherNo, amount: entry.amount, reason: entry.cancelReason }, req });
    res.json({ success: true, entry });
  } catch (err) {
    next(err);
  }
};
