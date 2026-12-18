import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const paymentSchema = new mongoose.Schema(
  {
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    amount: { type: Number, required: true, min: 0 },
    paymentMode: {
      type: String,
      enum: ['Cash', 'Cheque/DD', 'Bank Transfer', 'Card', 'UPI'],
      required: true
    },
    referenceNo: { type: String, default: '' },
    bankName: { type: String, default: '' },
    paymentDate: { type: Date, default: Date.now },
    status: { type: String, enum: ['pending', 'completed', 'failed', 'refunded'], default: 'completed' },
    notes: { type: String, default: '' },
    branchCode: { type: String, uppercase: true, trim: true, index: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

paymentSchema.plugin(tenantPlugin);

export default mongoose.model('Payment', paymentSchema);
