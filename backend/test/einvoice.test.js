import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { computeIrn, buildEinvoicePayload, GSTIN_RE } from '../src/services/einvoiceService.js';

test('IRN is the SHA-256 of GSTIN + FY + doc type + doc number', () => {
  const irn = computeIrn({ gstin: '27AABCU9603R1ZM', financialYear: '2026-27', docType: 'INV', docNo: 'FF/26-27/000001' });
  assert.equal(irn, crypto.createHash('sha256').update('27AABCU9603R1ZM2026-27INVFF/26-27/000001').digest('hex'));
  assert.equal(irn.length, 64);
});

test('GSTIN format check', () => {
  assert.ok(GSTIN_RE.test('27AABCU9603R1ZM'));
  assert.ok(!GSTIN_RE.test('27AABCU9603R1XM'));
  assert.ok(!GSTIN_RE.test('ABCDE1234F'));
});

test('e-invoice payload matches the bill totals (intra-state)', () => {
  const p = buildEinvoicePayload(
    {
      invoiceNumber: 'FF/26-27/000001',
      invoiceDate: new Date('2026-12-09T06:00:00Z'),
      gstTaxableValue: 467.99,
      taxes: [{ code: 'CGST', name: 'CGST 9%', amount: 42.12 }, { code: 'SGST', name: 'SGST 9%', amount: 42.12 }],
      totalOtherCharges: 0,
      roundOff: -0.24,
      totalInvoiceValue: 46799,
      items: [{ currency: 'USD', peAmount: 500 }],
      customerSnapshot: { fullName: 'Acme Travels', gstinUin: '27AAACA1234A1Z5' }
    },
    { gstinNo: '27AABCU9603R1ZM', companyName: 'ForexFlow', stateCode: '27', sacCode: '997157', address: 'Mumbai - 400021' }
  );
  assert.equal(p.DocDtls.Dt, '09/12/2026');
  assert.equal(p.ItemList[0].HsnCd, '997157');
  assert.equal(p.ValDtls.CgstVal, 42.12);
  assert.equal(p.ValDtls.IgstVal, 0);
  assert.equal(p.ItemList[0].TotItemVal, 552.23);
  assert.equal(p.BuyerDtls.Pos, '27');
  assert.equal(p.SellerDtls.Pin, 400021);
});
