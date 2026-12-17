import { paging, pageMeta } from '../utils/paging.js';
import Invoice from '../models/Invoice.js';
import AuditLog from '../models/AuditLog.js';
import { getBackdatePolicy } from '../services/backdateService.js';
import { istDayStart, istDayEnd, toIstYmd } from '../services/reportService.js';
import { can } from '../services/permissions.js';

// What the back-dated bill screen may offer this user: on or off, how far back, numbering.
export const backdatePolicy = async (req, res, next) => {
  try {
    res.json({ success: true, policy: await getBackdatePolicy(req.user) });
  } catch (err) {
    next(err);
  }
};

/**
 * Late-entry register: every back-dated bill with its bill date, when it was really entered,
 * by whom and why. `on` picks the period by bill date (default) or by entry date.
 */
export const lateEntryRegister = async (req, res, next) => {
  try {
    const today = toIstYmd(new Date());
    const from = req.query.from || `${today.slice(0, 8)}01`;
    const to = req.query.to || today;
    const dateField = req.query.on === 'entered' ? 'backdate.enteredAt' : 'invoiceDate';
    const filter = { 'backdate.isBackdated': true, [dateField]: { $gte: istDayStart(from), $lt: istDayEnd(to) } };
    if (!can(req.user, 'reports.consolidated')) filter.branchCode = req.user.branchCode;
    else if (req.query.branchCode) filter.branchCode = String(req.query.branchCode).toUpperCase();

    // With ?page the register comes one page at a time; without it (CSV export) it comes whole.
    const pg = req.query.page ? paging(req.query, 10) : null;
    const total = pg ? await Invoice.countDocuments(filter) : null;
    let query = Invoice.find(filter).sort({ 'backdate.enteredAt': -1, _id: -1 });
    if (pg) query = query.skip(pg.skip).limit(pg.limit);
    const bills = await query.select(
      'invoiceNumber invoiceDate status transactionType billKind branchCode customerSnapshot.fullName customerSnapshot.panNumber totalInvoiceValue items.currency items.peAmount backdate issuedAt createdAt'
    ).lean();
    const audit = bills.length
      ? await AuditLog.find({ resourceType: 'Invoice', resourceId: { $in: bills.map((b) => String(b._id)) } }).sort({ createdAt: 1 }).select('resourceId action userName details createdAt').lean()
      : [];
    const trail = new Map();
    for (const a of audit) {
      if (!trail.has(a.resourceId)) trail.set(a.resourceId, []);
      trail.get(a.resourceId).push({ action: a.action, userName: a.userName, at: a.createdAt });
    }
    const items = bills.map((b) => ({
      _id: b._id,
      invoiceNumber: b.invoiceNumber || '',
      billDate: toIstYmd(b.invoiceDate),
      invoiceDate: b.invoiceDate,
      enteredAt: b.backdate?.enteredAt || b.createdAt,
      enteredByName: b.backdate?.enteredByName || '',
      daysLate: b.backdate?.daysLate || 0,
      reason: b.backdate?.reason || '',
      status: b.status,
      transactionType: b.transactionType,
      billKind: b.billKind,
      branchCode: b.branchCode,
      name: b.customerSnapshot?.fullName || '',
      pan: b.customerSnapshot?.panNumber || '',
      currencies: (b.items || []).map((i) => `${i.currency} ${i.peAmount}`).join(', '),
      totalInvoiceValue: b.totalInvoiceValue,
      issuedAt: b.issuedAt || null,
      trail: trail.get(String(b._id)) || []
    }));
    res.json({ success: true, from, to, on: req.query.on === 'entered' ? 'entered' : 'bill', items, ...(pg ? pageMeta(total, pg) : { total: items.length }) });
  } catch (err) {
    next(err);
  }
};
