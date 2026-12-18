import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const customerSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, index: true },
    panNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
      match: [/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN format']
    },
    email: { type: String, trim: true, lowercase: true, default: '' },
    mobile: { type: String, required: true, trim: true },
    nationality: { type: String, default: 'Indian', trim: true },
    residentialAddress: { type: String, required: true, trim: true },
    residentialStatus: { type: String, default: 'Resident Indian', trim: true },
    passportNumber: { type: String, trim: true, uppercase: true, default: '' },
    passportIssueDate: { type: Date },
    passportExpiryDate: { type: Date },
    passportPlaceOfIssue: { type: String, trim: true, default: '' },
    stateCode: { type: String, trim: true, default: '' },
    gstinUin: { type: String, trim: true, uppercase: true, default: '' },
    // Full traveller (pax) KYC, matching the current software's Add New Pax screen
    dateOfBirth: { type: Date },
    occupation: { type: String, trim: true, default: '' },
    buildingFlat: { type: String, trim: true, default: '' },
    streetName: { type: String, trim: true, default: '' },
    location: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    country: { type: String, trim: true, default: 'India' },
    pinCode: { type: String, trim: true, default: '' },
    otherIdType: { type: String, trim: true, default: '' },
    otherIdNumber: { type: String, trim: true, uppercase: true, default: '' },
    otherIdValidTill: { type: Date },
    payerPan: { type: String, trim: true, uppercase: true, default: '' },
    payerName: { type: String, trim: true, default: '' },
    payerRelation: { type: String, trim: true, default: '' },
    aadhaarSeedingStatus: { type: String, enum: ['unknown', 'seeded', 'not_seeded'], default: 'unknown' },
    tcsExempt: { type: Boolean, default: false },
    tcsExemptionRemarks: { type: String, trim: true, default: '' },
    riskCategory: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'LOW' },
    kycVerified: { type: Boolean, default: false },
    // Branches that serve this customer; their staff see the customer in their list.
    branchCodes: { type: [String], default: undefined, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

customerSchema.index({ tenantId: 1, panNumber: 1 }, { unique: true });
customerSchema.plugin(tenantPlugin);

export default mongoose.model('Customer', customerSchema);
