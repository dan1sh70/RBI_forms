import test from 'node:test';
import assert from 'node:assert/strict';
import Customer from '../src/models/Customer.js';
import AuditLog from '../src/models/AuditLog.js';
import { createCustomer } from '../src/controllers/customerController.js';

// Registers a customer without a database; returns the error message, or null when accepted.
const register = async (t, fields) => {
  t.mock.method(Customer, 'create', async (doc) => ({ _id: 'c1', ...doc }));
  t.mock.method(AuditLog, 'create', async (doc) => doc);
  let status = null;
  let error = null;
  const res = { status(s) { status = s; return this; }, json() { return this; } };
  const req = {
    body: { fullName: 'Asha Patel', panNumber: 'ABCPP1234F', mobile: '9876543210', ...fields },
    user: { _id: 'u1', branchCode: 'B1' },
    headers: {}
  };
  await createCustomer(req, res, (e) => { error = e; });
  if (!error) assert.equal(status, 201);
  return error ? error.message : null;
};

test('registration does not refuse a passport number for its format', async (t) => {
  for (const passportNumber of ['Z1234567', 'X1234567', 'A0123456', 'M1234560', 'AB1234567', '123456789', '']) {
    assert.equal(await register(t, { passportNumber, passportExpiryDate: '2099-01-01' }), null, passportNumber);
  }
});

test('registration still refuses an expired passport and a bad PAN', async (t) => {
  assert.match(await register(t, { passportNumber: 'Z1234567', passportExpiryDate: '2020-01-01' }), /expired/);
  assert.match(await register(t, { panNumber: 'ABCDE1234F' }), /PAN/);
});

test('the mobile number is optional, but one that is given must be 10 digits', async (t) => {
  for (const mobile of ['', undefined, null, '9876543210']) assert.equal(await register(t, { mobile }), null, String(mobile));
  for (const mobile of ['98765', '98765432101', 'abcdefghij']) assert.match(await register(t, { mobile }), /10 digits/, mobile);
  const record = { fullName: 'Asha Patel', panNumber: 'ABCPP1234F', residentialAddress: 'Lucknow' };
  assert.equal(new Customer(record).validateSync(), undefined);
});
