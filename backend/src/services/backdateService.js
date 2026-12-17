import CompanySettings from '../models/CompanySettings.js';
import StockLedger from '../models/StockLedger.js';
import { AppError } from '../utils/AppError.js';
import { can } from './permissions.js';
import { getFinancialYear } from './invoiceNumberService.js';
import { toIstYmd, istDayStart } from './reportService.js';

/**
 * Back-dated bills (late entries): a deal that really happened on an earlier day is keyed in later,
 * e.g. the system was down or the entry was missed. The bill takes the deal's date, so the FLM
 * registers and the stock for that day move, but it is always marked as a late entry and audited.
 */

export const MIN_REASON_LENGTH = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (fromYmd, toYmd) => Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / DAY_MS);

// First day (YYYY-MM-DD) of the financial year an Indian business day falls in.
export const fyStartYmd = (ymd) => `${getFinancialYear(new Date(`${ymd}T12:00:00Z`)).slice(0, 4)}-04-01`;

export const policyFromSettings = (settings, user, now = new Date()) => {
  const b = settings?.backdating || {};
  const today = toIstYmd(now);
  const fyStart = fyStartYmd(today);
  const maxDaysBack = Number(b.maxDaysBack || 0);
  let earliest = fyStart;
  if (maxDaysBack > 0) {
    const byDays = addDays(today, -maxDaysBack);
    if (byDays > earliest) earliest = byDays;
  }
  const latest = addDays(today, -1);
  return {
    enabled: Boolean(b.enabled),
    whoCan: b.whoCan === 'admins' ? 'admins' : 'all',
    allowedForUser: can(user, 'invoice.backdate') && (b.whoCan !== 'admins' || user?.role === 'admin'),
    maxDaysBack,
    numbering: b.numbering === 'separate' ? 'separate' : 'continue',
    today,
    earliest,
    latest,
    // On 1 April there is no earlier day left in the current financial year.
    windowOpen: earliest <= latest,
    minReasonLength: MIN_REASON_LENGTH
  };
};

export const getBackdatePolicy = async (user, now = new Date()) => policyFromSettings(await CompanySettings.findOne(), user, now);

// True when a bill date falls on an earlier Indian business day than today.
export const isPastDay = (date, now = new Date()) => toIstYmd(date) < toIstYmd(now);

/**
 * Check a back-dated bill may be made, and return its date. `date` is YYYY-MM-DD, with an optional
 * HH:mm time of the deal (IST); without a time the bill is dated 12:00 IST on that day.
 */
export const resolveBackdate = async ({ user, date, time = '', reason, now = new Date(), checkReason = true }) => {
  const policy = await getBackdatePolicy(user, now);
  if (!policy.allowedForUser) {
    throw new AppError(policy.whoCan === 'admins' ? 'This company allows only administrators to make back-dated bills' : 'Your role is not allowed to make back-dated bills', 403);
  }
  if (!policy.enabled) throw new AppError('Back-dated bills are switched off for this company. An admin can turn them on in Settings, Back-dated bills.', 403);
  const ymd = String(date || '').slice(0, 10);
  istDayStart(ymd); // validates the format
  const why = String(reason || '').trim();
  if (checkReason && why.length < MIN_REASON_LENGTH) throw new AppError(`Give the reason for the late entry (at least ${MIN_REASON_LENGTH} characters), e.g. "System down on 12 Dec, deal written on paper bill 0042"`, 400);
  if (ymd >= policy.today) throw new AppError('A back-dated bill must be dated before today. Bills for today go through the normal New bill screen.', 400);
  if (ymd < policy.earliest) {
    throw new AppError(
      policy.maxDaysBack
        ? `Back-dated bills may go back at most ${policy.maxDaysBack} days, to ${policy.earliest}, and not before the current financial year.`
        : `Back-dated bills may only go back to the start of the current financial year (${policy.earliest}).`,
      400
    );
  }
  const hhmm = /^\d{2}:\d{2}$/.test(String(time || '')) ? time : '12:00';
  const invoiceDate = new Date(`${ymd}T${hhmm}:00+05:30`);
  if (Number.isNaN(invoiceDate.getTime())) throw new AppError('Enter a valid time for the deal', 400);
  return {
    invoiceDate,
    policy,
    backdate: {
      isBackdated: true,
      reason: why,
      enteredAt: now,
      enteredBy: user._id,
      enteredByName: user.name || '',
      daysLate: daysBetween(ymd, policy.today)
    }
  };
};

/**
 * Stock check for a sale dated in the past. The stock must be there on the bill's date, and taking it
 * out then must not push the balance below zero at any later point (later sales already used it).
 */
export const assertStockAvailableOn = async ({ branchCode, items, date }) => {
  const branch = String(branchCode).toUpperCase();
  const at = new Date(date);
  const need = new Map();
  for (const item of items) {
    const key = `${item.currency}|${item.instrument || 'CN'}`;
    need.set(key, (need.get(key) || 0) + Number(item.peAmount || 0));
  }
  for (const [key, qty] of need) {
    const [currencyCode, instrument] = key.split('|');
    const entries = await StockLedger.find({ branchCode: branch, currencyCode, instrument }).select('entryDate qtyIn qtyOut').sort({ entryDate: 1, createdAt: 1 }).lean();
    let balance = 0;
    let i = 0;
    for (; i < entries.length && entries[i].entryDate <= at; i++) balance += entries[i].qtyIn - entries[i].qtyOut;
    let lowest = balance;
    for (; i < entries.length; i++) {
      balance += entries[i].qtyIn - entries[i].qtyOut;
      if (balance < lowest) lowest = balance;
    }
    lowest = Math.round(lowest * 100) / 100;
    if (lowest < qty) {
      throw new AppError(
        `Not enough ${currencyCode} ${instrument} stock at ${branch} on ${toIstYmd(at)}: only ${Math.max(lowest, 0)} was free from that day on (later bills already used the rest), needed ${qty}. Enter the purchase or transfer that brought the stock in first.`,
        400
      );
    }
  }
};
