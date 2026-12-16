import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const branchSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true, match: [/^[A-Z0-9-]{2,12}$/, 'Branch code: 2-12 letters, digits or dashes'] },
    name: { type: String, required: true, trim: true },
    address: { type: String, default: '', trim: true },
    stateCode: { type: String, default: '', trim: true },
    gstinNo: { type: String, default: '', trim: true, uppercase: true },
    counters: { type: [String], default: ['C1'] },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

branchSchema.index({ tenantId: 1, code: 1 }, { unique: true });
branchSchema.plugin(tenantPlugin);

export default mongoose.model('Branch', branchSchema);
