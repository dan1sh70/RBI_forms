import TaxConfig from '../models/TaxConfig.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import CompanySettings from '../models/CompanySettings.js';
import User from '../models/User.js';
import Payment from '../models/Payment.js';
import AuditLog from '../models/AuditLog.js';
import { AppError } from '../utils/AppError.js';
import { stateLabel, stateOfGstin, toStateCode } from '../utils/gstState.js';
import { logAudit } from '../services/auditService.js';
import { assertBranchExists } from '../services/branchService.js';
import { branchFilter, findInvoiceFor, seesAllBranches } from '../services/branchScope.js';
import { getBalances } from '../services/stockService.js';
import { assertUserSeat } from '../services/tenantService.js';
import { cleanRenewalDate, licenceReminder } from '../services/licenceReminder.js';

// Agency owners (agency_admin) are set up in the superadmin portal, with their organisation.
const COMPANY_ROLES = ['admin', 'manager', 'staff', 'vendor'];

// --- Taxes ---
export const listTaxes = async (req, res, next) => {
  try {
    const taxes = await TaxConfig.find().sort({ createdAt: -1 });
    res.json({ success: true, items: taxes });
  } catch (err) {
    next(err);
  }
};

export const upsertTax = async (req, res, next) => {
  try {
    const { id } = req.params;
    let tax;
    if (id) {
      tax = await TaxConfig.findByIdAndUpdate(id, req.body, { new: true, runValidators: true });
      if (!tax) return next(new AppError('Tax config not found', 404));
    } else {
      tax = await TaxConfig.create(req.body);
    }
    await logAudit({ user: req.user, action: id ? 'UPDATE_TAX' : 'CREATE_TAX', resourceType: 'TaxConfig', resourceId: tax._id, req });
    res.json({ success: true, tax });
  } catch (err) {
    next(err);
  }
};

// --- Currencies ---
export const listCurrencies = async (req, res, next) => {
  try {
    const currencies = await CurrencyConfig.find().sort({ code: 1 });
    if (seesAllBranches(req.user)) return res.json({ success: true, items: currencies });
    // stockBalance is the whole company's stock: show branch users their own branch's instead.
    const own = {};
    for (const b of await getBalances({ branchCode: req.user.branchCode })) own[b.currencyCode] = (own[b.currencyCode] || 0) + b.balance;
    res.json({ success: true, items: currencies.map((c) => ({ ...c.toObject(), stockBalance: Math.round((own[c.code] || 0) * 100) / 100 })) });
  } catch (err) {
    next(err);
  }
};

const CURRENCY_FIELDS = ['name', 'symbol', 'decimals', 'exchangeRate', 'buyRate', 'sellRate', 'per', 'reorderLevel', 'isActive'];
const NUMBER_FIELDS = ['decimals', 'exchangeRate', 'buyRate', 'sellRate', 'per', 'reorderLevel'];

// Only the editable fields; stock is changed through the stock ledger, never by editing the currency.
const currencyBody = (body) => {
  const out = {};
  for (const k of CURRENCY_FIELDS) {
    if (body[k] === undefined) continue;
    if (NUMBER_FIELDS.includes(k)) {
      const n = Number(body[k]);
      if (!Number.isFinite(n) || n < 0) throw new AppError(`${k} must be a number of 0 or more`, 400);
      out[k] = n;
    } else if (k === 'isActive') out[k] = Boolean(body[k]);
    else out[k] = String(body[k]).trim();
  }
  if (out.per !== undefined && out.per < 1) throw new AppError('Per must be 1 or more (for example 100 for JPY)', 400);
  if (out.name !== undefined && !out.name) throw new AppError('Currency name is required', 400);
  return out;
};

export const upsertCurrency = async (req, res, next) => {
  try {
    const { id } = req.params;
    const body = currencyBody(req.body);
    const ratesChanged = ['exchangeRate', 'buyRate', 'sellRate', 'per'].some((k) => body[k] !== undefined);
    let currency;
    if (id) {
      const existing = await CurrencyConfig.findById(id);
      if (!existing) return next(new AppError('Currency not found', 404));
      // The code ties the currency to its bills and stock ledger, so it cannot be renamed.
      if (req.body.code && String(req.body.code).trim().toUpperCase() !== existing.code) {
        return next(new AppError('The currency code cannot be changed. Add a new currency instead.', 400));
      }
      Object.assign(existing, body);
      if (ratesChanged) existing.rateDate = new Date();
      currency = await existing.save();
    } else {
      const code = String(req.body.code || '').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) return next(new AppError('Currency code must be 3 letters, for example USD', 400));
      if (code === 'INR') return next(new AppError('INR is the billing currency and cannot be added as foreign currency', 400));
      if (!body.name) return next(new AppError('Currency name is required', 400));
      if (await CurrencyConfig.exists({ code })) return next(new AppError(`${code} already exists. Edit it in the list instead.`, 409));
      currency = await CurrencyConfig.create({ reorderLevel: 0, ...body, code, stockBalance: 0, rateDate: new Date() });
    }
    const action = !id ? 'CREATE_CURRENCY' : body.isActive === false ? 'DEACTIVATE_CURRENCY' : 'UPDATE_CURRENCY';
    await logAudit({ user: req.user, action, resourceType: 'CurrencyConfig', resourceId: currency._id, details: { code: currency.code, ...body }, req });
    res.status(id ? 200 : 201).json({ success: true, currency });
  } catch (err) {
    next(err);
  }
};

// --- Company Settings ---
export const getCompanySettings = async (req, res, next) => {
  try {
    let settings = await CompanySettings.findOne();
    if (!settings) {
      settings = await CompanySettings.create({});
    }
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
};

// What every user of the company sees from 3 months before the RBI licence is due for renewal.
// People of an agency inside the company work under the agency's own licence, so they get none.
export const getLicenceReminder = async (req, res, next) => {
  try {
    const settings = req.user.organisationId ? null : await CompanySettings.findOne().select('licenceRenewalDate rbiLicenseNo licenceCategory').lean();
    res.json({ success: true, reminder: licenceReminder(settings) });
  } catch (err) {
    next(err);
  }
};

// The logo is stored as a small PNG (max 600 x 240) so bills stay light.
export const normaliseLogo = async (logo) => {
  if (logo === '' || logo === null) return '';
  const m = String(logo).match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
  if (!m) throw new AppError('The logo must be a PNG, JPG or WebP image', 400);
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) throw new AppError('The logo image is larger than 3 MB', 400);
  const { default: sharp } = await import('sharp');
  const png = await sharp(buf).resize(600, 240, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
};

// The stamp is optional. An empty value removes it.
const normaliseStamp = async (stamp) => {
  if (stamp === '' || stamp === null) return '';
  const m = String(stamp).match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
  if (!m) throw new AppError('The stamp must be a PNG, JPG or WebP image', 400);
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) throw new AppError('The stamp image is larger than 3 MB', 400);
  const { default: sharp } = await import('sharp');
  const png = await sharp(buf).resize(500, 500, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  return 'data:image/png;base64,' + png.toString('base64');
};

export const updateCompanySettings = async (req, res, next) => {
  try {
    if (req.body.licenceRenewalDate !== undefined) req.body.licenceRenewalDate = cleanRenewalDate(req.body.licenceRenewalDate);
    if (req.body.logo !== undefined) req.body.logo = await normaliseLogo(req.body.logo);
    if (req.body.stamp !== undefined) req.body.stamp = await normaliseStamp(req.body.stamp);
    // The GSTIN says which state we are registered in, so the state code and printed place of supply follow it.
    const ownState = stateOfGstin(req.body.gstinNo) || toStateCode(req.body.stateCode);
    if (ownState) Object.assign(req.body, { stateCode: ownState, defaultPlaceOfSupply: stateLabel(ownState) });
    let settings = await CompanySettings.findOne();
    const bdKey = (b) => JSON.stringify({ enabled: Boolean(b?.enabled), maxDaysBack: Number(b?.maxDaysBack || 0), numbering: b?.numbering || 'continue', whoCan: b?.whoCan || 'all' });
    const bdBefore = bdKey(settings?.backdating);
    const templateBefore = settings?.billTemplate?.retail || 'modern';
    if (!settings) {
      settings = await CompanySettings.create(req.body);
    } else {
      Object.assign(settings, req.body);
      await settings.save();
    }
    await logAudit({ user: req.user, action: 'UPDATE_COMPANY_SETTINGS', resourceType: 'CompanySettings', resourceId: settings._id, req });
    // Switching back-dated bills on or off, or changing how far back, gets its own audit line.
    if ((settings.billTemplate?.retail || 'modern') !== templateBefore) {
      await logAudit({ user: req.user, action: 'UPDATE_BILL_TEMPLATE', resourceType: 'CompanySettings', resourceId: settings._id, details: { retail: settings.billTemplate.retail, was: templateBefore }, req });
    }
    if (bdKey(settings.backdating) !== bdBefore) {
      const b = settings.backdating || {};
      await logAudit({ user: req.user, action: 'UPDATE_BACKDATING_SETTINGS', resourceType: 'CompanySettings', resourceId: settings._id, details: { enabled: b.enabled, maxDaysBack: b.maxDaysBack, numbering: b.numbering, whoCan: b.whoCan }, req });
    }
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
};

// --- Staff Management ---
const normaliseBranches = (v) =>
  (Array.isArray(v) ? v : String(v || '').split(','))
    .map((b) => String(b).trim().toUpperCase())
    .filter(Boolean);
export const listStaff = async (req, res, next) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    res.json({ success: true, items: users });
  } catch (err) {
    next(err);
  }
};

export const createStaff = async (req, res, next) => {
  try {
    const { name, email, password, role, branchCode, allowedBranches, counterCode } = req.body;
    if (role && !COMPANY_ROLES.includes(role)) return next(new AppError('Unknown role', 400));
    if (branchCode) await assertBranchExists(branchCode);
    await assertUserSeat(branchCode);
    const user = await User.create({ name, email, password, role, branchCode, allowedBranches: normaliseBranches(allowedBranches), counterCode });
    await logAudit({ user: req.user, action: 'CREATE_STAFF', resourceType: 'User', resourceId: user._id, details: { email: user.email, role: user.role }, req });
    res.status(201).json({
      success: true,
      user: { id: user._id, name: user.name, email: user.email, role: user.role, branchCode: user.branchCode, isActive: user.isActive }
    });
  } catch (err) {
    next(err);
  }
};

export const updateStaffStatus = async (req, res, next) => {
  try {
    const updates = {};
    for (const k of ['isActive', 'role', 'branchCode', 'counterCode']) if (req.body[k] !== undefined) updates[k] = req.body[k];
    if (req.body.allowedBranches !== undefined) updates.allowedBranches = normaliseBranches(req.body.allowedBranches);
    const current = await User.findById(req.params.id);
    if (updates.role && updates.role !== current?.role && !COMPANY_ROLES.includes(updates.role)) return next(new AppError('Unknown role', 400));
    if (current) {
      const willBeActive = updates.isActive === undefined ? current.isActive : updates.isActive === true || updates.isActive === 'true';
      const branch = String(updates.branchCode || current.branchCode).trim().toUpperCase();
      if (branch !== current.branchCode) await assertBranchExists(branch);
      // Switching a user on, or moving them to another branch, takes a seat there.
      if (willBeActive && (!current.isActive || branch !== current.branchCode)) await assertUserSeat(branch, { exceptUserId: current._id });
    }
    if (String(req.params.id) === String(req.user._id) && (updates.role && updates.role !== 'admin' || updates.isActive === false)) {
      return next(new AppError('You cannot remove your own admin access', 400));
    }
    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!user) return next(new AppError('User not found', 404));
    await logAudit({ user: req.user, action: 'UPDATE_STAFF', resourceType: 'User', resourceId: user._id, req });
    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

// --- Payments ---
export const listPayments = async (req, res, next) => {
  try {
    const items = await Payment.find(branchFilter(req.user))
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('invoiceId', 'invoiceNumber totalInvoiceValue')
      .populate('customerId', 'fullName panNumber')
      .populate('recordedBy', 'name');
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createPayment = async (req, res, next) => {
  try {
    const invoice = await findInvoiceFor(req.user, req.body.invoiceId);
    const payment = await Payment.create({ ...req.body, tenantId: undefined, branchCode: invoice.branchCode, recordedBy: req.user._id });
    await logAudit({ user: req.user, action: 'RECORD_PAYMENT', resourceType: 'Payment', resourceId: payment._id, details: { amount: payment.amount }, req });
    res.status(201).json({ success: true, payment });
  } catch (err) {
    next(err);
  }
};

// --- Audit Logs ---
export const listAuditLogs = async (req, res, next) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const [items, total] = await Promise.all([
      AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      AuditLog.countDocuments()
    ]);
    res.json({ success: true, items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    next(err);
  }
};
