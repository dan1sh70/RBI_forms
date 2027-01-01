import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const invoiceItemSchema = new mongoose.Schema(
  {
    srNo: { type: Number, required: true },
    currency: { type: String, required: true, uppercase: true },
    instrument: { type: String, enum: ['CN', 'CARD', 'TC'], default: 'CN' },
    si: { type: String, default: '' },
    peAmount: { type: Number, required: true, min: 0 },
    rate: { type: Number, required: true, min: 0 },
    per: { type: Number, default: 1 },
    commissionPercent: { type: Number, default: 0, min: 0 },
    commissionAmount: { type: Number, default: 0, min: 0 },
    taxableValue: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const taxLineSchema = new mongoose.Schema(
  {
    taxId: { type: mongoose.Schema.Types.ObjectId, ref: 'TaxConfig' },
    name: { type: String, required: true },
    code: { type: String, required: true },
    percentage: { type: Number, required: true },
    amount: { type: Number, required: true }
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, index: true },
    financialYear: { type: String, required: true, index: true },
    manualBillRef: { type: String, default: '' },
    invoiceDate: { type: Date, default: Date.now, index: true },
    status: {
      type: String,
      enum: ['draft', 'issued', 'cancelled', 'reversed'],
      default: 'draft',
      index: true
    },
    transactionType: { type: String, enum: ['Sale', 'Purchase'], default: 'Sale' },
    // Bulk bills only: one of BULK_TYPES in CorporateParty.js, e.g. buy_ffmc
    bulkType: { type: String, default: '' },
    counterpartyType: {
      type: String,
      enum: ['public', 'ad_ffmc', 'rmc', 'franchisee', 'foreign_correspondent'],
      default: 'public',
      index: true
    },
    branchCode: { type: String, uppercase: true, trim: true, default: 'HO', index: true },
    counterCode: { type: String, uppercase: true, trim: true, default: '' },
    // How the INR side is settled. Cash is checked against the RBI cash limits.
    payment: {
      cashInr: { type: Number, default: 0, min: 0 },
      cardInr: { type: Number, default: 0, min: 0 },
      chequeInr: { type: Number, default: 0, min: 0 },
      bankTransferInr: { type: Number, default: 0, min: 0 }
    },
    complianceWarnings: { type: [String], default: [] },
    entity: { type: String, enum: ['Individual', 'Corporate'], default: 'Individual' },
    riskCategory: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'LOW' },
    leadNo: { type: String, default: '' },
    agentName: { type: String, default: '' },
    marketingRef: { type: String, default: '' },
    deliveryPerson: { type: String, default: '' },
    reference: { type: String, default: '' },
    remark: { type: String, default: '' },
    interStateSupply: { type: Boolean, default: false },
    grossInr: { type: Number, default: 0 },
    totalCommission: { type: Number, default: 0 },
    serviceValue: { type: Number, default: 0 }, // CGST Rule 32(2)(b) value of supply
    gstTaxableValue: { type: Number, default: 0 }, // serviceValue + commission
    tcs: {
      purposeGroup: { type: String, default: '' },
      exempt: { type: Boolean, default: false },
      exemptionRemarks: { type: String, default: '' },
      priorAmountThisYear: { type: Number, default: 0 },
      rate: { type: Number, default: 0 },
      taxableAmount: { type: Number, default: 0 },
      amount: { type: Number, default: 0 }
    },
    educationLoan: { type: Boolean, default: false },
    // LRS: USD equivalent of this bill (at the RBI reference rate) and this PAN's use earlier in the year
    usdEquivalent: { type: Number, default: 0 },
    lrs: {
      priorUsdThisYear: { type: Number, default: 0 },
      limitUsd: { type: Number, default: 0 }
    },
    // GST e-invoice (IRN) for B2B bills
    einvoice: {
      status: { type: String, enum: ['not_applicable', 'pending', 'generated', 'failed', 'cancelled', 'cancel_window_passed'], default: 'not_applicable' },
      mode: { type: String, default: '' }, // sandbox | irp
      irn: { type: String, default: '' },
      ackNo: { type: String, default: '' },
      ackDate: { type: Date },
      signedQrCode: { type: String, default: '' },
      error: { type: String, default: '' },
      cancelledAt: { type: Date },
      cancelReason: { type: String, default: '' }
    },
    // Every attempt to send the bill to the customer by email or WhatsApp
    deliveries: [
      {
        channel: { type: String, enum: ['email', 'whatsapp'] },
        to: String,
        status: { type: String, enum: ['sent', 'failed'] },
        providerId: String,
        error: String,
        sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now }
      }
    ],
    // Late entry: a bill dated earlier than the day it was keyed in. invoiceDate is the deal's date;
    // createdAt / backdate.enteredAt is when it was actually entered. Never cleared once set.
    backdate: {
      isBackdated: { type: Boolean, default: false, index: true },
      reason: { type: String, default: '' },
      enteredAt: { type: Date },
      enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      enteredByName: { type: String, default: '' },
      daysLate: { type: Number, default: 0 }
    },
    reversal: {
      reason: { type: String, default: '' },
      reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reversedAt: { type: Date }
    },
    // Retail bills are to a customer (pax); corporate bills are to a party from the corporate party master.
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      index: true,
      required() {
        return !this.partyId;
      }
    },
    // 'tax_invoice': the 4-page retail bill. 'bill_of_supply': a GST-exempt bill to another dealer.
    billKind: { type: String, enum: ['tax_invoice', 'bill_of_supply'], default: 'tax_invoice', index: true },
    partyId: { type: mongoose.Schema.Types.ObjectId, ref: 'CorporateParty', index: true },
    partySnapshot: {
      partyCode: String,
      partyName: String,
      partyType: String,
      panNumber: String,
      gstinUin: String,
      stateCode: String,
      state: String,
      address: String,
      contactPerson: String,
      contactNo: String,
      email: String,
      rbiLicenseNo: String,
      branchName: String,
      ifsc: String,
      swiftCode: String,
      adCode: String
    },
    reverseCharge: { type: Boolean, default: false },
    customerSnapshot: {
      fullName: String,
      panNumber: String,
      email: String,
      mobile: String,
      nationality: String,
      residentialAddress: String,
      residentialStatus: String,
      passportNumber: String,
      passportIssueDate: Date,
      passportExpiryDate: Date,
      passportPlaceOfIssue: String,
      stateCode: String,
      state: String,
      gstinUin: String
    },
    placeOfSupply: { type: String, default: '' },
    descriptionOfService: { type: String, default: 'Foreign Exchange Services' },
    countryToVisit: { type: String, default: '' },
    purposeOfVisit: { type: String, default: '' },
    paidByName: { type: String, default: '' },
    paidByPan: { type: String, default: '' },
    currencyCode: { type: String, required: true, uppercase: true },
    foreignAmount: { type: Number, required: true, min: 0 },
    exchangeRate: { type: Number, required: true, min: 0 },
    exchangeRateDate: { type: Date, default: Date.now },
    baseAmount: { type: Number, required: true, min: 0 },
    items: [invoiceItemSchema],
    taxes: [taxLineSchema],
    totalTaxes: { type: Number, default: 0 },
    totalOtherCharges: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    totalInvoiceValue: { type: Number, required: true, min: 0 },
    totalInvoiceValueInWords: { type: String, default: '' },
    electronicReference: {
      receiptDate: { type: String, default: '' },
      receiptNo: { type: String, default: '' },
      bank: { type: String, default: '' },
      rp: { type: String, default: '' },
      cb: { type: String, default: '' },
      code: { type: String, default: '' },
      amount: { type: Number, default: 0 },
      chqNo: { type: String, default: '' },
      chqDt: { type: String, default: '' },
      drawnOn: { type: String, default: '' }
    },
    tcsAnnexure: {
      id: { type: String, default: '' },
      transType: { type: String, default: '' },
      billDate: { type: String, default: '' },
      partyCode: { type: String, default: '' },
      panNumber: { type: String, default: '' },
      branchCode: { type: String, default: '' },
      billNumber: { type: String, default: '' },
      billAmount: { type: Number, default: 0 },
      tcsCollected: { type: Number, default: 0 }
    },
    formA2: {
      durationDays: { type: String, default: '' },
      airlineTicketNo: { type: String, default: '' },
      pnrNo: { type: String, default: '', trim: true, uppercase: true },
      dateOfTravel: { type: String, default: '' },
      remitterName: { type: String, default: '' },
      relationship: { type: String, default: '' },
      fundTransferred: { type: String, default: '' },
      beneficiaryName: { type: String, default: '' },
      beneficiaryAddress: { type: String, default: '' },
      bankName: { type: String, default: '' },
      bankAddress: { type: String, default: '' },
      accountIbanNo: { type: String, default: '' },
      swiftOrSort: { type: String, default: '' },
      transitCode: { type: String, default: '' },
      bsbCode: { type: String, default: '' },
      underLrs: { type: String, enum: ['Yes', 'No'], default: 'Yes' },
      purposeCode: { type: String, default: 'S0306' },
      purposeDescription: { type: String, default: 'Other travel' },
      declarationDate: { type: String, default: '' }
    },
    annexure: {
      currencyNotes: { type: String, default: '' },
      travelCard: { type: String, default: '' },
      purposeCheckboxes: {
        leisureTravel: { type: Boolean, default: false },
        higherStudies: { type: Boolean, default: false },
        employment: { type: Boolean, default: false },
        emigration: { type: Boolean, default: false },
        medicalTreatment: { type: Boolean, default: false },
        filmShooting: { type: Boolean, default: false },
        crewWages: { type: Boolean, default: false },
        others: { type: Boolean, default: false },
        othersSpecify: { type: String, default: '' }
      },
      hospitalNameAddress: { type: String, default: '' }
    },
    femaDeclaration: {
      lrsRemittances: [
        {
          siNo: String,
          date: String,
          amount: String,
          adBranchDetails: String
        }
      ],
      foreignPassportHolderName: { type: String, default: '' },
      foreignPassportCountry: { type: String, default: '' },
      foreignPassportNo: { type: String, default: '' },
      paymentDetails: {
        cash: { type: String, default: '' },
        remitterPan: { type: String, default: '' },
        chequeDdNo: { type: String, default: '' },
        bankNameBranch: { type: String, default: '' },
        dated: { type: String, default: '' },
        drawnOn: { type: String, default: '' },
        cardNo: { type: String, default: '' },
        cardHolderName: { type: String, default: '' },
        bankTransferFrom: { type: String, default: '' }
      },
      declarationDate: { type: String, default: '' },
      ffmcOfficialNameDesignation: { type: String, default: '' },
      ffmcDate: { type: String, default: '' },
      ffmcPlace: { type: String, default: '' }
    },
    signatures: {
      customerSignature: { type: String, default: '' },
      authorisedSignatory: { type: String, default: '' },
      ffmcOfficialSignature: { type: String, default: '' }
    },
    pdfDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: 'PdfDocument' },
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', default: null, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    issuedAt: { type: Date }
  },
  { timestamps: true }
);

invoiceSchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true, partialFilterExpression: { invoiceNumber: { $type: 'string' } } });
invoiceSchema.plugin(tenantPlugin);

export default mongoose.model('Invoice', invoiceSchema);
