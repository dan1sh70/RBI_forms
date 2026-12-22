import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Branch from '../src/models/Branch.js';
import DayClose from '../src/models/DayClose.js';
import Invoice from '../src/models/Invoice.js';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { syncTenantIndexes } from '../src/config/seed.js';
import { createCashEntry, cancelCashEntry } from '../src/services/cashEntryService.js';
import { buildBusinessReport } from '../src/services/businessReports.js';
import { toIstYmd } from '../src/services/reportService.js';

let mongo;
let t;
let other;
const user = (role, branchCode = 'HO') => ({ _id: new mongoose.Types.ObjectId(), role, branchCode });
const admin = user('admin');
const staff = user('staff');
const inT = (fn, tenant = t) => runWithTenant(tenant._id, fn);
const add = (body, who = admin) => inT(() => createCashEntry({ date: '2026-05-05', ...body }, who));
const report = (id, q = {}, branch = 'HO', tenant = t) => inT(() => buildBusinessReport(id, { from: '2026-05-01', to: '2026-05-31', ...q }, branch), tenant);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await syncTenantIndexes();
  t = await Tenant.create({ name: 'Cash Forex', code: 'CSH' });
  other = await Tenant.create({ name: 'Other Forex', code: 'OTH' });
  await inT(() => Branch.create([{ code: 'HO', name: 'Head Office' }, { code: 'BR2', name: 'Branch two' }]));
  await Invoice.collection.insertOne({
    tenantId: t._id, invoiceNumber: 'B1', financialYear: '2026-27', invoiceDate: new Date('2026-05-05T05:00:00Z'), branchCode: 'HO', status: 'issued', transactionType: 'Sale',
    counterpartyType: 'public', billKind: 'tax_invoice', items: [], taxes: [], customerSnapshot: { fullName: 'Asha' }, grossInr: 10000, totalInvoiceValue: 10000, totalCommission: 0, roundOff: 0
  });
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

test('cash in, cash out and expenses run through the cash book, bank book and net profit', async () => {
  const opening = await add({ type: 'cash_in', category: 'opening', amount: 50000 });
  assert.equal(opening.voucherNo, 'CI/2026-27/0001');
  await add({ type: 'cash_out', category: 'bank_deposit', amount: 20000 });
  await add({ type: 'expense', category: 'rent', amount: 5000.5, mode: 'Cash', party: 'Landlord' }, staff);
  await add({ type: 'expense', category: 'phone', amount: 999, mode: 'UPI' });

  const cash = (await report('cashbook')).table;
  // The opening balance leads the day, before the morning's bill.
  assert.deepEqual(cash.rows.map((r) => r.balance), [0, 50000, 60000, 40000, 34999.5]);
  assert.deepEqual(cash.balances, { opening: 0, receipt: 60000, payment: 25000.5, closing: 34999.5 });
  assert.ok(cash.rows.some((r) => r.particulars === 'Rent - Landlord'));
  assert.equal((await report('cashbook', { from: '2026-05-06' })).table.balances.opening, 34999.5);

  const bank = (await report('bankbook')).table;
  assert.deepEqual(bank.balances, { opening: 0, receipt: 20000, payment: 999, closing: 19001 });

  const { profit, rows } = (await report('pl')).table;
  assert.equal(profit.expenses, 5999.5);
  assert.equal(profit.netProfit, Math.round((profit.net - 5999.5) * 100) / 100);
  assert.equal(rows.find((r) => r.currency === 'Less: Rent').margin, -5000.5);
  assert.equal((await report('expenses')).table.totalsRow.amount, 5999.5);

  const tb = (await report('trialbalance')).table;
  assert.equal(tb.totalsRow.debit, tb.totalsRow.credit);
  assert.equal(tb.rows.find((r) => r.account === 'Cash in hand').drBalance, 34999.5);
  const j = (await report('journal')).table;
  assert.equal(j.totalsRow.debit, j.totalsRow.credit);
});

test('a cancelled entry leaves the books, needs a reason, and only a manager or admin can cancel', async () => {
  const e = await add({ type: 'cash_out', category: 'drawings', amount: 700 });
  const before = (await report('cashbook')).table.balances.closing;
  await assert.rejects(inT(() => cancelCashEntry(e._id, 'Typed twice', staff)), /not allowed/);
  await assert.rejects(inT(() => cancelCashEntry(e._id, '', admin)), /reason/);
  await inT(() => cancelCashEntry(e._id, 'Typed twice', user('manager')));
  assert.equal((await report('cashbook')).table.balances.closing, before + 700);
  await assert.rejects(inT(() => cancelCashEntry(e._id, 'Typed twice', admin)), /already cancelled/);
});

test('bad entries are refused', async () => {
  await assert.rejects(add({ type: 'cash_in', category: 'opening', amount: 0 }), /more than zero/);
  await assert.rejects(add({ type: 'cash_in', category: 'opening', amount: 'abc' }), /more than zero/);
  await assert.rejects(add({ type: 'cash_in', category: 'rent', amount: 5 }), /what this entry is for/);
  await assert.rejects(add({ type: 'gift', category: 'rent', amount: 5 }), /cash in, cash out or expense/);
  await assert.rejects(add({ type: 'expense', category: 'other_expense', amount: 5 }), /short note/);
  await assert.rejects(add({ type: 'expense', category: 'rent', amount: 5, date: '2099-01-01' }), /future/);
  await assert.rejects(add({ type: 'expense', category: 'rent', amount: 5, date: '2026-13-45' }), /valid date/);
  await assert.rejects(add({ type: 'expense', category: 'rent', amount: 5 }, user('vendor')), /not allowed/);
});

test('staff stay in their own branch, a closed day takes no entries, and companies never mix', async () => {
  await assert.rejects(add({ type: 'cash_in', category: 'capital', amount: 5, branchCode: 'BR2' }, staff), /not allowed/);
  await assert.rejects(add({ type: 'cash_in', category: 'capital', amount: 5, branchCode: 'NOPE' }), /not found/);
  const e = await add({ type: 'cash_in', category: 'capital', amount: 100, branchCode: 'BR2', date: '2026-05-10' });
  await inT(() => DayClose.create({ branchCode: 'BR2', businessDate: '2026-05-10' }));
  await assert.rejects(add({ type: 'expense', category: 'rent', amount: 5, branchCode: 'BR2', date: '2026-05-10' }), /closed/);
  await assert.rejects(inT(() => cancelCashEntry(e._id, 'Wrong', admin)), /closed/);
  assert.equal((await report('cashbook', {}, 'BR2')).table.balances.closing, 100);
  assert.equal((await report('cashbook', {}, null, other)).table.balances.closing, 0);
  await assert.rejects(inT(() => cancelCashEntry(e._id, 'Not mine', admin), other), /not found/);
});

test('an entry with no date is dated today in India', async () => {
  const e = await add({ type: 'expense', category: 'travel', amount: 10, date: '' });
  assert.equal(toIstYmd(e.entryDate), toIstYmd());
});
