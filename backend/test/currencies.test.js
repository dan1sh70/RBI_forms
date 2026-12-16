import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { ISO_4217_CURRENCIES } from '../src/config/iso4217.js';
import CurrencyConfig from '../src/models/CurrencyConfig.js';
import { seedIsoCurrencies } from '../src/config/seed.js';
import { upsertCurrency } from '../src/controllers/configController.js';

test('ISO 4217 list is well formed', () => {
  const codes = ISO_4217_CURRENCIES.map((c) => c.code);
  assert.equal(new Set(codes).size, codes.length, 'codes are unique');
  assert.ok(codes.length >= 150, `expected the full list, got ${codes.length}`);
  for (const c of ISO_4217_CURRENCIES) {
    assert.match(c.code, /^[A-Z]{3}$/);
    assert.ok(c.name, `${c.code} has a name`);
    assert.ok([0, 2, 3].includes(c.decimals), `${c.code} decimals`);
    assert.ok([1, 100].includes(c.per), `${c.code} per`);
  }
  for (const gone of ['INR', 'BGN', 'HRK', 'ANG', 'ZWL', 'SLL', 'XAU', 'XDR', 'XXX']) assert.ok(!codes.includes(gone), `${gone} left out`);
  for (const have of ['USD', 'EUR', 'GBP', 'AED', 'THB', 'SGD', 'XCG', 'ZWG', 'SLE']) assert.ok(codes.includes(have), `${have} present`);
  const by = Object.fromEntries(ISO_4217_CURRENCIES.map((c) => [c.code, c]));
  assert.equal(by.JPY.per, 100);
  assert.equal(by.IDR.per, 100);
  assert.equal(by.JPY.decimals, 0);
  assert.equal(by.KWD.decimals, 3);
});

let mongo;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const call = async (handler, req) => {
  let status = 200;
  let body;
  let error;
  const res = { status(s) { status = s; return this; }, json(b) { body = b; return this; } };
  await handler({ params: {}, user: { _id: new mongoose.Types.ObjectId(), name: 'Test' }, ...req }, res, (e) => { error = e; });
  return { status: error ? error.statusCode : status, body, error };
};

test('seeding keeps existing currencies, rates, stock and active flag', async () => {
  await CurrencyConfig.deleteMany({});
  await CurrencyConfig.create([
    { code: 'USD', name: 'US Dollar (desk)', exchangeRate: 86.45, buyRate: 85.6, sellRate: 87.4, stockBalance: 12450, reorderLevel: 3000 },
    { code: 'THB', name: 'Thai Baht', exchangeRate: 2.6, stockBalance: 500, isActive: false }
  ]);
  const inserted = await seedIsoCurrencies();
  assert.equal(inserted, ISO_4217_CURRENCIES.length - 2);
  assert.equal(await seedIsoCurrencies(), 0, 'second run adds nothing');
  assert.equal(await CurrencyConfig.countDocuments(), ISO_4217_CURRENCIES.length);

  const usd = await CurrencyConfig.findOne({ code: 'USD' });
  assert.equal(usd.name, 'US Dollar (desk)');
  assert.equal(usd.sellRate, 87.4);
  assert.equal(usd.stockBalance, 12450);
  assert.equal(usd.reorderLevel, 3000);
  const thb = await CurrencyConfig.findOne({ code: 'THB' });
  assert.equal(thb.isActive, false);
  assert.equal(thb.stockBalance, 500);

  const jpy = await CurrencyConfig.findOne({ code: 'JPY' });
  assert.equal(jpy.per, 100);
  assert.equal(jpy.decimals, 0);
  assert.equal(jpy.exchangeRate, 0);
  assert.equal(jpy.stockBalance, 0);
  assert.equal(jpy.isActive, true);
});

test('admin can add, edit and deactivate a currency; stock and code are protected', async () => {
  const created = await call(upsertCurrency, { body: { code: 'qqx', name: 'Example Dollar', symbol: 'Q$', sellRate: '12.5', stockBalance: 999 } });
  assert.equal(created.status, 201);
  assert.equal(created.body.currency.code, 'QQX');
  assert.equal(created.body.currency.stockBalance, 0);
  assert.equal(created.body.currency.sellRate, 12.5);
  const id = String(created.body.currency._id);

  assert.equal((await call(upsertCurrency, { body: { code: 'QQX', name: 'Again' } })).status, 409);
  assert.equal((await call(upsertCurrency, { body: { code: 'INR', name: 'Rupee' } })).status, 400);
  assert.equal((await call(upsertCurrency, { body: { code: 'Q1', name: 'Bad' } })).status, 400);
  assert.equal((await call(upsertCurrency, { body: { code: 'QQY' } })).status, 400);

  const edited = await call(upsertCurrency, { params: { id }, body: { name: 'Example Dollar 2', per: 100, stockBalance: 5 } });
  assert.equal(edited.body.currency.name, 'Example Dollar 2');
  assert.equal(edited.body.currency.per, 100);
  assert.equal(edited.body.currency.stockBalance, 0);
  assert.equal((await call(upsertCurrency, { params: { id }, body: { code: 'ZZZ' } })).status, 400);
  assert.equal((await call(upsertCurrency, { params: { id }, body: { per: 0 } })).status, 400);

  const off = await call(upsertCurrency, { params: { id }, body: { isActive: false } });
  assert.equal(off.body.currency.isActive, false);
  assert.equal((await CurrencyConfig.findById(id)).name, 'Example Dollar 2');
});
