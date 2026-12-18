import FormTemplate from '../models/FormTemplate.js';
import FormSubmission from '../models/FormSubmission.js';
import { AppError } from '../utils/AppError.js';
import { branchFilter, findCustomerFor, findInvoiceFor } from '../services/branchScope.js';
import { logAudit } from '../services/auditService.js';

export const listFormTemplates = async (req, res, next) => {
  try {
    const items = await FormTemplate.find().sort({ updatedAt: -1 });
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createFormTemplate = async (req, res, next) => {
  try {
    const slug =
      req.body.slug ||
      String(req.body.name || 'form')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') +
        '-' +
        Date.now().toString().slice(-4);

    const template = await FormTemplate.create({
      ...req.body,
      slug,
      createdBy: req.user._id
    });

    await logAudit({ user: req.user, action: 'CREATE_FORM_TEMPLATE', resourceType: 'FormTemplate', resourceId: template._id, req });
    res.status(201).json({ success: true, template });
  } catch (err) {
    next(err);
  }
};

export const updateFormTemplate = async (req, res, next) => {
  try {
    const template = await FormTemplate.findById(req.params.id);
    if (!template) return next(new AppError('Form template not found', 404));

    template.history.push({
      version: template.version,
      fields: template.fields,
      updatedAt: new Date(),
      updatedBy: req.user._id
    });

    template.name = req.body.name ?? template.name;
    template.description = req.body.description ?? template.description;
    template.fields = req.body.fields ?? template.fields;
    if (typeof req.body.isActive === 'boolean') template.isActive = req.body.isActive;
    template.version += 1;

    await template.save();
    await logAudit({ user: req.user, action: 'UPDATE_FORM_TEMPLATE', resourceType: 'FormTemplate', resourceId: template._id, req });
    res.json({ success: true, template });
  } catch (err) {
    next(err);
  }
};

export const listFormSubmissions = async (req, res, next) => {
  try {
    const items = await FormSubmission.find(branchFilter(req.user))
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('formTemplateId', 'name version')
      .populate('customerId', 'fullName panNumber')
      .populate('submittedBy', 'name');
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const createFormSubmission = async (req, res, next) => {
  try {
    const template = await FormTemplate.findById(req.body.formTemplateId);
    if (!template || !template.isActive) {
      return next(new AppError('Form template not found or inactive', 404));
    }

    if (req.body.customerId) await findCustomerFor(req.user, req.body.customerId);
    const invoice = req.body.invoiceId ? await findInvoiceFor(req.user, req.body.invoiceId) : null;
    const submission = await FormSubmission.create({
      formTemplateId: template._id,
      formVersion: template.version,
      customerId: req.body.customerId || undefined,
      invoiceId: req.body.invoiceId || undefined,
      data: req.body.data || {},
      branchCode: invoice?.branchCode || req.user.branchCode,
      submittedBy: req.user._id
    });

    await logAudit({ user: req.user, action: 'SUBMIT_FORM', resourceType: 'FormSubmission', resourceId: submission._id, req });
    res.status(201).json({ success: true, submission });
  } catch (err) {
    next(err);
  }
};
