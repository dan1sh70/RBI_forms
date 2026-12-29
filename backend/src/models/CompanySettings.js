import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

/**
 * Sample details for the demo company only. A real company starts with these fields blank
 * and fills in its own; they must never show up in a new company's settings or bills.
 */
export const DEMO_COMPANY_DETAILS = {
  companyName: 'Demo Money Changers Pvt. Ltd.',
  gstinNo: '27AABCU9603R1ZM',
  stateCode: '27',
  defaultPlaceOfSupply: 'Maharashtra (27)',
  contactNo: '+91 22 4000 1234',
  address: 'Nariman Point, Mumbai - 400021, Maharashtra',
  emailId: 'compliance@example.com',
  panNo: 'AABCU9603R',
  rbiLicenseNo: 'FE.MUM.FFMC/2026/001',
  licenceCategory: 'Authorised Full Fledged Money Changer',
  rbiLocation: 'RBI Mumbai',
  gstRefNo: 'GST/2026/FFMC-01',
  ffmcOfficialName: 'Madhusudan Sharma (Authorised Official)',
  ffmcPlace: 'Mumbai'
};

const companySettingsSchema = new mongoose.Schema(
  {
    logo: { type: String, default: '' }, // PNG data URL, printed top-left on the tax invoice
    logoSize: { type: Number, default: 100, min: 50, max: 200 }, // printed size on bills, % of the normal size
    stamp: { type: String, default: '' }, // optional PNG data URL, printed on bills
    stampPosition: { type: String, enum: ['signatory', 'bottom-right', 'bottom-center', 'bottom-left', 'top-right'], default: 'signatory' },
    stampPages: { type: String, enum: ['first', 'all'], default: 'first' },
    stampSize: { type: String, enum: ['small', 'medium', 'large'], default: 'medium' },
    companyName: { type: String, default: '' },
    gstinNo: { type: String, default: '' },
    sacCode: { type: String, default: '997157' },
    stateCode: { type: String, default: '27' },
    contactNo: { type: String, default: '' },
    address: { type: String, default: '' },
    emailId: { type: String, default: '' },
    panNo: { type: String, default: '' },
    rbiLicenseNo: { type: String, default: '' },
    licenceRenewalDate: { type: String, default: '' }, // YYYY-MM-DD; the app reminds the company from 3 months before (licenceReminder.js)
    licenceCategory: { type: String, default: '' }, // printed under the name on the corporate memo
    rbiLocation: { type: String, default: '' }, // RBI regional office that issued the licence
    cinNo: { type: String, default: '' }, // Company Identification Number, printed in the memo footer
    gstRefNo: { type: String, default: '' },
    defaultPlaceOfSupply: { type: String, default: 'Maharashtra (27)' },
    ffmcOfficialName: { type: String, default: '' },
    ffmcPlace: { type: String, default: '' },
    // FIU-IND registration on FINGate 2.0 (FINnet), for CTR / STR filing under PMLA
    fiu: {
      reid: { type: String, default: '' }, // FIU Reporting Entity ID (FIU REID) given on registration
      principalOfficer: { type: String, default: '' },
      principalOfficerDesignation: { type: String, default: '' },
      principalOfficerEmail: { type: String, default: '' },
      principalOfficerMobile: { type: String, default: '' },
      designatedDirector: { type: String, default: '' }
    },
    // RBI Master Direction on money changing: cash limits (editable in case RBI changes them)
    saleCashLimitInr: { type: Number, default: 50000 }, // customer may pay cash only BELOW this per journey
    saleOnlineLimitUsd: { type: Number, default: 2000, min: 0 }, // company rule, not RBI: most a retail bill may take by card + bank transfer; 0 = no limit
    purchaseCashLimitUsdResident: { type: Number, default: 1000 }, // cash paid to a resident seller, per transaction
    purchaseCashLimitUsdNonResident: { type: Number, default: 3000 }, // cash paid to foreign visitors / NRIs
    lrsLimitUsd: { type: Number, default: 250000 }, // Liberalised Remittance Scheme, per resident PAN per financial year
    eInvoiceEnabled: { type: Boolean, default: true }, // generate an IRN for B2B bills (customer has a GSTIN)
    // Back-dated bills: late entry of deals that really happened on an earlier day (system down, missed entry).
    // Admin-only, off until an admin turns it on for this company. Every one is marked and audited.
    backdating: {
      enabled: { type: Boolean, default: false },
      // 0 = back to the start of the current financial year; otherwise at most this many days back (still inside the current FY).
      maxDaysBack: { type: Number, default: 0, min: 0, max: 366 },
      // 'continue': next number in the year's normal series. 'separate': own late-entry series, e.g. INV/2026-27/L0001.
      numbering: { type: String, enum: ['continue', 'separate'], default: 'continue' },
      // 'all': every user may make them (in their own branch); 'admins': administrators only.
      whoCan: { type: String, enum: ['all', 'admins'], default: 'all' }
    },
    // Printed bill layout (Advanced, Bill template). Retail and corporate bills have one layout each.
    // 'classic' stays allowed only so companies saved before it was removed still load; it prints as Modern.
    billTemplate: {
      retail: { type: String, enum: ['classic', 'modern'], default: 'modern' }
    },
    backdateUnlocked: { type: Boolean, default: false },
    billEditUnlocked: { type: Boolean, default: false }
  },
  { timestamps: true }
);

companySettingsSchema.plugin(tenantPlugin);

export default mongoose.model('CompanySettings', companySettingsSchema);
