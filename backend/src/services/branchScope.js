import Customer from '../models/Customer.js';
import FormSubmission from '../models/FormSubmission.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import PdfDocument from '../models/PdfDocument.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { can } from './permissions.js';

// Who sees which branch. Administrators see every branch; everyone else sees only the branch
// they are working at. A record of another branch looks exactly like one that doesn't exist.

const upper = (c) => String(c || '').trim().toUpperCase();

export const seesAllBranches = (user) => can(user, 'reports.consolidated');

/** Filter for records with a branchCode (bills, payments, PDFs, form submissions). */
export const branchFilter = (user) => (seesAllBranches(user) ? {} : { branchCode: upper(user.branchCode) });

/** Filter for customers, who may belong to several branches. */
export const customerFilter = (user) => (seesAllBranches(user) ? {} : { branchCodes: upper(user.branchCode) });

export const findInvoiceFor = async (user, id) => {
  const invoice = id ? await Invoice.findOne({ _id: id, ...branchFilter(user) }) : null;
  if (!invoice) throw new AppError('Invoice not found', 404);
  return invoice;
};

export const findCustomerFor = async (user, id) => {
  const customer = id ? await Customer.findOne({ _id: id, ...customerFilter(user) }) : null;
  if (!customer) throw new AppError('Customer not found', 404);
  return customer;
};

/** Record that a branch serves this customer, so its staff find them in their own list. True if new. */
export const linkCustomerToBranch = async (customerId, branchCode) => {
  const code = upper(branchCode);
  if (!customerId || !code) return false;
  const res = await Customer.updateOne({ _id: customerId, branchCodes: { $ne: code } }, { $addToSet: { branchCodes: code } }, { timestamps: false });
  return res.modifiedCount > 0;
};

/**
 * Give records saved before branch access the branch they belong to: the branch of their bill,
 * else of the user who entered them. Only touches records that have none, so it is safe at every start.
 */
export const backfillBranches = async () => {
  const writeAll = async (model, ops) => {
    for (let i = 0; i < ops.length; i += 1000) await model.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  };
  let users;
  const branchOfUser = async (id) => {
    users ||= new Map((await User.find().select('branchCode').lean()).map((u) => [String(u._id), upper(u.branchCode)]));
    return users.get(String(id)) || '';
  };

  const customers = await Customer.find({ branchCodes: { $exists: false } }).select('createdBy').lean();
  if (customers.length) {
    const billed = await Invoice.aggregate([{ $match: { customerId: { $ne: null } } }, { $group: { _id: '$customerId', codes: { $addToSet: '$branchCode' } } }]);
    const byCustomer = new Map(billed.map((r) => [String(r._id), r.codes]));
    const ops = [];
    for (const c of customers) {
      const codes = [...new Set([...(byCustomer.get(String(c._id)) || []), await branchOfUser(c.createdBy)].map(upper).filter(Boolean))];
      ops.push({ updateOne: { filter: { _id: c._id }, update: { $set: { branchCodes: codes } }, timestamps: false } });
    }
    await writeAll(Customer, ops);
  }

  for (const [model, userField] of [[Payment, 'recordedBy'], [PdfDocument, 'generatedBy'], [FormSubmission, 'submittedBy']]) {
    const rows = await model.find({ branchCode: { $exists: false } }).select(`invoiceId ${userField}`).lean();
    if (!rows.length) continue;
    const invoices = await Invoice.find({ _id: { $in: rows.map((r) => r.invoiceId).filter(Boolean) } }).select('branchCode').lean();
    const byInvoice = new Map(invoices.map((i) => [String(i._id), upper(i.branchCode)]));
    const ops = [];
    for (const r of rows) {
      const code = byInvoice.get(String(r.invoiceId)) || (await branchOfUser(r[userField]));
      ops.push({ updateOne: { filter: { _id: r._id }, update: { $set: { branchCode: code } }, timestamps: false } });
    }
    await writeAll(model, ops);
  }
};
