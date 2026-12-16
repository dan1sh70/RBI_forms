import AuditLog from '../models/AuditLog.js';

// tenantId: only needed outside a company request (sign-in); otherwise the request's company is used.
export const logAudit = async ({ user, action, resourceType, resourceId = '', details = {}, req = null, tenantId = undefined }) => {
  try {
    await AuditLog.create({
      userId: user?._id || null,
      userName: user?.name || 'System',
      action,
      resourceType,
      resourceId: String(resourceId),
      details,
      ipAddress: req?.ip || req?.headers?.['x-forwarded-for'] || '',
      ...(tenantId !== undefined ? { tenantId } : {})
    });
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
};
