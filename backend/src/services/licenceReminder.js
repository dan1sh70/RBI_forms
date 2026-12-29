import { AppError } from '../utils/AppError.js';
import { toIstYmd } from './reportService.js';

// The company's RBI licence (FFMC or AD) has a renewal date, kept as a plain YYYY-MM-DD day in
// Indian time. The company's users are reminded inside the app from this many months before it.
export const REMIND_MONTHS_BEFORE = 3;

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** '' (no date) or a real calendar day as YYYY-MM-DD; anything else is refused. */
export const cleanRenewalDate = (value) => {
  const ymd = String(value ?? '').trim().slice(0, 10);
  if (!ymd) return '';
  const d = new Date(`${ymd}T00:00:00Z`);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(ymd) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== ymd) {
    throw new AppError('Licence renewal date is not a valid date', 400);
  }
  return ymd;
};

/** The same day some months earlier; 31 May less 3 months is the last day of February. */
export const monthsBefore = (ymd, months) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 - months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-${pad(Math.min(d, lastDay))}`;
};

/** The reminder to show now, or null when no date is saved or it is still too early. */
export const licenceReminder = (settings, now = new Date()) => {
  const renewalDate = settings?.licenceRenewalDate;
  if (!renewalDate) return null;
  const today = toIstYmd(now);
  if (today < monthsBefore(renewalDate, REMIND_MONTHS_BEFORE)) return null;
  return {
    renewalDate,
    daysLeft: Math.round((Date.parse(renewalDate) - Date.parse(today)) / DAY_MS), // below 0 once the date has passed
    licenceNo: settings.rbiLicenseNo || '',
    licenceCategory: settings.licenceCategory || ''
  };
};
