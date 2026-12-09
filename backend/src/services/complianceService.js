import Invoice from '../models/Invoice.js';
import CompanySettings from '../models/CompanySettings.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import { can } from './permissions.js';
import { istDayStart, istDayEnd, toIstYmd } from './reportService.js';

const isNonResident = (c = {}) =>
  /non/i.test(c.residentialStatus || '') || (c.nationality && !/^indian?$/i.test(String(c.nationality).trim()));

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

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
    if (cash + earlierCash >= limit) {
      blocks.push(
        `Cash for a journey must be below ${inr(limit)} (this bill ${inr(cash)}${earlierCash ? `, earlier today ${inr(earlierCash)}` : ''}). Take the rest by cheque, card or bank transfer.`
      );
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
    if (customer?.passportExpiryDate && new Date(customer.passportExpiryDate) < new Date()) warnings.push('The passport on file has expired.');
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
