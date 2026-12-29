import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { PDFDocument } from 'pdf-lib';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Invoice from '../src/models/Invoice.js';
import StockLedger from '../src/models/StockLedger.js';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { syncTenantIndexes } from '../src/config/seed.js';
import { FLM_REPORTS, buildFlmReport, quarterBounds, currentQuarter } from '../src/services/flmReports.js';
import { toPdf, toExcel } from '../src/services/reportExport.js';

let mongo;
let t;
const on = (ymd) => new Date(`${ymd}T06:00:00Z`); // midday IST

// Bills are inserted raw: only the fields the registers read matter here.
const bill = (n, ymd, transactionType, counterpartyType, item, extra = {}) => ({
  tenantId: t._id,
  invoiceNumber: `B${n}`,
  invoiceDate: on(ymd),
  branchCode: 'HO',
  status: 'issued',
  transactionType,
  counterpartyType,
  customerSnapshot: { fullName: `Party ${n}`, passportNumber: `P${n}`, nationality: 'Indian', panNumber: 'ABCDE1234F' },
  items: [{ srNo: 1, instrument: 'CN', taxableValue: 0, ...item }],
  ...extra
});

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await syncTenantIndexes();
  t = await Tenant.create({ name: 'Flm Forex', code: 'FLM' });
  await Invoice.collection.insertMany([
    bill(1, '2026-12-02', 'Purchase', 'public', { currency: 'USD', peAmount: 100, rate: 84, amount: 8400 }, { usdEquivalent: 100 }),
    bill(2, '2026-12-02', 'Purchase', 'ad_ffmc', { currency: 'EUR', peAmount: 1000, rate: 90, amount: 90000 }, { usdEquivalent: 1070 }),
    bill(3, '2026-12-03', 'Sale', 'public', { currency: 'USD', peAmount: 12000, rate: 85, amount: 1020000 }, {
      usdEquivalent: 12000,
      countryToVisit: 'USA',
      formA2: { airlineTicketNo: 'AI123', dateOfTravel: '2026-12-10' }
    }),
    bill(4, '2026-12-04', 'Sale', 'ad_ffmc', { currency: 'USD', instrument: 'TC', peAmount: 500, rate: 84, amount: 42000 }, { usdEquivalent: 500 }),
    bill(5, '2026-12-04', 'Sale', 'public', { currency: 'USD', peAmount: 20000, rate: 85, amount: 1700000 }, { usdEquivalent: 20000, status: 'reversed' })
  ]);
  await runWithTenant(t._id, () =>
    StockLedger.insertMany([
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-11-30'), category: 'opening', qtyIn: 50000 },
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-12-02'), category: 'purchase_public', qtyIn: 100, inrValue: 8400 },
      { branchCode: 'HO', currencyCode: 'EUR', entryDate: on('2026-12-02'), category: 'purchase_ad_ffmc', qtyIn: 1000, inrValue: 90000 },
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-12-03'), category: 'sale_public', qtyOut: 12000, inrValue: 1020000 },
      { branchCode: 'HO', currencyCode: 'USD', instrument: 'TC', entryDate: on('2026-11-01'), category: 'opening', qtyIn: 800 },
      { branchCode: 'HO', currencyCode: 'USD', instrument: 'TC', entryDate: on('2026-12-04'), category: 'sale_ad_ffmc', qtyOut: 500, inrValue: 42000 }
    ])
  );
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const run = (id, q = {}) => runWithTenant(t._id, () => buildFlmReport(id, q, null));

test('every FLM report carries the exact name', () => {
  const titles = FLM_REPORTS.map((r) => (r.code ? `${r.code} - ${r.name}` : r.name));
  for (const want of [
    'FLM 1 - Daily Sale Purchase Summary',
    'FLM 2 - Encashed TC Balance',
    'FLM 3 - Public Purchase',
    'FLM 4 - Bulk Purchase',
    'FLM 5 - Retail Sale Details of Passenger',
    'FLM 6 - Bulk Sale',
    'FLM 7 - Surrender Statement',
    'FLM 8 - Monthly Sale Purchase Summary',
    'FLM 8 - Monthly CN Summary (New Format)',
    'Quarterly CN Summary (New Format)'
  ])
    assert.ok(titles.includes(want), want);
});

test('registers pick the right bills', async () => {
  const names = async (id, q) => (await run(id, { from: '2026-12-01', to: '2026-12-31', ...q })).table.rows.map((r) => r.billNo);
  assert.deepEqual(await names('flm3'), ['B1']);
  assert.deepEqual(await names('flm4'), ['B2']);
  assert.deepEqual(await names('flm5'), ['B3', 'B5']);
  assert.deepEqual(await names('flm6'), ['B4']);
  assert.deepEqual(await names('flm7'), ['B4']);
  const passenger = (await run('flm5', { from: '2026-12-01', to: '2026-12-31' })).table;
  assert.equal(passenger.rows[0].ticketNo, 'AI123');
  assert.equal(passenger.totalsRow.inrAmount, 1020000); // reversed B5 not totalled
});

test('transactions above USD use the threshold', async () => {
  const r = await run('aboveusd', { from: '2026-12-01', to: '2026-12-31', minUsd: '10000' });
  assert.deepEqual(r.table.rows.map((x) => x.billNo), ['B3', 'B5']);
  assert.equal(r.table.totalsRow.usdEquivalent, 12000);
  assert.equal(r.table.title, 'Transactions Above USD 10,000');
  const low = await run('aboveusd', { from: '2026-12-01', to: '2026-12-31', minUsd: '1000' });
  assert.equal(low.table.rows.length, 3); // B2, B3, B5
});

test('summaries: FLM 1, FLM 2, new-format FLM 8 and quarterly CN summary', async () => {
  const f1 = (await run('flm1', { date: '2026-12-03' })).table;
  const closing = f1.rows.find((r) => r.label.startsWith('VI.'));
  assert.equal(closing.USD, 50000 + 100 - 12000);

  const f2 = (await run('flm2', { date: '2026-12-04' })).table;
  assert.equal(f2.rows.find((r) => r.label.startsWith('VI.')).USD, 300);

  const f8 = (await run('flm8n', { month: '2026-12' })).table;
  const usd = f8.rows.find((r) => r.currency === 'USD');
  assert.equal(usd.opening, 50000);
  assert.equal(usd.saleInr, 1020000);
  assert.equal(usd.closing, 38100);
  assert.equal(f8.totalsRow.purchaseInr, 98400);

  const f9 = (await run('flm9', { quarter: '2026-Q4' })).table;
  assert.equal(f9.rows.find((r) => r.currency === 'USD').closing, 38100);
  const q1 = (await run('flm9', { quarter: '2027-Q1' })).table;
  assert.equal(q1.rows.find((r) => r.currency === 'USD').opening, 38100);
  assert.deepEqual(quarterBounds('2026-Q4'), { from: '2026-10-01', to: '2026-12-31' });
  assert.equal(currentQuarter('2026-02-15'), '2026-Q1');
});

test('every report exports to PDF and Excel', async () => {
  for (const def of FLM_REPORTS) {
    const { table } = await run(def.id, { from: '2026-12-01', to: '2026-12-31', date: '2026-12-03', month: '2026-12', quarter: '2026-Q4' });
    const out = { ...table, subtitle: [table.periodLine] };
    assert.ok((await toPdf(out)).length > 500, def.id);
    assert.ok((await toExcel(out)).byteLength > 500, def.id);
  }
});

test('a PDF statement copes with many currencies, long text and non-Latin names', async () => {
  const codes = Array.from({ length: 30 }, (_, i) => `C${i + 10}`);
  const row = (label, _bold) => ({ label, _bold, ...Object.fromEntries(codes.map((c) => [c, 123456789.5])) });
  const company = { name: 'Śrī Forex “Intl” ₹', address: 'मुंबई', licence: 'FE.1', logo: 'data:image/png;base64,bad', place: 'Mumbai', official: 'A B' };
  const wide = await toPdf({
    title: 'FLM 1 - Daily Sale Purchase Summary',
    statement: { company, meta: [['Branch', 'HO']], notes: ['Note'] },
    columns: [{ key: 'label', label: 'Particulars' }, ...codes.map((c) => ({ key: c, label: c, number: true }))],
    rows: [...Array.from({ length: 14 }, () => row('(B) Purchases from Authorised Dealers, Money Changers and Franchisees')), row('VI. Closing Balance', true)]
  });
  assert.ok((await PDFDocument.load(wide)).getPageCount() > 1); // carried over, not squeezed
  const long = await toPdf({
    title: 'Register',
    subtitle: ['Period'],
    columns: [{ key: 'name', label: 'Name' }, { key: 'remarks', label: 'Remarks' }, { key: 'inr', label: 'INR', number: true }],
    rows: Array.from({ length: 80 }, () => ({ name: 'X'.repeat(300), remarks: 'word '.repeat(60), inr: 1 })),
    totalsRow: { name: 'Total', inr: 80 }
  });
  assert.ok((await PDFDocument.load(long)).getPageCount() > 3);
  assert.ok((await toPdf({ title: 'Empty', columns: [{ key: 'label', label: 'Particulars' }], rows: [] })).length > 500);
});
