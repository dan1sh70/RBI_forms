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
