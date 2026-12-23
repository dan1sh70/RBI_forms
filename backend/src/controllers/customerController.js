import Customer from '../models/Customer.js';
import { AppError } from '../utils/AppError.js';
import { validateIndianPan, validateIndianPassport } from '../services/idValidity.js';
import { findCustomerByPan, searchCustomers } from '../services/customerService.js';
import { logAudit } from '../services/auditService.js';
import { branchFilter, customerFilter, findCustomerFor, linkCustomerToBranch, seesAllBranches } from '../services/branchScope.js';
import { isValidPan, ageOn } from '../services/forexCalc.js';
import { expiredIds, ymdOf } from '../services/idValidity.js';

// KYC checks for the Add New Pax screen. Returns a message, or null when the data is fine.
// `changed` lists the dated ID fields entered in this request; only those are refused when already
// expired, so an old record can still be edited (its bills are blocked until the ID is renewed).
const kycProblem = (c, changed = ['passportExpiryDate', 'otherIdValidTill']) => {
  if (c.panNumber !== undefined && !isValidPan(c.panNumber)) return 'Please enter a valid PAN (e.g. ABCDE1234F)';
  if (typeof c.payerPan === 'string') c.payerPan = c.payerPan.replace(/\s+/g, '').toUpperCase();
  if (c.payerPan && !isValidPan(c.payerPan)) return "Payer PAN must look like ABCDE1234F. Leave it empty if the pax pays.";
  if (c.mobile !== undefined && !/^[0-9]{10}$/.test(String(c.mobile).replace(/[\s-]/g, ''))) {
    return 'Mobile number must be exactly 10 digits';
  }
  if (c.dateOfBirth) {
    const age = ageOn(c.dateOfBirth);
    if (age === null || age < 0 || age > 120) return 'Please enter a valid date of birth';
  }
  if (c.passportIssueDate && c.passportExpiryDate && new Date(c.passportExpiryDate) <= new Date(c.passportIssueDate)) {
    return 'Passport expiry date must be after the issue date';
  }
  if (c.passportIssueDate && ymdOf(c.passportIssueDate) > ymdOf(new Date())) return 'Passport issue date cannot be in the future';
  const expired = expiredIds(c).find((x) => changed.includes(x.field));
  if (expired) return expired.message;
  if (c.pinCode && (c.country || 'India') === 'India' && !/^[1-9][0-9]{5}$/.test(c.pinCode)) return 'Please enter a 6-digit PIN code';
  if (c.tcsExempt && !String(c.tcsExemptionRemarks || '').trim()) return 'Give a remark for the TCS exemption';
  return null;
};

// Build the single-line address used on printed forms from the separate address fields.
const composeAddress = (c) =>
  [c.buildingFlat, c.streetName, c.location, c.city, c.state, c.pinCode, c.country]
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .join(', ');

// Fields the app sets itself, never the form.
const withoutSystemFields = ({ _id, tenantId, branchCodes, createdBy, updatedBy, ...rest } = {}) => rest;

// The full PAN finds a customer of any branch, because LRS and TCS limits run per PAN across the
// company. The customer then joins this branch's list, and the audit log records it.
export const lookupByPan = async (req, res, next) => {
  try {
    const { pan } = req.params;
    const customer = await findCustomerByPan(pan);
    if (!customer) {
      return res.json({ success: true, found: false, customer: null });
    }
    if (!seesAllBranches(req.user) && (await linkCustomerToBranch(customer._id, req.user.branchCode))) {
      await logAudit({ user: req.user, action: 'LINK_CUSTOMER_BRANCH', resourceType: 'Customer', resourceId: customer._id, details: { panNumber: customer.panNumber, branchCode: req.user.branchCode }, req });
    }
    res.json({ success: true, found: true, customer });
  } catch (err) {
    next(err);
  }
};

export const listCustomers = async (req, res, next) => {
  try {
    const { q = '', page = 1, limit = 20 } = req.query;
    const data = await searchCustomers({ q, page, limit, scope: customerFilter(req.user) });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

export const getCustomer = async (req, res, next) => {
  try {
    const customer = await findCustomerFor(req.user, req.params.id);
    res.json({ success: true, customer });
  } catch (err) {
    next(err);
  }
};

export const createCustomer = async (req, res, next) => {
  try {
    const panCheck = validateIndianPan(req.body.panNumber, req.body.fullName);
    if (!panCheck.valid) return next(new AppError(panCheck.reason, 400));
    const ppCheck = validateIndianPassport(req.body.passportNumber, req.body.passportExpiryDate);
    if (!ppCheck.valid) return next(new AppError(ppCheck.reason, 400));
    const payload = {
      ...withoutSystemFields(req.body),
      branchCodes: [req.user.branchCode],
      panNumber: String(req.body.panNumber || '').trim().toUpperCase(),
      createdBy: req.user._id,
      updatedBy: req.user._id
    };
    if (!payload.residentialAddress) payload.residentialAddress = composeAddress(payload);
    const problem = kycProblem(payload);
    if (problem) return next(new AppError(problem, 400));
    const customer = await Customer.create(payload);
    await logAudit({
      user: req.user,
      action: 'CREATE_CUSTOMER',
      resourceType: 'Customer',
      resourceId: customer._id,
      details: { panNumber: customer.panNumber, fullName: customer.fullName },
      req
    });
    res.status(201).json({ success: true, customer });
  } catch (err) {
    next(err);
  }
};

export const updateCustomer = async (req, res, next) => {
  try {
    const customer = await findCustomerFor(req.user, req.params.id);

    const updates = { ...withoutSystemFields(req.body), updatedBy: req.user._id };
    if (updates.panNumber) {
      updates.panNumber = String(updates.panNumber).trim().toUpperCase();
    }
    if (typeof updates.payerPan === 'string') updates.payerPan = updates.payerPan.replace(/\s+/g, '').toUpperCase();

    const sameDay = (a, b) => ymdOf(a) === ymdOf(b);
    const changedIds = ['passportExpiryDate', 'otherIdValidTill'].filter((f) => f in updates && !sameDay(updates[f], customer[f]));
    Object.assign(customer, updates);
    if (!customer.residentialAddress) customer.residentialAddress = composeAddress(customer);
    const problem = kycProblem(customer.toObject(), changedIds);
    if (problem) return next(new AppError(problem, 400));
    await customer.save();

    await logAudit({
      user: req.user,
      action: 'UPDATE_CUSTOMER',
      resourceType: 'Customer',
      resourceId: customer._id,
      details: { panNumber: customer.panNumber },
      req
    });

    res.json({ success: true, customer });
  } catch (err) {
    next(err);
  }
};

// Read a PAN card or passport photo page and return the KYC fields found (nothing is saved here).
export const scanKyc = async (req, res, next) => {
  try {
    const { image = '', docType = 'auto' } = req.body || {};
    const m = String(image).match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
    if (!m) return next(new AppError('Upload a PNG, JPG or WebP photo of the PAN card or passport', 400));
    const buffer = Buffer.from(m[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) return next(new AppError('Image is larger than 8 MB', 400));
    const { scanDocument } = await import('../services/kycScanService.js');
    const result = await scanDocument(buffer, ['pan', 'passport'].includes(docType) ? docType : 'auto');
    await logAudit({ user: req.user, action: 'KYC_SCAN', resourceType: 'Customer', details: { documentType: result.documentType, found: result.found }, req });
    res.json({ success: true, ...result, text: undefined });
  } catch (err) {
    next(err);
  }
};

// The customer's most recent bill (in a branch the user may see), so the counter can repeat it in one click.
export const lastBillForCustomer = async (req, res, next) => {
  try {
    const { default: Invoice } = await import('../models/Invoice.js');
    const inv = await Invoice.findOne({ customerId: req.params.id, ...branchFilter(req.user), status: { $in: ['issued', 'reversed', 'draft'] } })
      .sort({ invoiceDate: -1, createdAt: -1 })
      .select('invoiceNumber invoiceDate status transactionType counterpartyType items countryToVisit purposeOfVisit formA2 annexure payment paidByName paidByPan educationLoan entity totalInvoiceValue');
    res.json({ success: true, invoice: inv || null });
  } catch (err) {
    next(err);
  }
};
