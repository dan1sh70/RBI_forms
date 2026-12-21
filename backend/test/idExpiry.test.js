import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { checkCompliance } from '../src/services/complianceService.js';
import { expiredIds } from '../src/services/idValidity.js';

const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', branchCode: 'HO' };
let mongo;
let t;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  t = await Tenant.create({ name: 'Expiry Forex', code: 'EXP' });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const day = (ymd) => new Date(`${ymd}T00:00:00Z`);

test('a passport is valid through its expiry date and expired the day after', () => {
  const c = { passportNumber: 'Z1234567', passportExpiryDate: day('2026-12-21') };
  assert.deepEqual(expiredIds(c, new Date('2026-12-21T12:00:00+05:30')), []);
  const late = expiredIds(c, new Date('2026-12-22T00:30:00+05:30'));
  assert.equal(late.length, 1);
  assert.match(late[0].message, /Passport Z1234567 expired on 21\/12\/2026/);
});

test('an expired other ID (e.g. visa) is caught too; IDs without a date are not', () => {
  assert.equal(expiredIds({ otherIdType: 'Visa', otherIdValidTill: day('2025-01-01') }).length, 1);
  assert.deepEqual(expiredIds({ passportNumber: 'Z1', otherIdType: 'Aadhaar', otherIdNumber: '1234' }), []);
});

const blocksFor = async (customer, invoiceDate = new Date(), transactionType = 'Sale') => {
  const bill = { transactionType, counterpartyType: 'public', entity: 'Individual', branchCode: 'HO', invoiceDate, payment: { cashInr: 1000 }, totalInvoiceValue: 1000 };
  const r = await runWithTenant(t._id, () => checkCompliance({ bill, customer: { panNumber: 'ABCDE1234F', ...customer }, user: admin }));
  return r.blocks;
};

test('a bill on an expired passport is blocked, for sales and purchases', async () => {
  const expired = { passportNumber: 'Z1234567', passportExpiryDate: day('2024-05-01') };
  assert.ok((await blocksFor(expired)).some((b) => /expired/.test(b)));
  assert.ok((await blocksFor(expired, new Date(), 'Purchase')).some((b) => /expired/.test(b)));
  assert.ok(!(await blocksFor({ passportNumber: 'Z1234567', passportExpiryDate: day('2099-01-01') })).some((b) => /expired/.test(b)));
});

test('a backdated bill checks the passport on the bill date', async () => {
  const c = { passportNumber: 'Z1234567', passportExpiryDate: day('2026-06-30') };
  assert.ok(!(await blocksFor(c, day('2026-06-15'))).some((b) => /expired/.test(b)));
  assert.ok((await blocksFor(c, day('2026-07-02'))).some((b) => /expired/.test(b)));
});
