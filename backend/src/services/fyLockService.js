import FinancialYearLock from '../models/FinancialYearLock.js';
import { AppError } from '../utils/AppError.js';
import { getFinancialYear } from './invoiceNumberService.js';
import { toIstYmd } from './reportService.js';

// Financial year of an Indian business date (April to March).
export const fyOf = (date) => getFinancialYear(new Date(`${toIstYmd(date)}T12:00:00Z`));

export const assertFyOpen = async (date) => {
  const fy = fyOf(date);
  if (await FinancialYearLock.exists({ financialYear: fy })) {
    throw new AppError(`Financial year ${fy} is locked. Nothing dated in it can be issued, reversed or moved.`, 409);
  }
};
