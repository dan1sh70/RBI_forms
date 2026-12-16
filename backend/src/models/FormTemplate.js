import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const formFieldSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['text', 'number', 'date', 'email', 'dropdown', 'radio', 'checkbox', 'textarea', 'table', 'signature', 'heading'],
      required: true
    },
    required: { type: Boolean, default: false },
    defaultValue: { type: mongoose.Schema.Types.Mixed, default: '' },
    options: [{ type: String }],
    validation: {
      min: Number,
      max: Number,
      pattern: String,
      message: String
    },
    order: { type: Number, default: 0 },
    conditionalVisibility: {
      fieldKey: String,
      operator: { type: String, enum: ['equals', 'notEquals', 'contains'], default: 'equals' },
      value: mongoose.Schema.Types.Mixed
    }
  },
  { _id: false }
);

const formTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: '' },
    fields: [formFieldSchema],
    version: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true },
    history: [
      {
        version: Number,
        fields: [formFieldSchema],
        updatedAt: Date,
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
      }
    ],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

formTemplateSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
formTemplateSchema.plugin(tenantPlugin);

export default mongoose.model('FormTemplate', formTemplateSchema);
