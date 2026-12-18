// Way back in when no superadmin can sign in. Run on the server:
//   npm run superadmin:reset -- someone@example.com
// Sets a one-time password, re-activates the login and turns two-step sign-in off.
import 'dotenv/config';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import { logAudit } from '../src/services/auditService.js';

const email = (process.argv[2] || '').toLowerCase();
await connectDB();
const user = email && (await User.findOne({ email, role: 'superadmin' }));
if (!user) {
  console.error('Give the email of an existing superadmin.');
  process.exitCode = 1;
} else {
  const password = crypto.randomBytes(9).toString('base64url');
  user.set({ password, isActive: true, mustChangePassword: true, twoFactorEnabled: false, twoFactorSecret: '', recoveryCodes: [] });
  await user.save({ validateBeforeSave: false });
  await logAudit({ user: null, action: 'RESET_SUPERADMIN_ON_SERVER', resourceType: 'User', resourceId: user._id, details: { email }, tenantId: null });
  console.log(`One-time password for ${email}: ${password}`);
}
await mongoose.disconnect();
