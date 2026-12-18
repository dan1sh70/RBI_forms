import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../src/models/User.js';
import AuditLog from '../src/models/AuditLog.js';
import SystemSecret from '../src/models/SystemSecret.js';
import authRoutes from '../src/routes/authRoutes.js';
import platformRoutes from '../src/routes/platformRoutes.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { visitorKey } from '../src/middleware/rateLimits.js';
import { initTokenSecret } from '../src/services/tokenService.js';
import { matchTotp, newResetToken, toBase32, totpAt } from '../src/services/accountSecurity.js';

const PUBLISHED_KEY = 'change_this_to_a_strong_64_char_secret_in_production';
let mongo, server, base, ip = 0;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  process.env.JWT_SECRET = PUBLISHED_KEY;
  await initTokenSecret();
  const app = express();
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(express.json(), cookieParser());
  app.get('/ip', (req, res) => res.json({ ip: req.ip }));
  app.use('/auth', authRoutes);
  app.use('/platform', platformRoutes);
  app.use(errorHandler);
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => { await User.deleteMany({}); ip += 1; });

const PW = 'first-password';
const boss = (over = {}) => User.create({ name: 'Boss', email: 'boss@example.com', password: PW, role: 'superadmin', tenantId: null, ...over });
const send = async (method, path, body, cookie = '') => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': `203.0.113.${ip}` }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
};
const login = (password = PW, code, email = 'boss@example.com') => send('POST', '/auth/login', { email, password, code });

test('app codes match the RFC 6238 test values', () => {
  const s = toBase32(Buffer.from('12345678901234567890'));
  assert.equal(totpAt(s, Math.floor(59 / 30)), '287082');
  assert.equal(totpAt(s, Math.floor(1111111109 / 30)), '081804');
  assert.equal(matchTotp(s, '287082', 59000), 1);
  assert.equal(matchTotp(s, '287082', 200000), null);
});

test('a published signing key is never used', async () => {
  const u = await boss();
  const forged = jwt.sign({ id: u._id }, PUBLISHED_KEY);
  assert.equal((await send('GET', '/auth/me', null, `token=${forged}`)).status, 401);
  assert.equal(await SystemSecret.countDocuments(), 1);
  await initTokenSecret();
  assert.equal(await SystemSecret.countDocuments(), 1);
});

test('visitors are told apart behind nginx and can not fake their address', async () => {
  const r = await fetch(`${base}/ip`, { headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.9, 172.18.0.1' } });
  assert.equal((await r.json()).ip, '203.0.113.9');
  assert.equal(visitorKey('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(visitorKey('2001:db8:1:2:3:4:5:6'), visitorKey('2001:db8:1:2::9'));
  assert.notEqual(visitorKey('2001:db8:1:2::9'), visitorKey('2001:db8:1:3::9'));
});

test('five wrong passwords lock the account and are recorded', async () => {
  await boss();
  for (let i = 0; i < 4; i++) assert.equal((await login('nope')).status, 401);
  assert.equal((await login('nope')).body.code, 'ACCOUNT_LOCKED');
  assert.equal((await login()).body.code, 'ACCOUNT_LOCKED');
  const logs = await AuditLog.find({ action: 'LOGIN_FAILED' });
  assert.equal(logs.length, 5);
  assert.equal(logs[0].ipAddress, `203.0.113.${ip}`);
  await User.updateOne({}, { lockedUntil: new Date(Date.now() - 1) });
  assert.equal((await login()).status, 200);
});

test('a temporary password must be changed first, and other devices are signed out', async () => {
  await boss({ mustChangePassword: true });
  const a = await login();
  const b = await login();
  assert.equal(a.body.user.mustChangePassword, true);
  assert.equal((await send('GET', '/platform/superadmins', null, a.cookie)).body.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal((await send('POST', '/auth/change-password', { currentPassword: 'x', newPassword: 'second-password' }, a.cookie)).status, 400);
  assert.equal((await send('POST', '/auth/change-password', { currentPassword: PW, newPassword: 'short' }, a.cookie)).status, 400);
  const c = await send('POST', '/auth/change-password', { currentPassword: PW, newPassword: 'second-password' }, a.cookie);
  assert.equal(c.status, 200);
  assert.equal((await send('GET', '/platform/superadmins', null, c.cookie)).status, 200);
  assert.equal((await send('GET', '/auth/me', null, b.cookie)).status, 401);
  assert.equal((await login()).status, 401);
});

test('the published superadmin password has to be replaced at sign-in', async () => {
  await boss({ password: 'SuperAdmin@123' });
  assert.equal((await login('SuperAdmin@123')).body.user.mustChangePassword, true);
});

test('two-step sign-in: set up, codes work once, recovery codes work once', async () => {
  await boss();
  const me = await login();
  assert.equal((await send('POST', '/auth/two-factor/start', { password: 'x' }, me.cookie)).status, 400);
  const { secret, qr } = (await send('POST', '/auth/two-factor/start', { password: PW }, me.cookie)).body;
  assert.match(qr, /^data:image\/png/);
  const step = Math.floor(Date.now() / 30000);
  const on = await send('POST', '/auth/two-factor/enable', { code: totpAt(secret, step) }, me.cookie);
  assert.equal(on.body.recoveryCodes.length, 10);
  assert.equal((await send('GET', '/auth/me', null, me.cookie)).status, 401);
  assert.equal((await send('GET', '/auth/me', null, on.cookie)).status, 200);

  const half = await login();
  assert.equal(half.body.twoFactorRequired, true);
  assert.equal(half.cookie, '');
  assert.equal((await login(PW, totpAt(secret, step))).status, 401); // already used
  assert.equal((await login(PW, totpAt(secret, step + 1))).status, 200);
  const rc = on.body.recoveryCodes[0];
  const both = await Promise.all([login(PW, rc), login(PW, rc)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 401]);

  const raw = await User.collection.findOne({});
  assert.ok(!JSON.stringify(raw).includes(secret));
  assert.equal((await send('POST', '/auth/two-factor/disable', { password: PW, code: on.body.recoveryCodes[1] }, on.cookie)).status, 200);
  assert.ok((await login()).body.user);
});

test('reset links work once and expire', async () => {
  const u = await boss();
  const token = await newResetToken(u);
  assert.equal((await send('POST', '/auth/reset-password', { token: { $ne: null }, newPassword: 'second-password' })).status, 400);
  assert.equal((await send('POST', '/auth/reset-password', { token, newPassword: 'second-password' })).status, 200);
  assert.equal((await send('POST', '/auth/reset-password', { token, newPassword: 'third-password' })).status, 400);
  assert.equal((await login('second-password')).status, 200);
  const late = await newResetToken(u);
  await User.updateOne({}, { resetTokenExpires: new Date(Date.now() - 1) });
  assert.equal((await send('POST', '/auth/reset-password', { token: late, newPassword: 'third-password' })).status, 400);
});

test('a superadmin manages the others, never themselves', async () => {
  const a = await boss();
  const b = await boss({ email: 'two@example.com' });
  const me = await login();
  const two = await login(PW, undefined, 'two@example.com');
  const put = (id, body) => send('PUT', `/platform/superadmins/${id}`, body, me.cookie);
  assert.equal((await put(a._id, { isActive: false })).status, 400);
  assert.equal((await put(b._id, { isActive: false })).status, 200);
  assert.equal((await send('GET', '/auth/me', null, two.cookie)).status, 401);
  assert.equal((await put(b._id, { isActive: true, password: 'temporary-one' })).status, 200);
  assert.equal((await send('GET', '/auth/me', null, two.cookie)).status, 401);
  assert.equal((await login('temporary-one', undefined, 'two@example.com')).body.user.mustChangePassword, true);
  assert.equal(await AuditLog.countDocuments({ action: 'UPDATE_SUPERADMIN' }), 2);
});
