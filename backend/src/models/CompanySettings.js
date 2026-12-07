import mongoose from 'mongoose';

const companySettingsSchema = new mongoose.Schema(
  {
    companyName: { type: String, default: 'ForexFlow Money Changers Pvt. Ltd.' },
    gstinNo: { type: String, default: '27AABCU9603R1ZM' },
    sacCode: { type: String, default: '997157' },
    stateCode: { type: String, default: '27' },
    contactNo: { type: String, default: '+91 22 4000 1234' },
    address: { type: String, default: 'Nariman Point, Mumbai - 400021, Maharashtra' },
    emailId: { type: String, default: 'compliance@forexflow.in' },
    panNo: { type: String, default: 'AABCU9603R' },
    rbiLicenseNo: { type: String, default: 'FE.MUM.FFMC/2026/001' },
    gstRefNo: { type: String, default: 'GST/2026/FFMC-01' },
    defaultPlaceOfSupply: { type: String, default: 'Maharashtra (27)' },
    ffmcOfficialName: { type: String, default: 'Madhusudan Sharma (Authorised Official)' },
    ffmcPlace: { type: String, default: 'Mumbai' }
  },
  { timestamps: true }
);

export default mongoose.model('CompanySettings', companySettingsSchema);
