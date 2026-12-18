import QRCode from 'qrcode';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { encryptSensitive, decryptSensitive } from '../utils/crypto.js';
import { logAudit } from '../services/auditService.js';
import { setLoginCookie } from '../services/tokenService.js';
import { sendSystemEmail, deliveryStatus } from '../services/deliveryService.js';
import {
  RESET_MINUTES, appUrl, assertPassword, countWrongAttempt, findByResetToken, lockedError, lockedMinutes,
  matchTotp, newRecoveryCodes, newResetToken, newTotpSecret, totpUri, useSecondStep
} from '../services/accountSecurity.js';

// A person's own sign-in: password, second step, other devices.

const note = (req, user, action, details = {}) =>
  logAudit({ user, action, resourceType: 'User', resourceId: user._id, details: { email: user.email, ...details }, req, tenantId: user.tenantId || null });

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    next(err);
  }
};

/** The signed-in user, after they typed their current password again. Wrong tries count towards the lock. */
const confirmPassword = async (req, password, label = 'Current password') => {
  const user = await User.findById(req.user._id).select('+password +twoFactorSecret');
  const mins = lockedMinutes(user);
  if (mins) throw lockedError(mins);
  if (typeof password !== 'string' || !(await user.comparePassword(password))) {
    await countWrongAttempt(user);
    throw new AppError(`${label} is wrong`, 400);
  }
  return user;
};

export const changePassword = wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const user = await confirmPassword(req, currentPassword);
  assertPassword(newPassword, user.role);
  if (newPassword === currentPassword) throw new AppError('Choose a password different from the current one', 400);
  user.password = newPassword;
  user.mustChangePassword = false;
  await user.save({ validateBeforeSave: false });
  setLoginCookie(req, res, user); // other devices are signed out, this one stays in
  await note(req, user, 'CHANGE_PASSWORD');
  res.json({ success: true });
});

export const signOutEverywhere = wrap(async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } }, { new: true });
  setLoginCookie(req, res, user);
  await note(req, user, 'SIGN_OUT_EVERYWHERE');
  res.json({ success: true });
});

// --- Forgotten password ---
export const forgotPassword = wrap(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email) throw new AppError('Enter your email address', 400);
  const base = appUrl();
  if (!deliveryStatus().email.configured || !base) {
    throw new AppError('Password emails are not set up yet. Ask your administrator to reset your password.', 503);
  }
  // Same answer whether or not the email has a login, and without waiting for the mail server.
  res.json({ success: true });
  try {
    const user = await User.findOne({ email, isActive: true });
    if (!user) return;
    const token = await newResetToken(user);
    await note(req, user, 'FORGOT_PASSWORD');
    await sendSystemEmail({
      to: user.email,
      subject: 'Reset your HoldOnn password',
      text: [`Dear ${user.name},`, '', 'Open this link to choose a new HoldOnn password:', `${base}/reset-password#${token}`, '',
        `It works once, for ${RESET_MINUTES} minutes. If you did not ask for this, ignore this email; your password stays the same.`].join('\n')
    });
  } catch (err) {
    console.error('Password email failed:', err.message);
  }
});

export const resetPassword = wrap(async (req, res) => {
  const { token, newPassword } = req.body || {};
  const user = await findByResetToken(token);
  if (!user) throw new AppError('This link has expired or was already used. Ask for a new one.', 400);
  assertPassword(newPassword, user.role);
  user.password = newPassword;
  user.mustChangePassword = false;
  await user.save({ validateBeforeSave: false });
  await note(req, user, 'RESET_OWN_PASSWORD');
  res.json({ success: true });
});

// --- Two-step sign-in (superadmins) ---
export const startTwoFactor = wrap(async (req, res) => {
  const user = await confirmPassword(req, req.body?.password, 'Password');
  if (user.twoFactorEnabled) throw new AppError('Two-step sign-in is already on', 409);
  const secret = newTotpSecret();
  user.twoFactorSecret = encryptSensitive(secret);
  await user.save({ validateBeforeSave: false });
  res.json({ success: true, secret, qr: await QRCode.toDataURL(totpUri(secret, user.email), { margin: 1, width: 220 }) });
});

export const enableTwoFactor = wrap(async (req, res) => {
  const user = await User.findById(req.user._id).select('+twoFactorSecret');
  if (user.twoFactorEnabled) throw new AppError('Two-step sign-in is already on', 409);
  const secret = decryptSensitive(user.twoFactorSecret);
  if (!secret) throw new AppError('Start the setup again', 400);
  const code = String(req.body?.code || '').replace(/\s/g, '');
  const step = /^\d{6}$/.test(code) ? matchTotp(secret, code) : null;
  if (step === null) throw new AppError('That code is not right. Check the time on your phone and try the newest code.', 400);
  const { codes, hashes } = newRecoveryCodes();
  user.set({ twoFactorEnabled: true, twoFactorLastStep: step, recoveryCodes: hashes, tokenVersion: (user.tokenVersion || 0) + 1 });
  await user.save({ validateBeforeSave: false });
  setLoginCookie(req, res, user);
  await note(req, user, 'ENABLE_TWO_STEP');
  res.json({ success: true, recoveryCodes: codes });
});

export const disableTwoFactor = wrap(async (req, res) => {
  const user = await confirmPassword(req, req.body?.password, 'Password');
  if (!user.twoFactorEnabled) throw new AppError('Two-step sign-in is already off', 409);
  if (!(await useSecondStep(user._id, req.body?.code))) {
    await countWrongAttempt(user);
    throw new AppError('That code is not right, or was already used', 400);
  }
  await User.updateOne({ _id: user._id }, { $set: { twoFactorEnabled: false, twoFactorSecret: '', recoveryCodes: [] } });
  await note(req, user, 'DISABLE_TWO_STEP');
  res.json({ success: true });
});
