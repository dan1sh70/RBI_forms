import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';
import crypto from 'crypto';

const organisationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true, index: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    ownerName: { type: String, required: true, trim: true },
    ownerEmail: { type: String, required: true, lowercase: true, trim: true },
    rbiLicenseNo: { type: String, default: '', trim: true },
    gstinNo: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    contactNo: { type: String, default: '', trim: true },
    logoUrl: { type: String, default: '' },
    shareToken: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(12).toString('hex')
    },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

organisationSchema.index({ tenantId: 1, code: 1 }, { unique: true });
organisationSchema.plugin(tenantPlugin);

export default mongoose.model('Organisation', organisationSchema);
