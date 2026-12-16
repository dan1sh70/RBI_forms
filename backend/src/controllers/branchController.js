import Branch from '../models/Branch.js';
import FinancialYearLock from '../models/FinancialYearLock.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import { getFinancialYear } from '../services/invoiceNumberService.js';
import { assertWithinLimit } from '../services/tenantService.js';

export const listBranches = async (req, res, next) => {
  try {
    res.json({ success: true, items: await Branch.find().sort({ code: 1 }) });
  } catch (err) {
    next(err);
  }
};

export const upsertBranch = async (req, res, next) => {
  try {
    const { code, name, address, stateCode, gstinNo, counters, isActive } = req.body;
    const data = { name, address, stateCode, gstinNo, isActive };
    if (counters !== undefined) {
      data.counters = (Array.isArray(counters) ? counters : String(counters).split(','))
        .map((c) => String(c).trim().toUpperCase())
        .filter(Boolean);
    }
    Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
    let branch;
    if (req.params.id) {
      if (data.isActive === true || data.isActive === 'true') {
        const current = await Branch.findById(req.params.id);
        if (current && !current.isActive) await assertWithinLimit('branches');
      }
      branch = await Branch.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
      if (!branch) return next(new AppError('Branch not found', 404));
    } else {
      if (data.isActive !== false) await assertWithinLimit('branches');
      branch = await Branch.create({ code, ...data });
    }
    await logAudit({ user: req.user, action: req.params.id ? 'UPDATE_BRANCH' : 'CREATE_BRANCH', resourceType: 'Branch', resourceId: branch._id, details: { code: branch.code }, req });
    res.status(req.params.id ? 200 : 201).json({ success: true, branch });
  } catch (err) {
    next(err);
  }
};

export const listFyLocks = async (req, res, next) => {
  try {
    const items = await FinancialYearLock.find().sort({ financialYear: -1 }).populate('lockedBy', 'name');
    res.json({ success: true, items, currentFinancialYear: getFinancialYear(new Date()) });
  } catch (err) {
    next(err);
  }
};

export const lockFy = async (req, res, next) => {
  try {
    const fy = String(req.body.financialYear || '');
    if (!/^\d{4}-\d{2}$/.test(fy)) return next(new AppError('Financial year must look like 2025-26', 400));
    if (fy >= getFinancialYear(new Date())) return next(new AppError('Only a past financial year can be locked', 400));
    const lock = await FinancialYearLock.create({ financialYear: fy, lockedBy: req.user._id, remarks: req.body.remarks || '' });
    await logAudit({ user: req.user, action: 'LOCK_FY', resourceType: 'FinancialYearLock', resourceId: lock._id, details: { financialYear: fy }, req });
    res.status(201).json({ success: true, lock });
  } catch (err) {
    next(err);
  }
};

export const unlockFy = async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) return next(new AppError('Give a reason for unlocking the year', 400));
    const out = await FinancialYearLock.deleteOne({ financialYear: req.params.financialYear });
    if (!out.deletedCount) return next(new AppError('That year is not locked', 404));
    await logAudit({ user: req.user, action: 'UNLOCK_FY', resourceType: 'FinancialYearLock', details: { financialYear: req.params.financialYear, reason }, req });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
