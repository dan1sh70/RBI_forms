import Invoice from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import CompanySettings from '../models/CompanySettings.js';
import TcsRule from '../models/TcsRule.js';
import { AppError } from '../utils/AppError.js';
import { getFinancialYear, generateNextInvoiceNumber } from '../services/invoiceNumberService.js';
import { amountToIndianWords } from '../utils/numberToWords.js';
import { logAudit } from '../services/auditService.js';
import { computeBill, purposeGroupFor, COUNTERPARTY_TYPES } from '../services/forexCalc.js';
import { assertStockAvailable, postInvoiceToLedger, reverseInvoiceInLedger } from '../services/stockService.js';
import { assertDayOpen } from '../services/dayCloseService.js';
import { assertFyOpen } from '../services/fyLockService.js';
import { assertBranchExists } from '../services/branchService.js';
import { assertCan, can } from '../services/permissions.js';
import { checkCompliance } from '../services/complianceService.js';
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
  gstinUin: customer.gstinUin
});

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
const buildBill = async ({ body, customer, user, excludeId = null }) => {
  const transactionType = body.transactionType === 'Purchase' ? 'Purchase' : 'Sale';
  const counterpartyType = COUNTERPARTY_TYPES.includes(body.counterpartyType) ? body.counterpartyType : 'public';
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
  const interState =
    typeof body.interStateSupply === 'boolean'
      ? body.interStateSupply
      : Boolean(customer?.stateCode && company.stateCode && customer.stateCode !== company.stateCode);

  const purposeCode = body.formA2?.purposeCode || body.purposeCode || '';
  const purposeGroup = body.tourPackage ? 'tour_package' : purposeGroupFor(purposeCode, { educationLoan: Boolean(body.educationLoan) });
  const tcsRule = transactionType === 'Sale' && counterpartyType === 'public'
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
    otherCharges: body.totalOtherCharges
  });
  bill.items.forEach((i) => {
    i.si = transactionType === 'Sale' ? 'S' : 'P';
  });

  const branchCode = (can(user, 'reports.consolidated') && body.branchCode ? body.branchCode : user.branchCode || 'HO').toUpperCase();
  await assertBranchExists(branchCode);

  // If no split is given, the whole bill is treated as cash, so the RBI cash limits apply.
  const p = body.payment || {};
  const hasSplit = ['cashInr', 'cardInr', 'chequeInr', 'bankTransferInr'].some((k) => Number(p[k]) > 0);
  const payment = hasSplit
    ? { cashInr: Number(p.cashInr || 0), cardInr: Number(p.cardInr || 0), chequeInr: Number(p.chequeInr || 0), bankTransferInr: Number(p.bankTransferInr || 0) }
    : { cashInr: bill.total, cardInr: 0, chequeInr: 0, bankTransferInr: 0 };

  const compliance = await checkCompliance({
    bill: { transactionType, counterpartyType, branchCode, invoiceDate, payment, totalInvoiceValue: bill.total },
    customer,
    user,
    countryToVisit: body.countryToVisit,
    excludeId
  });

  const first = bill.items[0];
  return {
    payment,
    compliance,
    complianceWarnings: compliance.warnings,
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
  'formA2', 'annexure', 'femaDeclaration', 'signatures', 'exchangeRateDate'
];
const pickEditable = (body) => Object.fromEntries(EDITABLE_FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));

// Gives the TCS annexure block on the printed bill its values.
const fillTcsAnnexure = (invoice) => {
  invoice.tcsAnnexure = {
    ...(invoice.tcsAnnexure?.toObject?.() || invoice.tcsAnnexure || {}),
    transType: invoice.transactionType,
    billDate: invoice.invoiceDate.toLocaleDateString('en-IN'),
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
  await assertFyOpen(invoice.invoiceDate);
  await assertDayOpen(invoice.branchCode, invoice.invoiceDate);
  if (invoice.transactionType === 'Sale') {
    await assertStockAvailable({ branchCode: invoice.branchCode, items: invoice.items });
  }
  const seq = await generateNextInvoiceNumber(invoice.invoiceDate);
  invoice.financialYear = seq.financialYear;
  invoice.invoiceNumber = seq.invoiceNumber;
  invoice.status = 'issued';
  invoice.issuedBy = user._id;
  invoice.issuedAt = new Date();
  fillTcsAnnexure(invoice);
  await invoice.save();
  await postInvoiceToLedger(invoice, user);
};

export const previewInvoice = async (req, res, next) => {
  try {
    const customer = req.body.customerId
      ? await Customer.findById(req.body.customerId)
      : req.body.panNumber
        ? await Customer.findOne({ panNumber: String(req.body.panNumber).toUpperCase() })
        : null;
    const computed = await buildBill({ body: req.body, customer: customer || req.body.customer, user: req.user });
    res.json({ success: true, bill: computed, canIssue: computed.compliance.blocks.length === 0 && can(req.user, 'invoice.issue', computed.branchCode) });
  } catch (err) {
    next(err);
  }
};

export const createInvoice = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.body.customerId);
    if (!customer) return next(new AppError('Customer not found', 404));

    assertCan(req.user, 'invoice.create');
    const { compliance, ...computed } = await buildBill({ body: req.body, customer, user: req.user });
    const invoice = new Invoice({
      ...pickEditable(req.body),
      ...computed,
      financialYear: getFinancialYear(computed.invoiceDate),
      status: 'draft',
      customerId: customer._id,
      customerSnapshot: buildCustomerSnapshot(customer),
      riskCategory: req.body.riskCategory || customer.riskCategory || 'LOW',
      createdBy: req.user._id
    });

    if (req.body.issueImmediately) {
      await issue(invoice, req.user, compliance);
    } else {
      await invoice.save();
    }

    await logAudit({
      user: req.user,
      action: req.body.issueImmediately ? 'ISSUE_INVOICE' : 'CREATE_DRAFT_INVOICE',
      resourceType: 'Invoice',
      resourceId: invoice._id,
      details: { invoiceNumber: invoice.invoiceNumber || 'DRAFT', totalInvoiceValue: invoice.totalInvoiceValue },
      req
    });

    res.status(201).json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const updateDraftInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return next(new AppError('Invoice not found', 404));
    if (invoice.status !== 'draft') {
      return next(new AppError('Only draft bills can be edited. Reverse an issued bill instead.', 400));
    }
    const customer = await Customer.findById(invoice.customerId);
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
      ...req.body
    };
    const { compliance, ...computed } = await buildBill({ body, customer, user: { ...req.user.toObject(), branchCode: invoice.branchCode }, excludeId: invoice._id });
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
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return next(new AppError('Invoice not found', 404));
    if (invoice.status === 'issued') return res.json({ success: true, invoice });
    if (invoice.status !== 'draft') return next(new AppError(`A ${invoice.status} bill cannot be issued`, 400));

    const customer = await Customer.findById(invoice.customerId);
    if (customer) invoice.customerSnapshot = buildCustomerSnapshot(customer);
    // Recompute TCS and checks at issue time: other bills for this PAN may have been issued since the draft.
    const computedWithCompliance = await buildBill({
      body: {
        transactionType: invoice.transactionType,
        counterpartyType: invoice.counterpartyType,
        lines: invoice.items.map((i) => ({ currency: i.currency, instrument: i.instrument, foreignAmount: i.peAmount, rate: i.rate, per: i.per, commissionPercent: i.commissionPercent })),
        invoiceDate: invoice.invoiceDate,
        branchCode: invoice.branchCode,
        interStateSupply: invoice.interStateSupply,
        totalOtherCharges: invoice.totalOtherCharges,
        formA2: invoice.formA2,
        educationLoan: invoice.educationLoan,
        tcsExempt: invoice.tcs?.exempt,
        tcsExemptionRemarks: invoice.tcs?.exemptionRemarks,
        payment: invoice.payment,
        countryToVisit: invoice.countryToVisit
      },
      customer,
      // Price the draft in its own branch; permission to issue there is checked in issue().
      user: { ...req.user.toObject(), branchCode: invoice.branchCode },
      excludeId: invoice._id
    });
    const { compliance, ...computed } = computedWithCompliance;
    Object.assign(invoice, computed);
    await issue(invoice, req.user, compliance);

    await logAudit({ user: req.user, action: 'ISSUE_INVOICE', resourceType: 'Invoice', resourceId: invoice._id, details: { invoiceNumber: invoice.invoiceNumber }, req });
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
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return next(new AppError('Invoice not found', 404));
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
    await invoice.save();

    await logAudit({ user: req.user, action: 'REVERSE_INVOICE', resourceType: 'Invoice', resourceId: invoice._id, details: { invoiceNumber: invoice.invoiceNumber, reason }, req });
    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const cancelDraftInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return next(new AppError('Invoice not found', 404));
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
    const { q = '', status = '', fromDate = '', toDate = '', customerId = '', createdBy = '', page = 1, limit = 20 } = req.query;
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
    }
    if (status) filter.status = status;
    if (customerId) filter.customerId = customerId;
    if (fromDate || toDate) {
      filter.invoiceDate = {};
      if (fromDate) filter.invoiceDate.$gte = new Date(fromDate);
      if (toDate) filter.invoiceDate.$lte = new Date(toDate);
    }
    if (q.trim()) {
      const regex = new RegExp(q.trim(), 'i');
      filter.$or = [
        { invoiceNumber: regex },
        { 'customerSnapshot.fullName': regex },
        { 'customerSnapshot.panNumber': regex },
        { currencyCode: regex }
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [items, total] = await Promise.all([
      Invoice.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .populate('createdBy', 'name email role branchCode'),
      Invoice.countDocuments(filter)
    ]);

    res.json({ success: true, items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (err) {
    next(err);
  }
};

export const getInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customerId')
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
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [todayInvoices, pendingCount, recentInvoices, currencies, pendingKycCount] = await Promise.all([
      Invoice.find({ createdAt: { $gte: startOfToday } }),
      Invoice.countDocuments({ status: 'draft' }),
      Invoice.find().sort({ createdAt: -1 }).limit(6),
      CurrencyConfig.find({ isActive: true }).sort({ code: 1 }),
      Customer.countDocuments({ kycVerified: false })
    ]);

    const todayVolumeInr = todayInvoices.reduce((sum, inv) => sum + (inv.totalInvoiceValue || 0), 0);

    res.json({
      success: true,
      stats: {
        transactionsToday: todayInvoices.length,
        forexExchangedToday: todayVolumeInr,
        needsApproval: pendingCount,
        pendingKycCount
      },
      recentInvoices,
      currencies
    });
  } catch (err) {
    next(err);
  }
};
