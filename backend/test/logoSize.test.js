import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { logoBox, logoScale, embedBillFonts, PAGE_DRAWERS, PAGE_W, PAGE_H } from '../src/services/billLayout.js';

const picture = async (width, height) =>
  `data:image/png;base64,${(await sharp({ create: { width, height, channels: 3, background: '#a33' } }).png().toBuffer()).toString('base64')}`;

const items = (n) => Array.from({ length: n }, (_, i) => ({ srNo: i + 1, currency: 'USD', peAmount: 100, rate: 86, per: 1, amount: 8600 }));
const invoice = (over = {}) => ({
  invoiceNumber: 'T/1', invoiceDate: new Date('2026-12-01'), status: 'issued', transactionType: 'Sale', items: items(1),
  grossInr: 8600, totalInvoiceValue: 8600, totalInvoiceValueInWords: 'Eight Thousand Six Hundred Only', payment: { cashInr: 8600 },
  customerSnapshot: { fullName: 'Asha Rao', residentialAddress: 'Mumbai' }, ...over
});

// Draws the bill and reports the size of the logo on it (the last picture drawn) and where the content ends.
const draw = async (kind, company, inv = invoice()) => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  const drawn = [];
  const original = page.drawImage.bind(page);
  page.drawImage = (img, o) => { drawn.push(o); return original(img, o); };
  const anchors = {};
  await PAGE_DRAWERS[kind](pdf, page, await embedBillFonts(pdf), { invoice: inv, company: { companyName: 'Test Forex', ...company }, warnings: [], anchors });
  return { logo: drawn.find((o) => !o.opacity), end: anchors.contentBottom };
};

test('without a chosen size the logo keeps its normal size and place', () => {
  assert.equal(logoScale(undefined), 1);
  assert.deepEqual(logoBox({ width: 112, height: 82 }, 1), { w: 112, h: 82, top: 14 });
  assert.equal(logoScale(5), 0.5);
  assert.equal(logoScale(900), 2);
});

test('the chosen size changes the logo on retail and bulk bills', async () => {
  const logo = await picture(600, 240);
  for (const kind of ['page1', 'bos']) {
    for (const [logoSize, width] of [[50, 56], [100, 112], [200, 224]]) {
      const r = await draw(kind, { logo, logoSize });
      assert.ok(Math.abs(r.logo.width - width) < 0.01, `${kind} at ${logoSize}%: ${r.logo.width}`);
    }
  }
});

test('a tall logo pushes the bill down instead of covering it', async () => {
  const logo = await picture(240, 240);
  const normal = await draw('page1', { logo, logoSize: 100 });
  const large = await draw('page1', { logo, logoSize: 200 });
  assert.ok(Math.abs(large.logo.height - 164) < 0.01);
  assert.ok(Math.abs(large.end - normal.end - 78) < 0.01, `moved by ${large.end - normal.end}`);
});

test('on a very full bill the logo gives way so the bill stays on one page', async () => {
  const logo = await picture(240, 240);
  const full = invoice({
    items: items(8), totalCommission: 10, totalOtherCharges: 10, tcs: { amount: 5, rate: 5 },
    taxes: [{ code: 'CGST', percentage: 9, amount: 1 }, { code: 'SGST', percentage: 9, amount: 1 }],
    payment: { cashInr: 1, cardInr: 1, bankTransferInr: 1 }
  });
  const normal = await draw('page1', { logo, logoSize: 100 }, full);
  const large = await draw('page1', { logo, logoSize: 200 }, full);
  assert.ok(large.end <= Math.max(PAGE_H - 20, normal.end), `ends at ${large.end}, normal ${normal.end}`);
  assert.ok(large.logo.height >= 82 - 0.01);
});
