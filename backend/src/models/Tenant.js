import mongoose from 'mongoose';

const DAY = 24 * 60 * 60 * 1000;

const renewalSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    byName: { type: String, default: '' },
    kind: { type: String, enum: ['trial', 'renewal', 'change', 'manual'], default: 'renewal' },
    planName: { type: String, default: '' },
    fromDate: { type: Date },
    toDate: { type: Date },
    amountInr: { type: Number, default: 0 },
    reference: { type: String, default: '' },
    note: { type: String, default: '' }
  },
  { _id: true }
);

// A customer company that uses HoldOnn. All of its data carries its id (see tenancy/tenantPlugin.js).
const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: [/^[A-Z0-9-]{2,16}$/, 'Company code: 2-16 letters, digits or dashes'] },
    contactName: { type: String, default: '', trim: true },
    contactEmail: { type: String, default: '', lowercase: true, trim: true },
    contactPhone: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    gstinNo: { type: String, default: '', trim: true, uppercase: true },
    // suspended: blocked by the superadmin whatever the subscription says
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    suspendedReason: { type: String, default: '' },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },
    planName: { type: String, default: '' },
    subscription: {
      // trial or paid; the end date decides whether it has run out
      type: { type: String, enum: ['trial', 'paid'], default: 'trial' },
      startDate: { type: Date, default: Date.now },
      endDate: { type: Date, default: null } // null = never expires
    },
    limits: {
      maxUsers: { type: Number, default: 5, min: 1 },
      maxBranches: { type: Number, default: 1, min: 1 },
      maxUsersPerBranch: { type: Number, default: 0, min: 0 } // custom plans; 0 = no limit per branch
    },
    customPriceInr: { type: Number, default: 0, min: 0 }, // agreed price of a custom plan
    renewals: { type: [renewalSchema], default: [] },
    notes: { type: String, default: '' },
    isDefault: { type: Boolean, default: false }, // the company the pre-existing data was moved into
    // Companies made before new ones started blank lack this in the database; startup clears their demo details once, then sets it.
    demoDetailsCleared: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

/**
 * Where the company stands right now:
 * suspended (blocked by us) > expired (end date passed) > trial > active.
 */
export const accessOf = (tenant, now = new Date()) => {
  if (!tenant) return { state: 'missing', blocked: true, daysLeft: null };
  const end = tenant.subscription?.endDate ? new Date(tenant.subscription.endDate) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - now.getTime()) / DAY) : null;
  if (tenant.status === 'suspended') return { state: 'suspended', blocked: true, daysLeft };
  if (end && end.getTime() < now.getTime()) return { state: 'expired', blocked: true, daysLeft };
  return { state: tenant.subscription?.type === 'trial' ? 'trial' : 'active', blocked: false, daysLeft };
};

export default mongoose.model('Tenant', tenantSchema);
