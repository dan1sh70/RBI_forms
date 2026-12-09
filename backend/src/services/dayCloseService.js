import DayClose from '../models/DayClose.js';
import { AppError } from '../utils/AppError.js';
import { toIstYmd } from './reportService.js';
import { getBalances } from './stockService.js';
import { assertFyOpen } from './fyLockService.js';

export const isDayClosed = async (branchCode, date) =>
  Boolean(await DayClose.exists({ branchCode: String(branchCode).toUpperCase(), businessDate: toIstYmd(date) }));

export const assertDayOpen = async (branchCode, date) => {
  await assertFyOpen(date);
  if (await isDayClosed(branchCode, date)) {
    throw new AppError(`${toIstYmd(date)} is closed for ${String(branchCode).toUpperCase()}. Ask an admin to reopen the day first.`, 409);
  }
};

export const closeDay = async ({ branchCode, businessDate, user, remarks = '' }) => {
  const branch = String(branchCode).toUpperCase();
  if (businessDate > toIstYmd(new Date())) throw new AppError('A future day cannot be closed', 400);
  if (await DayClose.exists({ branchCode: branch, businessDate })) throw new AppError(`${businessDate} is already closed for ${branch}`, 409);
  const balances = (await getBalances({ branchCode: branch })).map((b) => ({ currencyCode: b.currencyCode, instrument: b.instrument, balance: b.balance }));
  return DayClose.create({ branchCode: branch, businessDate, closedBy: user._id, closingBalances: balances, remarks });
};

export const reopenDay = async ({ branchCode, businessDate }) => {
  const res = await DayClose.deleteOne({ branchCode: String(branchCode).toUpperCase(), businessDate });
  if (!res.deletedCount) throw new AppError(`${businessDate} is not closed for ${branchCode}`, 404);
};
