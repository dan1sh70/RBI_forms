import { toIstYmd } from './reportService.js';

// ID documents on a customer that carry an expiry date. A document is valid up to and including
// its expiry date, counted in Indian time.
const DATED_IDS = [
  { field: 'passportExpiryDate', label: 'Passport', number: 'passportNumber' },
  { field: 'otherIdValidTill', label: null, number: 'otherIdNumber' }
];

export const ymdOf = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : toIstYmd(d);
};

const fmt = (ymd) => ymd.split('-').reverse().join('/');

/** The customer's ID documents that have expired by `onDate` (default today). */
export const expiredIds = (customer = {}, onDate = new Date()) => {
  const on = ymdOf(onDate);
  return DATED_IDS.flatMap(({ field, label, number }) => {
    const until = ymdOf(customer?.[field]);
    if (!until || until >= on) return [];
    const name = label || customer.otherIdType || 'ID';
    const no = customer[number] ? ` ${customer[number]}` : '';
    return [{ field, message: `${name}${no} expired on ${fmt(until)}. A bill cannot be made on an expired ${name.toLowerCase()}; enter the renewed document or another valid ID.` }];
  });
};

const PAN_HOLDER_TYPES = new Set(['P', 'C', 'H', 'F', 'A', 'T', 'B', 'L', 'J', 'G']);

export const validateIndianPan = (panNumber = '', fullName = '') => {
  const pan = String(panNumber || '').trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    return { valid: false, reason: 'PAN must be 10 characters (5 letters, 4 digits, 1 letter)' };
  }
  if (!PAN_HOLDER_TYPES.has(pan[3])) {
    return { valid: false, reason: `Invalid PAN 4th character '${pan[3]}' (must be P, C, H, F, A, T, B, L, J, or G)` };
  }
  if (pan.slice(5, 9) === '0000') {
    return { valid: false, reason: 'PAN sequential digits cannot be 0000' };
  }
  if (pan[3] === 'P' && fullName.trim()) {
    const parts = fullName.trim().toUpperCase().split(/\s+/);
    const surnameInitial = parts[parts.length - 1]?.[0];
    if (surnameInitial && pan[4] !== surnameInitial && pan[4] !== parts[0]?.[0]) {
      return { valid: true, warning: `PAN 5th character '${pan[4]}' does not match name initial '${surnameInitial}'` };
    }
  }
  return { valid: true };
};

export const validateIndianPassport = (passportNumber = '', expiryDate = null) => {
  const pp = String(passportNumber || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!pp) return { valid: true };
  if (!/^[A-PR-WY][1-9][0-9]{5}[1-9]$/.test(pp)) {
    return { valid: false, reason: 'Invalid Indian Passport format (expected 1 letter [A-Z excl. Q,X,Z], digit 1-9, 5 digits, digit 1-9)' };
  }
  if (expiryDate) {
    const exp = ymdOf(expiryDate);
    const today = ymdOf(new Date());
    if (exp && exp < today) {
      return { valid: false, reason: `Passport ${pp} expired on ${fmt(exp)}` };
    }
  }
  return { valid: true };
};
