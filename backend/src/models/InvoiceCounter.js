import mongoose from 'mongoose';

const invoiceCounterSchema = new mongoose.Schema(
  {
    financialYear: { type: String, required: true, unique: true, index: true },
    sequence: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export default mongoose.model('InvoiceCounter', invoiceCounterSchema);
