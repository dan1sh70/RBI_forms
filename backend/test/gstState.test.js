import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Tenant from '../src/models/Tenant.js';
import Branch from '../src/models/Branch.js';
import CompanySettings from '../src/models/CompanySettings.js';
import Customer from '../src/models/Customer.js';
import CurrencyConfig from '../src/models/CurrencyConfig.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { provisionTenant } from '../src/services/tenantService.js';
import { previewInvoice } from '../src/controllers/invoiceController.js';
import { updateCompanySettings } from '../src/controllers/configController.js';
import { placeOfSupplyText } from '../src/services/billLayout.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { isInterState, stateLabel, stateOfGstin, supplierStateCode, toStateCode } from '../src/utils/gstState.js';

const WB_GSTIN = '19ABCDE1234F1Z5';

test('a state is read from a code, a name or a place-of-supply label', () => {
  for (const v of ['27', 27, 'Maharashtra', 'MAHARASHTRA (27)', '27 MAHARASHTRA']) assert.equal(toStateCode(v), '27');
  assert.equal(toStateCode('7'), '07');
  assert.equal(toStateCode('West Bengal'), '19');
  for (const v of ['', null, undefined, 'New York', '99']) assert.equal(toStateCode(v), '');
  assert.equal(stateOfGstin(WB_GSTIN), '19');
  assert.equal(stateOfGstin('19'), '');
  assert.equal(stateLabel('19'), 'West Bengal (19)');
});

test('our state is the branch first, then the company GSTIN, then the typed code', () => {
  const company = { gstinNo: WB_GSTIN, stateCode: '27' };
  assert.equal(supplierStateCode(company, null), '19');
  assert.equal(supplierStateCode(company, { stateCode: '29' }), '29');
  assert.equal(supplierStateCode({ gstinNo: '', stateCode: '27' }, {}), '27');
});

test('IGST only when the place of supply is known and is another state', () => {
  const company = { stateCode: '27' };
  assert.equal(isInterState({ company, buyer: { stateCode: 'Maharashtra' } }), false);
  assert.equal(isInterState({ company, buyer: { stateCode: '19' } }), true);
  assert.equal(isInterState({ company, buyer: {} }), false);
  assert.equal(isInterState({ company, buyer: { stateCode: 'New York' } }), false);
  assert.equal(isInterState({ company, buyer: { stateCode: '19' }, placeOfSupply: 'MAHARASHTRA (27)' }), false);
  assert.equal(isInterState({ company: {}, buyer: { stateCode: '19' } }), false);
});

test('the printed place of supply agrees with the tax', () => {
  const company = { defaultPlaceOfSupply: 'Maharashtra (27)' };
  assert.equal(placeOfSupplyText({ customerSnapshot: { stateCode: '19' } }, company), 'West Bengal (19)');
  assert.equal(placeOfSupplyText({ placeOfSupply: 'GOA (30)', customerSnapshot: { stateCode: '19' } }, company), 'GOA (30)');
  // The GST state code decides; the home state counts only when no code is chosen, as it does for the tax.
  assert.equal(placeOfSupplyText({ customerSnapshot: { stateCode: '19', state: 'Uttar Pradesh' } }, company), 'West Bengal (19)');
  assert.equal(placeOfSupplyText({ customerSnapshot: { stateCode: '', state: 'Uttar Pradesh' } }, company), 'Uttar Pradesh (09)');
  assert.equal(placeOfSupplyText({}, company), 'Maharashtra (27)');
});

let mongo, server, base, tenant, admin, customer;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  tenant = await Tenant.create({ name: 'Kolkata Forex', code: 'KOLF' });
  admin = await provisionTenant(tenant, { adminName: 'A', adminEmail: 'k@example.com', adminPassword: 'Testing#12345' });
  await runWithTenant(tenant._id, async () => {
    await CurrencyConfig.updateOne({ code: 'USD' }, { $set: { name: 'US Dollar', exchangeRate: 86, isActive: true } }, { upsert: true });
    customer = await Customer.create({ fullName: 'Local Buyer', panNumber: 'ABCDE1234F', mobile: '9876543210', residentialAddress: 'Park Street, Kolkata', stateCode: '19', state: 'West Bengal' });
  });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = admin; runWithTenant(tenant._id, () => next()); });
  app.post('/preview', previewInvoice);
  app.put('/company', updateCompanySettings);
  app.use(errorHandler);
  await new Promise((done) => { server = app.listen(0, done); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});
const inT = (fn) => runWithTenant(tenant._id, fn);
const call = async (method, path, body) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  return data;
};
const taxCodes = async (extra = {}) =>
  (await call('POST', '/preview', { customer, transactionType: 'Sale', lines: [{ currency: 'USD', foreignAmount: 100, rate: 87, per: 1 }], ...extra })).bill.taxes.map((t) => t.name);
const LOCAL = ['CGST 9%', 'SGST 9%'];

test('a new company is not assumed to be in Maharashtra', async () => {
  assert.equal((await inT(() => CompanySettings.findOne())).stateCode, '');
  assert.deepEqual(await taxCodes(), LOCAL);
});

test('saving the GSTIN corrects a wrong state code, and local bills carry CGST + SGST', async () => {
  await inT(() => CompanySettings.updateOne({}, { stateCode: '27' }));
  assert.deepEqual(await taxCodes(), ['IGST 18%']); // the reported bill
  const { settings } = await call('PUT', '/company', { gstinNo: WB_GSTIN, stateCode: '27' });
  assert.equal(settings.stateCode, '19');
  assert.equal(settings.defaultPlaceOfSupply, 'West Bengal (19)');
  assert.deepEqual(await taxCodes(), LOCAL);
});

test('the branch state counts before the company state, and the chosen place of supply before the address', async () => {
  await inT(() => Branch.updateOne({ code: 'HO-01' }, { stateCode: '27' }));
  assert.deepEqual(await taxCodes(), ['IGST 18%']);
  assert.deepEqual(await taxCodes({ placeOfSupply: 'MAHARASHTRA (27)' }), LOCAL);
});
