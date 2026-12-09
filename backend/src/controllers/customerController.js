import Customer from '../models/Customer.js';
import { AppError } from '../utils/AppError.js';
import { findCustomerByPan, searchCustomers } from '../services/customerService.js';
import { logAudit } from '../services/auditService.js';
import { isValidPan, ageOn } from '../services/forexCalc.js';

// KYC checks for the Add New Pax screen. Returns a message, or null when the data is fine.
const kycProblem = (c) => {
  if (c.panNumber !== undefined && !isValidPan(c.panNumber)) return 'Please enter a valid PAN (e.g. ABCDE1234F)';
  if (c.payerPan && !isValidPan(c.payerPan)) return "Please enter a valid payer's PAN";
  if (c.mobile !== undefined && !/^[6-9][0-9]{9}$|^\+?[0-9]{8,15}$/.test(String(c.mobile).replace(/[\s-]/g, ''))) {
    return 'Please enter a valid mobile number';
  }
  if (c.dateOfBirth) {
    const age = ageOn(c.dateOfBirth);
    if (age === null || age < 0 || age > 120) return 'Please enter a valid date of birth';
  }
  if (c.passportIssueDate && c.passportExpiryDate && new Date(c.passportExpiryDate) <= new Date(c.passportIssueDate)) {
    return 'Passport expiry date must be after the issue date';
  }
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

export const lookupByPan = async (req, res, next) => {
  try {
    const { pan } = req.params;
    const customer = await findCustomerByPan(pan);
    if (!customer) {
      return res.json({ success: true, found: false, customer: null });
    }
    res.json({ success: true, found: true, customer });
  } catch (err) {
    next(err);
  }
};

export const listCustomers = async (req, res, next) => {
  try {
    const { q = '', page = 1, limit = 20 } = req.query;
    const data = await searchCustomers({ q, page, limit });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
};

export const getCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return next(new AppError('Customer not found', 404));
    res.json({ success: true, customer });
  } catch (err) {
    next(err);
  }
};

export const createCustomer = async (req, res, next) => {
  try {
    const payload = {
      ...req.body,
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
    const customer = await Customer.findById(req.params.id);
    if (!customer) return next(new AppError('Customer not found', 404));

    const updates = { ...req.body, updatedBy: req.user._id };
    if (updates.panNumber) {
      updates.panNumber = String(updates.panNumber).trim().toUpperCase();
    }

    Object.assign(customer, updates);
    if (!customer.residentialAddress) customer.residentialAddress = composeAddress(customer);
    const problem = kycProblem(customer.toObject());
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
