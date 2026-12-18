import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import SystemSecret from '../models/SystemSecret.js';

// Keys that have been printed in this repository: anyone could sign a login with them.
const PUBLISHED = ['dev_secret_key_change_in_prod', 'change_this_to_a_strong_64_char_secret_in_production'];
let secret = '';

/**
 * Choose the key that signs logins. A missing, short or published JWT_SECRET is never used:
 * the server makes its own random key once and keeps it in the database, so a forgotten
 * setting can't leave the door open (and can't stop the server from starting either).
 */
export const initTokenSecret = async () => {
  const env = process.env.JWT_SECRET || '';
  if (env.length >= 32 && !PUBLISHED.includes(env)) {
    secret = env;
    return;
  }
  const find = () => SystemSecret.findOne({ name: 'jwt' });
  let row = await find();
  if (!row) {
    try {
      row = await SystemSecret.create({ name: 'jwt', value: crypto.randomBytes(48).toString('hex') });
    } catch (err) {
      if (err.code !== 11000) throw err;
      row = await find(); // another server process made it first
    }
  }
  secret = row.value;
  console.warn('JWT_SECRET is missing, short or a published example, so a private key from the database is used instead.');
};

const key = () => {
  if (!secret) throw new Error('Login key is not ready');
  return secret;
};

// Superadmins reach every company, so their sign-in lasts a working day instead of a week.
const maxAge = (user) => (user.role === 'superadmin' ? 12 * 60 * 60 : 7 * 24 * 60 * 60);

export const signToken = (user) => jwt.sign({ id: user._id, v: user.tokenVersion || 0 }, key(), { expiresIn: maxAge(user) });
export const verifyToken = (token) => jwt.verify(token, key(), { algorithms: ['HS256'] });

export const readToken = (req) =>
  req.cookies?.token || (req.headers?.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : null);

export const setLoginCookie = (req, res, user) => {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie('token', signToken(user), { httpOnly: true, secure: isHttps, sameSite: 'lax', maxAge: maxAge(user) * 1000 });
};
