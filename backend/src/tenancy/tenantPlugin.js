import mongoose from 'mongoose';
import { currentTenantId } from './context.js';

const QUERY_OPS = [
  'countDocuments',
  'deleteMany',
  'deleteOne',
  'distinct',
  'find',
  'findOne',
  'findOneAndDelete',
  'findOneAndReplace',
  'findOneAndUpdate',
  'replaceOne',
  'updateMany',
  'updateOne'
];

/**
 * Makes a model belong to a company. Inside a request for a company (see context.js):
 * - every query is limited to that company's rows,
 * - aggregations get a leading $match on the company,
 * - new documents (save, create, insertMany, upserts) are stamped with the company id.
 * Outside a company context (start-up jobs, the superadmin portal) nothing is filtered.
 */
export default function tenantPlugin(schema) {
  schema.add({ tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', default: null, index: true } });

  schema.pre(QUERY_OPS, function () {
    const tenantId = currentTenantId();
    if (tenantId) this.where({ tenantId });
  });

  schema.pre('aggregate', function () {
    const tenantId = currentTenantId();
    if (tenantId) this.pipeline().unshift({ $match: { tenantId: new mongoose.Types.ObjectId(tenantId) } });
  });

  schema.pre('save', function () {
    const tenantId = currentTenantId();
    if (this.isNew && tenantId && !this.tenantId) this.tenantId = tenantId;
  });

  schema.pre('insertMany', function (next, docs) {
    const tenantId = currentTenantId();
    if (tenantId) for (const d of Array.isArray(docs) ? docs : [docs]) if (d && !d.tenantId) d.tenantId = tenantId;
    next();
  });
}
