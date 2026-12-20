import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import CompanySettings from '../src/models/CompanySettings.js';
import { checkCompliance } from '../src/services/complianceService.js';

const admin = { _id: new mongoose.Types.ObjectId(), role: 'admin', branchCode: 'HO' };
let mongo;
let t;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  t = await Tenant.create({ name: 'Cash Forex', code: 'CASH' });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const blocksFor = async (entity, payment, extra = {}) => {
  const totalInvoiceValue = Object.values(payment).reduce((s, n) => s + n, 0);
  const bill = { transactionType: 'Sale', counterpartyType: 'public', entity, branchCode: 'HO', invoiceDate: new Date(), payment, totalInvoiceValue, ...extra };
  const r = await runWithTenant(t._id, () => checkCompliance({ bill, customer: { panNumber: 'ABCDE1234F' }, user: admin }));
  return r.blocks;
};

for (const entity of ['Individual', 'Corporate']) {
  test(`${entity}: cash must be below 50,000, the rest may be paid another way`, async () => {
    assert.deepEqual(await blocksFor(entity, { cashInr: 49999 }), []);
    assert.equal((await blocksFor(entity, { cashInr: 50000 })).length, 1);
    assert.equal((await blocksFor(entity, { cashInr: 648173 })).length, 1);
    assert.deepEqual(await blocksFor(entity, { bankTransferInr: 648173 }), []);
    assert.deepEqual(await blocksFor(entity, { cashInr: 49999, chequeInr: 598174 }), []);
  });
}

test('a corporate bill says to pay from the company account', async () => {
  assert.match((await blocksFor('Corporate', { cashInr: 648173 }))[0], /same for companies.*company account/);
  assert.doesNotMatch((await blocksFor('Individual', { cashInr: 648173 }))[0], /compan/);
});

const usd = (n) => ({ items: [{ currency: 'USD', peAmount: n, amount: n * 92.5 }], usdRate: 90 });
for (const entity of ['Individual', 'Corporate']) {
  test(`${entity}: card and bank transfer together up to USD 2,000`, async () => {
    assert.deepEqual(await blocksFor(entity, { bankTransferInr: 185500 }, usd(2000)), []);
    assert.match((await blocksFor(entity, { bankTransferInr: 185600 }, usd(2001)))[0], /limited to USD 2,000/);
    assert.equal((await blocksFor(entity, { cardInr: 100000, bankTransferInr: 100000 }, usd(2150))).length, 1);
    // Only the online share counts; cheques are not online
    assert.deepEqual(await blocksFor(entity, { cashInr: 40000, bankTransferInr: 160000 }, usd(2150)), []);
    assert.deepEqual(await blocksFor(entity, { chequeInr: 925000 }, usd(10000)), []);
    const eur = { items: [{ currency: 'EUR', peAmount: 1900, amount: 190000 }], usdRate: 90 };
    assert.equal((await blocksFor(entity, { bankTransferInr: 190000 }, eur)).length, 1);
  });
}

test('bulk bills have no online limit, and a company can change it or turn it off', async () => {
  assert.deepEqual(await blocksFor('Corporate', { bankTransferInr: 925000 }, { ...usd(10000), isBulk: true }), []);
  await runWithTenant(t._id, () => CompanySettings.create({ saleOnlineLimitUsd: 500 }));
  assert.match((await blocksFor('Individual', { bankTransferInr: 55500 }, usd(600)))[0], /USD 500 /);
  await runWithTenant(t._id, () => CompanySettings.updateOne({}, { saleOnlineLimitUsd: 0 }));
  assert.deepEqual(await blocksFor('Individual', { bankTransferInr: 925000 }, usd(10000)), []);
});
