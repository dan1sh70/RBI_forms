import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

/**
 * Corporate party master: other licensed dealers we buy foreign currency from or sell it to
 * (FFMCs, AD banks, RMCs, franchisees, foreign correspondents). Bills to these parties are
 * "Bill of Supply" documents: inter se sale/purchase of foreign currency amongst authorised
 * dealers is exempt from GST (Notification 12/2017-CT(Rate), Sl. No. 27).
 */
// Banks are AD Cat-I parties; every other type is a company.
export const BANK_PARTY_TYPES = ['AD_CAT_I'];
export const PARTY_TYPES = ['FFMC', 'AD_CAT_I', 'AD_CAT_II', 'RMC', 'FRANCHISEE', 'FOREIGN_CORRESPONDENT', 'CORPORATE'];
export const PARTY_TYPE_LABELS = {
  FFMC: 'FFMC (Full Fledged Money Changer)',
  AD_CAT_I: 'Authorised Dealer Cat-I (Bank)',
  AD_CAT_II: 'Authorised Dealer Cat-II',
  RMC: 'RMC',
  FRANCHISEE: 'Franchisee',
  FOREIGN_CORRESPONDENT: 'Foreign Correspondent',
  CORPORATE: 'Individual / Corporate'
};
// Which FLM register / counterparty bucket a party's bills fall into.
export const COUNTERPARTY_FOR_PARTY = {
  FFMC: 'ad_ffmc',
  AD_CAT_I: 'ad_ffmc',
  AD_CAT_II: 'ad_ffmc',
  RMC: 'rmc',
  FRANCHISEE: 'franchisee',
  FOREIGN_CORRESPONDENT: 'foreign_correspondent',
  // An individual or a corporate (not a licensed dealer) is "public" in the FLM registers, and the trade is GST-taxable.
  CORPORATE: 'public'
};

// The transaction types on the bulk bill, as the money changer's software lists them:
// the direction, and which kinds of party each one is with.
export const BULK_TYPES = {
  buy_public: { transactionType: 'Purchase', label: 'Buy from Individual/Corporates', partyTypes: ['CORPORATE'] },
  buy_ffmc: { transactionType: 'Purchase', label: 'Buy from FFMCs/ADs', partyTypes: ['FFMC', 'AD_CAT_I', 'AD_CAT_II'] },
  buy_rmc: { transactionType: 'Purchase', label: 'Buy from RMCs', partyTypes: ['RMC'] },
  buy_franchisee: { transactionType: 'Purchase', label: 'Buy from Franchisee', partyTypes: ['FRANCHISEE'] },
  sale_public: { transactionType: 'Sale', label: 'Sale to Individual/Corporate', partyTypes: ['CORPORATE'] },
  sale_ffmc: { transactionType: 'Sale', label: 'Sale to FFMCs/ADs', partyTypes: ['FFMC', 'AD_CAT_I', 'AD_CAT_II'] },
  buy_foreign: { transactionType: 'Purchase', label: 'Buy From Foreign Correspondent', partyTypes: ['FOREIGN_CORRESPONDENT'] }
};
// The bulk type a bill falls under, from its direction and party (for bills made before bulk types existed).
export const bulkTypeFor = (transactionType, partyType) =>
  Object.entries(BULK_TYPES).find(([, t]) => t.transactionType === transactionType && t.partyTypes.includes(partyType))?.[0] || '';

const corporatePartySchema = new mongoose.Schema(
  {
    partyCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    partyName: { type: String, required: true, trim: true, index: true },
    partyType: { type: String, enum: PARTY_TYPES, default: 'FFMC' },
    panNumber: {
      type: String,
      uppercase: true,
      trim: true,
      default: '',
      match: [/^$|^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Invalid PAN format']
    },
    gstinUin: { type: String, uppercase: true, trim: true, default: '' },
    stateCode: { type: String, trim: true, default: '' },
    state: { type: String, trim: true, default: '' },
    address: { type: String, required: true, trim: true },
    city: { type: String, trim: true, default: '' },
    pinCode: { type: String, trim: true, default: '' },
    contactPerson: { type: String, trim: true, default: '' },
    contactNo: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    rbiLicenseNo: { type: String, trim: true, default: '' },
    bankName: { type: String, trim: true, default: '' },
    bankAccountNo: { type: String, trim: true, default: '' },
    ifsc: { type: String, trim: true, uppercase: true, default: '' },
    // Bank parties (AD Cat-I): the branch we deal with and its codes
    branchName: { type: String, trim: true, default: '' },
    swiftCode: { type: String, trim: true, uppercase: true, default: '' },
    adCode: { type: String, trim: true, uppercase: true, default: '' },
    remarks: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

corporatePartySchema.index({ tenantId: 1, partyCode: 1 }, { unique: true });
corporatePartySchema.plugin(tenantPlugin);

export default mongoose.model('CorporateParty', corporatePartySchema);
