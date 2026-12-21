// Passport and other ID expiry checks, shared by the bill and customer screens.
// A document is valid up to and including its expiry date.

/** Today's date as YYYY-MM-DD in the counter's own time zone (for <input type="date" min/max>). */
export const todayYmd = () => new Date().toLocaleDateString('en-CA');

const ymd = (v) => (v ? String(v).slice(0, 10) : '');
const show = (v) => ymd(v).split('-').reverse().join('/');

/**
 * Message for an expiry date that is already past, or null. Partly typed dates (year before 1900,
 * as the browser reports while the year is still being keyed in) are left alone.
 */
export const pastExpiryMessage = (value, docName = 'Passport', onDate = todayYmd()) => {
  const v = ymd(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number(v.slice(0, 4)) < 1900 || v >= onDate) return null;
  return `This ${docName.toLowerCase()} expired on ${show(v)}. A bill cannot be made on an expired ${docName.toLowerCase()}. Enter the renewed document's details, or use another valid ID.`;
};

/** Messages for each expired ID on a customer, checked on the bill date. */
export const expiredIdMessages = (c, onDate = todayYmd()) => {
  if (!c) return [];
  const out = [];
  const p = pastExpiryMessage(c.passportExpiryDate, 'Passport', onDate);
  if (p) out.push(`Passport${c.passportNumber ? ` ${c.passportNumber}` : ''}: ${p}`);
  const o = pastExpiryMessage(c.otherIdValidTill, c.otherIdType || 'ID', onDate);
  if (o) out.push(`${c.otherIdType || 'Other ID'}${c.otherIdNumber ? ` ${c.otherIdNumber}` : ''}: ${o}`);
  return out;
};
