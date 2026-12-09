import mongoose from 'mongoose';

// A closed financial year (e.g. "2025-26"). Nothing dated in it can be issued, reversed or moved.
const fyLockSchema = new mongoose.Schema(
  {
    financialYear: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}$/ },
    lockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    lockedAt: { type: Date, default: Date.now },
    remarks: { type: String, default: '' }
  },
  { timestamps: true }
);

export default mongoose.model('FinancialYearLock', fyLockSchema);
