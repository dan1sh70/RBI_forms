import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Branch from '../src/models/Branch.js';
import Customer from '../src/models/Customer.js';
import StockLedger from '../src/models/StockLedger.js';
import Tenant, { accessOf } from '../src/models/Tenant.js';
import { runWithTenant, runUnscoped } from '../src/tenancy/context.js';
import { generateNextInvoiceNumber } from '../src/services/invoiceNumberService.js';
import { syncTenantIndexes } from '../src/config/seed.js';

let mongo;
let a;
let b;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await syncTenantIndexes();
  a = await Tenant.create({ name: 'Alpha Forex', code: 'ALPHA' });
  b = await Tenant.create({ name: 'Beta Money', code: 'BETA' });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

test('each company sees only its own rows, and may reuse the same codes', async () => {
  await runWithTenant(a._id, () => Branch.create({ code: 'HO-01', name: 'Alpha HO' }));
  await runWithTenant(b._id, () => Branch.create({ code: 'HO-01', name: 'Beta HO' }));
  const seenByA = await runWithTenant(a._id, () => Branch.find());
  assert.deepEqual(seenByA.map((x) => x.name), ['Alpha HO']);
  assert.equal(String(seenByA[0].tenantId), String(a._id));
  assert.equal(await runWithTenant(b._id, () => Branch.countDocuments()), 1);
  assert.equal(await runUnscoped(() => Branch.countDocuments()), 2);
  // findById cannot reach another company's row
  assert.equal(await runWithTenant(b._id, () => Branch.findById(seenByA[0]._id)), null);
  // a duplicate inside one company is still refused
  await assert.rejects(runWithTenant(a._id, () => Branch.create({ code: 'HO-01', name: 'dup' })));
});

test('same PAN can be a customer of two companies', async () => {
  const c = { fullName: 'Asha Rao', panNumber: 'ABCDE1234F', mobile: '9999999999', residentialAddress: 'Pune' };
  await runWithTenant(a._id, () => Customer.create(c));
  await runWithTenant(b._id, () => Customer.create(c));
  assert.equal(await runWithTenant(a._id, () => Customer.countDocuments({ panNumber: 'ABCDE1234F' })), 1);
});

test('aggregations, distinct and insertMany stay inside the company', async () => {
  const entry = (branchCode, qtyIn) => ({ branchCode, currencyCode: 'USD', instrument: 'CN', entryDate: new Date(), category: 'opening', qtyIn });
  await runWithTenant(a._id, () => StockLedger.insertMany([entry('HO-01', 100), entry('A-02', 50)]));
  await runWithTenant(b._id, () => StockLedger.insertMany([entry('HO-01', 7)]));
  const [sumA] = await runWithTenant(a._id, () => StockLedger.aggregate([{ $group: { _id: null, q: { $sum: '$qtyIn' } } }]));
  assert.equal(sumA.q, 150);
  const codesB = await runWithTenant(b._id, () => StockLedger.distinct('branchCode'));
  assert.deepEqual(codesB, ['HO-01']);
});

test('bill numbers run separately per company', async () => {
  const date = new Date('2026-12-01');
  const a1 = await runWithTenant(a._id, () => generateNextInvoiceNumber(date));
  const a2 = await runWithTenant(a._id, () => generateNextInvoiceNumber(date));
  const b1 = await runWithTenant(b._id, () => generateNextInvoiceNumber(date));
  assert.equal(a1.invoiceNumber, 'INV/2026-27/0001');
  assert.equal(a2.invoiceNumber, 'INV/2026-27/0002');
  assert.equal(b1.invoiceNumber, 'INV/2026-27/0001');
});

test('subscription state: suspended beats expired beats trial', () => {
  const now = new Date('2026-12-17T10:00:00');
  const t = (o) => ({ status: 'active', subscription: { type: 'paid', endDate: null }, ...o });
  assert.equal(accessOf(t({}), now).state, 'active');
  assert.equal(accessOf(t({ subscription: { type: 'trial', endDate: new Date('2026-12-20') } }), now).state, 'trial');
  assert.equal(accessOf(t({ subscription: { type: 'trial', endDate: new Date('2026-12-20') } }), now).daysLeft, 3);
  const expired = accessOf(t({ subscription: { type: 'paid', endDate: new Date('2026-12-16T23:59:59') } }), now);
  assert.equal(expired.state, 'expired');
  assert.equal(expired.blocked, true);
  assert.equal(accessOf(t({ status: 'suspended' }), now).state, 'suspended');
  assert.equal(accessOf(null, now).blocked, true);
});
