import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const pdfDocumentSchema = new mongoose.Schema(
  {
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    invoiceNumber: { type: String, required: true, index: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' }, // empty for corporate bills (see invoiceId)
    fileName: { type: String, required: true },
    storageKey: { type: String, required: true },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, default: 'application/pdf' },
    pageCount: { type: Number, default: 4 },
    validationStatus: {
      type: String,
      enum: ['passed', 'failed'],
      default: 'passed'
    },
    validationReport: {
      dimensionsValid: Boolean,
      overflowWarnings: [String],
      missingFields: [String]
    },
    branchCode: { type: String, uppercase: true, trim: true, index: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

pdfDocumentSchema.plugin(tenantPlugin);

export default mongoose.model('PdfDocument', pdfDocumentSchema);
