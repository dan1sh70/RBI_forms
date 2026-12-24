import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: { type: String, enum: ['superadmin', 'admin', 'agency_admin', 'manager', 'staff', 'vendor', 'ca'], default: 'vendor', index: true },
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', default: null, index: true },
    // The branch the user is working in right now. Bills, stock moves and reports use it.
    branchCode: { type: String, default: 'HO-01', trim: true, uppercase: true },
    // Branches the user may switch to (their home branch is always allowed). Admins may use any.
    allowedBranches: { type: [String], default: [] },
    counterCode: { type: String, default: 'C1', trim: true, uppercase: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
    // --- Sign-in security (see services/accountSecurity.js) ---
    // Set when someone else chose the password: the user must pick their own before anything else.
    mustChangePassword: { type: Boolean, default: false },
    // Part of every login; raising it signs the user out on all devices.
    tokenVersion: { type: Number, default: 0 },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    resetTokenHash: { type: String, select: false, index: { sparse: true } },
    resetTokenExpires: { type: Date, select: false },
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, select: false },
    twoFactorLastStep: { type: Number, default: 0 },
    recoveryCodes: { type: [String], default: undefined, select: false }
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  // A new password ends every old login, reset link and lock.
  if (!this.isNew) {
    this.set({ tokenVersion: (this.tokenVersion || 0) + 1, failedLogins: 0, lockedUntil: null, resetTokenHash: undefined, resetTokenExpires: undefined });
  }
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.plugin(tenantPlugin);

export default mongoose.model('User', userSchema);
