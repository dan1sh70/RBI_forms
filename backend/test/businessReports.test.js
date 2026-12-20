import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Invoice from '../src/models/Invoice.js';
import StockLedger from '../src/models/StockLedger.js';
import CompanySettings from '../src/models/CompanySettings.js';
import CurrencyConfig from '../src/models/CurrencyConfig.js';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { syncTenantIndexes } from '../src/config/seed.js';
import { BUSINESS_REPORTS, buildBusinessReport, journalFor, settlementOf } from '../src/services/businessReports.js';
import { toPdf, toExcel } from '../src/services/reportExport.js';

let mongo;
let t;
const on = (ymd, h = 6) => new Date(`${ymd}T${String(h).padStart(2, '0')}:00:00Z`);

const gst = (cgst, sgst, igst = 0) =>
  igst
    ? [{ name: 'IGST 18%', code: 'IGST', percentage: 18, amount: igst }]
    : [
        { name: 'CGST 9%', code: 'CGST', percentage: 9, amount: cgst },
        { name: 'SGST 9%', code: 'SGST', percentage: 9, amount: sgst }
      ];

// Raw bills: only what the reports read. Totals follow forexCalc: sale = gross + commission + GST + TCS (+ round off).
const bill = (n, ymd, type, fields = {}) => ({
  tenantId: t._id,
  invoiceNumber: `B${n}`,
  financialYear: '2026-27',
  invoiceDate: on(ymd, fields.hour || 6),
  branchCode: 'HO',
  status: 'issued',
  transactionType: type,
  counterpartyType: 'public',
  billKind: 'tax_invoice',
  currencyCode: 'USD',
  foreignAmount: 0,
  exchangeRate: 0,
  baseAmount: 0,
  customerSnapshot: { fullName: `Customer ${n}`, panNumber: 'ABCDE1234F', residentialStatus: 'Resident Indian', stateCode: '27' },
  taxes: [],
  totalTaxes: 0,
  totalCommission: 0,
  roundOff: 0,
  ...fields
});

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await syncTenantIndexes();
  t = await Tenant.create({ name: 'Books Forex', code: 'BKS' });
  await runWithTenant(t._id, () => CompanySettings.create({ companyName: 'Books Forex', stateCode: '27' }));
  await runWithTenant(t._id, () => CurrencyConfig.create({ code: 'GBP', name: 'Pound', buyRate: 105 }));
  await Invoice.collection.insertMany([
    // Two same-day cash sales to one PAN: 30,000 + 25,000 = 55,000 cash, over the 50,000 limit together.
    bill(1, '2026-12-02', 'Sale', {
      items: [{ srNo: 1, currency: 'USD', instrument: 'CN', peAmount: 350, rate: 85, amount: 29750 }],
      grossInr: 29750, serviceValue: 297.5, gstTaxableValue: 297.5, taxes: gst(26.78, 26.78), totalTaxes: 53.56,
      totalInvoiceValue: 29804, roundOff: 0.44, usdEquivalent: 350, formA2: { purposeCode: 'S0306', purposeDescription: 'Other travel', underLrs: 'Yes' }
    }),
    bill(2, '2026-12-02', 'Sale', {
      hour: 8,
      items: [{ srNo: 1, currency: 'USD', instrument: 'CN', peAmount: 290, rate: 85, amount: 24650 }],
      grossInr: 24650, serviceValue: 246.5, gstTaxableValue: 246.5, taxes: gst(22.19, 22.19), totalTaxes: 44.38,
      totalInvoiceValue: 25000, payment: { cashInr: 25000 }, totalCommission: 305.62, usdEquivalent: 290
    }),
    // B2B inter-state sale by bank transfer.
    bill(3, '2026-12-03', 'Sale', {
      customerSnapshot: { fullName: 'Acme Pvt Ltd', panNumber: 'AAACA1111A', gstinUin: '19AAACA1111A1Z5', residentialStatus: 'Resident Indian', stateCode: '19' },
      items: [{ srNo: 1, currency: 'EUR', instrument: 'CN', peAmount: 2000, rate: 95, amount: 190000 }],
      grossInr: 190000, serviceValue: 1450, gstTaxableValue: 1450, taxes: gst(0, 0, 261), totalTaxes: 261,
      totalInvoiceValue: 190261, payment: { bankTransferInr: 190261 }, usdEquivalent: 2200
    }),
    // Big cash purchase from the public: 6 lakh, plus 5 lakh later in the month from the same PAN -> CTR.
    bill(4, '2026-12-05', 'Purchase', {
      customerSnapshot: { fullName: 'Big Seller', panNumber: 'BBBBB2222B', residentialStatus: 'Resident Indian' },
      items: [{ srNo: 1, currency: 'USD', instrument: 'CN', peAmount: 7200, rate: 84, amount: 604800 }],
      grossInr: 604800, serviceValue: 3524, gstTaxableValue: 3524, taxes: gst(317.16, 317.16), totalTaxes: 634.32,
      totalInvoiceValue: 604166, roundOff: 0.32
    }),
    bill(5, '2026-12-20', 'Purchase', {
      customerSnapshot: { fullName: 'Big Seller', panNumber: 'BBBBB2222B', residentialStatus: 'Resident Indian' },
      items: [{ srNo: 1, currency: 'USD', instrument: 'CN', peAmount: 6000, rate: 84, amount: 504000 }],
      grossInr: 504000, serviceValue: 3020, gstTaxableValue: 3020, taxes: gst(271.8, 271.8), totalTaxes: 543.6,
      totalInvoiceValue: 503456, roundOff: -0.4
    }),
    // Exempt corporate sale to another dealer.
    bill(6, '2026-12-06', 'Sale', {
      billKind: 'bill_of_supply', counterpartyType: 'ad_ffmc', partyId: new mongoose.Types.ObjectId(),
      partySnapshot: { partyName: 'Other FFMC', panNumber: 'CCCCC3333C' },
      items: [{ srNo: 1, currency: 'USD', instrument: 'CN', peAmount: 1000, rate: 85.5, amount: 85500 }],
      grossInr: 85500, totalInvoiceValue: 85500, payment: { bankTransferInr: 85500 }
    }),
    // Reversed: never counted.
    bill(7, '2026-12-07', 'Sale', { status: 'reversed', reversal: { reason: 'Wrong rate' }, items: [], grossInr: 1000, totalInvoiceValue: 1000 })
  ]);
  await runWithTenant(t._id, () =>
    StockLedger.insertMany([
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-11-01'), category: 'opening', qtyIn: 1000, rate: 83, inrValue: 83000 },
      { branchCode: 'HO', currencyCode: 'GBP', entryDate: on('2026-11-01'), category: 'opening', qtyIn: 200 },
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-12-02'), category: 'sale_public', qtyOut: 350, inrValue: 29750 },
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-12-02', 8), category: 'sale_public', qtyOut: 290, inrValue: 24650 },
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-12-05'), category: 'purchase_public', qtyIn: 7200, inrValue: 604800 },
      { branchCode: 'HO', currencyCode: 'USD', entryDate: on('2026-12-06'), category: 'sale_ad_ffmc', qtyOut: 1000, inrValue: 85500 }
    ])
  );
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const run = (id, q = {}) => runWithTenant(t._id, () => buildBusinessReport(id, q, null));

test('every voucher balances, and settlement defaults to cash', async () => {
  const bills = await runWithTenant(t._id, () => Invoice.find({ status: 'issued' }).lean());
  for (const inv of bills) {
    const lines = journalFor(inv);
    const dr = lines.reduce((s, l) => s + l.debit, 0);
    const cr = lines.reduce((s, l) => s + l.credit, 0);
    assert.ok(Math.abs(dr - cr) < 0.005, `${inv.invoiceNumber} Dr ${dr} Cr ${cr}`);
  }
  assert.deepEqual(settlementOf({ totalInvoiceValue: 100, payment: {} }), { cash: 100, card: 0, cheque: 0, bank: 0 });
  assert.equal(settlementOf({ totalInvoiceValue: 100, payment: { cardInr: 40, cashInr: 60 } }).cash, 60);
});

test('GST summary splits B2B, B2C and exempt for GSTR-1', async () => {
  const { table } = await run('gstsummary', { month: '2026-12' });
  const by = (s) => table.rows.filter((r) => r.particulars.startsWith(s));
  assert.equal(by('B2B')[0].igst, 261);
  assert.equal(by('B2C intra-state')[0].bills, 4); // two sales + two purchases from the public
  assert.equal(by('Exempt')[0].grossInr, 85500);
  assert.equal(table.totalsRow.bills, 6);
  assert.ok(table.notes.some((n) => n.includes('GSTR-3B 3.1(c)') && n.includes('85,500')));
});

test('CTR lists every cash deal of a PAN whose month total passes 10 lakh', async () => {
  const { table } = await run('ctr', { month: '2026-12' });
  assert.deepEqual(table.rows.map((r) => r.billNo), ['B4', 'B5']);
  assert.equal(table.rows[0].monthOut, 1107622);
});

test('red flags catch split cash bills and leave clean bills alone', async () => {
  const { table } = await run('stralerts', { from: '2026-12-01', to: '2026-12-31' });
  const split = table.rows.filter((r) => r.flag === 'Split bills').map((r) => r.billNo);
  assert.deepEqual(split, ['B1', 'B2']);
  assert.ok(table.rows.some((r) => r.flag === 'Reversed bill' && r.billNo === 'B7'));
  assert.ok(!table.rows.some((r) => r.billNo === 'B3'));
});

test('LRS daily return lists resident sales of the day, or says to file nil', async () => {
  const day = await run('lrsdaily', { date: '2026-12-02' });
  assert.equal(day.table.rows.length, 2);
  assert.equal(day.table.rows[0].purposeCode, 'S0306');
  const nil = await run('lrsdaily', { date: '2026-12-09' });
  assert.equal(nil.table.rows.length, 0);
  assert.ok(nil.table.notes.some((n) => n.includes('nil return')));
});

test('cash book runs a balance from bills; trial balance balances', async () => {
  const cb = await run('cashbook', { from: '2026-12-01', to: '2026-12-31' });
  // Receipts 29,804 + 25,000; payments 6,04,166 + 5,03,456.
  assert.equal(cb.table.totalsRow.receipt, 54804);
  assert.equal(cb.table.totalsRow.payment, 1107622);
  assert.equal(cb.table.totalsRow.balance, 54804 - 1107622);
  const tb = await run('trialbalance', { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(tb.table.totalsRow.debit, tb.table.totalsRow.credit);
  assert.equal(tb.table.totalsRow.drBalance, tb.table.totalsRow.crBalance);
});

test('profit and loss values stock at weighted average cost', async () => {
  const { table } = await run('pl', { from: '2026-12-01', to: '2026-12-31' });
  const usd = table.rows.find((r) => r.currency === 'USD');
  // Opening 1000 @ 83. Sell 640 at cost 83 = 53,120 against 54,400 sold.
  // Then 360 @ 83 + 7200 @ 84 = 7560 for 634,680 (avg 83.952...). Sell 1000 at that average.
  const avg = (360 * 83 + 604800) / 7560;
  const cogs = 640 * 83 + 1000 * avg;
  assert.equal(usd.openQty, 1000);
  assert.equal(usd.sellQty, 1640);
  assert.equal(usd.closeQty, 6560);
  assert.ok(Math.abs(usd.cogs - cogs) < 0.02, `${usd.cogs} vs ${cogs}`);
  assert.ok(Math.abs(usd.margin - (139900 - cogs)) < 0.02);
  // Opening stock without a rate is valued at today's buying rate, and the report says so.
  assert.equal(table.rows.find((r) => r.currency === 'GBP').openValue, 21000);
  assert.ok(table.notes.some((n) => n.includes("today's buying rate")));
  const profit = table.rows.find((r) => r.currency === 'Profit before expenses');
  assert.ok(profit.margin > usd.margin); // commission added on top
});

test('every new report exports to Excel and PDF', async () => {
  for (const def of BUSINESS_REPORTS) {
    const q = def.period === 'day' ? { date: '2026-12-02' } : def.period === 'month' ? { month: '2026-12' } : { from: '2026-12-01', to: '2026-12-31' };
    const { table } = await run(def.id, q);
    const { periodLine, meta, notes, ...rest } = table;
    const out = { ...rest, subtitle: [periodLine], statement: { company: { name: 'Books Forex' }, meta, notes } };
    const pdf = await toPdf(out);
    assert.ok(pdf.length > 1000, `${def.id} pdf`);
    const xlsx = await toExcel(out);
    assert.ok(xlsx.byteLength > 1000, `${def.id} xlsx`);
  }
});
