import mongoose from 'mongoose';
import Tenant, { accessOf } from '../models/Tenant.js';
import Plan from '../models/Plan.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import CompanySettings from '../models/CompanySettings.js';
import { AppError } from '../utils/AppError.js';
import { currentTenantId, runWithTenant } from '../tenancy/context.js';

export const SUPPORT_LINE = 'Please contact HoldOnn support to renew.';

/** The message a blocked company's users see, and the code the app uses to show it. */
export const blockedMessage = (tenant) => {
  const { state } = accessOf(tenant);
  const name = tenant?.name || 'Your company';
  if (state === 'suspended') {
    return {
      code: 'COMPANY_SUSPENDED',
      message: `${name}'s HoldOnn access has been suspended${tenant.suspendedReason ? `: ${tenant.suspendedReason}` : ''}. Please contact HoldOnn support.`
    };
  }
  if (state === 'expired') {
    const on = new Date(tenant.subscription.endDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const what = tenant.subscription.type === 'trial' ? 'free trial' : 'subscription';
    return { code: 'SUBSCRIPTION_EXPIRED', message: `${name}'s HoldOnn ${what} ended on ${on}. ${SUPPORT_LINE}` };
  }
  return { code: 'COMPANY_NOT_FOUND', message: 'Your account is not linked to a company. Please contact HoldOnn support.' };
};

/** What the app shows about the company: name, plan, state and days left. */
export const tenantSummary = (tenant) => {
  if (!tenant) return null;
  const access = accessOf(tenant);
  return {
    id: tenant._id,
    name: tenant.name,
    code: tenant.code,
    planName: tenant.planName,
    subscriptionType: tenant.subscription?.type,
    endDate: tenant.subscription?.endDate || null,
    state: access.state,
    blocked: access.blocked,
    daysLeft: access.daysLeft,
    limits: tenant.limits
  };
};

/** End of the given day, so a subscription "until 31 Mar" works all of 31 Mar. */
export const endOfDay = (d) => {
  if (!d) return null;
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) throw new AppError('Invalid date', 400);
  x.setHours(23, 59, 59, 999);
  return x;
};

export const addMonths = (d, months) => {
  const x = new Date(d);
  x.setMonth(x.getMonth() + Number(months));
  return x;
};

export const addDays = (d, days) => new Date(new Date(d).getTime() + Number(days) * 24 * 60 * 60 * 1000);

/**
 * Stop a company going over its plan. kind = 'users' or 'branches'.
 * `tenantId` defaults to the company of the current request.
 */
export const assertWithinLimit = async (kind, tenantId = currentTenantId()) => {
  if (!tenantId) return;
  const tenant = await Tenant.findById(tenantId);
  if (!tenant) return;
  const filter = { tenantId: tenant._id, isActive: true };
  if (kind === 'users') {
    const used = await User.countDocuments(filter);
    if (used >= tenant.limits.maxUsers) {
      throw new AppError(`Your plan allows ${tenant.limits.maxUsers} active user${tenant.limits.maxUsers === 1 ? '' : 's'} and all are in use. Deactivate a user or contact HoldOnn support to upgrade.`, 403);
    }
  } else if (kind === 'branches') {
    const used = await Branch.countDocuments(filter);
    if (used >= tenant.limits.maxBranches) {
      throw new AppError(`Your plan allows ${tenant.limits.maxBranches} active branch${tenant.limits.maxBranches === 1 ? '' : 'es'} and all are in use. Contact HoldOnn support to upgrade.`, 403);
    }
  }
};

export const usageOf = async (tenantId) => {
  const id = new mongoose.Types.ObjectId(String(tenantId));
  const [users, branches] = await Promise.all([
    User.countDocuments({ tenantId: id, isActive: true }),
    Branch.countDocuments({ tenantId: id, isActive: true })
  ]);
  return { users, branches };
};

/**
 * Set up a brand-new company: its settings, first branch, currencies, TCS rules, taxes
 * and its administrator login. Runs inside the company's own context.
 */
export const provisionTenant = async (tenant, { adminName, adminEmail, adminPassword, branchCode = 'HO-01', branchName = 'Head Office' }) => {
  const { seedTenantDefaults } = await import('../config/seed.js');
  return runWithTenant(tenant._id, async () => {
    await seedTenantDefaults({ demo: false });
    await CompanySettings.updateOne(
      {},
      {
        $set: {
          companyName: tenant.name,
          gstinNo: tenant.gstinNo || '',
          contactNo: tenant.contactPhone || '',
          emailId: tenant.contactEmail || '',
          address: tenant.city || '',
          panNo: '',
          rbiLicenseNo: ''
        }
      },
      { upsert: true }
    );
    const code = String(branchCode || 'HO-01').toUpperCase();
    if (!(await Branch.exists({ code }))) await Branch.create({ code, name: branchName || code, counters: ['C1', 'C2'] });
    const admin = await User.create({
      name: adminName,
      email: String(adminEmail).toLowerCase(),
      password: adminPassword,
      role: 'admin',
      branchCode: code
    });
    return admin;
  });
};

export const DEFAULT_PLANS = [
  { name: 'Starter', description: 'One branch, small counter team', priceInr: 11999, billingCycleMonths: 12, maxUsers: 3, maxBranches: 1, trialDays: 14 },
  { name: 'Growth', description: 'Multi-branch money changer', priceInr: 29999, billingCycleMonths: 12, maxUsers: 15, maxBranches: 5, trialDays: 14 },
  { name: 'Enterprise', description: 'Large FFMC or AD Cat-II network', priceInr: 79999, billingCycleMonths: 12, maxUsers: 100, maxBranches: 50, trialDays: 30 }
];

export const ensureDefaultPlans = async () => {
  if ((await Plan.countDocuments()) > 0) return;
  await Plan.insertMany(DEFAULT_PLANS);
};
