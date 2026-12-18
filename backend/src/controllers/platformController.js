import { paging, pageMeta } from '../utils/paging.js';
import mongoose from 'mongoose';
import Tenant, { accessOf } from '../models/Tenant.js';
import Plan from '../models/Plan.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import Invoice from '../models/Invoice.js';
import AuditLog from '../models/AuditLog.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import { assertPassword } from '../services/accountSecurity.js';
import { addDays, addMonths, applyCustomPlan, applyPlan, assertUserSeat, customLimits, customPrice, endOfDay, provisionTenant, tenantSummary } from '../services/tenantService.js';

// Everything here is the superadmin's portal: it works across all companies.

export const oid = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Invalid id', 400);
  return new mongoose.Types.ObjectId(String(id));
};

export const audit = (req, action, tenant, details = {}) =>
  logAudit({ user: req.user, action, resourceType: 'Tenant', resourceId: tenant._id, details: { tenantId: String(tenant._id), company: tenant.name, ...details }, req, tenantId: null });

export const findTenant = async (id) => {
  const tenant = await Tenant.findById(oid(id));
  if (!tenant) throw new AppError('Company not found', 404);
  return tenant;
};

const COMPANY_USER_ROLES = ['admin', 'manager', 'staff', 'vendor'];

export const strongEnough = (pw) => typeof pw === 'string' && pw.length >= 8;

/** Rows for the companies table: subscription state, usage and activity, per company. */
const withStats = async (tenants) => {
  const ids = tenants.map((t) => t._id);
  const [users, branches, invoices, lastLogins] = await Promise.all([
    User.aggregate([{ $match: { tenantId: { $in: ids }, isActive: true } }, { $group: { _id: '$tenantId', n: { $sum: 1 } } }]),
    Branch.aggregate([{ $match: { tenantId: { $in: ids }, isActive: true } }, { $group: { _id: '$tenantId', n: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $match: { tenantId: { $in: ids } } },
      { $group: { _id: '$tenantId', n: { $sum: 1 }, last: { $max: '$createdAt' } } }
    ]),
    User.aggregate([{ $match: { tenantId: { $in: ids } } }, { $group: { _id: '$tenantId', last: { $max: '$lastLoginAt' } } }])
  ]);
  const map = (rows) => Object.fromEntries(rows.map((r) => [String(r._id), r]));
  const [u, b, i, l] = [map(users), map(branches), map(invoices), map(lastLogins)];
  return tenants.map((t) => {
    const id = String(t._id);
    const obj = t.toObject();
    delete obj.renewals;
    return {
      ...obj,
      access: accessOf(t),
      usage: { users: u[id]?.n || 0, branches: b[id]?.n || 0 },
      invoiceCount: i[id]?.n || 0,
      lastInvoiceAt: i[id]?.last || null,
      lastLoginAt: l[id]?.last || null
    };
  });
};

// --- Overview ---
export const overview = async (req, res, next) => {
  try {
    const tenants = await Tenant.find().sort({ createdAt: -1 });
    const counts = { total: tenants.length, active: 0, trial: 0, expired: 0, suspended: 0, expiringSoon: 0 };
    const expiring = [];
    for (const t of tenants) {
      const a = accessOf(t);
      counts[a.state] = (counts[a.state] || 0) + 1;
      if (!a.blocked && a.daysLeft !== null && a.daysLeft <= 30) {
        counts.expiringSoon += 1;
        expiring.push({ _id: t._id, name: t.name, code: t.code, planName: t.planName, state: a.state, daysLeft: a.daysLeft, endDate: t.subscription.endDate });
      }
    }
    expiring.sort((x, y) => x.daysLeft - y.daysLeft);
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const [userCount, invoiceCount, revenueRows, recent] = await Promise.all([
      User.countDocuments({ role: { $ne: 'superadmin' }, isActive: true }),
      Invoice.countDocuments({}),
      Tenant.aggregate([{ $unwind: '$renewals' }, { $match: { 'renewals.at': { $gte: yearStart } } }, { $group: { _id: null, total: { $sum: '$renewals.amountInr' } } }]),
      AuditLog.find({ tenantId: null, resourceType: 'Tenant' }).sort({ createdAt: -1 }).limit(8)
    ]);
    res.json({ success: true, counts, expiring: expiring.slice(0, 10), userCount, invoiceCount, renewalsThisYearInr: revenueRows[0]?.total || 0, recent });
  } catch (err) {
    next(err);
  }
};

// --- Companies ---
export const listTenants = async (req, res, next) => {
  try {
    const { q = '', state = '' } = req.query;
    const filter = {};
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { contactEmail: rx }, { contactName: rx }, { city: rx }];
    }
    // Access state is worked out per company, so filter on it before taking the page; usage stats only for that page.
    let tenants = await Tenant.find(filter).sort({ createdAt: -1, _id: -1 });
    if (state) tenants = tenants.filter((t) => accessOf(t).state === state);
    if (req.query.page) {
      const pg = paging(req.query, 10);
      return res.json({ success: true, items: await withStats(tenants.slice(pg.skip, pg.skip + pg.limit)), ...pageMeta(tenants.length, pg) });
    }
    res.json({ success: true, items: await withStats(tenants) });
  } catch (err) {
    next(err);
  }
};

export const getTenant = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    const [row] = await withStats([tenant]);
    const users = await User.find({ tenantId: tenant._id }).sort({ role: 1, createdAt: 1 }).select('name email role branchCode isActive lastLoginAt createdAt');
    const activity = await AuditLog.find({ $or: [{ tenantId: tenant._id }, { resourceType: 'Tenant', resourceId: String(tenant._id) }] })
      .sort({ createdAt: -1 })
      .limit(30);
    res.json({ success: true, tenant: { ...row, renewals: [...tenant.renewals].reverse() }, users, activity });
  } catch (err) {
    next(err);
  }
};

export const createTenant = async (req, res, next) => {
  let tenant;
  try {
    const b = req.body || {};
    const required = { name: 'Company name', code: 'Company code', adminName: 'Admin name', adminEmail: 'Admin email', adminPassword: 'Admin password' };
    for (const [k, label] of Object.entries(required)) if (!String(b[k] || '').trim()) return next(new AppError(`${label} is required`, 400));
    if (!strongEnough(b.adminPassword)) return next(new AppError('Admin password must be at least 8 characters', 400));
    const adminEmail = String(b.adminEmail).trim().toLowerCase();
    if (await User.exists({ email: adminEmail })) return next(new AppError(`${adminEmail} already has a HoldOnn login`, 409));
    const code = String(b.code).trim().toUpperCase();
    if (await Tenant.exists({ code })) return next(new AppError(`Company code ${code} is taken`, 409));

    const custom = b.planId === 'custom';
    const plan = b.planId && !custom ? await Plan.findById(oid(b.planId)) : null;
    const start = b.startDate ? new Date(b.startDate) : new Date();
    const type = b.subscriptionType === 'paid' ? 'paid' : 'trial';
    let endDate;
    if (b.endDate) endDate = endOfDay(b.endDate);
    else if (type === 'trial') endDate = endOfDay(addDays(start, Number(b.trialDays ?? plan?.trialDays ?? 14)));
    else endDate = endOfDay(addDays(addMonths(start, Number(b.months || plan?.billingCycleMonths || 12)), -1));

    tenant = await Tenant.create({
      name: b.name,
      code,
      contactName: b.contactName || b.adminName,
      contactEmail: b.contactEmail || adminEmail,
      contactPhone: b.contactPhone || '',
      city: b.city || '',
      gstinNo: b.gstinNo || '',
      planId: plan?._id || null,
      planName: plan?.name || 'Custom',
      subscription: { type, startDate: start, endDate },
      limits: custom
        ? customLimits(b)
        : {
            maxUsers: Number(b.maxUsers || plan?.maxUsers || 5),
            maxBranches: Number(b.maxBranches || plan?.maxBranches || 1)
          },
      customPriceInr: custom ? customPrice(b.priceInr) : 0,
      renewals: [
        {
          byName: req.user.name,
          kind: type === 'trial' ? 'trial' : 'renewal',
          planName: plan?.name || 'Custom',
          fromDate: start,
          toDate: endDate,
          amountInr: Number(b.amountInr || 0),
          reference: b.reference || '',
          note: type === 'trial' ? 'Free trial started' : 'First subscription'
        }
      ],
      notes: b.notes || '',
      createdBy: req.user._id
    });

    const admin = await provisionTenant(tenant, {
      adminName: b.adminName,
      adminEmail,
      adminPassword: b.adminPassword,
      branchCode: b.branchCode || 'HO-01',
      branchName: b.branchName || 'Head Office'
    });
    await audit(req, 'CREATE_COMPANY', tenant, { plan: tenant.planName, type, endDate, adminEmail: admin.email });
    res.status(201).json({ success: true, tenant: tenantSummary(tenant), admin: { id: admin._id, email: admin.email } });
  } catch (err) {
    // Don't leave a half-made company behind.
    if (tenant?._id) {
      const { tenantModels } = await import('../config/seed.js');
      for (const m of tenantModels()) await m.collection.deleteMany({ tenantId: tenant._id }).catch(() => {});
      await Tenant.deleteOne({ _id: tenant._id }).catch(() => {});
    }
    next(err);
  }
};

export const updateTenant = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    const before = { planName: tenant.planName, limits: { ...tenant.toObject().limits }, priceInr: tenant.customPriceInr };
    for (const k of ['name', 'contactName', 'contactEmail', 'contactPhone', 'city', 'gstinNo', 'notes']) {
      if (req.body[k] !== undefined) tenant[k] = req.body[k];
    }
    if (req.body.planId === 'custom') {
      applyCustomPlan(tenant, req.body);
    } else if (req.body.planId !== undefined) {
      const plan = req.body.planId ? await Plan.findById(oid(req.body.planId)) : null;
      tenant.planId = plan?._id || null;
      tenant.planName = plan?.name || 'Custom';
      if (plan) {
        tenant.limits.maxUsersPerBranch = 0;
        tenant.customPriceInr = 0;
      }
      if (plan && req.body.applyPlanLimits !== false) applyPlan(tenant, plan);
    }
    const ownLimits = req.body.planId !== 'custom'; // a custom plan works its totals out itself
    if (ownLimits && req.body.maxUsers !== undefined) tenant.limits.maxUsers = Math.max(1, Number(req.body.maxUsers));
    if (ownLimits && req.body.maxBranches !== undefined) tenant.limits.maxBranches = Math.max(1, Number(req.body.maxBranches));
    await tenant.save();
    await audit(req, 'UPDATE_COMPANY', tenant, { before, after: { planName: tenant.planName, limits: { ...tenant.toObject().limits }, priceInr: tenant.customPriceInr } });
    res.json({ success: true, tenant: tenantSummary(tenant) });
  } catch (err) {
    next(err);
  }
};

export const suspendTenant = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    tenant.status = 'suspended';
    tenant.suspendedReason = String(req.body.reason || '').trim();
    await tenant.save();
    await audit(req, 'SUSPEND_COMPANY', tenant, { reason: tenant.suspendedReason });
    res.json({ success: true, tenant: tenantSummary(tenant) });
  } catch (err) {
    next(err);
  }
};

export const activateTenant = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    tenant.status = 'active';
    tenant.suspendedReason = '';
    await tenant.save();
    await audit(req, 'ACTIVATE_COMPANY', tenant);
    res.json({ success: true, tenant: tenantSummary(tenant) });
  } catch (err) {
    next(err);
  }
};

/**
 * Renew, extend or change a subscription by hand (no payment gateway).
 * mode 'extend': add `months` (or `days`) to the current end date, or to today if it has run out.
 * mode 'set': set the end date directly (`endDate`, or `noExpiry: true` for no end date).
 */
export const updateSubscription = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    const b = req.body || {};
    const fromDate = tenant.subscription.endDate;
    let toDate;
    if (b.mode === 'set') {
      toDate = b.noExpiry ? null : endOfDay(b.endDate);
      if (!b.noExpiry && !toDate) return next(new AppError('Pick an end date', 400));
    } else {
      const months = Number(b.months || 0);
      const days = Number(b.days || 0);
      if (!months && !days) return next(new AppError('Say how many months or days to add', 400));
      const now = new Date();
      const base = fromDate && new Date(fromDate) > now ? new Date(fromDate) : now;
      toDate = endOfDay(addDays(addMonths(base, months), days));
    }
    const type = b.subscriptionType === 'trial' ? 'trial' : b.subscriptionType === 'paid' ? 'paid' : tenant.subscription.type;
    if (type === 'paid' && tenant.subscription.type === 'trial') tenant.subscription.startDate = new Date();
    tenant.subscription.type = type;
    tenant.subscription.endDate = toDate;
    if (b.planId === 'custom') {
      applyCustomPlan(tenant, b);
    } else if (b.planId) {
      const plan = await Plan.findById(oid(b.planId));
      if (plan) applyPlan(tenant, plan);
    }
    tenant.renewals.push({
      byName: req.user.name,
      kind: b.mode === 'set' ? 'manual' : type === 'trial' ? 'trial' : 'renewal',
      planName: tenant.planName,
      fromDate,
      toDate,
      amountInr: Number(b.amountInr || 0),
      reference: String(b.reference || ''),
      note: String(b.note || '')
    });
    await tenant.save();
    await audit(req, 'UPDATE_SUBSCRIPTION', tenant, { type, from: fromDate, to: toDate, amountInr: Number(b.amountInr || 0), reference: b.reference || '' });
    res.json({ success: true, tenant: tenantSummary(tenant) });
  } catch (err) {
    next(err);
  }
};

// --- A company's users ---
export const createTenantUser = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    const { name, email, password, role = 'admin', branchCode } = req.body || {};
    if (!name || !email || !password) return next(new AppError('Name, email and password are required', 400));
    if (!COMPANY_USER_ROLES.includes(role)) return next(new AppError('Unknown role', 400));
    if (!strongEnough(password)) return next(new AppError('Password must be at least 8 characters', 400));
    const branches = await Branch.find({ tenantId: tenant._id, isActive: true }).sort({ createdAt: 1 }).select('code');
    let branch = branchCode || branches[0]?.code || 'HO-01';
    // No branch asked for: use the first one that still has room on the plan.
    if (!branchCode && tenant.limits.maxUsersPerBranch) {
      for (const { code } of branches) {
        if ((await User.countDocuments({ tenantId: tenant._id, isActive: true, branchCode: code })) < tenant.limits.maxUsersPerBranch) {
          branch = code;
          break;
        }
      }
    }
    await assertUserSeat(branch, { tenantId: tenant._id, who: 'platform' });
    const user = await User.create({ name, email: String(email).toLowerCase(), password, mustChangePassword: true, role, branchCode: branch, tenantId: tenant._id });
    await audit(req, 'CREATE_COMPANY_USER', tenant, { email: user.email, role });
    res.status(201).json({ success: true, user: { _id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    next(err);
  }
};

export const updateTenantUser = async (req, res, next) => {
  try {
    const tenant = await findTenant(req.params.id);
    const user = await User.findOne({ _id: oid(req.params.userId), tenantId: tenant._id });
    if (!user) return next(new AppError('User not found in this company', 404));
    const changes = {};
    if (req.body.isActive !== undefined) {
      const on = req.body.isActive === true || req.body.isActive === 'true';
      if (on && !user.isActive) await assertUserSeat(user.branchCode, { tenantId: tenant._id, who: 'platform' });
      user.isActive = on;
      changes.isActive = on;
    }
    if (req.body.role !== undefined) {
      if (!COMPANY_USER_ROLES.includes(req.body.role)) return next(new AppError('Unknown role', 400));
      user.role = req.body.role;
      changes.role = req.body.role;
    }
    if (req.body.password) {
      if (!strongEnough(req.body.password)) return next(new AppError('Password must be at least 8 characters', 400));
      user.password = req.body.password;
      user.mustChangePassword = true;
      changes.passwordReset = true;
    }
    await user.save();
    await audit(req, 'UPDATE_COMPANY_USER', tenant, { email: user.email, ...changes });
    res.json({ success: true, user: { _id: user._id, name: user.name, email: user.email, role: user.role, isActive: user.isActive } });
  } catch (err) {
    next(err);
  }
};

// --- Plans ---
export const listPlans = async (req, res, next) => {
  try {
    const plans = await Plan.find().sort({ priceInr: 1 });
    const counts = await Tenant.aggregate([{ $group: { _id: '$planId', n: { $sum: 1 } } }]);
    const by = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
    res.json({ success: true, items: plans.map((p) => ({ ...p.toObject(), companyCount: by[String(p._id)] || 0 })) });
  } catch (err) {
    next(err);
  }
};

export const upsertPlan = async (req, res, next) => {
  try {
    const data = {};
    for (const k of ['name', 'description', 'priceInr', 'billingCycleMonths', 'maxUsers', 'maxBranches', 'trialDays', 'isActive']) {
      if (req.body[k] !== undefined) data[k] = req.body[k];
    }
    const plan = req.params.id
      ? await Plan.findByIdAndUpdate(oid(req.params.id), data, { new: true, runValidators: true })
      : await Plan.create(data);
    if (!plan) return next(new AppError('Plan not found', 404));
    await logAudit({ user: req.user, action: req.params.id ? 'UPDATE_PLAN' : 'CREATE_PLAN', resourceType: 'Plan', resourceId: plan._id, details: data, req, tenantId: null });
    res.status(req.params.id ? 200 : 201).json({ success: true, plan });
  } catch (err) {
    next(err);
  }
};

// --- Audit log ---
export const listPlatformAudit = async (req, res, next) => {
  try {
    const { tenantId, scope = 'platform', limit = 200 } = req.query;
    let filter = {};
    if (tenantId) {
      const id = oid(tenantId);
      filter = { $or: [{ tenantId: id }, { 'details.tenantId': String(id) }] };
    } else if (scope === 'platform') {
      filter = { tenantId: null, resourceType: { $in: ['Tenant', 'Plan', 'User'] } };
    }
    const items = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(Math.min(Number(limit) || 200, 500)).lean();
    const tenantIds = [...new Set(items.map((i) => String(i.tenantId || i.details?.tenantId || '')).filter(Boolean))];
    const names = Object.fromEntries((await Tenant.find({ _id: { $in: tenantIds } }).select('name')).map((t) => [String(t._id), t.name]));
    res.json({ success: true, items: items.map((i) => ({ ...i, companyName: names[String(i.tenantId || i.details?.tenantId || '')] || '' })) });
  } catch (err) {
    next(err);
  }
};

// --- Other superadmins ---
export const listSuperadmins = async (req, res, next) => {
  try {
    res.json({ success: true, items: await User.find({ role: 'superadmin' }).select('name email isActive lastLoginAt createdAt twoFactorEnabled mustChangePassword lockedUntil').sort({ createdAt: 1 }) });
  } catch (err) {
    next(err);
  }
};

export const createSuperadmin = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return next(new AppError('Name, email and password are required', 400));
    assertPassword(password, 'superadmin');
    const user = await User.create({ name, email: String(email).toLowerCase(), password, mustChangePassword: true, role: 'superadmin', tenantId: null, branchCode: 'HQ' });
    await logAudit({ user: req.user, action: 'CREATE_SUPERADMIN', resourceType: 'User', resourceId: user._id, details: { email: user.email }, req, tenantId: null });
    res.status(201).json({ success: true, user: { _id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    next(err);
  }
};

/** Deactivate or re-activate another superadmin, give them a new password, or turn off their two-step sign-in. */
export const updateSuperadmin = async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: oid(req.params.id), role: 'superadmin' });
    if (!user) return next(new AppError('Superadmin not found', 404));
    // Also means there is always at least one active superadmin left: the one doing this.
    if (String(user._id) === String(req.user._id)) return next(new AppError('Use My security to change your own sign-in', 400));
    const { isActive, password, resetTwoFactor } = req.body || {};
    const changes = {};
    if (typeof isActive === 'boolean' && isActive !== user.isActive) {
      user.isActive = isActive;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      changes.isActive = isActive;
    }
    if (password) {
      assertPassword(password, 'superadmin');
      user.set({ password, mustChangePassword: true });
      changes.passwordReset = true;
    }
    if (resetTwoFactor === true) {
      user.set({ twoFactorEnabled: false, twoFactorSecret: '', recoveryCodes: [], tokenVersion: (user.tokenVersion || 0) + 1 });
      changes.twoStepOff = true;
    }
    if (!Object.keys(changes).length) return next(new AppError('Nothing to change', 400));
    await user.save({ validateBeforeSave: false });
    await logAudit({ user: req.user, action: 'UPDATE_SUPERADMIN', resourceType: 'User', resourceId: user._id, details: { email: user.email, ...changes }, req, tenantId: null });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
