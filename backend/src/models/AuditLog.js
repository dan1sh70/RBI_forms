import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const auditLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    userName: { type: String, default: 'System' },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true, index: true },
    resourceId: { type: String, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, default: '' }
  },
  { timestamps: true }
);

auditLogSchema.plugin(tenantPlugin);

export default mongoose.model('AuditLog', auditLogSchema);
