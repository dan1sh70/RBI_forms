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
  const texts = [];
  const originalText = page.drawText.bind(page);
  page.drawText = (str, o) => { texts.push({ str, mid: o.x + o.font.widthOfTextAtSize(str, o.size) / 2, left: o.x, y: o.y }); return originalText(str, o); };
  const anchors = {};
  await PAGE_DRAWERS[kind](pdf, page, await embedBillFonts(pdf), { invoice: inv, company: { companyName: 'Test Forex', ...company }, warnings: [], anchors });
  return { logo: drawn.find((o) => !o.opacity), end: anchors.contentBottom, texts };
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

const details = { address: 'Kolkata', contactNo: '9000000000', emailId: 'a@example.com' };
const header = (r) => ['TEST FOREX', 'KOLKATA', 'Ph: 9000000000   |   Email: a@example.com']
  .map((str) => r.texts.filter((t) => t.str === str).sort((a, b) => b.y - a.y)[0]); // the topmost: the watermark repeats the name

test('the address and phone lines are centred under the company name', async () => {
  const logo = await picture(600, 240);
  for (const kind of ['page1', 'bos']) {
    for (const company of [details, { ...details, logo }, { ...details, logo, logoSize: 200 }]) {
      const r = await draw(kind, company);
      const [name, address, contact] = header(r);
      assert.ok(Math.abs(name.mid - address.mid) < 0.01 && Math.abs(name.mid - contact.mid) < 0.01, `${name.mid} ${address.mid} ${contact.mid}`);
      if (company.logoSize !== 200) assert.ok(Math.abs(name.mid - 297.6) < 0.01, `centred at ${name.mid}`);
      if (r.logo) assert.ok(contact.left >= r.logo.x + r.logo.width, 'text is clear of the logo');
    }
  }
});

test('the blank margin around a logo does not leave a gap in the header', async () => {
  const mark = await sharp({ create: { width: 560, height: 200, channels: 3, background: '#a33' } }).png().toBuffer();
  for (const background of ['#ffffff', { r: 0, g: 0, b: 0, alpha: 0 }]) {
    const png = await sharp({ create: { width: 600, height: 600, channels: 4, background } }).composite([{ input: mark, left: 20, top: 200 }]).png().toBuffer();
    const r = await draw('page1', { ...details, logo: `data:image/png;base64,${png.toString('base64')}`, logoSize: 180 });
    // The visible mark keeps the size it had with its margin.
    assert.ok(Math.abs(r.logo.height - (200 * 82 * 1.8) / 600) < 0.5, `height ${r.logo.height}`);
    const plain = await draw('page1', details);
    assert.ok(r.end - plain.end < 15, `header grew by ${r.end - plain.end}`);
    const [name, , contact] = header(r);
    assert.ok(Math.abs((name.y + contact.y) / 2 - (r.logo.y + r.logo.height / 2)) < 5, 'logo is level with the text');
  }
});

test('the bill prints its date without the time', async () => {
  for (const kind of ['page1', 'bos']) {
    const { texts } = await draw(kind, {}, invoice({ issuedAt: new Date('2026-12-01T15:44:00Z') }));
    const all = texts.map((x) => x.str);
    assert.ok(all.includes('DATE') && all.some((s) => s.includes('01/12/2026')), kind);
    assert.ok(!all.some((s) => /DATE & TIME|\d{1,2}:\d{2}/.test(s)), kind);
  }
});

test('no small-print notes are printed above the signatures', async () => {
  for (const kind of ['page1', 'bos']) {
    const { texts } = await draw(kind, {});
    assert.ok(!texts.some((x) => /Please count|Exempt supply|GST is charged/.test(x.str)), kind);
  }
});
