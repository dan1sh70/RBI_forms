import AuditLog from '../models/AuditLog.js';

export const logAudit = async ({ user, action, resourceType, resourceId = '', details = {}, req = null }) => {
  try {
    await AuditLog.create({
      userId: user?._id || null,
      userName: user?.name || 'System',
      action,
      resourceType,
      resourceId: String(resourceId),
      details,
      ipAddress: req?.ip || req?.headers?.['x-forwarded-for'] || ''
    });
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
};
