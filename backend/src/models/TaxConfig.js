import mongoose from 'mongoose';

const taxConfigSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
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

export default mongoose.model('TaxConfig', taxConfigSchema);
