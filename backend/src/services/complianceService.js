import Invoice from '../models/Invoice.js';
import CompanySettings from '../models/CompanySettings.js';
import Invoice from '../models/Invoice.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import { can } from './permissions.js';
import { istDayStart, istDayEnd, toIstYmd } from './reportService.js';
import { expiredIds } from './idValidity.js';

const isNonResident = (c = {}) =>
  /non/i.test(c.residentialStatus || '') || (c.nationality && !/^indian?$/i.test(String(c.nationality).trim()));

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

// Dollars sold on a bill: USD lines as entered, so GST and our margin do not count; other currencies at the USD reference rate.
const soldUsd = ({ items = [], usdRate = 0 }) =>
  items.reduce((s, i) => s + (i.currency === 'USD' ? Number(i.peAmount || 0) : usdRate ? Number(i.amount || 0) / usdRate : 0), 0);

/**
 * RBI and in-house checks on a bill. `blocks` stop the bill being issued; `warnings` are shown
 * to the user and saved on the bill.
 */
export const checkCompliance = async ({ bill, customer, user, countryToVisit = '', excludeId = null }) => {
  const blocks = [];
  const warnings = [];
  const company = (await CompanySettings.findOne()) || {};
  const cash = Number(bill.payment?.cashInr || 0);
  const isPublic = bill.counterpartyType === 'public';

  // KYC must rest on a valid document: no bill on a passport or ID that has expired by the bill date.
  if (customer) expiredIds(customer, bill.invoiceDate || new Date()).forEach((x) => blocks.push(x.message));

  if (customer?.riskCategory === 'HIGH' && !can(user, 'invoice.issueHighRisk', bill.branchCode)) {
    blocks.push('High-risk customer: a branch manager or admin must issue this bill. Save it as a draft for approval.');
  } else if (customer?.riskCategory === 'HIGH') {
    warnings.push('High-risk customer: check source of funds and keep documents on file.');
  }

  if (isPublic && bill.transactionType === 'Sale') {
    const limit = company.saleCashLimitInr ?? 50000;
    // Cash for one journey can be split over several bills; count today's other sales to this PAN.
    let earlierCash = 0;
    if (customer?.panNumber) {
      const today = toIstYmd(bill.invoiceDate);
      const others = await Invoice.find({
        'customerSnapshot.panNumber': customer.panNumber,
        transactionType: 'Sale',
        status: 'issued',
        invoiceDate: { $gte: istDayStart(today), $lt: istDayEnd(today) },
        ...(excludeId ? { _id: { $ne: excludeId } } : {})
      }).select('payment');
      earlierCash = others.reduce((s, i) => s + Number(i.payment?.cashInr || 0), 0);
    }
    // RBI Master Direction on Money Changing Activities, Section V: the cash limit is the same when a company pays.
    // At or above it, RBI lets the company pay from its own bank account.
    const payBy =
      bill.entity === 'Corporate'
        ? 'The RBI cash limit is the same for companies. Take the rest by cheque or bank transfer from the company account.'
        : 'Take the rest by cheque, card or bank transfer.';
    if (cash + earlierCash >= limit) {
      blocks.push(
        `Cash for a journey must be below ${inr(limit)} (this bill ${inr(cash)}${earlierCash ? `, earlier today ${inr(earlierCash)}` : ''}). ${payBy}`
      );
    }
    // Company rule (not RBI), same for individuals and corporates: card + bank transfer up to a USD value per retail bill.
    const onlineLimit = company.saleOnlineLimitUsd ?? 2000;
    const online = Number(bill.payment?.cardInr || 0) + Number(bill.payment?.bankTransferInr || 0);
    if (!bill.isBulk && onlineLimit > 0 && online > 0 && bill.totalInvoiceValue > 0) {
      const onlineUsd = Math.round(soldUsd(bill) * Math.min(1, online / bill.totalInvoiceValue) * 100) / 100;
      if (onlineUsd > onlineLimit) {
        blocks.push(
          `Online payment (card and bank transfer) is limited to USD ${onlineLimit.toLocaleString('en-IN')} per bill (this bill about USD ${onlineUsd.toLocaleString('en-IN')}).`
        );
      }
    }
    // Liberalised Remittance Scheme: residents may take up to the limit (USD 250,000) per financial year.
    if (bill.lrs && !isNonResident(customer) && bill.usdEquivalent > 0) {
      const used = Number(bill.lrs.priorUsdThisYear || 0);
      const after = Math.round((used + bill.usdEquivalent) * 100) / 100;
      const usd = (n) => `USD ${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
      if (after > bill.lrs.limitUsd) {
        blocks.push(`LRS limit crossed: ${usd(used)} already used this financial year, this bill is about ${usd(bill.usdEquivalent)}, limit ${usd(bill.lrs.limitUsd)}.`);
      } else if (after > bill.lrs.limitUsd * 0.8) {
        warnings.push(`LRS: ${usd(after)} of ${usd(bill.lrs.limitUsd)} used this financial year after this bill.`);
      }
    }
    if (/^(nepal|bhutan)$/i.test(String(countryToVisit).trim())) {
      warnings.push('Foreign exchange for private visits is not released for travel to Nepal or Bhutan.');
    }
    if (customer && !customer.passportNumber && !customer.otherIdNumber) warnings.push('No passport or other ID on file for this traveller.');
  }

  if (isPublic && bill.transactionType === 'Purchase' && cash > 0) {
    const usd = await CurrencyConfig.findOne({ code: 'USD' });
    const usdRate = usd?.exchangeRate || 0;
    if (usdRate) {
      const nr = isNonResident(customer);
      const limitUsd = nr ? company.purchaseCashLimitUsdNonResident ?? 3000 : company.purchaseCashLimitUsdResident ?? 1000;
      const cashUsd = Math.round((cash / usdRate) * 100) / 100;
      if (cashUsd > limitUsd) {
        blocks.push(
          `Cash paid to a ${nr ? 'foreign visitor / NRI' : 'resident'} is limited to USD ${limitUsd.toLocaleString('en-IN')} per transaction (this is about USD ${cashUsd.toLocaleString('en-IN')}). Pay the rest by cheque, card or bank transfer.`
        );
      }
    }
  }

  const paid = ['cashInr', 'cardInr', 'chequeInr', 'bankTransferInr'].reduce((s, k) => s + Number(bill.payment?.[k] || 0), 0);
  if (Math.abs(paid - bill.totalInvoiceValue) > 1) {
    warnings.push(`Payment split (${inr(paid)}) does not add up to the bill total (${inr(bill.totalInvoiceValue)}).`);
  }
  if (customer?.aadhaarSeedingStatus === 'not_seeded') {
    warnings.push('PAN not linked with Aadhaar: TCS may be due at a higher rate for an inoperative PAN.');
  }
  return { blocks, warnings };
};

export const checkPassport75DayLimit = async ({ passportNumber, currentAmountInr = 0, excludeInvoiceId = null }) => {
  const pp = String(passportNumber || '').trim().toUpperCase();
  if (!pp) return { allowed: true, recentTotal: 0 };

  const cutoff = new Date(Date.now() - 75 * 24 * 60 * 60 * 1000);
  const filter = {
    'customerSnapshot.passportNumber': pp,
    status: { $ne: 'cancelled' },
    invoiceDate: { $gte: cutoff }
  };
  if (excludeInvoiceId) filter._id = { $ne: excludeInvoiceId };

  const recent = await Invoice.find(filter).select('totalInvoiceValue');
  const recentTotal = recent.reduce((sum, inv) => sum + Number(inv.totalInvoiceValue || 0), 0);
  const combined = recentTotal + Number(currentAmountInr || 0);

  if (recent.length > 0 && combined >= 50000) {
    return {
      allowed: false,
      recentTotal,
      combined,
      message: `Compliance block: Passport ${pp} already has ₹${recentTotal.toLocaleString('en-IN')} in the last 75 days (2.5 months). Combined total ₹${combined.toLocaleString('en-IN')} reaches/exceeds ₹50,000.`
    };
  }
  return { allowed: true, recentTotal, combined };
};
