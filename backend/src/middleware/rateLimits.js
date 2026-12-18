import rateLimit from 'express-rate-limit';
import { readToken, verifyToken } from '../services/tokenService.js';

/** One visitor = one IPv4 address, or one IPv6 /64 network. */
export const visitorKey = (ip = '') => {
  const v4 = ip.replace(/^::ffff:/i, '');
  if (!v4.includes(':')) return v4;
  const [head, tail] = v4.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return full.slice(0, 4).join(':');
};

// A branch often shares one internet address, so signed-in people are counted one by one.
const whoIsAsking = (req) => {
  try {
    return `user:${verifyToken(readToken(req)).id}`;
  } catch {
    return `ip:${visitorKey(req.ip)}`;
  }
};

const WINDOW = 15 * 60 * 1000;
const base = { windowMs: WINDOW, standardHeaders: true, legacyHeaders: false };

export const apiLimiter = rateLimit({
  ...base,
  max: (req) => (whoIsAsking(req).startsWith('user:') ? 1500 : 500),
  keyGenerator: whoIsAsking,
  message: { success: false, message: 'Too many requests. Please wait a few minutes and try again.' }
});

// Only failed attempts count, so a busy office signing in normally is never stopped.
export const signInLimiter = rateLimit({
  ...base,
  max: 30,
  keyGenerator: (req) => visitorKey(req.ip),
  skipSuccessfulRequests: true,
  message: { success: false, message: 'Too many failed sign-ins from this network. Please wait 15 minutes and try again.' }
});

export const forgotLimiter = rateLimit({
  ...base,
  max: 10,
  keyGenerator: (req) => visitorKey(req.ip),
  message: { success: false, message: 'Too many reset requests. Please wait 15 minutes and try again.' }
});
