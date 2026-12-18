import { paging, pageMeta } from '../utils/paging.js';
import Customer from '../models/Customer.js';

export const findCustomerByPan = async (panNumber) => {
  const normalized = String(panNumber || '').trim().toUpperCase();
  if (!normalized) return null;
  return Customer.findOne({ panNumber: normalized });
};

export const searchCustomers = async ({ q = '', page = 1, limit = 20, scope = {} }) => {
  const pg = paging({ page, limit }, 20);
  const filter = { ...scope };
  if (q.trim()) {
    // Escape the text so a search such as "(" can't break the query.
    const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { fullName: regex },
      { panNumber: regex },
      { passportNumber: regex },
      { mobile: regex },
      { email: regex }
    ];
  }
  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ updatedAt: -1, _id: -1 }).skip(pg.skip).limit(pg.limit),
    Customer.countDocuments(filter)
  ]);
  return { items, ...pageMeta(total, pg) };
};
