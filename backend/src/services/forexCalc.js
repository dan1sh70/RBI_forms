// Pure calculation helpers for forex bills. No database access, so they can be unit tested.

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const INSTRUMENTS = ['CN', 'CARD', 'TC'];
export const INSTRUMENT_LABELS = { CN: 'Currency Notes', CARD: 'Prepaid Forex Card', TC: "Travellers' Cheques" };

// Who the money changer is dealing with. Drives the FLM register a bill lands in.
export const COUNTERPARTY_TYPES = ['public', 'ad_ffmc', 'rmc', 'franchisee', 'foreign_correspondent'];
export const COUNTERPARTY_LABELS = {
  public: 'Individual / Corporate (Public)',
  ad_ffmc: 'Authorised Dealer / FFMC',
  rmc: 'RMC',
  franchisee: 'Franchisee',
  foreign_correspondent: 'Foreign Correspondent'
};

/**
 * One bill line. INR value = FE amount x rate / per. Commission is charged on the INR value.
 */
export const computeLine = ({ foreignAmount, rate, per = 1, commissionPercent = 0 }) => {
  const fx = Number(foreignAmount) || 0;
  const r = Number(rate) || 0;
  const p = Number(per) || 1;
  const inrValue = round2((fx * r) / p);
  const commissionAmount = round2((inrValue * (Number(commissionPercent) || 0)) / 100);
  return { inrValue, commissionAmount };
};

/**
 * Value of supply for purchase/sale of foreign currency, CGST Rules 2017, Rule 32(2)(b):
 *   gross up to 1,00,000           -> 1% of gross, minimum 250
 *   1,00,000 to 10,00,000          -> 1,000 + 0.5% of the amount above 1,00,000
 *   above 10,00,000                -> 5,500 + 0.1% of the amount above 10,00,000, maximum 60,000
 * Matches the current software: USD 500 @ 93.43 = 46,715 -> taxable 467.15.
 */
export const forexServiceValue = (grossInr) => {
  const g = Number(grossInr) || 0;
  if (g <= 0) return 0;
  if (g <= 100000) return round2(Math.max(g * 0.01, 250));
  if (g <= 1000000) return round2(1000 + (g - 100000) * 0.005);
  return round2(Math.min(5500 + (g - 1000000) * 0.001, 60000));
};

/**
 * GST on the service value plus commission. 18% split as CGST 9 + SGST 9 inside the state,
 * IGST 18 across states.
 */
export const computeGst = ({ serviceValue, commission = 0, interState = false, rate = 18 }) => {
  const taxable = round2(Number(serviceValue || 0) + Number(commission || 0));
  if (interState) {
    const igst = round2((taxable * rate) / 100);
    return { taxable, lines: [{ code: 'IGST', name: `IGST ${rate}%`, percentage: rate, amount: igst }], total: igst };
  }
  const half = rate / 2;
  const each = round2((taxable * half) / 100);
  return {
    taxable,
    lines: [
      { code: 'CGST', name: `CGST ${half}%`, percentage: half, amount: each },
      { code: 'SGST', name: `SGST ${half}%`, percentage: half, amount: each }
    ],
    total: round2(each * 2)
  };
};

// Default TCS rules for FY 2026-27 (Income-tax Act 2025, s.394; earlier s.206C(1G)).
// Stored in the database and editable by an admin; these are only the seed values.
export const DEFAULT_TCS_RULES = [
  { purposeGroup: 'education_loan', label: 'Education financed by loan from bank/NBFC', rate: 0, threshold: 0 },
  { purposeGroup: 'education', label: 'Education (self-funded)', rate: 2, threshold: 1000000 },
  { purposeGroup: 'medical', label: 'Medical treatment', rate: 2, threshold: 1000000 },
  { purposeGroup: 'tour_package', label: 'Overseas tour package', rate: 2, threshold: 0 },
  { purposeGroup: 'other', label: 'Travel and other purposes', rate: 20, threshold: 1000000 }
];

// RBI purpose code -> TCS purpose group.
export const purposeGroupFor = (purposeCode = '', { educationLoan = false } = {}) => {
  const code = String(purposeCode).toUpperCase();
  if (code === 'S0305') return educationLoan ? 'education_loan' : 'education';
  if (code === 'S0304') return 'medical';
  return 'other';
};

/**
 * TCS is charged only on the part of this bill that takes the customer's financial-year total
 * (for the same PAN) above the threshold.
 */
export const computeTcs = ({ amount, priorAmountThisYear = 0, rule, exempt = false }) => {
  const amt = Number(amount) || 0;
  if (exempt || !rule || !rule.rate) {
    return { applicable: false, rate: rule?.rate || 0, taxableAmount: 0, amount: 0 };
  }
  const threshold = Number(rule.threshold) || 0;
  const prior = Number(priorAmountThisYear) || 0;
  const alreadyOver = Math.max(prior - threshold, 0);
  const overAfter = Math.max(prior + amt - threshold, 0);
  const taxableAmount = round2(overAfter - alreadyOver);
  const tcs = round2((taxableAmount * rule.rate) / 100);
  return { applicable: tcs > 0, rate: rule.rate, taxableAmount, amount: tcs };
};

/**
 * Whole-bill totals. Purchases (we buy foreign currency) pay the customer, so GST is deducted
 * from what we pay out; sales add GST and TCS to what the customer pays.
 * `gstExempt`: inter se sale/purchase amongst authorised dealers (Bill of Supply): no GST at all.
 */
export const computeBill = ({ lines = [], transactionType = 'Sale', interState = false, tcsRule = null, tcsExempt = false, priorAmountThisYear = 0, otherCharges = 0, gstExempt = false }) => {
  const computed = lines.map((l, i) => {
    const { inrValue, commissionAmount } = computeLine(l);
    return {
      srNo: i + 1,
      currency: String(l.currency || '').toUpperCase(),
      instrument: l.instrument || 'CN',
      peAmount: Number(l.foreignAmount) || 0,
      rate: Number(l.rate) || 0,
      per: Number(l.per) || 1,
      commissionPercent: Number(l.commissionPercent) || 0,
      commissionAmount,
      taxableValue: inrValue,
      amount: inrValue
    };
  });
  const grossInr = round2(computed.reduce((s, l) => s + l.amount, 0));
  const commission = round2(computed.reduce((s, l) => s + l.commissionAmount, 0));
  const serviceValue = gstExempt ? 0 : forexServiceValue(grossInr);
  const gst = gstExempt ? { taxable: 0, lines: [], total: 0 } : computeGst({ serviceValue, commission, interState });

  const isSale = transactionType === 'Sale';
  const tcs = isSale
    ? computeTcs({ amount: grossInr, priorAmountThisYear, rule: tcsRule, exempt: tcsExempt })
    : { applicable: false, rate: 0, taxableAmount: 0, amount: 0 };

  const other = Number(otherCharges) || 0;
  const raw = isSale
    ? grossInr + commission + gst.total + tcs.amount + other
    : grossInr - commission - gst.total - other;
  const total = Math.round(raw);
  return {
    items: computed,
    grossInr,
    commission,
    serviceValue,
    gstTaxable: gst.taxable,
    taxes: gst.lines,
    totalTaxes: gst.total,
    tcs,
    otherCharges: other,
    roundOff: round2(total - raw),
    total
  };
};

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const isValidPan = (pan) => PAN_RE.test(String(pan || '').toUpperCase());

export const ageOn = (dob, on = new Date()) => {
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  let age = on.getFullYear() - d.getFullYear();
  const m = on.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && on.getDate() < d.getDate())) age -= 1;
  return age;
};
