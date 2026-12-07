import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, index: true },
    panNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
      match: [/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN format']
    },
    email: { type: String, trim: true, lowercase: true, default: '' },
    mobile: { type: String, required: true, trim: true },
    nationality: { type: String, default: 'Indian', trim: true },
    residentialAddress: { type: String, required: true, trim: true },
    residentialStatus: { type: String, default: 'Resident Indian', trim: true },
    passportNumber: { type: String, trim: true, uppercase: true, default: '' },
    passportIssueDate: { type: Date },
    passportExpiryDate: { type: Date },
    passportPlaceOfIssue: { type: String, trim: true, default: '' },
    stateCode: { type: String, trim: true, default: '' },
    gstinUin: { type: String, trim: true, uppercase: true, default: '' },
    kycVerified: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

export default mongoose.model('Customer', customerSchema);
