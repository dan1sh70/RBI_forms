import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Tenant from '../src/models/Tenant.js';
import CompanySettings from '../src/models/CompanySettings.js';
import StockLedger from '../src/models/StockLedger.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { syncTenantIndexes } from '../src/config/seed.js';
import { generateNextInvoiceNumber } from '../src/services/invoiceNumberService.js';
import { policyFromSettings, resolveBackdate, assertStockAvailableOn, fyStartYmd } from '../src/services/backdateService.js';

const admin = { _id: new mongoose.Types.ObjectId(), name: 'Asha Admin', role: 'admin', branchCode: 'HO' };
const staff = { _id: new mongoose.Types.ObjectId(), name: 'Sam Staff', role: 'staff', branchCode: 'HO' };
const NOW = new Date('2026-12-17T10:00:00+05:30');

let mongo;
let t;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await syncTenantIndexes();
  t = await Tenant.create({ name: 'Late Forex', code: 'LATE' });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
const inT = (fn) => runWithTenant(t._id, fn);

test('window defaults to the current financial year and can be narrowed in days', () => {
  assert.equal(fyStartYmd('2026-12-17'), '2026-04-01');
  assert.equal(fyStartYmd('2027-02-01'), '2026-04-01');
  const p = policyFromSettings({ backdating: { enabled: true } }, admin, NOW);
  assert.equal(p.earliest, '2026-04-01');
  assert.equal(p.latest, '2026-12-16');
  assert.equal(p.allowedForUser, true);
  const p7 = policyFromSettings({ backdating: { enabled: true, maxDaysBack: 7 } }, admin, NOW);
  assert.equal(p7.earliest, '2026-12-10');
  // Days never reach past the start of the financial year
  const april = policyFromSettings({ backdating: { enabled: true, maxDaysBack: 30 } }, admin, new Date('2026-04-05T10:00:00+05:30'));
  assert.equal(april.earliest, '2026-04-01');
  assert.equal(policyFromSettings({}, staff, NOW).allowedForUser, true);
  assert.equal(policyFromSettings({ backdating: { whoCan: 'admins' } }, staff, NOW).allowedForUser, false);
  assert.equal(policyFromSettings({}, { role: 'nobody' }, NOW).allowedForUser, false);
});

test('only when switched on, by the allowed users, only with a reason and inside the window', async () => {
  await inT(() => CompanySettings.create({ backdating: { enabled: false } }));
  const ok = { date: '2026-12-12', reason: 'System down on 12 Dec, paper bill 0042', now: NOW };
  await assert.rejects(inT(() => resolveBackdate({ ...ok, user: admin })), /switched off/);
  await inT(() => CompanySettings.updateOne({}, { 'backdating.enabled': true }));
  // Every user may make them by default; a company can limit them to admins
  await inT(() => resolveBackdate({ ...ok, user: staff }));
  await inT(() => CompanySettings.updateOne({}, { 'backdating.whoCan': 'admins' }));
  await assert.rejects(inT(() => resolveBackdate({ ...ok, user: staff })), /only administrators/);
  await inT(() => resolveBackdate({ ...ok, user: admin }));
  await assert.rejects(inT(() => resolveBackdate({ ...ok, user: admin, reason: 'late' })), /reason/);
  await assert.rejects(inT(() => resolveBackdate({ ...ok, user: admin, date: '2026-12-17' })), /before today/);
  await assert.rejects(inT(() => resolveBackdate({ ...ok, user: admin, date: '2026-03-31' })), /financial year/);
  const r = await inT(() => resolveBackdate({ ...ok, user: admin, time: '15:30' }));
  assert.equal(r.invoiceDate.toISOString(), '2026-12-12T10:00:00.000Z');
  assert.equal(r.backdate.isBackdated, true);
  assert.equal(r.backdate.daysLate, 5);
  assert.equal(r.backdate.enteredAt.getTime(), NOW.getTime());
  assert.equal(r.backdate.enteredByName, 'Asha Admin');
});

test('late entries continue the year series or get their own series', async () => {
  const d = new Date('2026-12-12T12:00:00+05:30');
  const n1 = await inT(() => generateNextInvoiceNumber(d));
  const late = await inT(() => generateNextInvoiceNumber(d, { series: 'late' }));
  const n2 = await inT(() => generateNextInvoiceNumber(d));
  assert.equal(n1.invoiceNumber, 'INV/2026-27/0001');
  assert.equal(late.invoiceNumber, 'INV/2026-27/L0001');
  assert.equal(n2.invoiceNumber, 'INV/2026-27/0002');
});

test('a back-dated sale needs the stock on its day and must not overdraw later days', async () => {
  const e = (day, qtyIn, qtyOut = 0) => ({ branchCode: 'HO', currencyCode: 'USD', instrument: 'CN', entryDate: new Date(`${day}T12:00:00+05:30`), category: qtyIn ? 'opening' : 'sale_public', qtyIn, qtyOut });
  await inT(() => StockLedger.insertMany([e('2026-12-01', 100), e('2026-12-14', 0, 70), e('2026-12-15', 50)]));
  const items = (q) => [{ currency: 'USD', instrument: 'CN', peAmount: q }];
  // Nothing in stock before the opening
  await assert.rejects(inT(() => assertStockAvailableOn({ branchCode: 'HO', items: items(10), date: new Date('2026-11-30T12:00:00+05:30') })), /Not enough/);
  // 100 on 12 Dec, but 70 went out on 14 Dec: only 30 is free from 12 Dec on
  await inT(() => assertStockAvailableOn({ branchCode: 'HO', items: items(30), date: new Date('2026-12-12T12:00:00+05:30') }));
  await assert.rejects(inT(() => assertStockAvailableOn({ branchCode: 'HO', items: items(31), date: new Date('2026-12-12T12:00:00+05:30') })), /later bills/);
});
