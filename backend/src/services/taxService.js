import TaxConfig from '../models/TaxConfig.js';

export const calculateTaxesForInvoice = async ({ baseAmount, transactionType = 'Sale', selectedTaxCodes = null }) => {
  const now = new Date();
  const query = {
    isActive: true,
    effectiveFrom: { $lte: now },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: now } }]
  };

  const activeTaxes = await TaxConfig.find(query);
  const applicable = activeTaxes.filter((tax) => {
    if (Array.isArray(selectedTaxCodes)) {
      return selectedTaxCodes.includes(tax.code);
    }
    if (tax.applicability === 'all') return true;
    if (tax.applicability === transactionType.toLowerCase()) return true;
    return false;
  });

  const taxLines = applicable.map((tax) => {
    const amount = Number(((baseAmount * tax.percentage) / 100).toFixed(2));
    return {
      taxId: tax._id,
      name: tax.name,
      code: tax.code,
      percentage: tax.percentage,
      amount
    };
  });

  const totalTaxes = Number(taxLines.reduce((sum, t) => sum + t.amount, 0).toFixed(2));
  return { taxLines, totalTaxes };
};
