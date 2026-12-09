import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { A4_WIDTH, A4_HEIGHT, PDF_COORDINATES } from '../templates/pdfCoordinates.js';
import CompanySettings from '../models/CompanySettings.js';
import PdfDocument from '../models/PdfDocument.js';

const ROOT_DIR = path.resolve(process.cwd(), '..');
const PAGE_TEMPLATES = {
  page1: path.join(ROOT_DIR, 'Page1TaxInvoiceDigital.pdf'),
  page2: path.join(ROOT_DIR, 'Page2FormA2Digital.pdf'),
  page3: path.join(ROOT_DIR, 'Page3AnnexureDigital.pdf'),
  page4: path.join(ROOT_DIR, 'Page4FEMADeclarationDigital.pdf')
};
const STORAGE_DIR = path.resolve(process.cwd(), process.env.STORAGE_PATH || './storage/pdfs');

const formatDate = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' });
};

const drawTextSafe = (page, font, text, { x, y, maxWidth = 200, size = 8.5 }, warnings = []) => {
  const str = String(text ?? '').trim();
  if (!str) return;
  let display = str;
  const textWidth = font.widthOfTextAtSize(display, size);
  if (maxWidth && textWidth > maxWidth) {
    warnings.push(`Text truncated for "${str.slice(0, 24)}..."`);
    while (display.length > 3 && font.widthOfTextAtSize(display + '...', size) > maxWidth) {
      display = display.slice(0, -1);
    }
    display += '...';
  }
  page.drawText(display, { x, y, size, font, color: rgb(0.05, 0.05, 0.08) });
};

const embedSignature = async (pdfDoc, page, dataUrl, coords) => {
  if (!dataUrl || !dataUrl.startsWith('data:image')) return;
  try {
    const base64 = dataUrl.split(',')[1];
    const buffer = Buffer.from(base64, 'base64');
    const pngBuffer = await sharp(buffer).resize(240, 80, { fit: 'inside' }).png().toBuffer();
    const img = await pdfDoc.embedPng(pngBuffer);
    page.drawImage(img, {
      x: coords.x,
      y: coords.y,
      width: coords.width,
      height: coords.height
    });
  } catch (err) {
    console.error('Signature embed warning:', err.message);
  }
};

const createFallbackFourPageTemplate = async (pdfDoc, font, boldFont) => {
  const p1 = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const p2 = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const p3 = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  const p4 = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);

  // Page 1 header & structure
  p1.drawText('TAX INVOICE - CASH MEMO', { x: 205, y: 790, size: 13, font: boldFont });
  p1.drawText('Duplicate Copy', { x: 460, y: 805, size: 9, font });
  p1.drawText('ANNEXURE (Details of the TCS)', { x: 195, y: 120, size: 11, font: boldFont });

  // Page 2 header
  p2.drawText('Form A2', { x: 270, y: 795, size: 13, font: boldFont });
  p2.drawText('Application cum Declaration (To be completed by the Applicant)', { x: 160, y: 778, size: 9.5, font });
  p2.drawText('I. Details of the Applicant:', { x: 40, y: 715, size: 10, font: boldFont });
  p2.drawText('2. Foreign Exchange to be remitted/Draft to be issued:', { x: 40, y: 445, size: 10, font: boldFont });

  // Page 3 header
  p3.drawText('Annexure', { x: 45, y: 790, size: 11, font: boldFont });
  p3.drawText('Additional Information declared by the Applicant', { x: 180, y: 335, size: 10, font: boldFont });

  // Page 4 header
  p4.drawText('Declaration under section 10 (5) of FEMA 1999', { x: 165, y: 790, size: 12, font: boldFont });
  p4.drawText('Payment details', { x: 45, y: 385, size: 10, font: boldFont });
  p4.drawText('Certificate by the Full-Fledged Money Changer', { x: 175, y: 165, size: 10.5, font: boldFont });

  return [p1, p2, p3, p4];
};

export const generateInvoicePdf = async ({ invoice, user, selectedForms = ['page1', 'page2', 'page3', 'page4'] }) => {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const company = (await CompanySettings.findOne()) || {};
  const formsToBuild = Array.isArray(selectedForms) && selectedForms.length > 0
    ? selectedForms
    : ['page1', 'page2', 'page3', 'page4'];

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageMap = {};
  for (const key of formsToBuild) {
    const tplPath = PAGE_TEMPLATES[key];
    if (tplPath && fs.existsSync(tplPath)) {
      const srcDoc = await PDFDocument.load(fs.readFileSync(tplPath));
      const [copiedPage] = await pdfDoc.copyPages(srcDoc, [0]);
      pdfDoc.addPage(copiedPage);
      pageMap[key] = copiedPage;
    } else {
      const blank = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      pageMap[key] = blank;
    }
  }

  const p1 = pageMap.page1;
  const p2 = pageMap.page2;
  const p3 = pageMap.page3;
  const p4 = pageMap.page4;

  const warnings = [];
  const missingFields = [];
  const cust = invoice.customerSnapshot || {};

  if (!cust.fullName) missingFields.push('Customer Name');
  if (!cust.panNumber) missingFields.push('PAN Number');

  // --- PAGE 1 ---
  if (p1) {
    const c1 = PDF_COORDINATES.page1;
    drawTextSafe(p1, font, company.gstinNo, c1.company.gstinNo, warnings);
    drawTextSafe(p1, font, company.sacCode, c1.company.sacCode, warnings);
    drawTextSafe(p1, font, company.stateCode, c1.company.stateCode, warnings);
    drawTextSafe(p1, boldFont, company.companyName, c1.company.companyName, warnings);
    drawTextSafe(p1, font, company.contactNo, c1.company.contactNo, warnings);
    drawTextSafe(p1, font, company.address, c1.company.address, warnings);
    drawTextSafe(p1, font, company.emailId, c1.company.emailId, warnings);
    drawTextSafe(p1, boldFont, invoice.invoiceNumber || 'DRAFT', c1.company.invoiceNo, warnings);
    drawTextSafe(p1, font, formatDate(invoice.invoiceDate), c1.company.dateOfInvoice, warnings);
    drawTextSafe(p1, font, invoice.manualBillRef, c1.company.manualBillRef, warnings);
    drawTextSafe(p1, font, company.panNo, c1.company.panNo, warnings);
    drawTextSafe(p1, font, invoice.placeOfSupply || company.defaultPlaceOfSupply, c1.company.placeOfSupply, warnings);
    drawTextSafe(p1, font, invoice.descriptionOfService, c1.company.descriptionOfService, warnings);
    drawTextSafe(p1, font, company.rbiLicenseNo, c1.company.rbiLicenseNo, warnings);
    drawTextSafe(p1, font, company.gstRefNo, c1.company.gstRefNo, warnings);

    drawTextSafe(p1, boldFont, cust.fullName, c1.customer.partyName, warnings);
    drawTextSafe(p1, font, cust.fullName, c1.customer.paxName, warnings);
    drawTextSafe(p1, font, cust.panNumber, c1.customer.panNo, warnings);
    drawTextSafe(p1, font, cust.residentialAddress, c1.customer.address, warnings);
    drawTextSafe(p1, font, cust.stateCode, c1.customer.stateCode, warnings);
    drawTextSafe(p1, font, cust.gstinUin, c1.customer.gstinUin, warnings);
    drawTextSafe(p1, font, cust.mobile, c1.customer.contactNo, warnings);
    drawTextSafe(p1, font, cust.nationality, c1.customer.nationality, warnings);
    drawTextSafe(p1, font, cust.passportNumber, c1.customer.passportNo, warnings);
    drawTextSafe(p1, font, invoice.countryToVisit, c1.customer.countryToVisit, warnings);
    drawTextSafe(p1, font, invoice.purposeOfVisit, c1.customer.purposeOfVisit, warnings);
    drawTextSafe(p1, font, invoice.paidByName || cust.fullName, c1.customer.paidByName, warnings);
    drawTextSafe(p1, font, invoice.paidByPan || cust.panNumber, c1.customer.paidByPan, warnings);

    (invoice.items || []).slice(0, 2).forEach((item, idx) => {
      const y = c1.itemRowY - idx * 14;
      drawTextSafe(p1, font, item.srNo, { x: c1.itemCols.srNo, y, size: 8.5 });
      drawTextSafe(p1, font, item.currency, { x: c1.itemCols.currency, y, size: 8.5 });
      drawTextSafe(p1, font, item.si, { x: c1.itemCols.si, y, size: 8.5 });
      drawTextSafe(p1, font, item.peAmount, { x: c1.itemCols.peAmount, y, size: 8.5 });
      drawTextSafe(p1, font, item.rate, { x: c1.itemCols.rate, y, size: 8.5 });
      drawTextSafe(p1, font, item.per, { x: c1.itemCols.per, y, size: 8.5 });
      drawTextSafe(p1, font, item.taxableValue.toFixed(2), { x: c1.itemCols.taxableValue, y, size: 8.5 });
      drawTextSafe(p1, font, item.amount.toFixed(2), { x: c1.itemCols.amount, y, size: 8.5 });
    });

    drawTextSafe(p1, boldFont, invoice.baseAmount?.toFixed(2), c1.totals.totalAmount, warnings);
    // GST lines: CGST + SGST inside the state, or a single IGST line across states
    const [tax1, tax2] = invoice.taxes || [];
    if (tax1) drawTextSafe(p1, font, Number(tax1.amount).toFixed(2), c1.totals.igst, warnings);
    if (tax2) drawTextSafe(p1, font, Number(tax2.amount).toFixed(2), c1.totals.sgst, warnings);
    drawTextSafe(p1, font, invoice.totalTaxes?.toFixed(2), c1.totals.totalTaxes, warnings);
    // Other charges on the printed invoice = commission + TCS + any manual charges
    const printedOther =
      Number(invoice.totalCommission || 0) + Number(invoice.tcs?.amount || 0) + Number(invoice.totalOtherCharges || 0);
    drawTextSafe(p1, font, printedOther.toFixed(2), c1.totals.otherCharges, warnings);
    drawTextSafe(p1, font, invoice.roundOff?.toFixed(2), c1.totals.roundOff, warnings);
    drawTextSafe(p1, boldFont, invoice.totalInvoiceValue?.toFixed(2), c1.totals.totalInFigure, warnings);
    drawTextSafe(p1, font, invoice.totalInvoiceValueInWords, c1.totals.totalInWords, warnings);

    // GST e-invoice: signed QR code (top right) and IRN details under the total
    const ei = invoice.einvoice || {};
    if (ei.status === 'generated' && ei.signedQrCode) {
      const qrPng = await QRCode.toBuffer(ei.signedQrCode, { errorCorrectionLevel: 'L', margin: 1, width: 300 });
      const qrImg = await pdfDoc.embedPng(qrPng);
      p1.drawImage(qrImg, { x: 518, y: 762, width: 66, height: 66 });
      const small = { size: 6.5, font, color: rgb(0.05, 0.05, 0.08) };
      p1.drawText(`IRN: ${ei.irn}`, { x: 45, y: 304, ...small });
      p1.drawText(`Ack No: ${ei.ackNo}   Ack Date: ${new Date(ei.ackDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}${ei.mode === 'sandbox' ? '   (SANDBOX e-invoice, not registered with the IRP)' : ''}`, { x: 45, y: 296, ...small });
    }

    await embedSignature(pdfDoc, p1, invoice.signatures?.customerSignature, c1.signatures.customer);
    await embedSignature(pdfDoc, p1, invoice.signatures?.authorisedSignatory, c1.signatures.authorised);
  }

  // --- PAGE 2 (Form A2) ---
  if (p2) {
    const c2 = PDF_COORDINATES.page2;
    const a2 = invoice.formA2 || {};
    drawTextSafe(p2, font, cust.fullName, c2.applicant.name, warnings);
    drawTextSafe(p2, font, cust.residentialAddress, c2.applicant.address, warnings);
    drawTextSafe(p2, font, cust.panNumber, c2.applicant.panNo, warnings);
    drawTextSafe(p2, font, cust.passportNumber, c2.applicant.passportNo, warnings);
    drawTextSafe(p2, font, cust.passportPlaceOfIssue, c2.applicant.placeOfIssue, warnings);
    drawTextSafe(p2, font, formatDate(cust.passportIssueDate), c2.applicant.dateOfIssue, warnings);
    drawTextSafe(p2, font, formatDate(cust.passportExpiryDate), c2.applicant.expiryDate, warnings);
    drawTextSafe(p2, font, cust.nationality, c2.applicant.nationality, warnings);
    drawTextSafe(p2, font, cust.residentialStatus, c2.applicant.residentialStatus, warnings);
    drawTextSafe(p2, font, cust.email, c2.applicant.email, warnings);
    drawTextSafe(p2, font, cust.mobile, c2.applicant.mobile, warnings);
    drawTextSafe(p2, font, invoice.countryToVisit, c2.applicant.countryOfVisit, warnings);
    drawTextSafe(p2, font, a2.durationDays, c2.applicant.durationDays, warnings);
    drawTextSafe(p2, font, a2.airlineTicketNo, c2.applicant.airlineTicketNo, warnings);
    drawTextSafe(p2, font, a2.dateOfTravel, c2.applicant.dateOfTravel, warnings);
    drawTextSafe(p2, font, a2.remitterName || cust.fullName, c2.applicant.remitterName, warnings);
    drawTextSafe(p2, font, a2.relationship || 'Self', c2.applicant.relationship, warnings);

    drawTextSafe(p2, font, a2.fundTransferred || (invoice.items || []).map((i) => `${i.currency} ${i.peAmount}`).join(', ') || `${invoice.currencyCode} ${invoice.foreignAmount}`, c2.remittance.fundTransferred, warnings);
    drawTextSafe(p2, font, a2.beneficiaryName, c2.remittance.beneficiaryName, warnings);
    drawTextSafe(p2, font, a2.beneficiaryAddress, c2.remittance.beneficiaryAddress, warnings);
    drawTextSafe(p2, font, a2.bankName, c2.remittance.bankName, warnings);
    drawTextSafe(p2, font, a2.bankAddress, c2.remittance.bankAddress, warnings);
    drawTextSafe(p2, font, a2.accountIbanNo, c2.remittance.accountIbanNo, warnings);
    drawTextSafe(p2, font, a2.swiftOrSort, c2.remittance.swiftOrSort, warnings);
    drawTextSafe(p2, font, a2.transitCode, c2.remittance.transitCode, warnings);
    drawTextSafe(p2, font, a2.bsbCode, c2.remittance.bsbCode, warnings);

    drawTextSafe(p2, font, '1', c2.lrsRow.siNo);
    drawTextSafe(p2, font, a2.underLrs || 'Yes', c2.lrsRow.underLrs);
    drawTextSafe(p2, font, a2.purposeCode || 'S0306', c2.lrsRow.purposeCode);
    drawTextSafe(p2, font, a2.purposeDescription || 'Other travel', c2.lrsRow.description);
    drawTextSafe(p2, font, a2.declarationDate || formatDate(invoice.invoiceDate), c2.declarationDate);
    await embedSignature(pdfDoc, p2, invoice.signatures?.customerSignature, c2.signature);
  }

  // --- PAGE 3 (Annexure) ---
  if (p3) {
    const c3 = PDF_COORDINATES.page3;
    const anx = invoice.annexure || {};
    drawTextSafe(p3, font, anx.currencyNotes, c3.currencyNotes, warnings);
    drawTextSafe(p3, font, anx.travelCard, c3.travelCard, warnings);
    const cb = anx.purposeCheckboxes || {};
    Object.entries(c3.checkboxes).forEach(([key, pos]) => {
      if (cb[key]) {
        p3.drawText('X', { x: pos.x + 2, y: pos.y + 1, size: 9, font: boldFont });
      }
    });
    drawTextSafe(p3, font, cb.othersSpecify, c3.othersSpecify, warnings);
    drawTextSafe(p3, font, anx.hospitalNameAddress, c3.hospitalNameAddress, warnings);
  }

  // --- PAGE 4 (FEMA Declaration) ---
  if (p4) {
    const c4 = PDF_COORDINATES.page4;
    const fema = invoice.femaDeclaration || {};
    const pay = fema.paymentDetails || {};
    drawTextSafe(p4, font, pay.cash, c4.paymentDetails.cash, warnings);
    drawTextSafe(p4, font, pay.remitterPan || cust.panNumber, c4.paymentDetails.remitterPan, warnings);
    drawTextSafe(p4, font, pay.chequeDdNo, c4.paymentDetails.chequeDdNo, warnings);
    drawTextSafe(p4, font, pay.bankNameBranch, c4.paymentDetails.bankNameBranch, warnings);
    drawTextSafe(p4, font, pay.dated, c4.paymentDetails.dated, warnings);
    drawTextSafe(p4, font, pay.drawnOn, c4.paymentDetails.drawnOn, warnings);
    drawTextSafe(p4, font, pay.cardNo, c4.paymentDetails.cardNo, warnings);
    drawTextSafe(p4, font, pay.cardHolderName, c4.paymentDetails.cardHolderName, warnings);
    drawTextSafe(p4, font, pay.bankTransferFrom, c4.paymentDetails.bankTransferFrom, warnings);

    drawTextSafe(p4, font, fema.declarationDate || formatDate(invoice.invoiceDate), c4.declarationDate);
    await embedSignature(pdfDoc, p4, invoice.signatures?.customerSignature, c4.customerSignature);
    drawTextSafe(p4, font, fema.ffmcOfficialNameDesignation || company.ffmcOfficialName, c4.ffmcOfficial, warnings);
    drawTextSafe(p4, font, fema.ffmcDate || formatDate(invoice.invoiceDate), c4.ffmcDate);
    drawTextSafe(p4, font, fema.ffmcPlace || company.ffmcPlace, c4.ffmcPlace);
    await embedSignature(pdfDoc, p4, invoice.signatures?.ffmcOfficialSignature || invoice.signatures?.authorisedSignatory, c4.ffmcSignature);
  }

  const pages = pdfDoc.getPages();

  // Validate A4 dimensions
  const dimensionsValid = pages.every((pg) => {
    const { width, height } = pg.getSize();
    return Math.abs(width - A4_WIDTH) < 2 && Math.abs(height - A4_HEIGHT) < 2;
  });

  const pdfBytes = await pdfDoc.save();
  const safeInv = (invoice.invoiceNumber || `DRAFT-${invoice._id}`).replace(/[/\\]/g, '_');
  const fileName = `${safeInv}.pdf`;
  const storageKey = path.join(STORAGE_DIR, fileName);
  fs.writeFileSync(storageKey, pdfBytes);

  const docRecord = await PdfDocument.create({
    invoiceId: invoice._id,
    invoiceNumber: invoice.invoiceNumber || 'DRAFT',
    customerId: invoice.customerId,
    fileName,
    storageKey,
    fileSize: pdfBytes.length,
    pageCount: pages.length,
    validationStatus: dimensionsValid && missingFields.length === 0 ? 'passed' : 'failed',
    validationReport: {
      dimensionsValid,
      overflowWarnings: warnings,
      missingFields
    },
    generatedBy: user._id
  });

  return { docRecord, pdfBytes };
};
