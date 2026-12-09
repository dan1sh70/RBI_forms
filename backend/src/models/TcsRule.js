import mongoose from 'mongoose';

const tcsRuleSchema = new mongoose.Schema(
  {
    purposeGroup: { type: String, required: true, unique: true, trim: true },
    label: { type: String, required: true, trim: true },
    rate: { type: Number, required: true, min: 0, max: 100 },
    threshold: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('TcsRule', tcsRuleSchema);
