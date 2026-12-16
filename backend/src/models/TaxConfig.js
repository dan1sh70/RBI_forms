import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const taxConfigSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    applicability: {
      type: String,
      enum: ['all', 'sale', 'purchase', 'manual'],
      default: 'all'
    },
    effectiveFrom: { type: Date, default: Date.now },
    effectiveTo: { type: Date },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

taxConfigSchema.index({ tenantId: 1, code: 1 }, { unique: true });
taxConfigSchema.plugin(tenantPlugin);

export default mongoose.model('TaxConfig', taxConfigSchema);
