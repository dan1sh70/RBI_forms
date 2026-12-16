import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const tcsRuleSchema = new mongoose.Schema(
  {
    purposeGroup: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    rate: { type: Number, required: true, min: 0, max: 100 },
    threshold: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

tcsRuleSchema.index({ tenantId: 1, purposeGroup: 1 }, { unique: true });
tcsRuleSchema.plugin(tenantPlugin);

export default mongoose.model('TcsRule', tcsRuleSchema);
