import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Tenant from '../src/models/Tenant.js';
import { runWithTenant } from '../src/tenancy/context.js';
import { provisionTenant } from '../src/services/tenantService.js';
import { toIstYmd } from '../src/services/reportService.js';
import { cleanRenewalDate, licenceReminder, monthsBefore } from '../src/services/licenceReminder.js';
import { getCompanySettings, getLicenceReminder, updateCompanySettings } from '../src/controllers/configController.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const on = (licenceRenewalDate, now) => licenceReminder({ licenceRenewalDate }, new Date(now));

test('the reminder starts exactly 3 calendar months before the renewal date', () => {
  assert.equal(on('2027-06-15', '2027-03-14T12:00:00+05:30'), null);
  assert.equal(on('2027-06-15', '2027-03-15T00:01:00+05:30').daysLeft, 92);
  assert.equal(monthsBefore('2027-05-31', 3), '2027-02-28');
  assert.equal(monthsBefore('2027-01-31', 3), '2026-10-31');
});

test('days are counted in Indian time, and it goes on after the date has passed', () => {
  assert.equal(on('2027-06-15', '2027-06-14T23:59:00+05:30').daysLeft, 1);
  assert.equal(on('2027-06-15', '2027-06-15T00:01:00+05:30').daysLeft, 0);
  assert.equal(on('2027-06-15', '2027-06-20T10:00:00+05:30').daysLeft, -5);
});

test('no date means no reminder; a wrong date is refused', () => {
  assert.equal(on('', '2027-06-15'), null);
  assert.equal(licenceReminder(null), null);
  assert.equal(cleanRenewalDate(null), '');
  assert.equal(cleanRenewalDate('2028-02-29'), '2028-02-29');
  for (const bad of ['2027-02-30', '15/06/2027', '0027-06-15', 'soon']) assert.throws(() => cleanRenewalDate(bad), /not a valid date/);
});

let mongo;
let server;
let base;
let actor;
const companies = {};
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  for (const code of ['AAA1', 'BBB1']) {
    const tenant = await Tenant.create({ name: `${code} Forex`, code });
    companies[code] = await provisionTenant(tenant, { adminName: 'A', adminEmail: `${code}@example.com`, adminPassword: 'Testing#12345' });
  }
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = actor;
    runWithTenant(actor.tenantId, () => next());
  });
  app.get('/company', getCompanySettings);
  app.put('/company', updateCompanySettings);
  app.get('/reminder', getLicenceReminder);
  app.use(errorHandler);
  await new Promise((done) => { server = app.listen(0, done); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

const reminder = async () => (await (await fetch(`${base}/reminder`)).json()).reminder;
const save = (body) => fetch(`${base}/company`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('saving a near date reminds that company only, and a renewed date stops it', async () => {
  actor = companies.AAA1;
  assert.equal(await reminder(), null);
  const soon = toIstYmd(new Date(Date.now() + 40 * 24 * 60 * 60 * 1000));
  assert.equal((await save({ rbiLicenseNo: 'FE.KOL.1/2024', licenceRenewalDate: soon })).status, 200);
  assert.deepEqual(await reminder(), { renewalDate: soon, daysLeft: 40, licenceNo: 'FE.KOL.1/2024', licenceCategory: '' });

  actor = { ...companies.AAA1.toObject(), organisationId: new mongoose.Types.ObjectId() }; // someone from an agency inside it
  assert.equal(await reminder(), null);
  actor = companies.BBB1;
  assert.equal(await reminder(), null);

  actor = companies.AAA1;
  assert.equal((await save({ licenceRenewalDate: '2027-02-30' })).status, 400);
  assert.equal((await reminder()).renewalDate, soon);
  assert.equal((await save({ licenceRenewalDate: toIstYmd(new Date(Date.now() + 400 * 24 * 60 * 60 * 1000)) })).status, 200);
  assert.equal(await reminder(), null);
  assert.equal((await save({ licenceRenewalDate: '' })).status, 200);
  assert.equal(await reminder(), null);
});
