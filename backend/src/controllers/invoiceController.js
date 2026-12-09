import Invoice from '../models/Invoice.js';
import Customer from '../models/Customer.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import { AppError } from '../utils/AppError.js';
import { getFinancialYear, generateNextInvoiceNumber } from '../services/invoiceNumberService.js';
import { calculateTaxesForInvoice } from '../services/taxService.js';
import { amountToIndianWords } from '../utils/numberToWords.js';
import { logAudit } from '../services/auditService.js';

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

export const createInvoice = async (req, res, next) => {
  try {
    const {
      customerId,
      currencyCode,
      foreignAmount,
      exchangeRate,
      exchangeRateDate,
      transactionType = 'Sale',
      selectedTaxCodes = null,
      totalOtherCharges = 0,
      issueImmediately = false,
      ...rest
    } = req.body;

    const customer = await Customer.findById(customerId);
    if (!customer) return next(new AppError('Customer not found', 404));

    const rate = Number(exchangeRate);
    const fxAmt = Number(foreignAmount);
    if (!rate || rate <= 0 || !fxAmt || fxAmt <= 0) {
      return next(new AppError('Valid foreign amount and exchange rate are required', 400));
    }

    const baseAmount = Number((fxAmt * rate).toFixed(2));
    const { taxLines, totalTaxes } = await calculateTaxesForInvoice({
      baseAmount,
      transactionType,
      selectedTaxCodes
    });

    const otherCharges = Number(totalOtherCharges || 0);
    const rawTotal = baseAmount + totalTaxes + otherCharges;
    const roundedTotal = Math.round(rawTotal);
    const roundOff = Number((roundedTotal - rawTotal).toFixed(2));

    const invoiceDate = rest.invoiceDate ? new Date(rest.invoiceDate) : new Date();
    let financialYear = getFinancialYear(invoiceDate);
    let invoiceNumber = undefined;
    let status = 'draft';
    let issuedBy = undefined;
    let issuedAt = undefined;

    if (issueImmediately) {
      const seq = await generateNextInvoiceNumber(invoiceDate);
      financialYear = seq.financialYear;
      invoiceNumber = seq.invoiceNumber;
      status = 'issued';
      issuedBy = req.user._id;
      issuedAt = new Date();
    }

    const items = rest.items?.length
      ? rest.items
      : [
          {
            srNo: 1,
            currency: currencyCode.toUpperCase(),
            si: transactionType === 'Sale' ? 'S' : 'P',
            peAmount: fxAmt,
            rate,
            per: 1,
            taxableValue: baseAmount,
            amount: baseAmount
          }
        ];

    const invoice = await Invoice.create({
      ...rest,
      invoiceNumber,
      financialYear,
      invoiceDate,
      status,
      transactionType,
      customerId: customer._id,
      customerSnapshot: buildCustomerSnapshot(customer),
      currencyCode: currencyCode.toUpperCase(),
      foreignAmount: fxAmt,
      exchangeRate: rate,
      exchangeRateDate: exchangeRateDate ? new Date(exchangeRateDate) : new Date(),
      baseAmount,
      items,
      taxes: taxLines,
      totalTaxes,
      totalOtherCharges: otherCharges,
      roundOff,
      totalInvoiceValue: roundedTotal,
      totalInvoiceValueInWords: amountToIndianWords(roundedTotal),
      createdBy: req.user._id,
      issuedBy,
      issuedAt
    });

    await logAudit({
      user: req.user,
      action: issueImmediately ? 'ISSUE_INVOICE' : 'CREATE_DRAFT_INVOICE',
      resourceType: 'Invoice',
      resourceId: invoice._id,
      details: { invoiceNumber: invoice.invoiceNumber || 'DRAFT', totalInvoiceValue: roundedTotal },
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
      return next(new AppError('Issued or cancelled invoices cannot be edited', 400));
    }

    const rate = Number(req.body.exchangeRate ?? invoice.exchangeRate);
    const fxAmt = Number(req.body.foreignAmount ?? invoice.foreignAmount);
    const transactionType = req.body.transactionType ?? invoice.transactionType;
    const baseAmount = Number((fxAmt * rate).toFixed(2));

    const { taxLines, totalTaxes } = await calculateTaxesForInvoice({
      baseAmount,
      transactionType,
      selectedTaxCodes: req.body.selectedTaxCodes ?? null
    });

    const otherCharges = Number(req.body.totalOtherCharges ?? invoice.totalOtherCharges ?? 0);
    const rawTotal = baseAmount + totalTaxes + otherCharges;
    const roundedTotal = Math.round(rawTotal);
    const roundOff = Number((roundedTotal - rawTotal).toFixed(2));

    Object.assign(invoice, req.body, {
      foreignAmount: fxAmt,
      exchangeRate: rate,
      baseAmount,
      taxes: taxLines,
      totalTaxes,
      totalOtherCharges: otherCharges,
      roundOff,
      totalInvoiceValue: roundedTotal,
      totalInvoiceValueInWords: amountToIndianWords(roundedTotal)
    });

    await invoice.save();
    await logAudit({
      user: req.user,
      action: 'UPDATE_DRAFT_INVOICE',
      resourceType: 'Invoice',
      resourceId: invoice._id,
      req
    });

    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const issueInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) return next(new AppError('Invoice not found', 404));
    if (invoice.status === 'issued') {
      return res.json({ success: true, invoice });
    }
    if (invoice.status === 'cancelled') {
      return next(new AppError('Cancelled invoice cannot be issued', 400));
    }

    const customer = await Customer.findById(invoice.customerId);
    if (customer) {
      invoice.customerSnapshot = buildCustomerSnapshot(customer);
    }

    const { financialYear, invoiceNumber } = await generateNextInvoiceNumber(invoice.invoiceDate);
    invoice.financialYear = financialYear;
    invoice.invoiceNumber = invoiceNumber;
    invoice.status = 'issued';
    invoice.issuedBy = req.user._id;
    invoice.issuedAt = new Date();
    await invoice.save();

    await logAudit({
      user: req.user,
      action: 'ISSUE_INVOICE',
      resourceType: 'Invoice',
      resourceId: invoice._id,
      details: { invoiceNumber },
      req
    });

    res.json({ success: true, invoice });
  } catch (err) {
    next(err);
  }
};

export const listInvoices = async (req, res, next) => {
  try {
    const { q = '', status = '', fromDate = '', toDate = '', customerId = '', createdBy = '', page = 1, limit = 20 } = req.query;
    const filter = {};
    if (req.user.role !== 'admin') {
      filter.createdBy = req.user._id;
    } else if (createdBy) {
      filter.createdBy = createdBy;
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
