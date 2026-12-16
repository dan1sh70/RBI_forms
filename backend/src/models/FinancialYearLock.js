import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

// A closed financial year (e.g. "2025-26"). Nothing dated in it can be issued, reversed or moved.
const fyLockSchema = new mongoose.Schema(
  {
    financialYear: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    lockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    lockedAt: { type: Date, default: Date.now },
    remarks: { type: String, default: '' }
  },
  { timestamps: true }
);

fyLockSchema.index({ tenantId: 1, financialYear: 1 }, { unique: true });
fyLockSchema.plugin(tenantPlugin);

export default mongoose.model('FinancialYearLock', fyLockSchema);
