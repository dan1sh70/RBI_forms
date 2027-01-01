import { paging, pageMeta } from '../utils/paging.js';
import Invoice from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import CorporateParty, { COUNTERPARTY_FOR_PARTY, BULK_TYPES, bulkTypeFor } from '../models/CorporateParty.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import CompanySettings from '../models/CompanySettings.js';
import TcsRule from '../models/TcsRule.js';
import Branch from '../models/Branch.js';
import { AppError } from '../utils/AppError.js';
import { checkPassport75DayLimit } from '../services/complianceService.js';
import { isInterState } from '../utils/gstState.js';
import { getFinancialYear, generateNextInvoiceNumber } from '../services/invoiceNumberService.js';
import { amountToIndianWords } from '../utils/numberToWords.js';
import { logAudit } from '../services/auditService.js';
import { computeBill, purposeGroupFor, COUNTERPARTY_TYPES } from '../services/forexCalc.js';
import { assertStockAvailable, postInvoiceToLedger, reverseInvoiceInLedger } from '../services/stockService.js';
import { assertDayOpen } from '../services/dayCloseService.js';
import { assertFyOpen } from '../services/fyLockService.js';
import { assertBranchExists } from '../services/branchService.js';
import { assertCan, can } from '../services/permissions.js';
import { branchFilter, customerFilter, findCustomerFor, findInvoiceFor, linkCustomerToBranch } from '../services/branchScope.js';
import { checkCompliance } from '../services/complianceService.js';
import { generateEinvoice, cancelEinvoice } from '../services/einvoiceService.js';
import { resolveBackdate, isPastDay, assertStockAvailableOn } from '../services/backdateService.js';
import { toIstYmd } from '../services/reportService.js';

/**
 * The date a new bill carries. A normal bill is dated now. An earlier day is only possible through the
 * back-dated bill section (admin, switched on for the company, with a reason), and such a bill is
 * marked as a late entry for good.
 */
const resolveBillDating = async (req, { checkReason = true } = {}) => {
  const bd = req.body.backdate;
  if (bd && (bd.date || bd.reason)) {
    const r = await resolveBackdate({ user: req.user, date: bd.date, time: bd.time, reason: bd.reason, checkReason });
    return { invoiceDate: r.invoiceDate, backdate: r.backdate };
  }
  if (req.body.invoiceDate) {
    const d = new Date(req.body.invoiceDate);
    if (Number.isNaN(d.getTime())) throw new AppError('Invalid bill date', 400);
    if (isPastDay(d)) throw new AppError('A bill for an earlier day must be made from Back-dated bills (admins only, with a reason).', 400);
    if (toIstYmd(d) > toIstYmd(new Date())) throw new AppError('A bill cannot be dated in the future', 400);
  }
  return { invoiceDate: new Date(), backdate: null };
};

const isLate = (invoice) => Boolean(invoice.backdate?.isBackdated);
const buildCustomerSnapshot = (customer) => ({
  fullName: customer.fullName,
  panNumber: customer.panNumber,
  email: customer.email,
  mobile: customer.mobile,
  nationality: customer.nationality,
  residentialAddress: customer.residentialAddress,
  residentialStatus: customer.residentialStatus,
  passportNumber: customer.passportNumber,
  passportIssueDate: customer.passportIssueDate,
  passportExpiryDate: customer.passportExpiryDate,
  passportPlaceOfIssue: customer.passportPlaceOfIssue,
  stateCode: customer.stateCode,
  state: customer.state,
  gstinUin: customer.gstinUin
});

const buildPartySnapshot = (party) => ({
  partyCode: party.partyCode,
  partyName: party.partyName,
  partyType: party.partyType,
  panNumber: party.panNumber,
  gstinUin: party.gstinUin,
  stateCode: party.stateCode,
  state: party.state,
  address: [party.address, party.city, party.state, party.pinCode].filter(Boolean).join(', '),
  contactPerson: party.contactPerson,
  contactNo: party.contactNo,
  email: party.email,
  rbiLicenseNo: party.rbiLicenseNo,
  branchName: party.branchName,
  ifsc: party.ifsc,
  swiftCode: party.swiftCode,
  adCode: party.adCode
});
// Corporate bills also fill customerSnapshot, so bill lists, registers and the stock ledger show the party.
const customerSnapshotFromParty = (party) => {
  const snap = buildPartySnapshot(party);
  return {
    fullName: snap.partyName,
    panNumber: snap.panNumber,
    email: snap.email,
    mobile: snap.contactNo,
    nationality: 'Indian',
    residentialAddress: snap.address,
    residentialStatus: 'Resident Indian',
    stateCode: snap.stateCode,
    gstinUin: snap.gstinUin
  };
};
const loadParty = async (partyId) => {
  if (!partyId) return null;
  const party = await CorporateParty.findById(partyId);
  if (!party) throw new AppError('Corporate party not found', 404);
  return party;
};

const fyRange = (date) => {
  const fy = getFinancialYear(date);
  const startYear = Number(fy.slice(0, 4));
  return { fy, from: new Date(startYear, 3, 1), to: new Date(startYear + 1, 3, 1) };
};

// Sum of this PAN's issued sale bills in the same financial year, for the TCS threshold.
const priorSalesThisYear = async (panNumber, date, excludeId = null) => {
  if (!panNumber) return 0;
  const { from, to } = fyRange(date);
  const match = {
    'customerSnapshot.panNumber': panNumber,
    transactionType: 'Sale',
    status: 'issued',
    invoiceDate: { $gte: from, $lt: to }
  };
  if (excludeId) match._id = { $ne: excludeId };
  const [row] = await Invoice.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$grossInr' } } }]);
  return row?.total || 0;
};

// USD already used under LRS by this PAN this financial year (issued sales to the public).
const priorLrsUsdThisYear = async (panNumber, date, excludeId = null) => {
  if (!panNumber) return 0;
  const { from, to } = fyRange(date);
  const match = {
    'customerSnapshot.panNumber': panNumber,
    transactionType: 'Sale',
    counterpartyType: 'public',
    status: 'issued',
    invoiceDate: { $gte: from, $lt: to }
  };
  if (excludeId) match._id = { $ne: excludeId };
  const [row] = await Invoice.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$usdEquivalent' } } }]);
  return Math.round((row?.total || 0) * 100) / 100;
};

// Accept the old single-currency payload as well as the new multi-line one.
const normaliseLines = (body) => {
  if (Array.isArray(body.lines) && body.lines.length) return body.lines;
  if (body.currencyCode && body.foreignAmount) {
    return [{ currency: body.currencyCode, instrument: 'CN', foreignAmount: body.foreignAmount, rate: body.exchangeRate, per: 1, commissionPercent: 0 }];
  }
  return [];
};

/**
 * Work out every computed field of a bill from the request. Used by preview, create and update,
 * so the screen and the saved bill always agree.
 */
const buildBill = async ({ body, customer, party = null, user, excludeId = null }) => {
  let transactionType = body.transactionType === 'Purchase' ? 'Purchase' : 'Sale';
  // Bulk bills: the chosen transaction type sets the direction and which parties it can be with.
  let bulkType = '';
  if (party) {
    if (body.bulkType) {
      const t = BULK_TYPES[body.bulkType];
      if (!t) throw new AppError('Unknown bulk transaction type', 400);
      if (!t.partyTypes.includes(party.partyType)) throw new AppError(`${party.partyName} cannot be used for "${t.label}"`, 400);
      transactionType = t.transactionType;
      bulkType = body.bulkType;
    } else bulkType = bulkTypeFor(transactionType, party.partyType);
  }
  const counterpartyType = party
    ? COUNTERPARTY_FOR_PARTY[party.partyType] || 'ad_ffmc'
    : COUNTERPARTY_TYPES.includes(body.counterpartyType) ? body.counterpartyType : 'public';
  // A trade with another licensed dealer is GST-exempt (Bill of Supply); with an individual or corporate it is taxable.
  const gstExempt = Boolean(party) && counterpartyType !== 'public';
  if (party) customer = null;
  const lines = normaliseLines(body);
  if (!lines.length) throw new AppError('Add at least one currency line', 400);

  const activeCodes = new Set((await CurrencyConfig.find({ isActive: true }).select('code')).map((c) => c.code));
  for (const l of lines) {
    const code = String(l.currency || '').toUpperCase();
    if (!activeCodes.has(code)) throw new AppError(`Unknown or inactive currency: ${code || '(blank)'}`, 400);
    if (!(Number(l.foreignAmount) > 0) || !(Number(l.rate) > 0)) {
      throw new AppError(`Enter a foreign amount and rate for ${code}`, 400);
    }
    if (!['CN', 'CARD', 'TC'].includes(l.instrument || 'CN')) throw new AppError(`Unknown instrument for ${code}`, 400);
  }

  const invoiceDate = body.invoiceDate ? new Date(body.invoiceDate) : new Date();
  const company = (await CompanySettings.findOne()) || {};
  const branchCode = (can(user, 'reports.consolidated') && body.branchCode ? body.branchCode : user.branchCode || 'HO').toUpperCase();
  await assertBranchExists(branchCode);
  // Same state: CGST + SGST. Different state: IGST. Our state is the billing branch's, else the company's.
  const branch = await Branch.findOne({ code: branchCode });
  const interState =
    typeof body.interStateSupply === 'boolean'
      ? body.interStateSupply
      : isInterState({ placeOfSupply: body.placeOfSupply, buyer: party || customer, company, branch });

  const purposeCode = body.formA2?.purposeCode || body.purposeCode || '';
  const purposeGroup = body.tourPackage ? 'tour_package' : purposeGroupFor(purposeCode, { educationLoan: Boolean(body.educationLoan) });
  const tcsRule = !party && transactionType === 'Sale' && counterpartyType === 'public'
    ? await TcsRule.findOne({ purposeGroup, isActive: true })
    : null;
  const tcsExempt = Boolean(body.tcsExempt ?? customer?.tcsExempt);
  const priorAmountThisYear = tcsRule ? await priorSalesThisYear(customer?.panNumber, invoiceDate, excludeId) : 0;

  const bill = computeBill({
    lines,
    transactionType,
    interState,
    tcsRule,
    tcsExempt,
    priorAmountThisYear,
    otherCharges: body.totalOtherCharges,
    gstExempt
  });
  bill.items.forEach((i) => {
    i.si = transactionType === 'Sale' ? 'S' : 'P';
  });

  // If no split is given, the whole bill is treated as cash, so the RBI cash limits apply.
  const p = body.payment || {};
  const hasSplit = ['cashInr', 'cardInr', 'chequeInr', 'bankTransferInr'].some((k) => Number(p[k]) > 0);
  const payment = hasSplit
    ? { cashInr: Number(p.cashInr || 0), cardInr: Number(p.cardInr || 0), chequeInr: Number(p.chequeInr || 0), bankTransferInr: Number(p.bankTransferInr || 0) }
    : { cashInr: bill.total, cardInr: 0, chequeInr: 0, bankTransferInr: 0 };

  // LRS is counted in USD at the RBI reference rate, on the INR value of the currency sold.
  const usdRef = (await CurrencyConfig.findOne({ code: 'USD' }))?.exchangeRate || 0;
  const usdEquivalent = usdRef ? Math.round((bill.grossInr / usdRef) * 100) / 100 : 0;
  const lrs = {
    priorUsdThisYear: transactionType === 'Sale' && counterpartyType === 'public' ? await priorLrsUsdThisYear(customer?.panNumber, invoiceDate, excludeId) : 0,
    limitUsd: company.lrsLimitUsd ?? 250000
  };

  const compliance = await checkCompliance({
    bill: { transactionType, counterpartyType, entity: body.entity, branchCode, invoiceDate, payment, totalInvoiceValue: bill.total, items: bill.items, usdRate: usdRef, isBulk: Boolean(party), usdEquivalent, lrs: party ? null : lrs },
    customer,
    user,
    countryToVisit: body.countryToVisit,
    excludeId
  });

  const first = bill.items[0];
  return {
    billKind: party ? 'bill_of_supply' : 'tax_invoice',
    bulkType,
    payment,
    compliance,
    complianceWarnings: compliance.warnings,
    usdEquivalent,
    lrs,
    transactionType,
    counterpartyType,
    invoiceDate,
    branchCode,
    counterCode: body.counterCode || user.counterCode || '',
    interStateSupply: interState,
    items: bill.items,
    currencyCode: first.currency,
    foreignAmount: first.peAmount,
    exchangeRate: first.rate,
    baseAmount: bill.grossInr,
    grossInr: bill.grossInr,
    totalCommission: bill.commission,
    serviceValue: bill.serviceValue,
    gstTaxableValue: bill.gstTaxable,
    taxes: bill.taxes,
    totalTaxes: bill.totalTaxes,
    tcs: {
      purposeGroup,
      exempt: tcsExempt,
      exemptionRemarks: body.tcsExemptionRemarks ?? customer?.tcsExemptionRemarks ?? '',
      priorAmountThisYear,
      rate: bill.tcs.rate,
      taxableAmount: bill.tcs.taxableAmount,
      amount: bill.tcs.amount
    },
    totalOtherCharges: bill.otherCharges,
    roundOff: bill.roundOff,
    totalInvoiceValue: bill.total,
    totalInvoiceValueInWords: amountToIndianWords(bill.total)
  };
};

// Fields the client may set directly. Everything money-related is computed by buildBill.
const EDITABLE_FIELDS = [
  'manualBillRef', 'placeOfSupply', 'descriptionOfService', 'countryToVisit', 'purposeOfVisit',
  'paidByName', 'paidByPan', 'entity', 'riskCategory', 'leadNo', 'agentName', 'marketingRef',
  'deliveryPerson', 'reference', 'remark', 'educationLoan', 'electronicReference', 'tcsAnnexure',
  'formA2', 'annexure', 'femaDeclaration', 'signatures', 'exchangeRateDate', 'reverseCharge'
];
const pickEditable = (body) => Object.fromEntries(EDITABLE_FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));

// Gives the TCS annexure block on the printed bill its values.
const fillTcsAnnexure = (invoice) => {
  invoice.tcsAnnexure = {
    ...(invoice.tcsAnnexure?.toObject?.() || invoice.tcsAnnexure || {}),
    transType: invoice.transactionType,
    billDate: invoice.invoiceDate.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    panNumber: invoice.customerSnapshot?.panNumber || '',
    branchCode: invoice.branchCode,
    billNumber: invoice.invoiceNumber || '',
    billAmount: invoice.grossInr,
    tcsCollected: invoice.tcs?.amount || 0
  };
};

const issue = async (invoice, user, compliance = { blocks: [] }) => {
  assertCan(user, 'invoice.issue', invoice.branchCode);
  if (compliance.blocks.length) throw new AppError(compliance.blocks.join(' '), 422, { blocks: compliance.blocks });
  if (isLate(invoice)) assertCan(user, 'invoice.backdate');
  await assertFyOpen(invoice.invoiceDate);
  await assertDayOpen(invoice.branchCode, invoice.invoiceDate);
  if (invoice.transactionType === 'Sale') {
    if (isLate(invoice)) await assertStockAvailableOn({ branchCode: invoice.branchCode, items: invoice.items, date: invoice.invoiceDate });
    else await assertStockAvailable({ branchCode: invoice.branchCode, items: invoice.items });
  }
  // A late entry takes the next number of its year's series, or the separate late-entry series if the company chose that.
  const separate = isLate(invoice) && (await CompanySettings.findOne())?.backdating?.numbering === 'separate';
  const seq = await generateNextInvoiceNumber(invoice.invoiceDate, { series: separate ? 'late' : 'normal' });
  invoice.financialYear = seq.financialYear;
  invoice.invoiceNumber = seq.invoiceNumber;
  invoice.status = 'issued';
  invoice.issuedBy = user._id;
  invoice.issuedAt = new Date();
  fillTcsAnnexure(invoice);
  await invoice.save();
  await postInvoiceToLedger(invoice, user);
  // B2B bills get an IRN. A failure is kept on the bill (retry from the bill list); the bill stays issued.
  if (invoice.billKind !== 'bill_of_supply' && invoice.customerSnapshot?.gstinUin) {
    await generateEinvoice(invoice);
    await invoice.save();
  }
};

export const previewInvoice = async (req, res, next) => {
  try {
    const customer = req.body.customerId
      ? await findCustomerFor(req.user, req.body.customerId)
      : req.body.panNumber
        ? await Customer.findOne({ panNumber: String(req.body.panNumber).toUpperCase() })
        : null;
    const party = await loadParty(req.body.partyId);
    const dating = await resolveBillDating(req, { checkReason: false });
    const computed = await buildBill({ body: { ...req.body, invoiceDate: dating.invoiceDate }, customer: customer || req.body.customer, party, user: req.user });
    res.json({ success: true, bill: computed, canIssue: computed.compliance.blocks.length === 0 && can(req.user, 'invoice.issue', computed.branchCode) });
  } catch (err) {
    next(err);
  }
};

export const createInvoice = async (req, res, next) => {
  try {
    const party = await loadParty(req.body.partyId);
    const customer = party ? null : await findCustomerFor(req.user, req.body.customerId);
    if (party && !party.isActive) return next(new AppError('This party is inactive. Activate it in the party master first.', 400));

    assertCan(req.user, 'invoice.create');
    const dating = await resolveBillDating(req);
    const { compliance, ...computed } = await buildBill({ body: { ...req.body, invoiceDate: dating.invoiceDate }, customer, party, user: req.user });
    const invoice = new Invoice({
      ...pickEditable(req.body),
      ...computed,
      ...(dating.backdate ? { backdate: dating.backdate, exchangeRateDate: dating.invoiceDate } : {}),
      financialYear: getFinancialYear(computed.invoiceDate),
      status: 'draft',
      ...(party
        ? {
            partyId: party._id,
            partySnapshot: buildPartySnapshot(party),
            customerSnapshot: customerSnapshotFromParty(party),
            entity: 'Corporate',
            placeOfSupply: req.body.placeOfSupply || [party.stateCode, party.state].filter(Boolean).join(' ').toUpperCase()
          }
        : { customerId: customer._id, customerSnapshot: buildCustomerSnapshot(customer) }),
      riskCategory: req.body.riskCategory || customer?.riskCategory || 'LOW',
      createdBy: req.user._id
    });

    if (customer?.passportNumber) {
      const ppLimit = await checkPassport75DayLimit({
        passportNumber: customer.passportNumber,
        currentAmountInr: computed.totalInvoiceValue
      });
      if (!ppLimit.allowed) return next(new AppError(ppLimit.message, 400));
    }

    if (req.body.issueImmediately) {
      await issue(invoice, req.user, compliance);
    } else {
      await invoice.save();
    }
    if (customer) await linkCustomerToBranch(customer._id, invoice.branchCode);

    await logAudit({
      user: req.user,
      action: dating.backdate
        ? (req.body.issueImmediately ? 'ISSUE_BACKDATED_INVOICE' : 'CREATE_BACKDATED_DRAFT')
        : (req.body.issueImmediately ? 'ISSUE_INVOICE' : 'CREATE_DRAFT_INVOICE'),
      resourceType: 'Invoice',
      resourceId: invoice._id,
      details: {
        invoiceNumber: invoice.invoiceNumber || 'DRAFT',
        totalInvoiceValue: invoice.totalInvoiceValue,
        ...(dating.backdate
          ? { lateEntry: true, billDate: toIstYmd(invoice.invoiceDate), enteredAt: dating.backdate.enteredAt, daysLate: dating.backdate.daysLate, reason: dating.backdate.reason }
          : {})
      },
      req
    });

    res.status(201).json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const updateDraftInvoice = async (req, res, next) => {
  try {
    const settings = await CompanySettings.findOne();
    if (!settings?.billEditUnlocked && req.user.role !== 'superadmin') {
      return next(new AppError('Bill editing is locked. Contact Super Admin to unlock.', 403));
    }
    const invoice = await findInvoiceFor(req.user, req.params.id);
    if (invoice.status !== 'draft') {
      return next(new AppError('Only draft bills can be edited. Reverse an issued bill instead.', 400));
    }
    const party = invoice.partyId ? await CorporateParty.findById(invoice.partyId) : null;
    const customer = party ? null : await Customer.findById(invoice.customerId);
    const body = {
      transactionType: invoice.transactionType,
      counterpartyType: invoice.counterpartyType,
      lines: invoice.items.map((i) => ({ currency: i.currency, instrument: i.instrument, foreignAmount: i.peAmount, rate: i.rate, per: i.per, commissionPercent: i.commissionPercent })),
      invoiceDate: invoice.invoiceDate,
      branchCode: invoice.branchCode,
      totalOtherCharges: invoice.totalOtherCharges,
      formA2: invoice.formA2,
      educationLoan: invoice.educationLoan,
      payment: invoice.payment,
      countryToVisit: invoice.countryToVisit,
      placeOfSupply: invoice.placeOfSupply,
      ...req.body,
      // A draft keeps its date: a late entry is dated only when it is made, from the back-dated bill section.
      invoiceDate: invoice.invoiceDate
    };
    const { compliance, ...computed } = await buildBill({ body, customer, party, user: { ...req.user.toObject(), branchCode: invoice.branchCode }, excludeId: invoice._id });
    Object.assign(invoice, pickEditable(req.body), computed);
    await invoice.save();
    await logAudit({ user: req.user, action: 'UPDATE_DRAFT_INVOICE', resourceType: 'Invoice', resourceId: invoice._id, req });
    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const issueInvoice = async (req, res, next) => {
  try {
    const invoice = await findInvoiceFor(req.user, req.params.id);
    if (invoice.status === 'issued') return res.json({ success: true, invoice });
    if (invoice.status !== 'draft') return next(new AppError(`A ${invoice.status} bill cannot be issued`, 400));

    if (isLate(invoice)) {
      // The company's back-dating rules apply again on the day the late draft is issued.
      await resolveBackdate({ user: req.user, date: toIstYmd(invoice.invoiceDate), reason: invoice.backdate.reason });
    } else if (isPastDay(invoice.invoiceDate)) {
      // An ordinary draft saved on an earlier day is dated the day it is issued, never silently back-dated.
      invoice.invoiceDate = new Date();
      invoice.financialYear = getFinancialYear(invoice.invoiceDate);
    }
    const party = invoice.partyId ? await CorporateParty.findById(invoice.partyId) : null;
    const customer = party ? null : await Customer.findById(invoice.customerId);
    if (customer) invoice.customerSnapshot = buildCustomerSnapshot(customer);
    if (party) {
      invoice.partySnapshot = buildPartySnapshot(party);
      invoice.customerSnapshot = customerSnapshotFromParty(party);
    }
    // Recompute TCS and checks at issue time: other bills for this PAN may have been issued since the draft.
    const computedWithCompliance = await buildBill({
      body: {
        transactionType: invoice.transactionType,
        counterpartyType: invoice.counterpartyType,
        entity: invoice.entity,
        lines: invoice.items.map((i) => ({ currency: i.currency, instrument: i.instrument, foreignAmount: i.peAmount, rate: i.rate, per: i.per, commissionPercent: i.commissionPercent })),
        invoiceDate: invoice.invoiceDate,
        branchCode: invoice.branchCode,
        placeOfSupply: invoice.placeOfSupply,
        totalOtherCharges: invoice.totalOtherCharges,
        formA2: invoice.formA2,
        educationLoan: invoice.educationLoan,
        tcsExempt: invoice.tcs?.exempt,
        tcsExemptionRemarks: invoice.tcs?.exemptionRemarks,
        payment: invoice.payment,
        countryToVisit: invoice.countryToVisit
      },
      customer,
      party,
      // Price the draft in its own branch; permission to issue there is checked in issue().
      user: { ...req.user.toObject(), branchCode: invoice.branchCode },
      excludeId: invoice._id
    });
    const { compliance, ...computed } = computedWithCompliance;
    Object.assign(invoice, computed);
    await issue(invoice, req.user, compliance);

    await logAudit({
      user: req.user,
      action: isLate(invoice) ? 'ISSUE_BACKDATED_INVOICE' : 'ISSUE_INVOICE',
      resourceType: 'Invoice',
      resourceId: invoice._id,
      details: {
        invoiceNumber: invoice.invoiceNumber,
        ...(isLate(invoice) ? { lateEntry: true, billDate: toIstYmd(invoice.invoiceDate), enteredAt: invoice.backdate.enteredAt, reason: invoice.backdate.reason } : {})
      },
      req
    });
    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

// Undo an issued bill: stock goes back through contra ledger entries, the bill keeps its number.
export const reverseInvoice = async (req, res, next) => {
  try {
    const reason = String(req.body.reason || '').trim();
    if (reason.length < 3) return next(new AppError('Give a reason for the reversal', 400));
    const invoice = await findInvoiceFor(req.user, req.params.id);
    if (invoice.status !== 'issued') return next(new AppError('Only issued bills can be reversed', 400));
    assertCan(req.user, 'invoice.reverse', invoice.branchCode);
    await assertFyOpen(invoice.invoiceDate); // the bill's own year must still be open
    await assertFyOpen(new Date());
    // The reversal is posted today, so today must be open (the bill's own day may be closed).
    await assertDayOpen(invoice.branchCode, new Date());

    if (invoice.transactionType === 'Purchase') {
      // The currency we bought must still be in stock to hand it back out of the books.
      await assertStockAvailable({ branchCode: invoice.branchCode, items: invoice.items });
    }
    await reverseInvoiceInLedger(invoice, req.user);
    invoice.status = 'reversed';
    invoice.reversal = { reason, reversedBy: req.user._id, reversedAt: new Date() };
    await cancelEinvoice(invoice, reason);
    await invoice.save();

    await logAudit({ user: req.user, action: 'REVERSE_INVOICE', resourceType: 'Invoice', resourceId: invoice._id, details: { invoiceNumber: invoice.invoiceNumber, reason }, req });
    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

// Generate (or retry) the GST e-invoice for an issued B2B bill.
export const retryEinvoice = async (req, res, next) => {
  try {
    const invoice = await findInvoiceFor(req.user, req.params.id);
    if (invoice.status !== 'issued') return next(new AppError('Only issued bills get an e-invoice', 400));
    if (invoice.billKind === 'bill_of_supply') return next(new AppError('A Bill of Supply is GST-exempt and needs no e-invoice', 400));
    assertCan(req.user, 'invoice.issue', invoice.branchCode);
    if (invoice.einvoice?.status === 'generated') return res.json({ success: true, einvoice: invoice.einvoice });
    await generateEinvoice(invoice);
    await invoice.save();
    await logAudit({ user: req.user, action: 'GENERATE_EINVOICE', resourceType: 'Invoice', resourceId: invoice._id, details: { status: invoice.einvoice.status }, req });
    if (invoice.einvoice.status === 'not_applicable') return next(new AppError('E-invoice is only for B2B bills: add the customer\'s GSTIN (or e-invoicing is switched off)', 400));
    res.json({ success: invoice.einvoice.status === 'generated', einvoice: invoice.einvoice });
  } catch (err) {
    next(err);
  }
};

export const cancelDraftInvoice = async (req, res, next) => {
  try {
    const invoice = await findInvoiceFor(req.user, req.params.id);
    if (invoice.status !== 'draft') return next(new AppError('Only drafts can be cancelled. Reverse an issued bill instead.', 400));
    invoice.status = 'cancelled';
    await invoice.save();
    await logAudit({ user: req.user, action: 'CANCEL_DRAFT_INVOICE', resourceType: 'Invoice', resourceId: invoice._id, req });
    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const listInvoices = async (req, res, next) => {
  try {
    const { q = '', status = '', fromDate = '', toDate = '', customerId = '', createdBy = '' } = req.query;
    const pg = paging(req.query, 20);
    const filter = {};
    // Admins see every bill (optionally one branch); managers see their branch; others see their own bills.
    if (can(req.user, 'reports.consolidated')) {
      if (createdBy) filter.createdBy = createdBy;
      if (req.query.branchCode) filter.branchCode = String(req.query.branchCode).toUpperCase();
    } else if (req.user.role === 'manager') {
      filter.branchCode = req.user.branchCode;
      if (createdBy) filter.createdBy = createdBy;
    } else {
      filter.createdBy = req.user._id;
      filter.branchCode = req.user.branchCode;
    }
    if (customerId) filter.customerId = customerId;
    if (req.query.partyId) filter.partyId = req.query.partyId;
    if (['tax_invoice', 'bill_of_supply'].includes(req.query.billKind)) {
      // Bills saved before corporate billing have no billKind: they are retail tax invoices.
      filter.billKind = req.query.billKind === 'tax_invoice' ? { $ne: 'bill_of_supply' } : 'bill_of_supply';
    }
    if (['Sale', 'Purchase'].includes(req.query.transactionType)) filter.transactionType = req.query.transactionType;
    if (req.query.backdated === '1') filter['backdate.isBackdated'] = true;
    if (fromDate || toDate) {
      filter.invoiceDate = {};
      if (fromDate) filter.invoiceDate.$gte = new Date(fromDate);
      if (toDate) filter.invoiceDate.$lte = new Date(toDate);
    }
    if (q.trim()) {
      // Escape the text so a search such as "INV/(" can't break the query.
      const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { invoiceNumber: regex },
        { 'customerSnapshot.fullName': regex },
        { 'customerSnapshot.panNumber': regex },
        { 'partySnapshot.partyCode': regex },
        { manualBillRef: regex },
        { currencyCode: regex }
      ];
    }

    // Counts per status and issued totals for the same filters (before the status tab), for the summary strip.
    // aggregate() doesn't convert id strings the way find() does, so cast the filter first.
    const match = Invoice.find(filter).cast(Invoice);
    const [byStatus, byType] = await Promise.all([
      Invoice.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Invoice.aggregate([
        { $match: { ...match, status: 'issued' } },
        { $group: { _id: '$transactionType', value: { $sum: '$totalInvoiceValue' }, count: { $sum: 1 } } }
      ])
    ]);
    const summary = {
      counts: Object.fromEntries(byStatus.map((r) => [r._id, r.count])),
      sold: byType.find((r) => r._id === 'Sale') || { value: 0, count: 0 },
      bought: byType.find((r) => r._id === 'Purchase') || { value: 0, count: 0 }
    };
    if (status) filter.status = status;

    const [items, total] = await Promise.all([
      Invoice.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(pg.skip)
        .limit(pg.limit)
        .populate('createdBy', 'name email role branchCode'),
      Invoice.countDocuments(filter)
    ]);

    res.json({ success: true, items, summary, ...pageMeta(total, pg) });
  } catch (err) {
    next(err);
  }
};

export const getInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, ...branchFilter(req.user) })
      .populate('customerId')
      .populate('partyId')
      .populate('createdBy', 'name email')
      .populate('pdfDocumentId');
    if (!invoice) return next(new AppError('Invoice not found', 404));
    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const getDashboardStats = async (req, res, next) => {
  try {
    const { getBalances } = await import('../services/stockService.js');
    const { istDayStart, istDayEnd, toIstYmd } = await import('../services/reportService.js');
    const { isDayClosed } = await import('../services/dayCloseService.js');
    // Admins see every branch (or one, with ?branchCode); everyone else sees their own branch.
    const all = can(req.user, 'reports.consolidated');
    const branchCode = all ? (req.query.branchCode ? String(req.query.branchCode).toUpperCase() : null) : req.user.branchCode;
    const scope = branchCode ? { branchCode } : {};
    const today = toIstYmd(new Date());
    const dayStart = istDayStart(today);
    const DAYS = 14;
    const trendStart = new Date(dayStart.getTime() - (DAYS - 1) * 86400000);

    const [byType, trendRows, pendingCount, recentInvoices, currencies, pendingKycCount, balances, einvoiceFailed, closed] = await Promise.all([
      Invoice.aggregate([
        { $match: { ...scope, status: 'issued', invoiceDate: { $gte: dayStart, $lt: istDayEnd(today) } } },
        { $group: { _id: '$transactionType', count: { $sum: 1 }, inr: { $sum: '$totalInvoiceValue' } } }
      ]),
      Invoice.aggregate([
        { $match: { ...scope, status: 'issued', invoiceDate: { $gte: trendStart, $lt: istDayEnd(today) } } },
        {
          $group: {
            _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate', timezone: '+05:30' } }, type: '$transactionType' },
            inr: { $sum: '$grossInr' }
          }
        }
      ]),
      Invoice.countDocuments({ ...scope, status: 'draft' }),
      Invoice.find(scope).sort({ createdAt: -1 }).limit(6),
      CurrencyConfig.find({ isActive: true }).sort({ code: 1 }),
      Customer.countDocuments({ ...(branchCode ? { branchCodes: branchCode } : customerFilter(req.user)), kycVerified: false }),
      getBalances(branchCode ? { branchCode } : {}),
      Invoice.countDocuments({ ...scope, 'einvoice.status': 'failed' }),
      branchCode ? isDayClosed(branchCode, new Date()) : Promise.resolve(null)
    ]);

    const t = (type) => byType.find((r) => r._id === type) || { count: 0, inr: 0 };
    const sales = t('Sale');
    const purchases = t('Purchase');

    // Live stock from the ledger: one row per currency with a per-branch split.
    const stock = currencies.map((c) => {
      const rows = balances.filter((b) => b.currencyCode === c.code);
      const byBranch = {};
      rows.forEach((r) => {
        byBranch[r.branchCode] = Math.round(((byBranch[r.branchCode] || 0) + r.balance) * 100) / 100;
      });
      const balance = Math.round(rows.reduce((s, r) => s + r.balance, 0) * 100) / 100;
      return { code: c.code, name: c.name, symbol: c.symbol, balance, byBranch, reorderLevel: c.reorderLevel, buyRate: c.buyRate, sellRate: c.sellRate, exchangeRate: c.exchangeRate, low: c.reorderLevel > 0 && balance <= c.reorderLevel };
    })
      // With every ISO currency in the master, show only the ones the desk actually deals in:
      // stock on hand, a rate set, or a reorder level to watch.
      .filter((s) => s.balance !== 0 || s.exchangeRate > 0 || s.buyRate > 0 || s.sellRate > 0 || s.reorderLevel > 0);

    const trend = Array.from({ length: DAYS }, (_, i) => {
      const day = toIstYmd(new Date(trendStart.getTime() + i * 86400000 + 6 * 3600000));
      const v = (type) => Math.round(trendRows.find((r) => r._id.day === day && r._id.type === type)?.inr || 0);
      return { day, saleInr: v('Sale'), purchaseInr: v('Purchase') };
    });

    res.json({
      success: true,
      scope: branchCode || 'ALL',
      stats: {
        transactionsToday: sales.count + purchases.count,
        forexExchangedToday: sales.inr + purchases.inr,
        salesToday: { count: sales.count, inr: sales.inr },
        purchasesToday: { count: purchases.count, inr: purchases.inr },
        needsApproval: pendingCount,
        pendingKycCount,
        einvoiceFailed,
        dayClosed: closed
      },
      stock,
      lowStock: stock.filter((s) => s.low).map((s) => s.code),
      trend,
      recentInvoices,
      // stockBalance is the whole company's; the branch's own stock is in `stock`.
      currencies: currencies.map((c) => (all ? c : { ...c.toObject(), stockBalance: undefined }))
    });
  } catch (err) {
    next(err);
  }
};
