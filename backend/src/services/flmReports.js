import { AppError } from '../utils/AppError.js';
import { displayDate } from './reportPdf.js';
import { movementSummary, transactionRegister, toIstYmd } from './reportService.js';

/**
 * Every RBI FLM report, under the exact name the business uses for it.
 * Each one is built into the generic table shape (see reportExport.js), so the screen,
 * Excel and PDF all show the same columns.
 *
 * period: day | range | month | quarter
 */
export const FLM_REPORTS = [
  { id: 'flm1', code: 'FLM 1', name: 'Daily Sale Purchase Summary', period: 'day', instrumentPick: true },
  { id: 'flm2', code: 'FLM 2', name: 'Encashed TC Balance', period: 'day' },
  { id: 'flm3', code: 'FLM 3', name: 'Public Purchase', period: 'range' },
  { id: 'flm4', code: 'FLM 4', name: 'Bulk Purchase', period: 'range' },
  { id: 'flm5', code: 'FLM 5', name: 'Retail Sale Details of Passenger', period: 'range' },
  { id: 'flm6', code: 'FLM 6', name: 'Bulk Sale', period: 'range' },
  { id: 'flm7', code: 'FLM 7', name: 'Surrender Statement', period: 'range' },
  { id: 'flm8', code: 'FLM 8', name: 'Monthly Sale Purchase Summary', period: 'month', instrumentPick: true },
  { id: 'flm8n', code: 'FLM 8', name: 'Monthly CN Summary (New Format)', period: 'month' },
  { id: 'flm9', code: '', name: 'Quarterly CN Summary (New Format)', period: 'quarter' },
  { id: 'aboveusd', code: '', name: 'Transactions Above USD', period: 'range', usdPick: true }
];

export const flmTitle = (def) => (def.code ? `${def.code} - ${def.name}` : def.name);

const INSTRUMENT_LABEL = { CN: 'Foreign Currency Notes / Coins', CARD: 'Prepaid Forex Cards', TC: "Travellers' Cheques" };
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const monthBounds = (month) => {
  if (!/^\d{4}-\d{2}$/.test(String(month || ''))) throw new AppError('Month must be YYYY-MM', 400);
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
};

// Calendar quarters, as RBI's quarterly statements use: Q1 Jan-Mar ... Q4 Oct-Dec.
export const quarterBounds = (quarter) => {
  const m = /^(\d{4})-Q([1-4])$/.exec(String(quarter || ''));
  if (!m) throw new AppError('Quarter must be like 2026-Q4', 400);
  const y = Number(m[1]);
  const q = Number(m[2]);
  const startMonth = (q - 1) * 3 + 1;
  const from = `${y}-${String(startMonth).padStart(2, '0')}-01`;
  const { to } = monthBounds(`${y}-${String(startMonth + 2).padStart(2, '0')}`);
  return { from, to };
};

export const currentQuarter = (ymd = toIstYmd()) => `${ymd.slice(0, 4)}-Q${Math.floor((Number(ymd.slice(5, 7)) - 1) / 3) + 1}`;

// Particulars down the side, one column per currency (FLM 1, FLM 2, FLM 8).
const particularsTable = (data) => ({
  columns: [{ key: 'label', label: 'Particulars', width: 46 }, ...data.currencies.map((c) => ({ key: c, label: c, width: 13, number: true }))],
  rows: data.rows.map((r) => ({
    label: r.label,
    _bold: Boolean(r.total),
    ...Object.fromEntries(data.currencies.map((c) => [c, data.columns[c][r.key]]))
  }))
});

// New format: one row per currency (FLM 8 new format, quarterly CN summary).
const CURRENCY_COLUMNS = [
  { key: 'srNo', label: 'Sr.', width: 4, align: 'right' },
  { key: 'currency', label: 'Currency', width: 8 },
  { key: 'opening', label: 'Opening Balance', width: 12, number: true },
  { key: 'purchasePublic', label: 'Purchased from Public', width: 12, number: true, group: 'Purchases' },
  { key: 'purchaseAdMc', label: 'Purchased from AD/FFMC/RMC/Franchisee', width: 14, number: true, group: 'Purchases' },
  { key: 'purchaseImport', label: 'Imported', width: 10, number: true, group: 'Purchases' },
  { key: 'totalPurchases', label: 'Total Purchases', width: 12, number: true, group: 'Purchases' },
  { key: 'purchaseInr', label: 'Purchases (INR)', width: 13, number: true, group: 'Purchases' },
  { key: 'salePublic', label: 'Sold to Public', width: 12, number: true, group: 'Sales' },
  { key: 'saleAdFfmc', label: 'Sold to AD/FFMC', width: 12, number: true, group: 'Sales' },
  { key: 'saleExport', label: 'Exported', width: 10, number: true, group: 'Sales' },
  { key: 'totalSales', label: 'Total Sales', width: 12, number: true, group: 'Sales' },
  { key: 'saleInr', label: 'Sales (INR)', width: 13, number: true, group: 'Sales' },
  { key: 'transferNet', label: 'Branch Transfer (net)', width: 11, number: true },
  { key: 'writtenOff', label: 'Written off', width: 9, number: true },
  { key: 'closing', label: 'Closing Balance', width: 12, number: true }
];
const currencyTable = (data) => {
  const rows = data.currencies.map((c, i) => {
    const col = data.columns[c];
    return { srNo: i + 1, currency: c, ...col, transferNet: r2(col.transferIn - col.transferOut) };
  });
  const sum = (k) => r2(rows.reduce((s, r) => s + (r[k] || 0), 0));
  return { columns: CURRENCY_COLUMNS, rows, totalsRow: { currency: 'Total INR', purchaseInr: sum('purchaseInr'), saleInr: sum('saleInr') } };
};

// Bill-wise registers (FLM 3 to FLM 7, above-USD listing). Column sets follow the RBI registers.
const col = (key, label, width, extra = {}) => ({ key, label, width, ...extra });
const C = {
  srNo: col('srNo', 'Sr.', 4, { align: 'right' }),
  date: col('date', 'Date', 10, { date: true }),
  billNo: col('billNo', 'Bill No.', 15, { nowrap: true }),
  name: col('name', 'Name', 18),
  party: col('name', 'Name of AD / FFMC / RMC / Bank', 22),
  address: col('address', 'Address', 22),
  nationality: col('nationality', 'Nationality', 9),
  passport: col('passportOrId', 'Passport No. / ID', 12),
  pan: col('pan', 'PAN', 11, { nowrap: true }),
  country: col('countryToVisit', 'Country of Visit', 10),
  purpose: col('purpose', 'Purpose', 12),
  ticket: col('ticketNo', 'Ticket No.', 11),
  travel: col('dateOfTravel', 'Date of Travel', 10, { date: true }),
  currency: col('currency', 'Currency', 6, { nowrap: true }),
  instrument: col('instrument', 'Type', 5, { nowrap: true }),
  fe: col('foreignAmount', 'FE Amount', 11, { number: true }),
  rate: col('rate', 'Rate', 8, { number: true }),
  inr: col('inrAmount', 'INR Amount', 12, { number: true }),
  usd: col('usdEquivalent', 'USD Equivalent', 11, { number: true }),
  txType: col('transactionType', 'Sale / Purchase', 8),
  bulkType: col('bulkType', 'Transaction Type', 14),
  licence: col('passportOrId', 'RBI Licence / GSTIN', 12),
  paid: col('paymentMode', 'Mode of Payment', 10),
  remarks: col('remarks', 'Remarks', 14)
};

const REGISTERS = {
  flm3: { transactionType: 'Purchase', party: 'public', columns: [C.srNo, C.date, C.billNo, C.bulkType, C.name, C.address, C.nationality, C.passport, C.currency, C.instrument, C.fe, C.rate, C.inr, C.paid, C.remarks] },
  flm4: { transactionType: 'Purchase', party: 'dealers', columns: [C.srNo, C.date, C.billNo, C.bulkType, C.party, C.licence, C.address, C.currency, C.instrument, C.fe, C.rate, C.inr, C.paid, C.remarks] },
  flm5: { transactionType: 'Sale', party: 'public', columns: [C.srNo, C.date, C.billNo, C.name, C.nationality, C.passport, C.pan, C.country, C.purpose, C.ticket, C.travel, C.currency, C.instrument, C.fe, C.rate, C.inr, C.remarks] },
  flm6: { transactionType: 'Sale', party: 'dealers', columns: [C.srNo, C.date, C.billNo, C.bulkType, C.party, C.licence, C.address, C.currency, C.instrument, C.fe, C.rate, C.inr, C.paid, C.remarks] },
  // Travellers' cheques encashed from the public are surrendered to ADs / FFMCs / abroad.
  flm7: { transactionType: 'Sale', party: 'dealers', instruments: ['TC'], columns: [C.srNo, C.date, C.billNo, C.party, C.currency, C.fe, C.rate, C.inr, C.remarks] },
  aboveusd: { transactionType: 'all', party: 'all', columns: [C.srNo, C.date, C.billNo, C.txType, C.bulkType, C.name, C.pan, C.passport, C.currency, C.instrument, C.fe, C.inr, C.usd, C.paid, C.remarks] }
};

const registerTable = async (id, { from, to, branchCode, minUsd }) => {
  const def = REGISTERS[id];
  const data = await transactionRegister({
    from,
    to,
    branchCode,
    transactionType: def.transactionType,
    party: def.party,
    instruments: def.instruments || null,
    minUsd: id === 'aboveusd' ? minUsd : null
  });
  const rows = data.rows.map((r, i) => ({ srNo: i + 1, ...r }));
  const live = rows.filter((r) => r.status !== 'reversed');
  const totalsRow = {
    [def.columns[1].key]: `Total (${data.totals.bills} bills)`,
    inrAmount: data.totals.inrAmount
  };
  if (def.columns.includes(C.usd)) totalsRow.usdEquivalent = r2(live.reduce((s, r) => s + r.usdEquivalent, 0));
  return { columns: def.columns, rows, totalsRow, totals: data.totals };
};

const monthName = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });

/** Builds one FLM report. Returns the table plus the meta the screen shows. */
export const buildFlmReport = async (id, query, branchCode) => {
  const def = FLM_REPORTS.find((r) => r.id === id);
  if (!def) throw new AppError('Unknown FLM report', 404);
  const today = toIstYmd();
  const branch = branchCode || 'ALL';
  let from;
  let to;
  let periodLine;
  let period; // the same period, worded for the title block
  const span = () => `${displayDate(from)} to ${displayDate(to)}`;

  if (def.period === 'day') {
    from = to = query.date || today;
    periodLine = `As on: ${from}`;
    period = ['As on', displayDate(from)];
  } else if (def.period === 'month') {
    const month = query.month || today.slice(0, 7);
    ({ from, to } = monthBounds(month));
    periodLine = `For the month of ${month} (${from} to ${to})`;
    period = ['For the month', `${monthName(from)} ${from.slice(0, 4)} (${span()})`];
  } else if (def.period === 'quarter') {
    const quarter = query.quarter || currentQuarter(today);
    ({ from, to } = quarterBounds(quarter));
    periodLine = `For the quarter ${quarter} (${from} to ${to})`;
    period = ['For the quarter', `${monthName(from)} to ${monthName(to)} ${from.slice(0, 4)} (${span()})`];
  } else {
    from = query.from || today;
    to = query.to || from;
    periodLine = `Period: ${from} to ${to}`;
    period = ['Period', from === to ? displayDate(from) : span()];
  }

  let table;
  const extra = [];
  let instrument = null;
  if (id === 'flm1' || id === 'flm8' || id === 'flm2') {
    instrument = id === 'flm2' ? 'TC' : ['CN', 'CARD', 'TC'].includes(query.instrument) ? query.instrument : 'CN';
    const data = await movementSummary({ from, to, branchCode, instrument });
    table = particularsTable(data);
    extra.push(INSTRUMENT_LABEL[instrument]);
  } else if (id === 'flm8n' || id === 'flm9') {
    instrument = 'CN';
    table = currencyTable(await movementSummary({ from, to, branchCode, instrument }));
    extra.push(INSTRUMENT_LABEL.CN);
  } else {
    const minUsd = Number(query.minUsd) > 0 ? Number(query.minUsd) : 10000;
    table = await registerTable(id, { from, to, branchCode, minUsd });
    if (id === 'aboveusd') extra.push(`Bills of USD ${minUsd.toLocaleString('en-IN')} and above (USD at the RBI reference rate on the bill)`);
    extra.push('Reversed bills are listed but not totalled');
  }

  const title = id === 'aboveusd' ? `Transactions Above USD ${(Number(query.minUsd) > 0 ? Number(query.minUsd) : 10000).toLocaleString('en-IN')}` : flmTitle(def);
  return {
    def,
    from,
    to,
    branchCode: branch,
    instrument,
    table: {
      title,
      sheetName: (def.code ? `${def.code} ${def.name}` : def.name).slice(0, 30),
      meta: [['Branch', branch === 'ALL' ? 'All branches (consolidated)' : branch], period, ...(instrument ? [['Instrument', INSTRUMENT_LABEL[instrument]]] : [])],
      notes: instrument ? [] : extra,
      periodLine: [periodLine, `Branch: ${branch}`, ...extra].join('  |  '),
      ...table
    }
  };
};
