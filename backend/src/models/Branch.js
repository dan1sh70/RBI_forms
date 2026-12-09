import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: [/^[A-Z0-9-]{2,12}$/, 'Branch code: 2-12 letters, digits or dashes'] },
    name: { type: String, required: true, trim: true },
    address: { type: String, default: '', trim: true },
    stateCode: { type: String, default: '', trim: true },
    gstinNo: { type: String, default: '', trim: true, uppercase: true },
    counters: { type: [String], default: ['C1'] },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('Branch', branchSchema);
