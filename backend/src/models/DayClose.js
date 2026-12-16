import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

// A branch's business day that has been closed. Nothing dated that day can be issued,
// reversed or posted to stock until an admin reopens it.
const dayCloseSchema = new mongoose.Schema(
  {
    branchCode: { type: String, required: true, uppercase: true, trim: true },
    businessDate: { type: String, required: true }, // YYYY-MM-DD, Indian date
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    closedAt: { type: Date, default: Date.now },
    closingBalances: [{ currencyCode: String, instrument: String, balance: Number }],
    remarks: { type: String, default: '' }
  },
  { timestamps: true }
);

dayCloseSchema.index({ tenantId: 1, branchCode: 1, businessDate: 1 }, { unique: true });

dayCloseSchema.plugin(tenantPlugin);

export default mongoose.model('DayClose', dayCloseSchema);
