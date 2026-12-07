import fs from 'fs';
import Invoice from '../models/Invoice.js';
import PdfDocument from '../models/PdfDocument.js';
import { AppError } from '../utils/AppError.js';
import { generateInvoicePdf } from '../services/pdfService.js';
import { logAudit } from '../services/auditService.js';

export const generateForInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.invoiceId);
    if (!invoice) return next(new AppError('Invoice not found', 404));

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
    const items = await PdfDocument.find()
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
    const doc = await PdfDocument.findById(req.params.id);
    if (!doc) return next(new AppError('PDF document not found', 404));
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
