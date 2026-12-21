import crypto from 'crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import TaxConfig from '../models/TaxConfig.js';
import CompanySettings, { DEMO_COMPANY_DETAILS } from '../models/CompanySettings.js';
import TcsRule from '../models/TcsRule.js';
import Branch from '../models/Branch.js';
import Invoice from '../models/Invoice.js';
import StockLedger from '../models/StockLedger.js';
import Tenant from '../models/Tenant.js';
import Plan from '../models/Plan.js';
import { DEFAULT_TCS_RULES } from '../services/forexCalc.js';
import { ensureDefaultPlans } from '../services/tenantService.js';
import { backfillBranches } from '../services/branchScope.js';
import { currentTenantId, runWithTenant } from '../tenancy/context.js';
import { ISO_4217_CURRENCIES } from './iso4217.js';

export const SUPERADMIN_EMAIL = process.env.SUPERADMIN_EMAIL || 'superadmin@holdonn.in';

/** Every model whose rows belong to one company. */
export const tenantModels = () =>
  Object.values(mongoose.models).filter((m) => m.schema.path('tenantId') && m.modelName !== 'Tenant');

export const seedDefaults = async () => {
  await ensureDefaultPlans();
  const defaultTenant = await migrateToTenants();
  await ensureSuperadmin();
  // Asked of the database, because a loaded document already shows the schema default.
  const uncleared = new Set((await Tenant.find({ isDefault: { $ne: true }, demoDetailsCleared: { $exists: false } }).distinct('_id')).map(String));
  for (const tenant of await Tenant.find()) {
    await runWithTenant(tenant._id, () => seedTenantDefaults({ demo: String(tenant._id) === String(defaultTenant?._id) && defaultTenant.wasCreated }));
    await runWithTenant(tenant._id, backfillBranches);
    // Once per company: a real one may type the same words (RBI Mumbai, Mumbai), and they must survive restarts.
    if (uncleared.has(String(tenant._id))) {
      await runWithTenant(tenant._id, clearDemoCompanyDetails);
      await Tenant.updateOne({ _id: tenant._id }, { $set: { demoDetailsCleared: true } });
    }
  }
  await syncTenantIndexes();
};

/**
 * One-time move to multiple companies: if no company exists yet, everything already in the
 * database becomes the first company, so nothing is lost and nobody's login changes.
 */
export const migrateToTenants = async () => {
  if (await Tenant.exists({})) return Tenant.findOne({ isDefault: true });
  const settings = await CompanySettings.collection.findOne({});
  const enterprise = await Plan.findOne({ name: 'Enterprise' });
  const tenant = await Tenant.create({
    name: settings?.companyName || 'HoldOnn Demo',
    code: 'DEFAULT',
    contactEmail: settings?.emailId || '',
    contactPhone: settings?.contactNo || '',
    gstinNo: settings?.gstinNo || '',
    planId: enterprise?._id || null,
    planName: enterprise?.name || 'Enterprise',
    subscription: { type: 'paid', startDate: new Date(), endDate: null },
    limits: { maxUsers: enterprise?.maxUsers || 100, maxBranches: enterprise?.maxBranches || 50 },
    notes: 'Created automatically from the data that existed before multi-company support.',
    isDefault: true
  });
  for (const model of tenantModels()) {
    const filter = { $or: [{ tenantId: { $exists: false } }, { tenantId: null }] };
    if (model.modelName === 'User') filter.role = { $ne: 'superadmin' };
    // The raw collection, so nothing filters or stamps it on the way.
    await model.collection.updateMany(filter, { $set: { tenantId: tenant._id } });
  }
  // A brand-new install has no data yet: the first company then gets the demo logins.
  tenant.wasCreated = !(await User.collection.findOne({ role: 'admin' }));
  return tenant;
};

export const ensureSuperadmin = async () => {
  if (await User.exists({ role: 'superadmin' })) return;
  // Without a password in the settings, a random one is made and shown once in the server log.
  const password = process.env.SUPERADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  await User.create({ name: 'HoldOnn Superadmin', email: SUPERADMIN_EMAIL, password, mustChangePassword: true, role: 'superadmin', tenantId: null, branchCode: 'HQ' });
  console.log(`Superadmin created: ${SUPERADMIN_EMAIL}${process.env.SUPERADMIN_PASSWORD ? '' : `, one-time password: ${password}`}`);
};

/**
 * Replace the old single-company unique keys (branch code, PAN, invoice number…) with
 * per-company ones, so two companies can each have a branch HO-01 or bill INV/2026-27/0001.
 */
export const syncTenantIndexes = async () => {
  for (const model of [...tenantModels(), Tenant, Plan]) {
    try {
      await model.syncIndexes();
    } catch (err) {
      console.error(`Index sync failed for ${model.modelName}: ${err.message}`);
    }
  }
};

/** Defaults for the company in the current context. `demo` adds demo logins, rates and stock. */
export const seedTenantDefaults = async ({ demo = false } = {}) => {
  if (demo && !(await User.exists({ role: 'admin' }))) {
    await User.create({ name: 'Madhusudan Sharma', email: 'admin@holdonn.in', password: 'Password123!', role: 'admin', branchCode: 'MUM-01' });
    await User.create({ name: 'Ananya Desk', email: 'staff@holdonn.in', password: 'Password123!', role: 'staff', branchCode: 'MUM-01' });
  }

  if (demo && (await CurrencyConfig.countDocuments()) === 0) {
    await CurrencyConfig.insertMany([
      { code: 'USD', name: 'US Dollar', symbol: '$', exchangeRate: 86.45, buyRate: 85.6, sellRate: 87.4, stockBalance: 12450, reorderLevel: 3000 },
      { code: 'EUR', name: 'Euro', symbol: '€', exchangeRate: 90.2, buyRate: 89.2, sellRate: 91.3, stockBalance: 1800, reorderLevel: 2000 },
      { code: 'GBP', name: 'British Pound', symbol: '£', exchangeRate: 107.8, buyRate: 106.6, sellRate: 109.1, stockBalance: 4100, reorderLevel: 1500 },
      { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', exchangeRate: 23.54, buyRate: 23.2, sellRate: 23.9, stockBalance: 24000, reorderLevel: 5000 }
    ]);
  }

  await seedIsoCurrencies();

  // First run of the stock ledger: turn each currency's old stockBalance number into an
  // opening entry, so existing installs keep their stock and new ones get demo stock.
  if ((await StockLedger.countDocuments()) === 0) {
    const branchCode = process.env.DEFAULT_BRANCH || 'MUM-01';
    const currencies = await CurrencyConfig.find({ stockBalance: { $gt: 0 } });
    for (const c of currencies) {
      await StockLedger.create({ branchCode, currencyCode: c.code, instrument: 'CN', entryDate: new Date(), category: 'opening', qtyIn: c.stockBalance, narration: 'Opening stock (migrated)' });
    }
  }

  // Branch master: on first run, create a branch for every code already in use.
  if (demo && (await Branch.countDocuments()) === 0) {
    const codes = new Set([
      ...(await User.distinct('branchCode')),
      ...(await StockLedger.distinct('branchCode')),
      ...(await Invoice.distinct('branchCode'))
    ].map((c) => String(c || '').toUpperCase()).filter(Boolean));
    for (const code of codes) {
      await Branch.create({ code, name: code, counters: ['C1', 'C2'] });
    }
  }

  for (const rule of DEFAULT_TCS_RULES) {
    await TcsRule.updateOne({ purposeGroup: rule.purposeGroup }, { $setOnInsert: rule }, { upsert: true });
  }

  if ((await TaxConfig.countDocuments()) === 0) {
    await TaxConfig.insertMany([
      { name: 'IGST 5%', code: 'IGST5', percentage: 5, applicability: 'manual' },
      { name: 'SGST 5%', code: 'SGST5', percentage: 5, applicability: 'manual' },
      { name: 'Service Charge 0.18%', code: 'GST_FX', percentage: 0.18, applicability: 'all' }
    ]);
  }

  if ((await CompanySettings.countDocuments()) === 0) {
    // Only the demo company gets sample details; a real company starts blank.
    await CompanySettings.create(demo ? DEMO_COMPANY_DETAILS : {});
  }
};

/**
 * Companies set up before the fix above were given the demo company's details (licence
 * category, authorised official, RBI location, GST ref no…). Blank every field that still
 * holds the demo value, so the company's own details are kept and the demo ones go away.
 */
export const clearDemoCompanyDetails = async () => {
  const settings = await CompanySettings.findOne();
  if (!settings) return;
  // GSTIN, state and place of supply come from the company's own signup, so they are left alone.
  const skip = new Set(['stateCode', 'defaultPlaceOfSupply']);
  const unset = {};
  for (const [key, demoValue] of Object.entries(DEMO_COMPANY_DETAILS)) {
    if (!skip.has(key) && settings[key] === demoValue) unset[key] = '';
  }
  if (Object.keys(unset).length) await CompanySettings.updateOne({ _id: settings._id }, { $set: unset });
};

/**
 * Make every ISO 4217 currency available to the current company. Only missing codes are
 * inserted, with no rates and no stock, so currencies already set up (their rates, stock and
 * active flag) are kept. Existing rows only get the ISO minor units filled in if they have none yet.
 */
export const seedIsoCurrencies = async () => {
  // bulkWrite skips the per-company hooks, so the company goes into each filter by hand.
  const tenantId = currentTenantId() ? new mongoose.Types.ObjectId(currentTenantId()) : null;
  const scope = tenantId ? { tenantId } : {};
  const ops = ISO_4217_CURRENCIES.flatMap((c) => [
    {
      updateOne: {
        filter: { ...scope, code: c.code },
        update: {
          $setOnInsert: {
            code: c.code, name: c.name, symbol: c.symbol, decimals: c.decimals, per: c.per,
            exchangeRate: 0, buyRate: 0, sellRate: 0, stockBalance: 0, reorderLevel: 0, isActive: true, rateDate: new Date()
          }
        },
        upsert: true
      }
    },
    { updateOne: { filter: { ...scope, code: c.code, decimals: { $exists: false } }, update: { $set: { decimals: c.decimals } } } }
  ]);
  const res = await CurrencyConfig.bulkWrite(ops, { ordered: false });
  return res.upsertedCount || 0;
};
