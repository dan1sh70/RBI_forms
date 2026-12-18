import crypto from 'crypto';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { decryptSensitive } from '../utils/crypto.js';

export const MAX_WRONG = 5;
export const LOCK_MINUTES = 15;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Passwords printed in this repository's README, example settings or demo data.
const PUBLISHED_PASSWORDS = ['SuperAdmin@123', 'Password123!'];
export const isPublishedPassword = (pw) => PUBLISHED_PASSWORDS.includes(pw);

/** Throws unless `pw` is acceptable for this role. */
export const assertPassword = (pw, role) => {
  const min = role === 'superadmin' ? 10 : 8;
  if (typeof pw !== 'string' || pw.length < min) throw new AppError(`Password must be at least ${min} characters`, 400);
  if (isPublishedPassword(pw)) throw new AppError('This password is a published example. Choose another one.', 400);
};

// --- Lockout ---
export const lockedMinutes = (user) => (user.lockedUntil > new Date() ? Math.ceil((user.lockedUntil - Date.now()) / 60000) : 0);
export const lockedError = (mins) =>
  new AppError(`Too many wrong attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`, 429, null, 'ACCOUNT_LOCKED');

/** Count one wrong attempt; the fifth locks the account for a while. Returns true when it locks. */
export const countWrongAttempt = async (user) => {
  const u = await User.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { new: true });
  if (!u || u.failedLogins < MAX_WRONG) return false;
  await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) } });
  return true;
};

// --- Codes from an authenticator app (TOTP, RFC 6238: SHA-1, 30 seconds, 6 digits) ---
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const toBase32 = (buf) => {
  const bits = [...buf].map((b) => b.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) || []).map((c) => B32[parseInt(c.padEnd(5, '0'), 2)]).join('');
};
const fromBase32 = (s) => {
  const bits = [...s].map((c) => B32.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
};
export const totpAt = (secret, step) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
};
export const newTotpSecret = () => toBase32(crypto.randomBytes(20));
export const totpUri = (secret, email) => `otpauth://totp/HoldOnn:${encodeURIComponent(email)}?secret=${secret}&issuer=HoldOnn`;

/** The time step a code belongs to (allowing one step of clock drift), or null. */
export const matchTotp = (secret, code, now = Date.now()) => {
  const step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(totpAt(secret, s)), Buffer.from(code))) return s;
  }
  return null;
};

/** Ten one-time codes for a lost phone: shown once, stored only as hashes. */
export const newRecoveryCodes = () => {
  const codes = Array.from({ length: 10 }, () => toBase32(crypto.randomBytes(10)).slice(0, 12).replace(/(.{4})(?=.)/g, '$1-'));
  return { codes, hashes: codes.map((c) => sha256(c.replace(/-/g, ''))) };
};

/**
 * Check a second-step code and use it up: an app code can't be used twice and a recovery
 * code works once, even when two requests arrive together.
 */
export const useSecondStep = async (userId, input) => {
  const code = String(input || '').toUpperCase().replace(/[\s-]/g, '');
  if (/^\d{6}$/.test(code)) {
    const user = await User.findById(userId).select('+twoFactorSecret');
    const secret = decryptSensitive(user?.twoFactorSecret);
    const step = secret ? matchTotp(secret, code) : null;
    if (step === null) return null;
    const r = await User.updateOne({ _id: userId, twoFactorLastStep: { $lt: step } }, { $set: { twoFactorLastStep: step } });
    return r.modifiedCount ? 'app' : null;
  }
  if (!/^[A-Z2-7]{12}$/.test(code)) return null;
  const hash = sha256(code);
  const r = await User.updateOne({ _id: userId, recoveryCodes: hash }, { $pull: { recoveryCodes: hash } });
  return r.modifiedCount ? 'recovery' : null;
};

// --- Forgotten passwords ---
export const RESET_MINUTES = 30;
export const newResetToken = async (user) => {
  const token = crypto.randomBytes(32).toString('hex');
  await User.updateOne({ _id: user._id }, { $set: { resetTokenHash: sha256(token), resetTokenExpires: new Date(Date.now() + RESET_MINUTES * 60000) } });
  return token;
};
export const findByResetToken = (token) =>
  typeof token === 'string' && token ? User.findOne({ resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() }, isActive: true }) : null;

/** The address people open HoldOnn at, for links in emails. Never taken from the request. */
export const appUrl = () => {
  const url = (process.env.APP_URL || (process.env.CLIENT_URL || '').split(',')[0]).trim().replace(/\/$/, '');
  return process.env.NODE_ENV === 'production' && /\/\/(localhost|127\.)/.test(url) ? '' : url;
};
