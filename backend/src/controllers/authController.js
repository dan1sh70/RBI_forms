import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import Branch from '../models/Branch.js';
import { permissionsFor, can, ROLE_LABELS } from '../services/permissions.js';
import Tenant, { accessOf } from '../models/Tenant.js';
import { blockedMessage, tenantSummary } from '../services/tenantService.js';
import { setLoginCookie } from '../services/tokenService.js';
import { LOCK_MINUTES, countWrongAttempt, isPublishedPassword, lockedError, lockedMinutes, useSecondStep } from '../services/accountSecurity.js';

const publicUser = (user, tenant = null) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  roleLabel: ROLE_LABELS[user.role] || user.role,
  branchCode: user.branchCode,
  counterCode: user.counterCode,
  allowedBranches: user.allowedBranches || [],
  permissions: permissionsFor(user),
  isSuperadmin: user.role === 'superadmin',
  mustChangePassword: !!user.mustChangePassword,
  twoFactorEnabled: !!user.twoFactorEnabled,
  tenant: tenantSummary(tenant)
});

// Wrong sign-ins are kept in the audit log, with the address they came from.
const logFailure = (req, email, reason, user = null) =>
  logAudit({
    user: user || { name: String(email).slice(0, 100) },
    action: 'LOGIN_FAILED',
    resourceType: 'User',
    resourceId: user?._id || '',
    details: { email: String(email).slice(0, 100), reason },
    req,
    tenantId: user?.tenantId || null
  });

export const login = async (req, res, next) => {
  try {
    const { email, password, code } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return next(new AppError('Email and password are required', 400));
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
    if (!user) {
      await logFailure(req, email, 'unknown email');
      return next(new AppError('Invalid email or password', 401));
    }
    // While locked, not even the right password is checked.
    const mins = lockedMinutes(user);
    if (mins) return next(lockedError(mins));

    const refuse = async (reason, message) => {
      const locked = await countWrongAttempt(user);
      await logFailure(req, email, locked ? `${reason}, locked for ${LOCK_MINUTES} minutes` : reason, user);
      return next(locked ? lockedError(LOCK_MINUTES) : new AppError(message, 401));
    };
    if (!(await user.comparePassword(password))) return refuse('wrong password', 'Invalid email or password');

    if (!user.isActive) {
      return next(new AppError('Account is deactivated. Contact administrator.', 403));
    }

    // Company users can only sign in while their company is active and paid up (or on trial).
    let tenant = null;
    if (user.role !== 'superadmin') {
      tenant = user.tenantId ? await Tenant.findById(user.tenantId) : null;
      if (accessOf(tenant).blocked) {
        const { code, message } = blockedMessage(tenant);
        return next(new AppError(message, 403, null, code));
      }
    }

    let via = '';
    if (user.twoFactorEnabled) {
      if (!code) return res.json({ success: true, twoFactorRequired: true });
      via = await useSecondStep(user._id, code);
      if (!via) return refuse('wrong two-step code', 'That code is not right, or was already used');
    }

    user.set({ lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null });
    if (user.role === 'superadmin' && isPublishedPassword(password)) user.mustChangePassword = true;
    await user.save({ validateBeforeSave: false });
    setLoginCookie(req, res, user);

    await logAudit({ user, action: 'LOGIN', resourceType: 'User', resourceId: user._id, details: via === 'recovery' ? { recoveryCode: true } : {}, req, tenantId: user.tenantId || null });

    res.json({ success: true, user: publicUser(user, tenant) });
  } catch (err) {
    next(err);
  }
};

export const logout = async (req, res) => {
  res.clearCookie('token');
  if (req.user) {
    await logAudit({ user: req.user, action: 'LOGOUT', resourceType: 'User', resourceId: req.user._id, req });
  }
  res.json({ success: true, message: 'Logged out successfully' });
};

export const getMe = async (req, res) => {
  res.json({ success: true, user: publicUser(req.user, req.tenant) });
};

// Switch the branch and counter the user is working at (the old software's "Switch Branch/Counter").
export const switchBranch = async (req, res, next) => {
  try {
    const branchCode = String(req.body.branchCode || '').trim().toUpperCase();
    const counterCode = String(req.body.counterCode || 'C1').trim().toUpperCase();
    const allowed = can(req.user, 'branches.manage') || branchCode === req.user.branchCode || (req.user.allowedBranches || []).includes(branchCode);
    if (!allowed) return next(new AppError(`You are not allowed to work at ${branchCode}`, 403));
    const branch = await Branch.findOne({ code: branchCode, isActive: true });
    if (!branch) return next(new AppError(`Unknown or inactive branch ${branchCode}`, 400));
    if (branch.counters?.length && !branch.counters.includes(counterCode)) {
      return next(new AppError(`Counter ${counterCode} does not exist at ${branchCode}`, 400));
    }
    const from = `${req.user.branchCode}/${req.user.counterCode}`;
    // Remember the home branch so the user can always switch back.
    if (!req.user.allowedBranches.includes(req.user.branchCode)) req.user.allowedBranches.push(req.user.branchCode);
    req.user.branchCode = branchCode;
    req.user.counterCode = counterCode;
    await req.user.save({ validateBeforeSave: false });
    await logAudit({ user: req.user, action: 'SWITCH_BRANCH', resourceType: 'User', resourceId: req.user._id, details: { from, to: `${branchCode}/${counterCode}` }, req });
    res.json({ success: true, user: publicUser(req.user, req.tenant) });
  } catch (err) {
    next(err);
  }
};
