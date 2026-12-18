import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const formSubmissionSchema = new mongoose.Schema(
  {
    formTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: 'FormTemplate', required: true, index: true },
    formVersion: { type: Number, required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['submitted', 'reviewed', 'archived'], default: 'submitted' },
    branchCode: { type: String, uppercase: true, trim: true, index: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

formSubmissionSchema.plugin(tenantPlugin);

export default mongoose.model('FormSubmission', formSubmissionSchema);
