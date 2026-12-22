import { AppError } from '../utils/AppError.js';

// What each role may do. "own" means only inside the user's active branch.
export const ROLE_PERMISSIONS = {
  admin: {
    'invoice.create': 'all',
    'invoice.issue': 'all',
    'invoice.issueHighRisk': 'all',
    'invoice.reverse': 'all',
    'invoice.backdate': 'all', // back-dated (late entry) bills; a company can limit them to admins
    'bills.template': 'all',
    'stock.transfer': 'all',
    'stock.opening': 'all',
    'cash.entry': 'all', // cash book and expenses
    'cash.cancel': 'all',
    'day.close': 'all',
    'day.reopen': 'all',
    'fy.lock': 'all',
    'rates.edit': 'all',
    'reports.consolidated': 'all',
    'branches.manage': 'all',
    'users.manage': 'all'
  },
  manager: {
    'invoice.create': 'own',
    'invoice.issue': 'own',
    'invoice.issueHighRisk': 'own',
    'invoice.reverse': 'own',
    'invoice.backdate': 'own',
    'stock.transfer': 'own',
    'cash.entry': 'own',
    'cash.cancel': 'own',
    'day.close': 'own',
    'day.reopen': 'own'
  },
  staff: {
    'invoice.create': 'own',
    'invoice.issue': 'own',
    'invoice.backdate': 'own',
    'stock.transfer': 'own',
    'cash.entry': 'own',
    'day.close': 'own'
  },
  vendor: {
    'invoice.create': 'own',
    'invoice.issue': 'own',
    'invoice.backdate': 'own'
  }
};

export const ROLES = Object.keys(ROLE_PERMISSIONS);
export const ROLE_LABELS = { admin: 'Administrator', manager: 'Branch Manager', staff: 'Counter Staff', vendor: 'Vendor / Agent' };

export const scopeOf = (user, permission) => ROLE_PERMISSIONS[user?.role]?.[permission] || null;

/** True if the user may do `permission`, and (when given) on `branchCode`. */
export const can = (user, permission, branchCode = null) => {
  const scope = scopeOf(user, permission);
  if (!scope) return false;
  if (scope === 'all' || !branchCode) return true;
  return String(branchCode).toUpperCase() === String(user.branchCode).toUpperCase();
};

export const assertCan = (user, permission, branchCode = null) => {
  if (!can(user, permission, branchCode)) {
    const where = branchCode && scopeOf(user, permission) === 'own' ? ` for branch ${branchCode}` : '';
    throw new AppError(`Your role (${ROLE_LABELS[user?.role] || user?.role}) is not allowed to do this${where}`, 403);
  }
};

export const requirePermission = (permission) => (req, res, next) => {
  if (!scopeOf(req.user, permission)) return next(new AppError(`Your role is not allowed to do this`, 403));
  next();
};

export const permissionsFor = (user) => ROLE_PERMISSIONS[user?.role] || {};
