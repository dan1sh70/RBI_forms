import User from '../models/User.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import TaxConfig from '../models/TaxConfig.js';
import CompanySettings from '../models/CompanySettings.js';
import TcsRule from '../models/TcsRule.js';
import StockLedger from '../models/StockLedger.js';
import { DEFAULT_TCS_RULES } from '../services/forexCalc.js';

export const seedDefaults = async () => {
  const adminExists = await User.findOne({ email: 'admin@forexflow.in' });
  if (!adminExists) {
    await User.create({
      name: 'Madhusudan Sharma',
      email: 'admin@forexflow.in',
      password: 'Password123!',
      role: 'admin',
      branchCode: 'MUM-01'
    });
    await User.create({
      name: 'Ananya Desk',
      email: 'staff@forexflow.in',
      password: 'Password123!',
      role: 'staff',
      branchCode: 'MUM-01'
    });
  }

  const currencyCount = await CurrencyConfig.countDocuments();
  if (currencyCount === 0) {
    await CurrencyConfig.insertMany([
      { code: 'USD', name: 'US Dollar', symbol: '$', exchangeRate: 86.45, buyRate: 85.6, sellRate: 87.4, stockBalance: 12450, reorderLevel: 3000 },
      { code: 'EUR', name: 'Euro', symbol: '€', exchangeRate: 90.2, buyRate: 89.2, sellRate: 91.3, stockBalance: 1800, reorderLevel: 2000 },
      { code: 'GBP', name: 'British Pound', symbol: '£', exchangeRate: 107.8, buyRate: 106.6, sellRate: 109.1, stockBalance: 4100, reorderLevel: 1500 },
      { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', exchangeRate: 23.54, buyRate: 23.2, sellRate: 23.9, stockBalance: 24000, reorderLevel: 5000 }
    ]);
  }

  // First run of the stock ledger: turn each currency's old stockBalance number into an
  // opening entry, so existing installs keep their stock and new ones get demo stock.
  if ((await StockLedger.countDocuments()) === 0) {
    const branchCode = process.env.DEFAULT_BRANCH || 'MUM-01';
    const currencies = await CurrencyConfig.find({ stockBalance: { $gt: 0 } });
    for (const c of currencies) {
      await StockLedger.create({ branchCode, currencyCode: c.code, instrument: 'CN', entryDate: new Date(), category: 'opening', qtyIn: c.stockBalance, narration: 'Opening stock (migrated)' });
    }
  }

  for (const rule of DEFAULT_TCS_RULES) {
    await TcsRule.updateOne({ purposeGroup: rule.purposeGroup }, { $setOnInsert: rule }, { upsert: true });
  }

  const taxCount = await TaxConfig.countDocuments();
  if (taxCount === 0) {
    await TaxConfig.insertMany([
      { name: 'IGST 5%', code: 'IGST5', percentage: 5, applicability: 'manual' },
      { name: 'SGST 5%', code: 'SGST5', percentage: 5, applicability: 'manual' },
      { name: 'Service Charge 0.18%', code: 'GST_FX', percentage: 0.18, applicability: 'all' }
    ]);
  }

  const settingsCount = await CompanySettings.countDocuments();
  if (settingsCount === 0) {
    await CompanySettings.create({});
  }
};
