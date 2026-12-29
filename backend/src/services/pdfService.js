import fs from 'fs';
import path from 'path';
import { PDFDocument } from 'pdf-lib';
import { A4_WIDTH, A4_HEIGHT } from '../templates/pdfCoordinates.js';
import CompanySettings from '../models/CompanySettings.js';
import PdfDocument from '../models/PdfDocument.js';
import Invoice from '../models/Invoice.js';
import { PAGE_DRAWERS, embedBillFonts, drawStamp, retailPage1Drawer } from './billLayout.js';

const STORAGE_DIR = path.resolve(process.cwd(), process.env.STORAGE_PATH || './storage/pdfs');

// The customer's earlier LRS purchases this financial year, for the FEMA declaration table.
const lrsHistoryFor = async (invoice) => {
  const pan = invoice.customerSnapshot?.panNumber;
  if (!pan || invoice.transactionType !== 'Sale') return [];
  const d = new Date(invoice.invoiceDate);
  const ist = new Date(d.getTime() + 5.5 * 3600000);
  const fyStartYear = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  const from = new Date(Date.UTC(fyStartYear, 3, 1) - 5.5 * 3600000);
  const rows = await Invoice.find({
    'customerSnapshot.panNumber': pan,
    transactionType: 'Sale',
    counterpartyType: 'public',
    status: 'issued',
    _id: { $ne: invoice._id },
    invoiceDate: { $gte: from, $lte: invoice.invoiceDate }
  })
    .sort({ invoiceDate: 1 })
    .select('invoiceDate invoiceNumber usdEquivalent');
  return rows.map((r) => ({ date: r.invoiceDate, invoiceNumber: r.invoiceNumber, usd: r.usdEquivalent || 0 }));
};

// The pages to print, always in page order whatever order they were ticked in. No choice means every page.
export const pagesToPrint = (corporate, selectedForms) => {
  // A corporate bill is a single-page Bill of Supply.
  const allowed = corporate ? ['bos'] : ['page1', 'page2', 'page3', 'page4'];
  const wanted = allowed.filter((k) => Array.isArray(selectedForms) && selectedForms.includes(k));
  return wanted.length ? wanted : allowed;
};

export const generateInvoicePdf = async ({ invoice, user, selectedForms }) => {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const company = (await CompanySettings.findOne()) || {};
  const corporate = invoice.billKind === 'bill_of_supply';
  const formsToBuild = pagesToPrint(corporate, selectedForms);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${invoice.invoiceNumber || 'Draft bill'} - ${company.companyName || ''}`);
  const fonts = await embedBillFonts(pdfDoc);
  const warnings = [];
  const missingFields = [];
  const cust = invoice.customerSnapshot || {};
  if (!cust.fullName) missingFields.push('Customer Name');
  if (!cust.panNumber && !corporate) missingFields.push('PAN Number');

  const lrsHistory = formsToBuild.includes('page4') ? await lrsHistoryFor(invoice) : [];
  // Pages are drawn from scratch in the layout of the printed bill (see billLayout.js).
  const anchors = {};
  for (const key of formsToBuild) {
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    const pageAnchors = corporate ? {} : anchors;
    // Page 1 follows the company's chosen bill template (Advanced, Bill template).
    const draw = key === 'page1' ? retailPage1Drawer(company) : PAGE_DRAWERS[key];
    await draw(pdfDoc, page, fonts, { invoice, company, lrsHistory, warnings, anchors: pageAnchors });
    await drawStamp(pdfDoc, page, corporate ? 'page1' : key, company, pageAnchors, warnings);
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
  // Bill numbers repeat between companies, so each company's files sit in a folder of their own.
  const folder = path.join(STORAGE_DIR, String(invoice.tenantId || 'shared'));
  fs.mkdirSync(folder, { recursive: true });
  const storageKey = path.join(folder, fileName);
  fs.writeFileSync(storageKey, pdfBytes);

  const docRecord = await PdfDocument.create({
    invoiceId: invoice._id,
    invoiceNumber: invoice.invoiceNumber || 'DRAFT',
    customerId: invoice.customerId || undefined,
    branchCode: invoice.branchCode,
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
