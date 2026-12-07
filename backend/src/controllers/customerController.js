import Customer from '../models/Customer.js';
import { AppError } from '../utils/AppError.js';
import { findCustomerByPan, searchCustomers } from '../services/customerService.js';
import { logAudit } from '../services/auditService.js';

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
