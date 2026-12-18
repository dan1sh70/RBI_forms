import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Branch from '../src/models/Branch.js';
import Organisation from '../src/models/Organisation.js';
import Tenant from '../src/models/Tenant.js';
import User from '../src/models/User.js';
import apiRoutes from '../src/routes/apiRoutes.js';
import platformRoutes from '../src/routes/platformRoutes.js';
import { createOrganisation, createOrganisationEmployee, listOrganisations } from '../src/controllers/organisationController.js';
import { createStaff, updateStaffStatus } from '../src/controllers/configController.js';
import { createTenant, createTenantUser, updateTenant } from '../src/controllers/platformController.js';
import { runUnscoped, runWithTenant } from '../src/tenancy/context.js';

let mongo;
const boss = { _id: new mongoose.Types.ObjectId(), name: 'Boss', role: 'superadmin' };

// Runs a controller and gives back its JSON, or throws what it passed to next().
const call = (handler, { tenantId, ...req }) =>
  (tenantId ? (fn) => runWithTenant(tenantId, fn) : runUnscoped)(
    () =>
      new Promise((resolve, reject) => {
        const res = { status: () => res, json: resolve };
        handler({ body: {}, query: {}, params: {}, headers: {}, get: () => '', user: boss, ...req }, res, reject);
      })
  );

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const paths = (router) => router.stack.filter((l) => l.route).map((l) => l.route.path);

test('organisations are served only by the superadmin routes', () => {
  assert.equal(paths(apiRoutes).some((p) => /organisation/i.test(String(p))), false);
  assert.ok(paths(platformRoutes).includes('/organisations'));
});

test('a superadmin creates an organisation inside the chosen company', async () => {
  const tenant = await Tenant.create({ name: 'Alpha', code: 'ALPHA', limits: { maxUsers: 2 } });
  const body = { tenantId: String(tenant._id), name: 'Agency One', code: 'ag-1', ownerName: 'Om', ownerEmail: 'om@example.com', ownerPassword: 'long-enough' };
  const { organisation } = await call(createOrganisation, { body });
  const owner = await User.findOne({ email: 'om@example.com' });
  assert.equal(String(organisation.tenantId), String(tenant._id));
  assert.equal(String(owner.tenantId), String(tenant._id));
  assert.equal(owner.role, 'agency_admin');

  const employee = (email) => call(createOrganisationEmployee, { params: { id: String(organisation._id) }, body: { name: 'E', email, password: 'long-enough', role: 'admin' } });
  assert.equal((await employee('e1@example.com')).employee.role, 'staff');
  await assert.rejects(employee('e2@example.com'), /limit of 2 active users/);

  // A refused owner leaves no organisation behind.
  await assert.rejects(call(createOrganisation, { body: { ...body, code: 'AG-2' } }), /already has a HoldOnn login/);
  assert.equal(await Organisation.countDocuments(), 1);
  const { items, total } = await call(listOrganisations, {});
  assert.equal(total, 1);
  assert.equal(items[0].company.name, 'Alpha');
  assert.equal(items[0].employeeCount, 2);
});

test('a company admin cannot hand out the agency owner role', async () => {
  const tenant = await Tenant.create({ name: 'Gamma', code: 'GAMMA' });
  await assert.rejects(call(createStaff, { tenantId: tenant._id, body: { name: 'X', email: 'x@example.com', password: 'long-enough', role: 'agency_admin' } }), /Unknown role/);
});

test('a custom plan limits branches and employees per branch', async () => {
  const body = { name: 'Beta', code: 'BETA', adminName: 'Asha', adminEmail: 'asha@example.com', adminPassword: 'long-enough', planId: 'custom', subscriptionType: 'paid', priceInr: 45000 };
  await assert.rejects(call(createTenant, { body }), /Number of branches/);
  await assert.rejects(call(createTenant, { body: { ...body, maxBranches: 2, maxUsersPerBranch: 1.5 } }), /Employees per branch/);
  const { tenant } = await call(createTenant, { body: { ...body, maxBranches: 2, maxUsersPerBranch: 2 } });
  const saved = await Tenant.findById(tenant.id);
  assert.equal(saved.planName, 'Custom');
  assert.equal(saved.customPriceInr, 45000);
  assert.deepEqual([saved.limits.maxBranches, saved.limits.maxUsersPerBranch, saved.limits.maxUsers], [2, 2, 4]);

  const tenantId = saved._id;
  await runWithTenant(tenantId, () => Branch.create({ code: 'B-02', name: 'Second' }));
  const staff = (n, branchCode) => call(createStaff, { tenantId, body: { name: n, email: `${n}@example.com`, password: 'long-enough', role: 'staff', branchCode } });
  await staff('s1', 'HO-01'); // with the administrator, Head Office is now full
  await assert.rejects(staff('s2', 'HO-01'), /2 employees per branch and HO-01 is full/);
  const { user } = await staff('s3', 'B-02');
  await assert.rejects(call(updateStaffStatus, { tenantId, params: { id: String(user.id) }, body: { branchCode: 'HO-01' } }), /HO-01 is full/);

  // The superadmin's "Add user" picks the branch that has room, then stops at the total.
  const add = (email) => call(createTenantUser, { params: { id: String(tenantId) }, body: { name: 'P', email, password: 'long-enough', role: 'staff' } });
  await add('p1@example.com');
  assert.equal((await User.findOne({ email: 'p1@example.com' })).branchCode, 'B-02');
  await assert.rejects(add('p2@example.com'), /limit of 4 active users/);

  await call(updateTenant, { params: { id: String(tenantId) }, body: { planId: 'custom', maxBranches: 2, maxUsersPerBranch: 3, priceInr: 60000 } });
  assert.equal((await Tenant.findById(tenantId)).limits.maxUsers, 6);
});
