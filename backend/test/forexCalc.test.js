import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeLine, forexServiceValue, computeGst, computeTcs, computeBill, purposeGroupFor, isValidPan } from '../src/services/forexCalc.js';

test('line value and commission', () => {
  assert.deepEqual(computeLine({ foreignAmount: 500, rate: 93.43 }), { inrValue: 46715, commissionAmount: 0 });
  assert.deepEqual(computeLine({ foreignAmount: 10000, rate: 0.58, per: 100 }), { inrValue: 58, commissionAmount: 0 });
  assert.equal(computeLine({ foreignAmount: 100, rate: 90, commissionPercent: 0.5 }).commissionAmount, 45);
});

test('GST value of supply follows CGST Rule 32(2)(b) slabs', () => {
  assert.equal(forexServiceValue(46715), 467.15); // same as the current software's bill
  assert.equal(forexServiceValue(10000), 250); // minimum
  assert.equal(forexServiceValue(100000), 1000);
  assert.equal(forexServiceValue(500000), 3000); // 1000 + 0.5% of 4L
  assert.equal(forexServiceValue(1000000), 5500);
  assert.equal(forexServiceValue(2000000), 6500); // 5500 + 0.1% of 10L
  assert.equal(forexServiceValue(1e9), 60000); // cap
});

test('GST split matches the current software (42.04 + 42.04)', () => {
  const g = computeGst({ serviceValue: 467.15 });
  assert.deepEqual(g.lines.map((l) => l.amount), [42.04, 42.04]);
  assert.equal(g.total, 84.08);
  const igst = computeGst({ serviceValue: 1000, interState: true });
  assert.equal(igst.lines.length, 1);
  assert.equal(igst.total, 180);
});

test('TCS is charged only above the yearly threshold', () => {
  const rule = { rate: 20, threshold: 1000000 };
  assert.equal(computeTcs({ amount: 500000, priorAmountThisYear: 0, rule }).amount, 0);
  const crossing = computeTcs({ amount: 500000, priorAmountThisYear: 800000, rule });
  assert.equal(crossing.taxableAmount, 300000);
  assert.equal(crossing.amount, 60000);
  assert.equal(computeTcs({ amount: 100000, priorAmountThisYear: 1200000, rule }).amount, 20000);
  assert.equal(computeTcs({ amount: 2000000, rule, exempt: true }).amount, 0);
  assert.equal(computeTcs({ amount: 50000, rule: { rate: 2, threshold: 0 } }).amount, 1000); // tour package
});

test('purpose code maps to a TCS group', () => {
  assert.equal(purposeGroupFor('S0305'), 'education');
  assert.equal(purposeGroupFor('S0305', { educationLoan: true }), 'education_loan');
  assert.equal(purposeGroupFor('S0304'), 'medical');
  assert.equal(purposeGroupFor('S0306'), 'other');
});

test('whole sale bill reproduces the current software example', () => {
  const bill = computeBill({ lines: [{ currency: 'usd', foreignAmount: 500, rate: 93.43 }], transactionType: 'Sale' });
  assert.equal(bill.grossInr, 46715);
  assert.equal(bill.serviceValue, 467.15);
  assert.equal(bill.totalTaxes, 84.08);
  assert.equal(bill.total, 46799); // 46,799 shown as the bill amount on screen
  assert.equal(bill.items[0].currency, 'USD');
});

test('purchase bill deducts GST from what we pay out', () => {
  const bill = computeBill({ lines: [{ currency: 'USD', foreignAmount: 100, rate: 85 }], transactionType: 'Purchase' });
  assert.equal(bill.grossInr, 8500);
  assert.equal(bill.totalTaxes, 45); // 18% of the 250 minimum
  assert.equal(bill.total, 8455);
});

test('PAN format', () => {
  assert.ok(isValidPan('ABCDE1234F'));
  assert.ok(!isValidPan('ABCD1234F'));
});

import { istDayStart, istDayEnd, toIstYmd } from '../src/services/reportService.js';

test('business days are Indian days', () => {
  assert.equal(istDayStart('2026-12-02').toISOString(), '2026-12-01T18:30:00.000Z');
  assert.equal(istDayEnd('2026-12-02').toISOString(), '2026-12-02T18:30:00.000Z');
  assert.equal(toIstYmd(new Date('2026-12-01T19:00:00Z')), '2026-12-02'); // 00:30 IST
  assert.throws(() => istDayStart('02/12/2026'));
});

test('bill of supply to another dealer: no GST, total is currency value', () => {
  // Reference bill: USD 10,000 CN @ 93.15 to another FFMC = 9,31,500.00
  const bill = computeBill({ lines: [{ currency: 'USD', foreignAmount: 10000, rate: 93.15 }], transactionType: 'Sale', gstExempt: true });
  assert.equal(bill.grossInr, 931500);
  assert.equal(bill.totalTaxes, 0);
  assert.deepEqual(bill.taxes, []);
  assert.equal(bill.serviceValue, 0);
  assert.equal(bill.total, 931500);
});
