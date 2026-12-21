import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Invoice from '../src/models/Invoice.js';
import Customer from '../src/models/Customer.js';
import CompanySettings from '../src/models/CompanySettings.js';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { syncTenantIndexes } from '../src/config/seed.js';
import { buildCtrFinnet, buildStrFinnet, splitName, fiuMobile, fiuDate, fiuTime } from '../src/services/finnetExport.js';
import { crc32 } from '../src/utils/zip.js';

let mongo;
let t;
let cust;
const on = (ymd, h = 6) => new Date(`${ymd}T${String(h).padStart(2, '0')}:00:00Z`);

const bill = (n, ymd, type, fields = {}) => ({
  tenantId: t._id,
  invoiceNumber: `INV/2026-27/${String(n).padStart(4, '0')}`,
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
  customerSnapshot: { fullName: `Customer ${n}`, panNumber: 'ABCPE1234F', mobile: '9876543210', residentialAddress: '12 Marine Drive, Mumbai' },
  items: [{ srNo: 1, currency: 'USD', instrument: 'CN', peAmount: 1000, rate: 85, amount: 85000 }],
  taxes: [],
  ...fields
});

// Reads back a zip written by makeZip: [{ name, text }].
const unzip = (buf) => {
  const files = [];
  let o = 0;
  while (buf.readUInt32LE(o) === 0x04034b50) {
    const crc = buf.readUInt32LE(o + 14);
    const size = buf.readUInt32LE(o + 18);
    const nameLen = buf.readUInt16LE(o + 26);
    const name = buf.subarray(o + 30, o + 30 + nameLen).toString();
    const raw = zlib.inflateRawSync(buf.subarray(o + 30 + nameLen, o + 30 + nameLen + size));
    assert.equal(crc32(raw), crc, `CRC of ${name}`);
    files.push({ name, text: raw.toString() });
    o += 30 + nameLen + size;
  }
  return files;
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await syncTenantIndexes();
  t = await Tenant.create({ name: 'Finnet Forex', code: 'FNT' });
  await runWithTenant(t._id, () => CompanySettings.create({ companyName: 'Finnet Forex Pvt. Ltd.', contactNo: '+91 98200 11111', fiu: { reid: 'FIUREID001' } }));
  cust = await runWithTenant(t._id, () =>
    Customer.create({
      fullName: 'Ravi Kumar Sharma',
      panNumber: 'BBBPS2222B',
      mobile: '+91 99300 12345',
      residentialAddress: 'Flat 4, Shanti Niwas, Andheri East, Mumbai',
      buildingFlat: 'Flat 4, Shanti Niwas',
      streetName: 'MG Road',
      location: 'Andheri East',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400069',
      dateOfBirth: new Date('1980-05-17T00:00:00Z'),
      otherIdType: 'Voter ID',
      otherIdNumber: 'abc1234567'
    })
  );
  const ravi = { customerId: cust._id, customerSnapshot: { fullName: 'Ravi Kumar Sharma', panNumber: 'BBBPS2222B', mobile: '+91 99300 12345', residentialAddress: 'Flat 4, Shanti Niwas, Andheri East, Mumbai' } };
  await Invoice.collection.insertMany([
    // Ravi sells us USD for cash twice: 6 lakh + 5 lakh paid out = CTR.
    bill(1, '2026-12-05', 'Purchase', { ...ravi, totalInvoiceValue: 600000, payment: { cashInr: 600000 } }),
    bill(2, '2026-12-20', 'Purchase', { ...ravi, hour: 9, totalInvoiceValue: 500000 }),
    // A company buys for cash above 10 lakh in one go (KCS2).
    bill(3, '2026-12-10', 'Sale', {
      customerSnapshot: { fullName: 'Acme Travels Pvt. Ltd.', panNumber: 'AAACA1111A', gstinUin: '27AAACA1111A1Z5', mobile: '022-4000' },
      totalInvoiceValue: 1200000
    }),
    // Small cash sale: not in the CTR.
    bill(4, '2026-12-11', 'Sale', { totalInvoiceValue: 40000 }),
    // Next month: not in December's CTR.
    bill(5, '2027-01-02', 'Purchase', { ...ravi, totalInvoiceValue: 1500000 }),
    // Split payment, for the STR.
    bill(6, '2026-12-12', 'Sale', {
      customerSnapshot: { fullName: 'Madonna', panNumber: '', mobile: '12345' },
      totalInvoiceValue: 90000,
      payment: { cashInr: 49000, cardInr: 30000, bankTransferInr: 11000 }
    })
  ]);
});

after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const ctr = (q) => runWithTenant(t._id, () => buildCtrFinnet(q));
const str = (q) => runWithTenant(t._id, () => buildStrFinnet(q));

test('field helpers write what FINGate expects', () => {
  assert.deepEqual(splitName('Ravi Kumar Sharma'), { firstName: 'Ravi', middleName: 'Kumar', lastName: 'Sharma' });
  assert.deepEqual(splitName('Madonna'), { firstName: 'Madonna', lastNameNotAvailable: 'NA' });
  assert.equal(splitName("D'Souza 2nd").firstName, "D'Souza");
  assert.equal(fiuMobile('+91 99300 12345'), '91-9930012345');
  assert.equal(fiuMobile('09930012345'), '91-9930012345');
  assert.equal(fiuMobile('1234567890'), '');
  assert.equal(fiuMobile('9999999999'), '');
  assert.equal(fiuDate(new Date('2026-12-04T20:00:00Z')), '05/12/2026'); // 1:30 am IST next day
  assert.equal(fiuTime(new Date('2026-12-04T20:00:00Z')), '01:30:00');
});

test('CTR file: one report per person, KYC plus every cash bill as TC2', async () => {
  const out = await ctr({ month: '2026-12', branchCode: null });
  assert.equal(out.reports, 2);
  assert.equal(out.fileName, 'FINnet_CTR_2026-12.zip');
  const files = unzip(out.zip);
  assert.equal(files.length, 1);
  assert.equal(files[0].name, 'FINnet_CTR_2026-12.json');
  const data = JSON.parse(files[0].text);
  assert.deepEqual(Object.keys(data).sort(), ['KCS1', 'KCS2', 'TC2']);

  const [ravi] = data.KCS1;
  assert.equal(ravi.firstName, 'Ravi');
  assert.equal(ravi.lastName, 'Sharma');
  assert.equal(ravi.panNumber, 'BBBPS2222B');
  assert.equal(ravi.dateOfBirth, '17/05/1980');
  assert.equal(ravi.mobileNo, '91-9930012345');
  assert.equal(ravi.voterId, 'ABC1234567');
  assert.equal(ravi.pinCode, '400069');
  assert.equal(ravi.addressLine1, 'Flat 4, Shanti Niwas, MG Road');
  assert.equal(ravi.ckycAvailability, 'NA');
  assert.ok(!('panAvailability' in ravi));

  const [acme] = data.KCS2;
  assert.equal(acme.fullName, 'Acme Travels Pvt. Ltd.');
  assert.equal(acme.gstin, '27AAACA1111A1Z5');
  assert.ok(!('mobileNo' in acme), 'landline is not a valid mobile');

  const raviRows = data.TC2.filter((r) => r.reportRefNo === ravi.reportRefNo);
  assert.deepEqual(raviRows.map((r) => r.amount), [600000, 500000]);
  assert.ok(raviRows.every((r) => r.depositeWithdrawl === 'Withdrawal' && r.instrumentType === 'Cash' && r.relationshiFlag === 'Non-Customer'));
  assert.equal(raviRows[0].transactionDate, '05/12/2026');
  assert.equal(raviRows[0].accountNumber, 'BBBPS2222B');
  assert.equal(raviRows[0].txnBranchCode, 'HO');
  const acmeRow = data.TC2.find((r) => r.reportRefNo === acme.reportRefNo);
  assert.equal(acmeRow.depositeWithdrawl, 'Deposit');
  assert.equal(data.TC2.length, 3, 'small bill and January bill left out');
  for (const r of data.TC2) {
    assert.match(r.reportRefNo, /^[A-Z0-9]{1,20}$/);
    assert.equal(r.reportType, 'CTR');
  }
});

test('CTR file for a branch with no reportable cash has no zip', async () => {
  const out = await ctr({ month: '2026-11', branchCode: 'HO' });
  assert.equal(out.reports, 0);
  assert.equal(out.zip, null);
});

test('STR file: KYC, a GT1 row per way of paying, and the grounds of suspicion', async () => {
  const out = await str({
    billNumbers: ['INV/2026-27/0006', 'INV/2026-27/0001'],
    reportRefNo: 'STR-0001',
    gos: { fundSource: 'Cash, said to be from sale of land', fundDestination: 'Travel abroad', narration: 'Customer split payment across modes.', suspicionDueTo: '12' }
  });
  assert.equal(out.reportRefNo, 'STR0001');
  const data = JSON.parse(unzip(out.zip)[0].text);
  assert.deepEqual(Object.keys(data).sort(), ['GS1', 'GT1', 'KCS1']);
  assert.equal(data.KCS1.length, 2);
  const madonna = data.KCS1.find((k) => k.firstName === 'Madonna');
  assert.equal(madonna.panAvailability, 'NA');
  assert.equal(madonna.lastNameNotAvailable, 'NA');

  const split = data.GT1.filter((r) => r.purposeOfTransaction.includes('0006'));
  assert.deepEqual(split.map((r) => [r.instrumentType || '', r.transactionAmount]), [['Cash', 49000], ['Card', 30000], ['', 11000]]);
  assert.equal(split[0].instrumentId, 'Cash');
  assert.equal(split[0].senderName, 'Madonna');
  assert.equal(split[0].beneficiaryName, 'Finnet Forex Pvt Ltd');
  assert.equal(split[0].beneficiaryMobileNo, '91-9820011111');
  assert.ok(!('amountFc' in split[0]), 'foreign amount only when the bill was paid one way');
  const purchase = data.GT1.find((r) => r.purposeOfTransaction.includes('0001'));
  assert.equal(purchase.senderName, 'Finnet Forex Pvt Ltd');
  assert.equal(purchase.beneficiaryName, 'Ravi Kumar Sharma');
  assert.equal(purchase.amountFc, 1000);

  const [gs] = data.GS1;
  assert.equal(gs.reportReferenceNo, 'STR0001');
  assert.equal(gs.gosTag1, '12');
  assert.equal(gs.gosTextNarration, 'Customer split payment across modes.');
  assert.ok(out.warnings.some((w) => w.includes('bank transfer')));
  assert.ok(out.warnings.some((w) => w.includes('Source of alert')));
  assert.ok(out.warnings.some((w) => w.includes('no PAN')));
});

test('STR needs bills that exist and the narration', async () => {
  await assert.rejects(str({ billNumbers: ['NOPE'], gos: { fundSource: 'a', fundDestination: 'b', narration: 'c' } }), /NOPE/);
  await assert.rejects(str({ billNumbers: ['INV/2026-27/0001'], gos: { fundSource: 'a' } }), /Destination of funds, Narration/);
  await assert.rejects(str({ gos: {} }), /at least one bill/);
});
