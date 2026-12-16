import Organisation from '../models/Organisation.js';
import User from '../models/User.js';
import Invoice from '../models/Invoice.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import { assertWithinLimit } from '../services/tenantService.js';

export const listOrganisations = async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin' ? {} : { _id: req.user.organisationId };
    const orgs = await Organisation.find(filter).sort({ createdAt: -1 }).populate('ownerId', 'name email isActive');

    const orgIds = orgs.map((o) => o._id);
    const [empAgg, invAgg] = await Promise.all([
      User.aggregate([
        { $match: { organisationId: { $in: orgIds } } },
        { $group: { _id: '$organisationId', count: { $sum: 1 } } }
      ]),
      Invoice.aggregate([
        { $match: { organisationId: { $in: orgIds } } },
        {
          $group: {
            _id: '$organisationId',
            count: { $sum: 1 },
            totalVolumeInr: { $sum: '$totalInvoiceValue' }
          }
        }
      ])
    ]);

    const empMap = Object.fromEntries(empAgg.map((e) => [String(e._id), e.count]));
    const invMap = Object.fromEntries(invAgg.map((i) => [String(i._id), i]));

    const items = orgs.map((org) => {
      const id = String(org._id);
      return {
        ...org.toObject(),
        employeeCount: empMap[id] || 0,
        invoiceCount: invMap[id]?.count || 0,
        totalVolumeInr: invMap[id]?.totalVolumeInr || 0
      };
    });

    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisation = async (req, res, next) => {
  try {
    const { name, code, ownerName, ownerEmail, ownerPassword, rbiLicenseNo, gstinNo, address, contactNo } = req.body;
    if (!name || !code || !ownerName || !ownerEmail || !ownerPassword) {
      return next(new AppError('Name, code, owner name, owner email, and owner password are required', 400));
    }

    await assertWithinLimit('users');
    const existingUser = await User.findOne({ email: ownerEmail.toLowerCase() });
    if (existingUser) {
      return next(new AppError('A user with this owner email already exists', 409));
    }

    const org = await Organisation.create({
      name,
      code: code.toUpperCase(),
      ownerName,
      ownerEmail: ownerEmail.toLowerCase(),
      rbiLicenseNo,
      gstinNo,
      address,
      contactNo,
      createdBy: req.user._id
    });

    const owner = await User.create({
      name: ownerName,
      email: ownerEmail.toLowerCase(),
      password: ownerPassword,
      role: 'agency_admin',
      organisationId: org._id,
      branchCode: org.code
    });

    org.ownerId = owner._id;
    await org.save();

    await logAudit({
      user: req.user,
      action: 'CREATE_ORGANISATION',
      resourceType: 'Organisation',
      resourceId: org._id,
      details: { name: org.name, code: org.code, ownerEmail: owner.email },
      req
    });

    res.status(201).json({ success: true, organisation: org });
  } catch (err) {
    next(err);
  }
};

export const updateOrganisation = async (req, res, next) => {
  try {
    if (req.user.role !== 'admin' && String(req.user.organisationId) !== String(req.params.id)) {
      return next(new AppError('Access denied for this organisation', 403));
    }
    const updates = req.user.role === 'admin' ? req.body : { logoUrl: req.body.logoUrl };
    const org = await Organisation.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!org) return next(new AppError('Organisation not found', 404));
    res.json({ success: true, organisation: org });
  } catch (err) {
    next(err);
  }
};

export const listOrganisationEmployees = async (req, res, next) => {
  try {
    const orgId = req.params.id;
    if (req.user.role !== 'admin' && String(req.user.organisationId) !== String(orgId)) {
      return next(new AppError('Access denied for this organisation', 403));
    }

    const employees = await User.find({ organisationId: orgId }).sort({ createdAt: -1 });
    const empIds = employees.map((e) => e._id);
    const invCounts = await Invoice.aggregate([
      { $match: { createdBy: { $in: empIds } } },
      { $group: { _id: '$createdBy', count: { $sum: 1 }, totalVolumeInr: { $sum: '$totalInvoiceValue' } } }
    ]);
    const countMap = Object.fromEntries(invCounts.map((c) => [String(c._id), c]));

    const items = employees.map((e) => ({
      ...e.toObject(),
      invoiceCount: countMap[String(e._id)]?.count || 0,
      totalVolumeInr: countMap[String(e._id)]?.totalVolumeInr || 0
    }));

    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationEmployee = async (req, res, next) => {
  try {
    const orgId = req.params.id;
    if (req.user.role !== 'admin' && String(req.user.organisationId) !== String(orgId)) {
      return next(new AppError('Access denied for this organisation', 403));
    }

    const org = await Organisation.findById(orgId);
    if (!org) return next(new AppError('Organisation not found', 404));

    const { name, email, password, role = 'staff' } = req.body;
    await assertWithinLimit('users');
    const employee = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: role === 'vendor' ? 'vendor' : 'staff',
      organisationId: org._id,
      branchCode: org.code
    });

    await logAudit({
      user: req.user,
      action: 'CREATE_ORG_EMPLOYEE',
      resourceType: 'User',
      resourceId: employee._id,
      details: { organisationId: org._id, email: employee.email },
      req
    });

    res.status(201).json({
      success: true,
      employee: {
        _id: employee._id,
        name: employee.name,
        email: employee.email,
        role: employee.role,
        branchCode: employee.branchCode,
        isActive: employee.isActive
      }
    });
  } catch (err) {
    next(err);
  }
};
