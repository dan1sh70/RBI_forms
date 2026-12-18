import User from '../models/User.js';
import Tenant from '../models/Tenant.js';
import { accessOf } from '../models/Tenant.js';
import { AppError } from '../utils/AppError.js';
import { runUnscoped, runWithTenant } from '../tenancy/context.js';
import { blockedMessage } from '../services/tenantService.js';
import { readToken, verifyToken } from '../services/tokenService.js';

const loadUser = async (req) => {
  const token = readToken(req);
  if (!token) throw new AppError('Authentication required', 401);
  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    throw new AppError('Invalid or expired token', 401);
  }
  const user = await User.findById(decoded.id);
  if (!user || !user.isActive) throw new AppError('User account not found or inactive', 401);
  if ((decoded.v || 0) !== (user.tokenVersion || 0)) throw new AppError('You have been signed out. Please sign in again.', 401);
  return user;
};

/**
 * Signs the user in for this request and limits every query to their company.
 * A company that is suspended or whose subscription has run out gets a clear message
 * (with a code the app uses to show the "access paused" screen) instead of data.
 * Someone with a temporary password must choose their own first.
 * With { allowBlocked: true } (who-am-I, sign out, change password) the request goes through anyway.
 */
const makeProtect = ({ allowBlocked = false } = {}) => async (req, res, next) => {
  try {
    const user = await loadUser(req);
    req.user = user;
    if (user.mustChangePassword && !allowBlocked) {
      return next(new AppError('Choose your own password to continue', 403, null, 'PASSWORD_CHANGE_REQUIRED'));
    }
    if (user.role === 'superadmin') return runUnscoped(() => next());

    const tenant = user.tenantId ? await Tenant.findById(user.tenantId) : null;
    req.tenant = tenant;
    const access = accessOf(tenant);
    if (access.blocked && !allowBlocked) {
      const { code, message } = blockedMessage(tenant);
      return next(new AppError(message, 403, null, code));
    }
    return runWithTenant(tenant?._id, () => next());
  } catch (err) {
    next(err instanceof AppError ? err : new AppError('Invalid or expired token', 401));
  }
};

export const protect = makeProtect();
export const protectAllowBlocked = makeProtect({ allowBlocked: true });

export const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('Insufficient permissions for this action', 403));
  }
  next();
};

/** Company screens are for company users; the superadmin works in the platform portal. */
export const companyUsersOnly = (req, res, next) => {
  if (req.user?.role === 'superadmin') return next(new AppError('Superadmins use the platform portal at /platform', 403, null, 'PLATFORM_USER'));
  next();
};
