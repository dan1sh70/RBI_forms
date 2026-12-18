import fs from 'fs';
import PdfDocument from '../models/PdfDocument.js';
import { AppError } from '../utils/AppError.js';
import { generateInvoicePdf } from '../services/pdfService.js';
import { branchFilter, findInvoiceFor } from '../services/branchScope.js';
import { logAudit } from '../services/auditService.js';

export const generateForInvoice = async (req, res, next) => {
  try {
    const invoice = await findInvoiceFor(req.user, req.params.invoiceId);

    const selectedForms = req.body?.selectedForms;
    const { docRecord } = await generateInvoicePdf({ invoice, user: req.user, selectedForms });
    invoice.pdfDocumentId = docRecord._id;
    await invoice.save();

    await logAudit({
      user: req.user,
      action: 'GENERATE_PDF',
      resourceType: 'PdfDocument',
      resourceId: docRecord._id,
      details: { invoiceNumber: invoice.invoiceNumber || 'DRAFT', validationStatus: docRecord.validationStatus },
      req
    });

    res.status(201).json({ success: true, document: docRecord });
  } catch (err) {
    next(err);
  }
};

export const listPdfDocuments = async (req, res, next) => {
  try {
    const items = await PdfDocument.find(branchFilter(req.user))
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('customerId', 'fullName panNumber')
      .populate('generatedBy', 'name');
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const streamPdfDocument = async (req, res, next) => {
  try {
    const doc = await PdfDocument.findOne({ _id: req.params.id, ...branchFilter(req.user) });
    if (!doc) return next(new AppError('PDF document not found', 404));
    // PDFs used to be stored by bill number alone, so two companies could share one file name.
    // If that happened to this one, make it again from its own bill rather than show the other's.
    const shared = await PdfDocument.collection.countDocuments({ storageKey: doc.storageKey, tenantId: { $ne: doc.tenantId } }, { limit: 1 });
    if (shared) {
      const invoice = await findInvoiceFor(req.user, doc.invoiceId);
      const { pdfBytes } = await generateInvoicePdf({ invoice, user: req.user });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${doc.fileName}"`);
      return res.end(Buffer.from(pdfBytes));
    }
    if (!fs.existsSync(doc.storageKey)) {
      return next(new AppError('PDF file missing from storage', 404));
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${doc.fileName}"`);
    fs.createReadStream(doc.storageKey).pipe(res);
  } catch (err) {
    next(err);
  }
};

// Send an issued bill's PDF to the customer by email or WhatsApp and keep a delivery log on the bill.
export const sendInvoice = async (req, res, next) => {
  try {
    const { channel, to: toRaw } = req.body || {};
    if (!['email', 'whatsapp'].includes(channel)) return next(new AppError('Choose email or WhatsApp', 400));
    const invoice = await findInvoiceFor(req.user, req.params.invoiceId);
    if (invoice.status !== 'issued') return next(new AppError('Only issued bills can be sent to the customer', 400));
    const to = String(toRaw || (channel === 'email' ? invoice.customerSnapshot?.email : invoice.customerSnapshot?.mobile) || '').trim();
    if (!to) return next(new AppError(`No ${channel === 'email' ? 'email address' : 'mobile number'} for this customer`, 400));

    const { deliveryStatus, sendInvoiceEmail, sendInvoiceWhatsApp } = await import('../services/deliveryService.js');
    const status = deliveryStatus()[channel];
    if (!status.configured) {
      return next(new AppError(`${channel === 'email' ? 'Email' : 'WhatsApp'} is not set up yet. Ask your administrator to add these settings to the server's .env file: ${status.missing.join(', ')}`, 503, { missingSettings: status.missing }));
    }

    const CompanySettings = (await import('../models/CompanySettings.js')).default;
    const company = (await CompanySettings.findOne()) || {};
    const { docRecord, pdfBytes } = await generateInvoicePdf({ invoice, user: req.user });
    invoice.pdfDocumentId = docRecord._id;
    const fileName = `${invoice.invoiceNumber.replace(/[/\\]/g, '-')}.pdf`;
    const entry = { channel, to, sentBy: req.user._id, at: new Date() };
    try {
      const sender = channel === 'email' ? sendInvoiceEmail : sendInvoiceWhatsApp;
      const r = await sender({ invoice, company, to, pdfBytes, fileName });
      Object.assign(entry, { status: 'sent', providerId: r.providerId });
    } catch (err) {
      Object.assign(entry, { status: 'failed', error: err.message });
    }
    invoice.deliveries.push(entry);
    await invoice.save();
    await logAudit({ user: req.user, action: 'SEND_INVOICE', resourceType: 'Invoice', resourceId: invoice._id, details: { channel, status: entry.status }, req });
    if (entry.status === 'failed') return next(new AppError(entry.error, 502));
    res.json({ success: true, delivery: entry });
  } catch (err) {
    next(err);
  }
};

// Which outside services are set up (no secrets returned).
export const integrationStatus = async (req, res, next) => {
  try {
    const { deliveryStatus } = await import('../services/deliveryService.js');
    const { einvoiceMode, missingIrpSettings } = await import('../services/einvoiceService.js');
    const mode = einvoiceMode();
    res.json({
      success: true,
      ...deliveryStatus(),
      einvoice: { mode, configured: mode !== 'irp' || missingIrpSettings().length === 0, missing: mode === 'irp' ? missingIrpSettings() : [] }
    });
  } catch (err) {
    next(err);
  }
};
