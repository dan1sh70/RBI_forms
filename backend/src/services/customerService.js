import Customer from '../models/Customer.js';

export const findCustomerByPan = async (panNumber) => {
  const normalized = String(panNumber || '').trim().toUpperCase();
  if (!normalized) return null;
  return Customer.findOne({ panNumber: normalized });
};

export const searchCustomers = async ({ q = '', page = 1, limit = 20 }) => {
  const filter = {};
  if (q.trim()) {
    const regex = new RegExp(q.trim(), 'i');
    filter.$or = [
      { fullName: regex },
      { panNumber: regex },
      { passportNumber: regex },
      { mobile: regex },
      { email: regex }
    ];
  }
  const skip = (Number(page) - 1) * Number(limit);
  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(Number(limit)),
    Customer.countDocuments(filter)
  ]);
  return { items, total, page: Number(page), pages: Math.ceil(total / Number(limit)) };
};
