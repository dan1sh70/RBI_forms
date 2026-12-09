import StockLedger from '../models/StockLedger.js';
import TcsRule from '../models/TcsRule.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import { getBalances, transferStock, postOpeningStock } from '../services/stockService.js';
import { can, assertCan } from '../services/permissions.js';

const ownBranch = (req, requested) =>
  can(req.user, 'reports.consolidated') ? (requested ? String(requested).toUpperCase() : null) : req.user.branchCode;

export const listBalances = async (req, res, next) => {
  try {
    const items = await getBalances({ branchCode: ownBranch(req, req.query.branchCode) });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const listLedger = async (req, res, next) => {
  try {
    const { currencyCode = '', instrument = '', fromDate = '', toDate = '', page = 1, limit = 50 } = req.query;
    const filter = {};
    const branch = ownBranch(req, req.query.branchCode);
    if (branch) filter.branchCode = branch;
    if (currencyCode) filter.currencyCode = currencyCode.toUpperCase();
    if (instrument) filter.instrument = instrument;
    if (fromDate || toDate) {
      filter.entryDate = {};
      if (fromDate) filter.entryDate.$gte = new Date(fromDate);
      if (toDate) filter.entryDate.$lte = new Date(`${toDate}T23:59:59.999`);
    }
    const skip = (Number(page) - 1) * Number(limit);
    const [items, total] = await Promise.all([
      StockLedger.find(filter).sort({ entryDate: -1, createdAt: -1 }).skip(skip).limit(Number(limit)),
      StockLedger.countDocuments(filter)
    ]);
    res.json({ success: true, items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    next(err);
  }
};

export const createTransfer = async (req, res, next) => {
  try {
    const fromBranch = can(req.user, 'stock.transfer') && req.body.fromBranch ? req.body.fromBranch : req.user.branchCode;
    assertCan(req.user, 'stock.transfer', fromBranch);
    const transferId = await transferStock({ ...req.body, fromBranch, user: req.user });
    await logAudit({ user: req.user, action: 'STOCK_TRANSFER', resourceType: 'StockLedger', details: { transferId, ...req.body }, req });
    res.status(201).json({ success: true, transferId });
  } catch (err) {
    next(err);
  }
};

export const createOpeningStock = async (req, res, next) => {
  try {
    if (!req.body.branchCode) return next(new AppError('Branch is required', 400));
    const entry = await postOpeningStock({ ...req.body, user: req.user });
    await logAudit({ user: req.user, action: 'STOCK_OPENING_ADJUSTMENT', resourceType: 'StockLedger', resourceId: entry._id, details: req.body, req });
    res.status(201).json({ success: true, entry });
  } catch (err) {
    next(err);
  }
};

export const listTcsRules = async (req, res, next) => {
  try {
    res.json({ success: true, items: await TcsRule.find().sort({ purposeGroup: 1 }) });
  } catch (err) {
    next(err);
  }
};

export const updateTcsRule = async (req, res, next) => {
  try {
    const { rate, threshold, isActive, label } = req.body;
    const rule = await TcsRule.findById(req.params.id);
    if (!rule) return next(new AppError('TCS rule not found', 404));
    if (rate !== undefined) rule.rate = Number(rate);
    if (threshold !== undefined) rule.threshold = Number(threshold);
    if (isActive !== undefined) rule.isActive = Boolean(isActive);
    if (label) rule.label = label;
    await rule.save();
    await logAudit({ user: req.user, action: 'UPDATE_TCS_RULE', resourceType: 'TcsRule', resourceId: rule._id, details: req.body, req });
    res.json({ success: true, rule });
  } catch (err) {
    next(err);
  }
};
