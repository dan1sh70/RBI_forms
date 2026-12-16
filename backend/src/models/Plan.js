import mongoose from 'mongoose';

// A subscription plan the superadmin sells. Companies copy the limits when they are put on it,
// so a plan can change later without silently changing what existing customers have.
const planSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, default: '', trim: true },
    priceInr: { type: Number, default: 0, min: 0 },
    billingCycleMonths: { type: Number, default: 12, min: 1 },
    maxUsers: { type: Number, default: 5, min: 1 },
    maxBranches: { type: Number, default: 1, min: 1 },
    trialDays: { type: Number, default: 14, min: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('Plan', planSchema);
