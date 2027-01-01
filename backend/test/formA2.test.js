import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import Invoice from '../src/models/Invoice.js';
import { pagesToPrint } from '../src/services/pdfService.js';
import { PAGE_DRAWERS, PAGE_W, PAGE_H, embedBillFonts, formA2Lines, formA2Remitter } from '../src/services/billLayout.js';

const item = (currency, instrument, peAmount, rate, per = 1) => ({ currency, instrument, peAmount, rate, per, amount: (peAmount * rate) / per });
const draw = async (invoice) => {
  const pdfDoc = await PDFDocument.create();
  const warnings = [];
  await PAGE_DRAWERS.page2(pdfDoc, pdfDoc.addPage([PAGE_W, PAGE_H]), await embedBillFonts(pdfDoc), { invoice, company: { companyName: 'Test FX' }, warnings });
  return warnings;
};

test('Form A2 groups bill lines by currency and instrument', () => {
  const rows = formA2Lines([item('USD', 'CN', 100, 86), item('USD', 'CN', 50, 87), item('USD', 'CARD', 200, 86), item('JPY', 'CN', 1000, 58, 100)]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { currency: 'USD', instrument: 'CN', amount: 150, inr: 12950, rate: 'Various' });
  assert.equal(rows[2].rate, '58 per 100');
});

test('Form A2 says Self only when the applicant pays', () => {
  const customerSnapshot = { fullName: 'Asha Rao' };
  assert.deepEqual(formA2Remitter({ customerSnapshot, formA2: {} }), { name: 'Asha Rao', relationship: 'Self' });
  assert.deepEqual(formA2Remitter({ customerSnapshot, paidByName: 'Ravi Rao', formA2: { relationship: 'Self' } }), { name: 'Ravi Rao', relationship: '' });
  assert.deepEqual(formA2Remitter({ customerSnapshot, paidByName: 'Ravi Rao', formA2: { relationship: 'Father' } }), { name: 'Ravi Rao', relationship: 'Father' });
});

test('Form A2 draws with an empty bill, and keeps a long address whole', async () => {
  assert.deepEqual(await draw({}), []);
  const residentialAddress = 'Flat 1204, Tower B, Sample Heights, 12 Sample Street, Near Sample Garden, Andheri East, Mumbai, Maharashtra 400069, India';
  assert.deepEqual(await draw({ customerSnapshot: { fullName: 'Asha Rao', residentialAddress } }), []);
});

test('Form A2 stays on one page for any number of currencies up to ten', async () => {
  const codes = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'SGD', 'THB', 'AED', 'CHF', 'CAD'];
  for (let n = 1; n <= codes.length; n++) {
    assert.deepEqual(await draw({ items: codes.slice(0, n).map((c) => item(c, 'CN', 100, 80)), customerSnapshot: { fullName: 'Asha Rao' } }), [], `${n} currencies`);
  }
});

test('The PNR number is kept on the bill, and Form A2 still draws with it', async () => {
  const invoice = new Invoice({ formA2: { airlineTicketNo: 'INDIGO - 3121234567890', pnrNo: ' ab12cd ' } });
  assert.equal(invoice.formA2.pnrNo, 'AB12CD');
  // The widest six-letter PNR, and a ten-character one, both print whole beside the longest airline name.
  for (const pnrNo of ['WWWWWW', 'AB12CD34EF']) {
    assert.deepEqual(await draw({ formA2: { airlineTicketNo: 'SINGAPORE AIRLINES - 6181234567890', pnrNo, dateOfTravel: '2026-12-28' } }), []);
  }
});

test('The Annexure and the declaration draw whole, blank or filled in, with a long address', async () => {
  const company = { companyName: 'Test FX', address: '12 Sample Street, Sample Nagar, Near Sample Garden, Kolkata, West Bengal 700001' };
  const filled = {
    invoiceDate: '2026-12-27T06:00:00Z',
    items: [item('USD', 'CN', 500, 93.5), item('EUR', 'CARD', 1200, 101)],
    customerSnapshot: { fullName: 'Asha Rao', nationality: 'German', passportNumber: 'X0000000' },
    annexure: { purposeCheckboxes: { others: true, othersSpecify: 'Attending a family wedding' }, hospitalNameAddress: 'Sample General Hospital, 100 Example Road, Bangkok 10110, Thailand' },
    payment: { cashInr: 40000, cardInr: 30000, bankTransferInr: 78000 }
  };
  const lrsHistory = [1, 2, 3].map((n) => ({ date: `2026-0${n + 4}-10`, invoiceNumber: `INV/2026-27/000${n}`, usd: 1000 }));
  for (const invoice of [{}, filled]) {
    for (const count of [0, 1, 2, 3]) {
      const pdfDoc = await PDFDocument.create();
      const fonts = await embedBillFonts(pdfDoc);
      const warnings = [];
      const anchors = {};
      for (const key of ['page3', 'page4']) {
        await PAGE_DRAWERS[key](pdfDoc, pdfDoc.addPage([PAGE_W, PAGE_H]), fonts, { invoice, company, lrsHistory: lrsHistory.slice(0, count), warnings, anchors });
      }
      assert.deepEqual(warnings, []);
      assert.ok(anchors.officialSignLine < PAGE_H - 30, 'the last signature stays on the page');
    }
  }
});

test('A retail bill prints all four pages unless some are left out, always in page order', () => {
  const all = ['page1', 'page2', 'page3', 'page4'];
  assert.deepEqual(pagesToPrint(false), all);
  assert.deepEqual(pagesToPrint(false, []), all);
  assert.deepEqual(pagesToPrint(false, ['page1', 'page2', 'page4', 'page3']), all);
  assert.deepEqual(pagesToPrint(false, ['page3', 'page1']), ['page1', 'page3']);
  assert.deepEqual(pagesToPrint(true, all), ['bos']);
});

test('On the declaration page the customer signs once and the authorised signatory signs the certificate', async () => {
  const png = async (width, height) => `data:image/png;base64,${(await sharp({ create: { width, height, channels: 3, background: '#000' } }).png().toBuffer()).toString('base64')}`;
  // Told apart by shape: the customer's is wide, the signatory's is square.
  const customerSignature = await png(200, 40);
  const authorisedSignatory = await png(40, 40);
  const drawPage = async (signatures) => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    const labels = {};
    const images = [];
    const drawText = page.drawText.bind(page);
    page.drawText = (text, opts) => {
      if (/^(Signature of Customer|Authorised Signatory)$/.test(text)) (labels[text] ||= []).push(opts.y);
      return drawText(text, opts);
    };
    page.drawImage = (img, opts) => images.push({ wide: opts.width > opts.height * 2, y: opts.y });
    await PAGE_DRAWERS.page4(pdfDoc, page, await embedBillFonts(pdfDoc), { invoice: { signatures }, company: {}, warnings: [] });
    assert.equal(labels['Signature of Customer'].length, 1);
    assert.equal(labels['Authorised Signatory'].length, 1);
    return { images, customerY: labels['Signature of Customer'][0], officialY: labels['Authorised Signatory'][0] };
  };
  const above = (image, y) => image.y > y && image.y < y + 35;

  const both = await drawPage({ customerSignature, authorisedSignatory });
  assert.equal(both.images.length, 2);
  assert.ok(above(both.images.find((i) => i.wide), both.customerY));
  assert.ok(above(both.images.find((i) => !i.wide), both.officialY));

  const onlyCustomer = await drawPage({ customerSignature });
  assert.equal(onlyCustomer.images.length, 1);
  assert.ok(above(onlyCustomer.images[0], onlyCustomer.customerY));

  const onlyOfficial = await drawPage({ authorisedSignatory });
  assert.equal(onlyOfficial.images.length, 1);
  assert.ok(above(onlyOfficial.images[0], onlyOfficial.officialY));
});

test('no purpose is filled in or ticked unless one was chosen', async () => {
  const blank = new Invoice({ annexure: { currencyNotes: 'USD 500' } });
  assert.equal(blank.formA2.purposeCode, '');
  assert.equal(blank.formA2.purposeDescription, '');
  // Everything drawn on a page, with "S0306" on Form A2 and the tick strokes on the Annexure.
  const drawn = async (key, invoice) => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    const seen = { texts: [], lines: 0 };
    const [text, line] = [page.drawText.bind(page), page.drawLine.bind(page)];
    page.drawText = (s, o) => { seen.texts.push(s); return text(s, o); };
    page.drawLine = (o) => { seen.lines += 1; return line(o); };
    await PAGE_DRAWERS[key](pdfDoc, page, await embedBillFonts(pdfDoc), { invoice, company: {}, warnings: [] });
    return seen;
  };
  const chosen = new Invoice({ formA2: { purposeCode: 'S0306' }, annexure: { currencyNotes: 'USD 500' } });
  assert.ok(!(await drawn('page2', blank)).texts.includes('S0306'));
  assert.ok((await drawn('page2', chosen)).texts.includes('S0306'));
  assert.ok((await drawn('page3', chosen)).lines > (await drawn('page3', blank)).lines);
});
