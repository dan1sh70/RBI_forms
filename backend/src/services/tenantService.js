import mongoose from 'mongoose';
import Tenant, { accessOf } from '../models/Tenant.js';
import Plan from '../models/Plan.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import CompanySettings from '../models/CompanySettings.js';
import { AppError } from '../utils/AppError.js';
import { stateLabel, stateOfGstin } from '../utils/gstState.js';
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

/** Stop the current company from having more active branches than its plan allows. */
export const assertBranchLimit = async (tenantId = currentTenantId()) => {
  if (!tenantId) return;
  const tenant = await Tenant.findById(tenantId);
  if (!tenant) return;
  const { maxBranches } = tenant.limits;
  if ((await Branch.countDocuments({ tenantId: tenant._id, isActive: true })) >= maxBranches) {
    throw new AppError(`Your plan allows ${maxBranches} active branch${maxBranches === 1 ? '' : 'es'} and all are in use. Contact HoldOnn support to upgrade.`, 403);
  }
};

/**
 * Room for one more active user: in the company, and in the branch when the plan limits
 * employees per branch. `who` words the message for the superadmin ('platform') or the company.
 */
export const assertUserSeat = async (branchCode, { tenantId = currentTenantId(), exceptUserId = null, who = 'company' } = {}) => {
  if (!tenantId) return;
  const tenant = await Tenant.findById(tenantId);
  if (!tenant) return;
  const others = { tenantId: tenant._id, isActive: true, ...(exceptUserId ? { _id: { $ne: exceptUserId } } : {}) };
  const { maxUsers, maxUsersPerBranch } = tenant.limits;
  if ((await User.countDocuments(others)) >= maxUsers) {
    if (who === 'platform') throw new AppError(`${tenant.name} is at its limit of ${maxUsers} active users. Raise the limit first.`, 400);
    throw new AppError(`Your plan allows ${maxUsers} active user${maxUsers === 1 ? '' : 's'} and all are in use. Deactivate a user or contact HoldOnn support to upgrade.`, 403);
  }
  if (!maxUsersPerBranch) return;
  const code = String(branchCode || 'HO-01').trim().toUpperCase();
  if ((await User.countDocuments({ ...others, branchCode: code })) >= maxUsersPerBranch) {
    const each = `${maxUsersPerBranch} employee${maxUsersPerBranch === 1 ? '' : 's'} per branch`;
    if (who === 'platform') throw new AppError(`${tenant.name}'s plan allows ${each} and ${code} is full. Raise the limit first.`, 400);
    throw new AppError(`Your plan allows ${each} and ${code} is full. Choose another branch, or contact HoldOnn support to upgrade.`, 403);
  }
};

const wholeNumber = (v, label) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 10000) throw new AppError(`${label} must be a whole number of 1 or more`, 400);
  return n;
};

/** Limits of a custom plan: total users follow from branches x employees per branch. */
export const customLimits = ({ maxBranches, maxUsersPerBranch }) => {
  const branches = wholeNumber(maxBranches, 'Number of branches');
  const perBranch = wholeNumber(maxUsersPerBranch, 'Employees per branch');
  return { maxBranches: branches, maxUsersPerBranch: perBranch, maxUsers: branches * perBranch };
};

export const customPrice = (v) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n) || n < 0) throw new AppError('Price must be 0 or more', 400);
  return n;
};

/** Put a company on a ready-made plan (its limits replace any custom ones). */
export const applyPlan = (tenant, plan) => {
  tenant.planId = plan._id;
  tenant.planName = plan.name;
  tenant.customPriceInr = 0;
  Object.assign(tenant.limits, { maxUsers: plan.maxUsers, maxBranches: plan.maxBranches, maxUsersPerBranch: 0 });
};

/** Put a company on a plan of its own: branches, employees per branch and price. */
export const applyCustomPlan = (tenant, body) => {
  Object.assign(tenant.limits, customLimits(body));
  tenant.customPriceInr = customPrice(body.priceInr);
  tenant.planId = null;
  tenant.planName = 'Custom';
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
          // Not the Maharashtra default: a wrong state here charges IGST on local bills.
          stateCode: stateOfGstin(tenant.gstinNo),
          defaultPlaceOfSupply: stateLabel(stateOfGstin(tenant.gstinNo)),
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
      mustChangePassword: true,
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
