import { Router } from 'express';
import { protect, authorize, companyUsersOnly } from '../middleware/auth.js';
import { requirePermission } from '../services/permissions.js';
import { lookupByPan, scanKyc, lastBillForCustomer, listCustomers, getCustomer, createCustomer, updateCustomer } from '../controllers/customerController.js';
import {
  createInvoice,
  updateDraftInvoice,
  issueInvoice,
  listInvoices,
  getInvoice,
  getDashboardStats,
  previewInvoice,
  reverseInvoice,
  cancelDraftInvoice,
  retryEinvoice
} from '../controllers/invoiceController.js';
import {
  listBalances,
  listLedger,
  createTransfer,
  createOpeningStock,
  listTcsRules,
  updateTcsRule
} from '../controllers/stockController.js';
import {
  listTaxes,
  upsertTax,
  listCurrencies,
  upsertCurrency,
  getCompanySettings,
  updateCompanySettings,
  getLicenceReminder,
  listStaff,
  createStaff,
  updateStaffStatus,
  listPayments,
  createPayment,
  listAuditLogs
} from '../controllers/configController.js';
import {
  listFormTemplates,
  createFormTemplate,
  updateFormTemplate,
  listFormSubmissions,
  createFormSubmission
} from '../controllers/formController.js';
import { flm1, flm8, flmCatalog, flmReport, businessCatalog, businessReport, finnetCtr, finnetStr, register, ratio, listDayCloses, createDayClose, deleteDayClose } from '../controllers/reportController.js';
import { listBranches, upsertBranch, listFyLocks, lockFy, unlockFy } from '../controllers/branchController.js';
import { listParties, getParty, createParty, updateParty } from '../controllers/corporatePartyController.js';
import { generateForInvoice, sendInvoice, integrationStatus, listPdfDocuments, streamPdfDocument } from '../controllers/pdfController.js';
import { addCashEntry, cancelEntry, cashEntryOptions, listCashEntries } from '../controllers/cashEntryController.js';

const router = Router();

router.use(protect, companyUsersOnly);

// Dashboard
router.get('/dashboard/stats', getDashboardStats);

// Customers & PAN lookup
router.post('/kyc/scan', scanKyc);
router.get('/customers/pan/:pan', lookupByPan);
router.get('/customers', listCustomers);
router.get('/customers/:id/last-bill', lastBillForCustomer);
router.get('/customers/:id', getCustomer);
router.post('/customers', createCustomer);
router.put('/customers/:id', updateCustomer);

// Corporate party master (FFMCs, AD banks, RMCs, franchisees)
router.get('/corporate-parties', listParties);
router.get('/corporate-parties/:id', getParty);
router.post('/corporate-parties', createParty);
router.put('/corporate-parties/:id', updateParty);

// Invoices
router.get('/invoices', listInvoices);
router.get('/invoices/:id', getInvoice);
router.post('/invoices/preview', previewInvoice);
router.post('/invoices', createInvoice);
router.put('/invoices/:id', updateDraftInvoice);
router.post('/invoices/:id/issue', issueInvoice);
router.post('/invoices/:id/reverse', requirePermission('invoice.reverse'), reverseInvoice);
router.post('/invoices/:id/cancel', cancelDraftInvoice);
router.post('/invoices/:id/einvoice', retryEinvoice);

// Stock ledger
router.get('/stock/balances', listBalances);
router.get('/stock/ledger', listLedger);
router.post('/stock/transfers', createTransfer);
router.post('/stock/opening', requirePermission('stock.opening'), createOpeningStock);

// Cash book (cash in, cash out) and expenses
router.get('/cash-entries/options', requirePermission('cash.entry'), cashEntryOptions);
router.get('/cash-entries', requirePermission('cash.entry'), listCashEntries);
router.post('/cash-entries', requirePermission('cash.entry'), addCashEntry);
router.post('/cash-entries/:id/cancel', requirePermission('cash.cancel'), cancelEntry);

// RBI reports and day-end close
router.get('/reports/flm', flmCatalog);
router.get('/reports/flm/:id', flmReport);
router.get('/reports/business', businessCatalog);
router.get('/reports/business/:id', businessReport);
router.get('/reports/finnet/ctr', authorize('admin'), finnetCtr);
router.post('/reports/finnet/str', authorize('admin'), finnetStr);
router.get('/reports/flm1', flm1);
router.get('/reports/flm8', flm8);
router.get('/reports/register', register);
router.get('/reports/sales-purchase-ratio', ratio);
router.get('/reports/audit-gst', authorize('ca'), (req, res, next) => {
  req.query.type = 'gst_summary';
  return register(req, res, next);
});
router.get('/day-close', listDayCloses);
router.post('/day-close', createDayClose);
router.delete('/day-close/:branchCode/:businessDate', requirePermission('day.reopen'), deleteDayClose);

// Branches and financial-year locks
router.get('/branches', listBranches);
router.post('/branches', requirePermission('branches.manage'), upsertBranch);
router.put('/branches/:id', requirePermission('branches.manage'), upsertBranch);
router.get('/fy-locks', listFyLocks);
router.post('/fy-locks', requirePermission('fy.lock'), lockFy);
router.delete('/fy-locks/:financialYear', requirePermission('fy.lock'), unlockFy);

// TCS rules
router.get('/tcs-rules', listTcsRules);
router.put('/tcs-rules/:id', authorize('admin'), updateTcsRule);

// PDFs
router.post('/pdfs/generate/:invoiceId', generateForInvoice);
router.post('/invoices/:invoiceId/send', sendInvoice);
router.get('/integrations/status', integrationStatus);
router.get('/pdfs', listPdfDocuments);
router.get('/pdfs/:id/file', streamPdfDocument);

// Dynamic Forms
router.get('/forms/templates', listFormTemplates);
router.post('/forms/templates', authorize('admin'), createFormTemplate);
router.put('/forms/templates/:id', authorize('admin'), updateFormTemplate);
router.get('/forms/submissions', listFormSubmissions);
router.post('/forms/submissions', createFormSubmission);

// Payments
router.get('/payments', listPayments);
router.post('/payments', createPayment);

// Configs
router.get('/taxes', listTaxes);
router.post('/taxes', authorize('admin'), upsertTax);
router.put('/taxes/:id', authorize('admin'), upsertTax);

router.get('/currencies', listCurrencies);
router.post('/currencies', requirePermission('rates.edit'), upsertCurrency);
router.put('/currencies/:id', requirePermission('rates.edit'), upsertCurrency);

router.get('/settings/company', getCompanySettings);
router.put('/settings/company', authorize('admin'), updateCompanySettings);
router.get('/licence-reminder', getLicenceReminder);

// Staff & Audit (Admin only)
router.get('/staff', authorize('admin'), listStaff);
router.post('/staff', authorize('admin'), createStaff);
router.put('/staff/:id', authorize('admin'), updateStaffStatus);
router.get('/audit-logs', authorize('admin'), listAuditLogs);

export default router;
