import InvoiceCounter from '../models/InvoiceCounter.js';

export const getFinancialYear = (date = new Date()) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth(); // 0 = Jan, 3 = April
  const startYear = month >= 3 ? year : year - 1;
  const endYearShort = String(startYear + 1).slice(-2);
  return `${startYear}-${endYearShort}`;
};

// series 'late': the separate late-entry series for back-dated bills (INV/2026-27/L0001), with its own counter.
export const generateNextInvoiceNumber = async (date = new Date(), { series = 'normal' } = {}) => {
  const financialYear = getFinancialYear(date);
  const late = series === 'late';
  const counter = await InvoiceCounter.findOneAndUpdate(
    { financialYear: late ? `${financialYear}/L` : financialYear },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  const padded = String(counter.sequence).padStart(4, '0');
  return {
    financialYear,
    invoiceNumber: `INV/${financialYear}/${late ? 'L' : ''}${padded}`
  };
};
