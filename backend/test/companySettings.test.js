import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { provisionTenant } from '../src/services/tenantService.js';
import { getCompanySettings, updateCompanySettings } from '../src/controllers/configController.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

let mongo;
let server;
let url;
let tenant;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  tenant = await Tenant.create({ name: 'DKG Test Forex', code: 'DKGT' });
  const admin = await provisionTenant(tenant, { adminName: 'A', adminEmail: 'a@example.com', adminPassword: 'Testing#12345' });
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use((req, res, next) => {
    req.user = admin;
    runWithTenant(tenant._id, () => next());
  });
  app.get('/company', getCompanySettings);
  app.put('/company', updateCompanySettings);
  app.use(errorHandler);
  await new Promise((done) => { server = app.listen(0, done); });
  url = `http://127.0.0.1:${server.address().port}/company`;
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

const load = async () => (await (await fetch(url)).json()).settings;
const save = (body) => fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('a new company fills in its details, saves the whole form twice, and they are still there', async () => {
  // The page sends back everything it loaded, with the edits on top.
  const details = { gstinNo: '27ABCDE1234F1Z5', panNo: 'ABCDE1234F', rbiLicenseNo: 'FE.MUM.1/2026', address: 'Andheri, Mumbai' };
  const first = await save({ ...(await load()), ...details });
  assert.equal(first.status, 200, await first.text());
  assert.equal((await save({ ...(await load()), cinNo: 'U12345' })).status, 200);
  const now = await load();
  for (const [k, v] of Object.entries(details)) assert.equal(now[k], v);
  assert.equal(now.cinNo, 'U12345');
});

test('details are saved together with a large logo and stamp', async () => {
  const noise = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#fff', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).png().toBuffer();
  assert.ok(noise.length > 1024 * 1024);
  const image = `data:image/png;base64,${noise.toString('base64')}`;
  const res = await save({ ...(await load()), logo: image, stamp: image, gstRefNo: 'GST-9' });
  assert.equal(res.status, 200, await res.text());
  const now = await load();
  assert.equal(now.gstRefNo, 'GST-9');
  assert.match(now.logo, /^data:image\/png;base64,/);
  assert.match(now.stamp, /^data:image\/png;base64,/);
});

test('a new company starts without the demo company details', async () => {
  const { default: CompanySettings } = await import('../src/models/CompanySettings.js');
  const fresh = await Tenant.create({ name: 'Pearls Test Forex', code: 'PRLT', contactPhone: '1234567898', city: 'KOLKATA' });
  await provisionTenant(fresh, { adminName: 'P', adminEmail: 'p@example.com', adminPassword: 'Testing#12345' });
  const s = await runWithTenant(fresh._id, () => CompanySettings.findOne().lean());
  assert.equal(s.companyName, 'Pearls Test Forex');
  assert.equal(s.contactNo, '1234567898');
  assert.equal(s.address, 'KOLKATA');
  assert.equal(s.sacCode, '997157');
  for (const key of ['licenceCategory', 'ffmcOfficialName', 'rbiLocation', 'gstRefNo', 'ffmcPlace', 'panNo', 'rbiLicenseNo', 'gstinNo', 'emailId']) {
    assert.equal(s[key], '', `${key} should be blank`);
  }
});

test('demo details already saved on a company are cleared, its own details kept', async () => {
  const { clearDemoCompanyDetails } = await import('../src/config/seed.js');
  const { default: CompanySettings, DEMO_COMPANY_DETAILS } = await import('../src/models/CompanySettings.js');
  await runWithTenant(tenant._id, async () => {
    await CompanySettings.updateOne({}, { $set: { licenceCategory: DEMO_COMPANY_DETAILS.licenceCategory, ffmcOfficialName: DEMO_COMPANY_DETAILS.ffmcOfficialName, contactNo: '1234567898', address: 'KOLKATA' } });
    await clearDemoCompanyDetails();
  });
  const s = await load();
  assert.equal(s.licenceCategory, '');
  assert.equal(s.ffmcOfficialName, '');
  assert.equal(s.contactNo, '1234567898');
  assert.equal(s.address, 'KOLKATA');
});

test('demo details are cleared once; the same words typed later survive restarts', async () => {
  const { seedDefaults } = await import('../src/config/seed.js');
  const { default: CompanySettings } = await import('../src/models/CompanySettings.js');
  const typed = { licenceCategory: 'Authorised Full Fledged Money Changer', rbiLocation: 'RBI Mumbai', ffmcPlace: 'Mumbai' };
  const read = (t) => runWithTenant(t._id, () => CompanySettings.findOne().lean());
  const type = (t) => runWithTenant(t._id, () => CompanySettings.updateOne({}, { $set: typed }));
  // An older company: no marker in the database.
  await Tenant.collection.updateOne({ _id: tenant._id }, { $unset: { demoDetailsCleared: '' } });
  await type(tenant);
  await seedDefaults();
  for (const key of Object.keys(typed)) assert.equal((await read(tenant))[key], '');
  await type(tenant);
  // A company made after the fix is never touched.
  const fresh = await Tenant.create({ name: 'Mumbai Test Forex', code: 'MUMT' });
  await provisionTenant(fresh, { adminName: 'M', adminEmail: 'm@example.com', adminPassword: 'Testing#12345' });
  await type(fresh);
  await seedDefaults();
  for (const t of [tenant, fresh]) for (const [key, v] of Object.entries(typed)) assert.equal((await read(t))[key], v);
});
