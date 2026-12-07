import User from '../models/User.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import TaxConfig from '../models/TaxConfig.js';
import CompanySettings from '../models/CompanySettings.js';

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
      { code: 'USD', name: 'US Dollar', symbol: '$', exchangeRate: 86.45, stockBalance: 12450, reorderLevel: 3000 },
      { code: 'EUR', name: 'Euro', symbol: '€', exchangeRate: 90.2, stockBalance: 1800, reorderLevel: 2000 },
      { code: 'GBP', name: 'British Pound', symbol: '£', exchangeRate: 107.8, stockBalance: 4100, reorderLevel: 1500 },
      { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', exchangeRate: 23.54, stockBalance: 24000, reorderLevel: 5000 }
    ]);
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
