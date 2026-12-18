import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Branch from '../src/models/Branch.js';
import Customer from '../src/models/Customer.js';
import FormSubmission from '../src/models/FormSubmission.js';
import Invoice from '../src/models/Invoice.js';
import Payment from '../src/models/Payment.js';
import PdfDocument from '../src/models/PdfDocument.js';
import Tenant from '../src/models/Tenant.js';
import User from '../src/models/User.js';
import { getCustomer, lastBillForCustomer, listCustomers, lookupByPan, updateCustomer } from '../src/controllers/customerController.js';
import { cancelDraftInvoice, createInvoice, getDashboardStats, getInvoice, listInvoices, previewInvoice } from '../src/controllers/invoiceController.js';
import { generateForInvoice, listPdfDocuments, streamPdfDocument } from '../src/controllers/pdfController.js';
import { createPayment, createStaff, listPayments } from '../src/controllers/configController.js';
import { listFormSubmissions } from '../src/controllers/formController.js';
import { upsertBranch } from '../src/controllers/branchController.js';
import { backfillBranches } from '../src/services/branchScope.js';
import { runWithTenant } from '../src/tenancy/context.js';

let mongo;
let tenant;
let admin;
let anu; // works at A-01
let bala; // works at B-01
let bill; // a bill made at A-01
let customer;

const call = (handler, user, req = {}) =>
  runWithTenant(tenant._id, () =>
    new Promise((resolve, reject) => {
      const res = { status: () => res, json: resolve, setHeader: () => {} };
      handler({ body: {}, query: {}, params: {}, headers: {}, get: () => '', user, ...req }, res, reject);
    })
  );
const notFound = (promise) => assert.rejects(promise, (e) => e.statusCode === 404);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  tenant = await Tenant.create({ name: 'Alpha', code: 'ALPHA', limits: { maxUsers: 6, maxBranches: 2, maxUsersPerBranch: 3 } });
  await runWithTenant(tenant._id, async () => {
    await Branch.create([{ code: 'A-01', name: 'A' }, { code: 'B-01', name: 'B' }]);
    const user = (name, role, branchCode) => User.create({ name, email: `${name}@example.com`, password: 'long-enough', role, branchCode });
    admin = await user('admin', 'admin', 'A-01');
    anu = await user('anu', 'staff', 'A-01');
    bala = await user('bala', 'manager', 'B-01');
    customer = await Customer.create({ fullName: 'Asha Rao', panNumber: 'ABCDE1234F', mobile: '9999999999', residentialAddress: 'Pune', createdBy: anu._id });
    bill = await Invoice.create({ customerId: customer._id, customerSnapshot: { fullName: customer.fullName, panNumber: customer.panNumber }, branchCode: 'A-01', status: 'draft', invoiceDate: new Date(), financialYear: '2026-27', currencyCode: 'USD', foreignAmount: 1, exchangeRate: 85, baseAmount: 85, totalInvoiceValue: 85, createdBy: anu._id });
    await Payment.create({ invoiceId: bill._id, customerId: customer._id, amount: 10, paymentMode: 'Cash', recordedBy: admin._id });
    await PdfDocument.create({ invoiceId: bill._id, invoiceNumber: 'X', fileName: 'x.pdf', storageKey: '/nowhere/x.pdf', fileSize: 1, generatedBy: admin._id });
    await FormSubmission.create({ formTemplateId: new mongoose.Types.ObjectId(), formVersion: 1, data: { a: 1 }, submittedBy: anu._id });
  });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

test('older records get the branch of their bill, or of who entered them', async () => {
  await runWithTenant(tenant._id, backfillBranches);
  await runWithTenant(tenant._id, async () => {
    assert.deepEqual([...(await Customer.findById(customer._id)).branchCodes], ['A-01']);
    for (const model of [Payment, PdfDocument, FormSubmission]) assert.equal((await model.findOne()).branchCode, 'A-01');
  });
});

test('staff see the records of their own branch only; administrators see all', async () => {
  const lists = { listCustomers, listInvoices, listPayments, listPdfDocuments };
  for (const [name, list] of Object.entries(lists)) {
    assert.equal((await call(list, anu)).items.length, 1, `${name} own branch`);
    assert.equal((await call(list, bala)).items.length, 0, `${name} other branch`);
    assert.equal((await call(list, admin)).items.length, 1, `${name} admin`);
  }
  assert.equal((await runWithTenant(tenant._id, () => FormSubmission.countDocuments({ branchCode: 'B-01' }))), 0);
  assert.equal((await call(getDashboardStats, bala)).recentInvoices.length, 0);
  assert.equal((await call(getDashboardStats, bala)).stats.pendingKycCount, 0);
});

test('opening another branch\'s record by its id answers "not found"', async () => {
  const pdf = await runWithTenant(tenant._id, () => PdfDocument.findOne());
  const id = { params: { id: String(bill._id) } };
  await notFound(call(getInvoice, bala, id));
  await notFound(call(cancelDraftInvoice, bala, id));
  await notFound(call(generateForInvoice, bala, { params: { invoiceId: String(bill._id) } }));
  await notFound(call(streamPdfDocument, bala, { params: { id: String(pdf._id) } }));
  await notFound(call(createPayment, bala, { body: { invoiceId: String(bill._id), customerId: String(customer._id), amount: 1, paymentMode: 'Cash' } }));
  await notFound(call(getCustomer, bala, { params: { id: String(customer._id) } }));
  await notFound(call(updateCustomer, bala, { params: { id: String(customer._id) }, body: { mobile: '9999999999' } }));
  await notFound(call(createInvoice, bala, { body: { customerId: String(customer._id) } }));
  await notFound(call(previewInvoice, bala, { body: { customerId: String(customer._id) } }));
  await notFound(call(createInvoice, anu, { body: {} }));
  assert.equal(String((await call(getInvoice, anu, id)).invoice._id), String(bill._id));
});

test('a form cannot hand a customer to another branch', async () => {
  await call(updateCustomer, anu, { params: { id: String(customer._id) }, body: { city: 'Pune', branchCodes: ['A-01', 'B-01'], tenantId: null } });
  assert.equal((await call(listCustomers, bala)).items.length, 0);
});

test('the full PAN brings a customer to the branch, without the other branch\'s bills', async () => {
  assert.equal((await call(lookupByPan, bala, { params: { pan: customer.panNumber } })).found, true);
  assert.equal((await call(listCustomers, bala)).items.length, 1);
  assert.equal((await call(lastBillForCustomer, bala, { params: { id: String(customer._id) } })).invoice, null);
  assert.ok((await call(lastBillForCustomer, anu, { params: { id: String(customer._id) } })).invoice);
});

test('the company admin adds users to real branches, up to the subscription', async () => {
  const add = (n, branchCode) => call(createStaff, admin, { body: { name: n, email: `${n}@example.com`, password: 'long-enough', role: 'staff', branchCode } });
  await assert.rejects(add('x', 'NOPE'), /Unknown branch/);
  await add('c1', 'A-01');
  await assert.rejects(add('c2', 'A-01'), /A-01 is full/);
  await add('c2', 'B-01');
  await assert.rejects(call(upsertBranch, admin, { body: { code: 'C-01', name: 'C' } }), /allows 2 active branches/);
});
