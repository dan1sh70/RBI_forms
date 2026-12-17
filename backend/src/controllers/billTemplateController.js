import { PDFDocument } from 'pdf-lib';
import CompanySettings from '../models/CompanySettings.js';
import { BILL_TEMPLATES, PAGE_DRAWERS, embedBillFonts, drawStamp, PAGE_W, PAGE_H } from '../services/billLayout.js';
import { amountToIndianWords } from '../utils/numberToWords.js';
import { AppError } from '../utils/AppError.js';

export const listBillTemplates = async (req, res, next) => {
  try {
    const company = await CompanySettings.findOne();
    res.json({ success: true, templates: BILL_TEMPLATES, current: { retail: company?.billTemplate?.retail || 'classic', corporate: 'modern' } });
  } catch (err) {
    next(err);
  }
};

// A made-up bill, so a template can be previewed with the company's own header, logo and stamp.
const sampleInvoice = (corporate) => {
  const now = new Date();
  const items = [
    { srNo: 1, currency: 'USD', instrument: 'CN', si: 'S', peAmount: 1000, rate: 86.25, per: 1, amount: 86250 },
    { srNo: 2, currency: 'EUR', instrument: 'CARD', si: 'S', peAmount: 500, rate: 93.4, per: 1, amount: 46700 }
  ];
  const total = corporate ? 132950 : 133003;
  return {
    invoiceNumber: 'SAMPLE/0001',
    invoiceDate: now,
    issuedAt: now,
    status: 'issued',
    transactionType: 'Sale',
    billKind: corporate ? 'bill_of_supply' : 'tax_invoice',
    branchCode: 'HO',
    placeOfSupply: '',
    descriptionOfService: 'Foreign Exchange Services',
    purposeOfVisit: 'Leisure Travel',
    countryToVisit: 'United States',
    items,
    grossInr: 132950,
    baseAmount: 132950,
    gstTaxableValue: corporate ? 0 : 290,
    taxes: corporate ? [] : [{ code: 'CGST', name: 'CGST', percentage: 9, amount: 26.1 }, { code: 'SGST', name: 'SGST', percentage: 9, amount: 26.1 }],
    totalTaxes: corporate ? 0 : 52.2,
    totalCommission: 0,
    totalOtherCharges: 0,
    roundOff: corporate ? 0 : 0.8,
    tcs: { amount: 0 },
    totalInvoiceValue: total,
    totalInvoiceValueInWords: amountToIndianWords(total),
    payment: { cashInr: 0, cardInr: 0, chequeInr: 0, bankTransferInr: total },
    customerSnapshot: {
      fullName: corporate ? 'SAMPLE FOREX PVT LTD' : 'Asha Rao (sample)',
      panNumber: corporate ? 'AAACS1234K' : 'ABCDE1234F',
      passportNumber: 'Z1234567',
      nationality: 'Indian',
      mobile: '9800000000',
      residentialAddress: '12 Sample Street, Mumbai 400001',
      stateCode: '27'
    },
    partySnapshot: corporate
      ? { partyName: 'SAMPLE FOREX PVT LTD', partyCode: 'SFX01', panNumber: 'AAACS1234K', address: '12 Sample Street, Mumbai 400001', state: 'Maharashtra', stateCode: '27', contactPerson: 'R. Mehta', contactNo: '9800000000', rbiLicenseNo: 'FE.MUM.FFMC/2026/099' }
      : {},
    formA2: {},
    annexure: {},
    femaDeclaration: {},
    signatures: {},
    electronicReference: {},
    tcsAnnexure: {}
  };
};

export const previewBillTemplate = async (req, res, next) => {
  try {
    const { kind, id } = req.params;
    if (!BILL_TEMPLATES[kind]?.some((t) => t.id === id)) throw new AppError('Unknown bill template', 404);
    const company = (await CompanySettings.findOne()) || {};
    const corporate = kind === 'corporate';
    const pdfDoc = await PDFDocument.create();
    const fonts = await embedBillFonts(pdfDoc);
    const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    const anchors = {};
    const draw = corporate ? PAGE_DRAWERS.bos : id === 'modern' ? PAGE_DRAWERS.memo : PAGE_DRAWERS.page1;
    await draw(pdfDoc, page, fonts, { invoice: sampleInvoice(corporate), company, lrsHistory: [], warnings: [], anchors });
    await drawStamp(pdfDoc, page, 'page1', company, anchors, []);
    const bytes = await pdfDoc.save();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="template-${kind}-${id}.pdf"`);
    res.send(Buffer.from(bytes));
  } catch (err) {
    next(err);
  }
};
