import Organisation from '../models/Organisation.js';
import Branch from '../models/Branch.js';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import Invoice from '../models/Invoice.js';
import { AppError } from '../utils/AppError.js';
import { paging, pageMeta } from '../utils/paging.js';
import { assertUserSeat } from '../services/tenantService.js';
import { normaliseLogo } from './configController.js';
import { audit, findTenant, oid, strongEnough } from './platformController.js';

// Organisations (agencies) inside a company. Only superadmins manage them (see platformRoutes.js),
// so nothing here runs inside a company's context: the company id is always set by hand.

const findOrganisation = async (id) => {
  const org = await Organisation.findById(oid(id));
  if (!org) throw new AppError('Organisation not found', 404);
  return { org, tenant: await findTenant(org.tenantId) };
};

const cleanEmail = async (value) => {
  const email = String(value || '').trim().toLowerCase();
  if (await User.exists({ email })) throw new AppError(`${email} already has a HoldOnn login`, 409);
  return email;
};

const byId = (rows) => Object.fromEntries(rows.map((r) => [String(r._id), r]));

export const listOrganisations = async (req, res, next) => {
  try {
    const { q = '', tenantId = '' } = req.query;
    const filter = {};
    if (tenantId) filter.tenantId = oid(tenantId);
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { ownerName: rx }, { ownerEmail: rx }];
    }
    const pg = paging(req.query, 10);
    const [orgs, total] = await Promise.all([
      Organisation.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pg.skip).limit(pg.limit).lean(),
      Organisation.countDocuments(filter)
    ]);
    const ids = orgs.map((o) => o._id);
    const [tenants, employees, invoices] = await Promise.all([
      Tenant.find({ _id: { $in: orgs.map((o) => o.tenantId) } }).select('name code').lean(),
      User.aggregate([{ $match: { organisationId: { $in: ids } } }, { $group: { _id: '$organisationId', n: { $sum: 1 } } }]),
      Invoice.aggregate([
        { $match: { organisationId: { $in: ids } } },
        { $group: { _id: '$organisationId', n: { $sum: 1 }, volume: { $sum: '$totalInvoiceValue' } } }
      ])
    ]);
    const [t, e, i] = [byId(tenants), byId(employees), byId(invoices)];
    const items = orgs.map((org) => ({
      ...org,
      company: t[String(org.tenantId)] || null,
      employeeCount: e[String(org._id)]?.n || 0,
      invoiceCount: i[String(org._id)]?.n || 0,
      totalVolumeInr: i[String(org._id)]?.volume || 0
    }));
    res.json({ success: true, items, ...pageMeta(total, pg) });
  } catch (err) {
    next(err);
  }
};

export const listOrganisationBranches = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const filter = org.tenantId ? { tenantId: org.tenantId } : {};
    const items = await Branch.find(filter).sort({ code: 1 });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationBranch = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const { code, name, address = '', stateCode = '', gstin = '' } = req.body;
    if (!code || !name) return next(new AppError('Branch code and name are required', 400));
    const branch = await Branch.create({
      code: code.toUpperCase().trim(),
      name: name.trim(),
      address,
      stateCode,
      gstin,
      ...(org.tenantId ? { tenantId: org.tenantId } : {})
    });
    res.status(201).json({ success: true, branch });
  } catch (err) {
    next(err);
  }
};

export const createOrganisation = async (req, res, next) => {
  let org;
  try {
    const b = req.body || {};
    const required = { tenantId: 'Company', name: 'Organisation name', code: 'Agency code', ownerName: 'Owner name', ownerEmail: 'Owner email', ownerPassword: 'Owner password' };
    for (const [k, label] of Object.entries(required)) if (!String(b[k] || '').trim()) return next(new AppError(`${label} is required`, 400));
    if (!strongEnough(b.ownerPassword)) return next(new AppError('Owner password must be at least 8 characters', 400));
    const tenant = await findTenant(b.tenantId);
    const code = String(b.code).trim().toUpperCase();
    if (await Organisation.exists({ tenantId: tenant._id, code })) return next(new AppError(`${tenant.name} already has an organisation with code ${code}`, 409));
    const ownerEmail = await cleanEmail(b.ownerEmail);
    await assertUserSeat(code, { tenantId: tenant._id, who: 'platform' });

    org = await Organisation.create({
      tenantId: tenant._id,
      name: b.name,
      code,
      ownerName: b.ownerName,
      ownerEmail,
      rbiLicenseNo: b.rbiLicenseNo,
      gstinNo: b.gstinNo,
      address: b.address,
      contactNo: b.contactNo,
      createdBy: req.user._id
    });
    const owner = await User.create({
      tenantId: tenant._id,
      name: b.ownerName,
      email: ownerEmail,
      password: b.ownerPassword,
      mustChangePassword: true,
      role: 'agency_admin',
      organisationId: org._id,
      branchCode: code
    });
    org.ownerId = owner._id;
    await org.save();
    await audit(req, 'CREATE_ORGANISATION', tenant, { organisation: org.name, code, email: ownerEmail });
    res.status(201).json({ success: true, organisation: org });
  } catch (err) {
    // Don't leave an organisation without its owner behind.
    if (org?._id && !org.ownerId) await Organisation.deleteOne({ _id: org._id }).catch(() => {});
    next(err);
  }
};

export const listOrganisationBranches = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const filter = org.tenantId ? { tenantId: org.tenantId } : {};
    const items = await Branch.find(filter).sort({ code: 1 });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationBranch = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const { code, name, address = '', stateCode = '', gstin = '' } = req.body;
    if (!code || !name) return next(new AppError('Branch code and name are required', 400));
    const branch = await Branch.create({
      code: code.toUpperCase().trim(),
      name: name.trim(),
      address,
      stateCode,
      gstin,
      ...(org.tenantId ? { tenantId: org.tenantId } : {})
    });
    res.status(201).json({ success: true, branch });
  } catch (err) {
    next(err);
  }
};

const EDITABLE = ['name', 'rbiLicenseNo', 'gstinNo', 'address', 'contactNo'];

export const updateOrganisation = async (req, res, next) => {
  try {
    const { org, tenant } = await findOrganisation(req.params.id);
    const changed = EDITABLE.filter((k) => req.body[k] !== undefined);
    for (const k of changed) org[k] = req.body[k];
    if (req.body.logoUrl !== undefined) {
      org.logoUrl = await normaliseLogo(req.body.logoUrl);
      changed.push('logo');
    }
    await org.save();
    await audit(req, 'UPDATE_ORGANISATION', tenant, { organisation: org.name, changed });
    res.json({ success: true, organisation: org });
  } catch (err) {
    next(err);
  }
};

export const listOrganisationBranches = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const filter = org.tenantId ? { tenantId: org.tenantId } : {};
    const items = await Branch.find(filter).sort({ code: 1 });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationBranch = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const { code, name, address = '', stateCode = '', gstin = '' } = req.body;
    if (!code || !name) return next(new AppError('Branch code and name are required', 400));
    const branch = await Branch.create({
      code: code.toUpperCase().trim(),
      name: name.trim(),
      address,
      stateCode,
      gstin,
      ...(org.tenantId ? { tenantId: org.tenantId } : {})
    });
    res.status(201).json({ success: true, branch });
  } catch (err) {
    next(err);
  }
};

export const listOrganisationEmployees = async (req, res, next) => {
  try {
    const { org } = await findOrganisation(req.params.id);
    const employees = await User.find({ tenantId: org.tenantId, organisationId: org._id }).sort({ createdAt: -1 }).select('name email role isActive lastLoginAt').lean();
    const counts = byId(
      await Invoice.aggregate([
        { $match: { tenantId: org.tenantId, createdBy: { $in: employees.map((e) => e._id) } } },
        { $group: { _id: '$createdBy', n: { $sum: 1 }, volume: { $sum: '$totalInvoiceValue' } } }
      ])
    );
    res.json({
      success: true,
      items: employees.map((e) => ({ ...e, invoiceCount: counts[String(e._id)]?.n || 0, totalVolumeInr: counts[String(e._id)]?.volume || 0 }))
    });
  } catch (err) {
    next(err);
  }
};

export const listOrganisationBranches = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const filter = org.tenantId ? { tenantId: org.tenantId } : {};
    const items = await Branch.find(filter).sort({ code: 1 });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationBranch = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const { code, name, address = '', stateCode = '', gstin = '' } = req.body;
    if (!code || !name) return next(new AppError('Branch code and name are required', 400));
    const branch = await Branch.create({
      code: code.toUpperCase().trim(),
      name: name.trim(),
      address,
      stateCode,
      gstin,
      ...(org.tenantId ? { tenantId: org.tenantId } : {})
    });
    res.status(201).json({ success: true, branch });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationEmployee = async (req, res, next) => {
  try {
    const { org, tenant } = await findOrganisation(req.params.id);
    const { name, email, password, role } = req.body || {};
    if (!name || !email || !password) return next(new AppError('Name, email and password are required', 400));
    if (!strongEnough(password)) return next(new AppError('Password must be at least 8 characters', 400));
    const loginEmail = await cleanEmail(email);
    await assertUserSeat(org.code, { tenantId: tenant._id, who: 'platform' });
    const employee = await User.create({
      tenantId: tenant._id,
      name,
      email: loginEmail,
      password,
      mustChangePassword: true,
      role: role === 'vendor' ? 'vendor' : 'staff',
      organisationId: org._id,
      branchCode: org.code
    });
    await audit(req, 'CREATE_ORG_EMPLOYEE', tenant, { organisation: org.name, email: employee.email, role: employee.role });
    res.status(201).json({ success: true, employee: { _id: employee._id, name: employee.name, email: employee.email, role: employee.role } });
  } catch (err) {
    next(err);
  }
};

export const listOrganisationBranches = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const filter = org.tenantId ? { tenantId: org.tenantId } : {};
    const items = await Branch.find(filter).sort({ code: 1 });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createOrganisationBranch = async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.params.id);
    if (!org) return next(new AppError('Organisation not found', 404));
    const { code, name, address = '', stateCode = '', gstin = '' } = req.body;
    if (!code || !name) return next(new AppError('Branch code and name are required', 400));
    const branch = await Branch.create({
      code: code.toUpperCase().trim(),
      name: name.trim(),
      address,
      stateCode,
      gstin,
      ...(org.tenantId ? { tenantId: org.tenantId } : {})
    });
    res.status(201).json({ success: true, branch });
  } catch (err) {
    next(err);
  }
};
