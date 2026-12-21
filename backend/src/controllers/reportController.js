import CompanySettings from '../models/CompanySettings.js';
import DayClose from '../models/DayClose.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import { movementSummary, transactionRegister, salesToPurchaseRatio, toIstYmd } from '../services/reportService.js';
import { toExcel, toPdf } from '../services/reportExport.js';
import { displayDate } from '../services/reportPdf.js';
import { FLM_REPORTS, flmTitle, buildFlmReport } from '../services/flmReports.js';
import { BUSINESS_REPORTS, buildBusinessReport } from '../services/businessReports.js';
import { closeDay, reopenDay } from '../services/dayCloseService.js';
import { buildCtrFinnet, buildStrFinnet } from '../services/finnetExport.js';
import { can, assertCan } from '../services/permissions.js';

// Staff see only their own branch; admins pick a branch, or leave it blank for all branches (consolidated).
const branchFor = (req) => {
  if (!can(req.user, 'reports.consolidated')) return req.user.branchCode;
  const b = String(req.query.branchCode || req.body?.branchCode || '').trim().toUpperCase();
  return b && b !== 'ALL' ? b : null;
};

// The title block every report carries: who, under which licence, which branch, which period.
// `lines` is the same information as plain lines, for the top of the Excel sheet.
const letterhead = async ({ meta = [], notes = [], lines = [] }) => {
  const c = (await CompanySettings.findOne()) || {};
  const company = {
    name: c.companyName || '',
    address: c.address || '',
    category: c.licenceCategory || '',
    licence: c.rbiLicenseNo || '',
    place: c.ffmcPlace || '',
    official: c.ffmcOfficialName || ''
  };
  return {
    statement: { company, meta, notes },
    logo: c.logo || '',
    subtitle: [
      `Name and address of: ${[c.companyName, c.address].filter(Boolean).join(', ')}`,
      c.rbiLicenseNo ? `RBI Licence No.: ${c.rbiLicenseNo}` : null,
      ...lines
    ].filter(Boolean)
  };
};
const forExport = ({ statement, logo, subtitle }) => ({ subtitle, statement: { ...statement, company: { ...statement.company, logo } } });
const branchLabel = (b) => (!b || b === 'ALL' ? 'All branches (consolidated)' : b);
const periodLabel = (from, to) => (from === to ? displayDate(from) : `${displayDate(from)} to ${displayDate(to)}`);

const send = async (res, table, exportType, baseName) => {
  if (exportType === 'xlsx') {
    const buf = await toExcel(table);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xlsx"`);
    return res.send(Buffer.from(buf));
  }
  if (exportType === 'pdf') {
    const buf = await toPdf(table);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
    return res.send(buf);
  }
  return null;
};

// FLM 1 / FLM 8 share one layout: one row per line item, one column per currency.
const summaryTable = (data, title, head) => ({
  title,
  ...forExport(head),
  sheetName: title.slice(0, 30),
  columns: [{ key: 'label', label: 'Particulars', width: 46 }, ...data.currencies.map((c) => ({ key: c, label: c, width: 13, number: true }))],
  rows: data.rows.map((r) => ({
    label: r.label,
    _bold: Boolean(r.total),
    ...Object.fromEntries(data.currencies.map((c) => [c, data.columns[c][r.key]]))
  }))
});

const instrumentLabel = (i) => ({ CN: 'Foreign Currency Notes / Coins', CARD: 'Prepaid Forex Cards', TC: "Travellers' Cheques" }[i] || i);

export const flm1 = async (req, res, next) => {
  try {
    const date = req.query.date || toIstYmd();
    const instrument = req.query.instrument || 'CN';
    const branchCode = branchFor(req);
    const data = await movementSummary({ from: date, to: date, branchCode, instrument });
    const closed = branchCode ? Boolean(await DayClose.exists({ branchCode, businessDate: date })) : null;
    if (req.query.export) {
      const table = summaryTable(data, 'FLM 1 - Daily Sale Purchase Summary', await letterhead({
        meta: [['Branch', branchLabel(data.branchCode)], ['As on', `${displayDate(date)}${closed ? ' (day closed)' : ''}`], ['Instrument', instrumentLabel(instrument)]],
        lines: [`${instrumentLabel(instrument)}  |  As on: ${date}  |  Branch: ${data.branchCode}${closed ? '  |  Day closed' : ''}`]
      }));
      return send(res, table, req.query.export, `FLM1_${data.branchCode}_${date}`);
    }
    res.json({ success: true, report: { ...data, dayClosed: closed } });
  } catch (err) {
    next(err);
  }
};

export const flm8 = async (req, res, next) => {
  try {
    const month = req.query.month || toIstYmd().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) return next(new AppError('Month must be YYYY-MM', 400));
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const from = `${month}-01`;
    const to = `${month}-${String(lastDay).padStart(2, '0')}`;
    const instrument = req.query.instrument || 'CN';
    const data = await movementSummary({ from, to, branchCode: branchFor(req), instrument });
    if (req.query.export) {
      const table = summaryTable(data, 'FLM 8 - Monthly Sale Purchase Summary', await letterhead({
        meta: [['Branch', branchLabel(data.branchCode)], ['For the month', periodLabel(from, to)], ['Instrument', instrumentLabel(instrument)]],
        notes: ['Due to RBI by the 10th of the following month'],
        lines: [`For the month of ${month} (${from} to ${to})  |  Branch: ${data.branchCode}  |  Due to RBI by the 10th of the following month`]
      }));
      return send(res, table, req.query.export, `FLM8_${data.branchCode}_${month}`);
    }
    res.json({ success: true, report: { ...data, month } });
  } catch (err) {
    next(err);
  }
};

// Every FLM report under its exact name.
export const flmCatalog = (req, res) => {
  res.json({ success: true, reports: FLM_REPORTS.map((r) => ({ ...r, title: flmTitle(r) })) });
};

export const flmReport = async (req, res, next) => {
  try {
    const report = await buildFlmReport(req.params.id, req.query, branchFor(req));
    const { periodLine, meta, notes, ...table } = report.table;
    const head = await letterhead({ meta, notes, lines: [periodLine] });
    if (req.query.export) {
      const out = { ...table, ...forExport(head) };
      const stamp = report.from === report.to ? report.from : `${report.from}_${report.to}`;
      const base = `${(report.def.code || 'FLM').replace(/\s+/g, '')}_${report.def.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/_+$/, '')}_${report.branchCode}_${stamp}`;
      return send(res, out, req.query.export, base);
    }
    res.json({ success: true, report: { id: report.def.id, from: report.from, to: report.to, branchCode: report.branchCode, periodLine, statement: head.statement, ...table } });
  } catch (err) {
    next(err);
  }
};

// GST, FIU-IND / CIMS compliance and accounts reports (see businessReports.js).
export const businessCatalog = (req, res) => {
  res.json({ success: true, reports: BUSINESS_REPORTS });
};

export const businessReport = async (req, res, next) => {
  try {
    const report = await buildBusinessReport(req.params.id, req.query, branchFor(req));
    const { periodLine, meta, notes, ...table } = report.table;
    // CTR and STR lists carry the FIU-IND registration they will be filed under.
    if (['ctr', 'stralerts'].includes(report.def.id)) {
      const fiu = (await CompanySettings.findOne().lean())?.fiu || {};
      if (fiu.reid) meta.push(['FIU REID', fiu.reid]);
      if (fiu.principalOfficer) meta.push(['Principal Officer', [fiu.principalOfficer, fiu.principalOfficerDesignation].filter(Boolean).join(', ')]);
    }
    const head = await letterhead({ meta, notes, lines: [periodLine, ...notes] });
    if (req.query.export) {
      const out = { ...table, ...forExport(head) };
      const stamp = report.from === report.to ? report.from : `${report.from}_${report.to}`;
      const base = `${report.def.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}_${report.branchCode}_${stamp}`;
      return send(res, out, req.query.export, base);
    }
    res.json({ success: true, report: { id: report.def.id, from: report.from, to: report.to, branchCode: report.branchCode, periodLine, statement: head.statement, notes, ...table } });
  } catch (err) {
    next(err);
  }
};

// FIU-IND FINnet 2.0 bulk upload files (admins only: STRs must not be seen by the counter).
const sendZip = (res, out) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${out.fileName}"`);
  res.setHeader('X-Finnet-Warnings', encodeURIComponent(JSON.stringify(out.warnings.slice(0, 50))));
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Finnet-Warnings');
  return res.send(out.zip);
};

export const finnetCtr = async (req, res, next) => {
  try {
    const branchCode = branchFor(req);
    const month = String(req.query.month || '');
    const out = await buildCtrFinnet({ month, branchCode });
    if (!out.zip) throw new AppError('No cash transactions to report for this month, so there is nothing to upload', 400);
    await logAudit({ user: req.user, action: 'EXPORT_FINNET_CTR', resourceType: 'Report', details: { month, branchCode: branchCode || 'ALL', reports: out.reports }, req });
    return sendZip(res, out);
  } catch (err) {
    next(err);
  }
};

export const finnetStr = async (req, res, next) => {
  try {
    const { billIds = [], billNumbers = [], reportRefNo = '', gos = {} } = req.body || {};
    const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/));
    const out = await buildStrFinnet({ billIds: list(billIds), billNumbers: list(billNumbers), reportRefNo, gos, branchCode: branchFor(req) });
    await logAudit({ user: req.user, action: 'EXPORT_FINNET_STR', resourceType: 'Report', details: { reportRefNo: out.reportRefNo, bills: out.bills }, req });
    return sendZip(res, out);
  } catch (err) {
    next(err);
  }
};

const REGISTER_TITLES = {
  'Purchase:public': 'Register of Purchases of Foreign Currency from the Public',
  'Purchase:dealers': 'Register of Purchases of Foreign Currency from ADs / FFMCs / Franchisees / Abroad',
  'Sale:public': 'Register of Sales of Foreign Currency to the Public',
  'Sale:dealers': 'Register of Sales of Foreign Currency to ADs / FFMCs / Overseas Banks'
};

const DETAIL_COLUMNS = [
  { key: 'date', label: 'Date', width: 10, date: true },
  { key: 'billNo', label: 'Bill No.', width: 15, nowrap: true },
  { key: 'name', label: 'Name', width: 18 },
  { key: 'address', label: 'Address', width: 24 },
  { key: 'pan', label: 'PAN', width: 11, nowrap: true },
  { key: 'passportOrId', label: 'Passport / ID', width: 12 },
  { key: 'nationality', label: 'Nationality', width: 9 },
  { key: 'countryToVisit', label: 'Country', width: 10 },
  { key: 'purpose', label: 'Purpose', width: 12 },
  { key: 'durationDays', label: 'Days', width: 5, nowrap: true },
  { key: 'currency', label: 'Ccy', width: 5, nowrap: true },
  { key: 'instrument', label: 'Type', width: 5, nowrap: true },
  { key: 'foreignAmount', label: 'FE Amount', width: 10, number: true },
  { key: 'rate', label: 'Rate', width: 8, number: true },
  { key: 'inrAmount', label: 'INR', width: 12, number: true },
  { key: 'paymentMode', label: 'Paid by', width: 9 },
  { key: 'remarks', label: 'Remarks', width: 14 }
];
const GROUP_COLUMNS = (label) => [
  { key: 'key', label, width: 30 },
  { key: 'count', label: 'Lines', width: 8, number: false, align: 'right' },
  { key: 'foreignAmount', label: 'FE Amount', width: 14, number: true },
  { key: 'inrAmount', label: 'INR Amount', width: 16, number: true }
];

export const register = async (req, res, next) => {
  try {
    const today = toIstYmd();
    const from = req.query.from || today;
    const to = req.query.to || from;
    const transactionType = req.query.type === 'Purchase' ? 'Purchase' : 'Sale';
    const party = req.query.party === 'dealers' ? 'dealers' : 'public';
    const format = ['detail', 'summary', 'purpose'].includes(req.query.format) ? req.query.format : 'detail';
    const instruments = req.query.instruments ? String(req.query.instruments).split(',').filter(Boolean) : null;
    const data = await transactionRegister({ from, to, branchCode: branchFor(req), transactionType, party, instruments, format });

    const title = REGISTER_TITLES[`${transactionType}:${party}`];
    const view = { detail: 'Detail', summary: 'Summary by currency', purpose: 'Purpose-wise' }[format];
    const head = await letterhead({
      meta: [['Branch', branchLabel(data.branchCode)], ['Period', periodLabel(from, to)], ['View', view]],
      notes: ['Reversed bills are listed but not totalled'],
      lines: [`Period: ${from} to ${to}  |  Branch: ${data.branchCode}  |  ${format} view  |  Reversed bills are listed but not totalled`]
    });
    if (req.query.export) {
      const columns = format === 'detail' ? DETAIL_COLUMNS : GROUP_COLUMNS(format === 'summary' ? 'Currency / type' : 'Purpose');
      const rows = data.rows || data.summary || data.purposeWise;
      const table = {
        title,
        ...forExport(head),
        columns,
        rows,
        totalsRow: { [columns[0].key]: `Total (${data.totals.bills} bills)`, inrAmount: data.totals.inrAmount }
      };
      return send(res, table, req.query.export, `Register_${transactionType}_${party}_${from}_${to}`);
    }
    res.json({ success: true, report: { ...data, title, statement: head.statement } });
  } catch (err) {
    next(err);
  }
};

export const ratio = async (req, res, next) => {
  try {
    // Default: the current calendar quarter, as RBI measures it.
    const today = toIstYmd();
    const [y, m] = today.split('-').map(Number);
    const qStart = Math.floor((m - 1) / 3) * 3 + 1;
    const from = req.query.from || `${y}-${String(qStart).padStart(2, '0')}-01`;
    const to = req.query.to || today;
    const report = await salesToPurchaseRatio({ from, to, branchCode: branchFor(req) });
    const { statement } = await letterhead({ meta: [['Branch', branchLabel(report.branchCode)], ['Period', periodLabel(from, to)], ['Instrument', instrumentLabel('CN')]] });
    res.json({ success: true, report: { ...report, statement } });
  } catch (err) {
    next(err);
  }
};

export const listDayCloses = async (req, res, next) => {
  try {
    const filter = {};
    const b = branchFor(req);
    if (b) filter.branchCode = b;
    const items = await DayClose.find(filter).sort({ businessDate: -1 }).limit(60).populate('closedBy', 'name');
    const { statement } = await letterhead({ meta: [['Branch', b || 'All branches']] });
    res.json({ success: true, items, statement });
  } catch (err) {
    next(err);
  }
};

export const createDayClose = async (req, res, next) => {
  try {
    const branchCode = (req.body.branchCode || req.user.branchCode).toUpperCase();
    assertCan(req.user, 'day.close', branchCode);
    const businessDate = req.body.businessDate || toIstYmd();
    const close = await closeDay({ branchCode, businessDate, user: req.user, remarks: req.body.remarks });
    await logAudit({ user: req.user, action: 'CLOSE_DAY', resourceType: 'DayClose', resourceId: close._id, details: { branchCode, businessDate }, req });
    res.status(201).json({ success: true, dayClose: close });
  } catch (err) {
    next(err);
  }
};

export const deleteDayClose = async (req, res, next) => {
  try {
    const { branchCode, businessDate } = req.params;
    assertCan(req.user, 'day.reopen', branchCode);
    const reason = String(req.body?.reason || req.query.reason || '').trim();
    if (reason.length < 3) return next(new AppError('Give a reason for reopening the day', 400));
    await reopenDay({ branchCode, businessDate });
    await logAudit({ user: req.user, action: 'REOPEN_DAY', resourceType: 'DayClose', details: { branchCode, businessDate, reason }, req });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
