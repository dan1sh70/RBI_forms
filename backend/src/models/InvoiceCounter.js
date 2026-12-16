import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const invoiceCounterSchema = new mongoose.Schema(
  {
    financialYear: { type: String, required: true, index: true },
    sequence: { type: Number, default: 0 }
  },
  { timestamps: true }
);

invoiceCounterSchema.index({ tenantId: 1, financialYear: 1 }, { unique: true });
invoiceCounterSchema.plugin(tenantPlugin);

export default mongoose.model('InvoiceCounter', invoiceCounterSchema);
