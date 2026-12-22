import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';
import { CASH_IN_CATEGORIES, CASH_OUT_CATEGORIES, EXPENSE_CATEGORIES, EXPENSE_MODES } from '../config/cashCategories.js';

// Money that moves without a bill: cash put in or taken out of the drawer, and the expenses of running
// the business. Entries are never edited or deleted, only cancelled with a reason, so the books keep a trail.
const cashEntrySchema = new mongoose.Schema(
  {
    voucherNo: { type: String, required: true },
    type: { type: String, enum: ['cash_in', 'cash_out', 'expense'], required: true },
    category: { type: String, enum: [...new Set([...CASH_IN_CATEGORIES, ...CASH_OUT_CATEGORIES, ...EXPENSE_CATEGORIES].map((c) => c.id))], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    mode: { type: String, enum: EXPENSE_MODES, default: 'Cash' }, // cash in / cash out is always Cash
    entryDate: { type: Date, required: true },
    party: { type: String, default: '', trim: true, maxlength: 120 },
    referenceNo: { type: String, default: '', trim: true, maxlength: 60 },
    note: { type: String, default: '', trim: true, maxlength: 300 },
    branchCode: { type: String, required: true, uppercase: true, trim: true },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
    cancelReason: { type: String, default: '' },
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

cashEntrySchema.index({ tenantId: 1, voucherNo: 1 }, { unique: true });
cashEntrySchema.index({ tenantId: 1, branchCode: 1, entryDate: 1 });
cashEntrySchema.plugin(tenantPlugin);

export default mongoose.model('CashEntry', cashEntrySchema);
