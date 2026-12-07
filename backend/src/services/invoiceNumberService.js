import InvoiceCounter from '../models/InvoiceCounter.js';

export const getFinancialYear = (date = new Date()) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth(); // 0 = Jan, 3 = April
  const startYear = month >= 3 ? year : year - 1;
  const endYearShort = String(startYear + 1).slice(-2);
  return `${startYear}-${endYearShort}`;
};

export const generateNextInvoiceNumber = async (date = new Date()) => {
  const financialYear = getFinancialYear(date);
  const counter = await InvoiceCounter.findOneAndUpdate(
    { financialYear },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  const padded = String(counter.sequence).padStart(4, '0');
  return {
    financialYear,
    invoiceNumber: `INV/${financialYear}/${padded}`
  };
};
