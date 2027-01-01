import Invoice from '../models/Invoice.js';
import StockLedger from '../models/StockLedger.js';
import CompanySettings from '../models/CompanySettings.js';
import CurrencyConfig from '../models/CurrencyConfig.js';
import { AppError } from '../utils/AppError.js';
import { stateLabel, stateOfGstin, toStateCode } from '../utils/gstState.js';
import { displayDate } from './reportPdf.js';
import { istDayStart, istDayEnd, toIstYmd } from './reportService.js';
import { monthBounds } from './flmReports.js';
import { categoryOf } from '../config/cashCategories.js';
import { describeEntry, entriesBetween, movesOf } from './cashEntryService.js';

/**
 * Reports beyond the RBI FLM set, in three groups:
 *   gst         GST summary for GSTR-1 / GSTR-3B, bill-wise GST register, TCS register
 *   compliance  LRS daily return (CIMS), FIU-IND cash transaction report, red-flag list for STRs
 *   accounts    cash book, bank book, expense register, journal, trial balance, currency-wise profit and loss
 *
 * Everything is worked out from issued bills, the stock ledger and the cash and expense entries, and comes back in the same
 * table shape as the FLM reports (see reportExport.js), so the screen, Excel and PDF all match.
 *
 * period: day | range | month
 */
export const BUSINESS_REPORTS = [
  { id: 'gstsummary', group: 'gst', code: 'GST', name: 'Monthly GST Summary (GSTR-1 / 3B)', period: 'month' },
  { id: 'gstbills', group: 'gst', code: 'GST', name: 'Bill-wise GST Register', period: 'range' },
  { id: 'tcs', group: 'gst', code: 'TCS', name: 'TCS Collected Register', period: 'range' },
  { id: 'lrsdaily', group: 'compliance', code: 'CIMS', name: 'LRS Daily Return', period: 'day' },
  { id: 'ctr', group: 'compliance', code: 'CTR', name: 'Cash Transaction Report (FIU-IND)', period: 'month' },
  { id: 'stralerts', group: 'compliance', code: 'STR', name: 'Red Flags for Suspicious Transactions', period: 'range' },
  { id: 'cashbook', group: 'accounts', code: 'Book', name: 'Cash Book', period: 'range' },
  { id: 'bankbook', group: 'accounts', code: 'Book', name: 'Bank Book (card, cheque, transfer)', period: 'range' },
  { id: 'expenses', group: 'accounts', code: 'Exp', name: 'Expense Register', period: 'range' },
  { id: 'journal', group: 'accounts', code: 'Ledger', name: 'Journal (Day Book)', period: 'range' },
  { id: 'trialbalance', group: 'accounts', code: 'Ledger', name: 'Trial Balance', period: 'range' },
  { id: 'pl', group: 'accounts', code: 'P&L', name: 'Profit & Loss (currency-wise)', period: 'range' }
];

export const businessTitle = (def) => def.name;

const r2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const col = (key, label, width, extra = {}) => ({ key, label, width, ...extra });
const sum = (rows, k) => r2(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0));

// PMLA Rule 3(1)(B): cash of more than ten lakh rupees, one deal or a month's connected deals.
export const CTR_THRESHOLD_INR = 1000000;
// RBI cash limit for a journey: below INR 50,000. Splitting a deal to stay under it is a red flag.
const CASH_LIMIT_INR = 50000;

export const billsBetween = async ({ from, to, branchCode, statuses = ['issued'], extra = {} }) => {
  const match = { status: { $in: statuses }, invoiceDate: { $gte: istDayStart(from), $lt: istDayEnd(to) }, ...extra };
  if (branchCode) match.branchCode = String(branchCode).toUpperCase();
  return Invoice.find(match).sort({ invoiceDate: 1, invoiceNumber: 1 }).populate('customerId', 'riskCategory residentialStatus stateCode gstinUin dateOfBirth buildingFlat streetName location city state country pinCode mobile otherIdType otherIdNumber').lean();
};

export const nameOf = (inv) => (inv.partyId ? inv.partySnapshot?.partyName : inv.customerSnapshot?.fullName) || '';
export const panOf = (inv) => String((inv.partyId ? inv.partySnapshot?.panNumber : inv.customerSnapshot?.panNumber) || '').toUpperCase();
const gstinOf = (inv) => String((inv.partyId ? inv.partySnapshot?.gstinUin : inv.customerSnapshot?.gstinUin) || '').toUpperCase();
// One key per person or party, so several bills of the same customer add up.
export const personKey = (inv) => panOf(inv) || (inv.partyId ? `PARTY:${inv.partyId}` : inv.customerId?._id ? `CUST:${inv.customerId._id}` : `BILL:${inv._id}`);
const taxOf = (inv, code) => r2((inv.taxes || []).filter((t) => t.code === code).reduce((s, t) => s + t.amount, 0));

/**
 * How the INR side was settled. A bill with no split was all cash (see the cash-limit rules);
 * anything the split does not account for is taken as cash too.
 */
export const settlementOf = (inv) => {
  const p = inv.payment || {};
  const card = Number(p.cardInr) || 0;
  const cheque = Number(p.chequeInr) || 0;
  const bank = Number(p.bankTransferInr) || 0;
  const total = Number(inv.totalInvoiceValue) || 0;
  const hasSplit = (Number(p.cashInr) || 0) + card + cheque + bank > 0;
  const cash = hasSplit ? r2(total - card - cheque - bank) : total;
  return { cash: r2(Math.max(cash, 0)), card: r2(card), cheque: r2(cheque), bank: r2(bank) };
};

const placeOfSupply = (inv, ownState) =>
  inv.placeOfSupply ||
  stateLabel(toStateCode(inv.customerSnapshot?.stateCode || inv.partySnapshot?.stateCode) || stateOfGstin(gstinOf(inv)) || toStateCode(inv.customerSnapshot?.state)) ||
  ownState;

const isResident = (inv) => {
  const s = String(inv.customerSnapshot?.residentialStatus || inv.customerId?.residentialStatus || 'Resident Indian').toLowerCase();
  return s.includes('resident') && !s.includes('non');
};

/* ------------------------------------------------------------------ GST */

const gstSummary = async ({ from, to, branchCode }) => {
  const company = (await CompanySettings.findOne().lean()) || {};
  const ownState = stateLabel(toStateCode(company.stateCode)) || 'Own state';
  const bills = await billsBetween({ from, to, branchCode });
  const groups = new Map();
  const add = (section, label, inv) => {
    const k = `${section}|${label}`;
    const g = groups.get(k) || { section, particulars: label, bills: 0, grossInr: 0, serviceValue: 0, commission: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    g.bills += 1;
    g.grossInr = r2(g.grossInr + (inv.grossInr || 0));
    g.serviceValue = r2(g.serviceValue + (inv.serviceValue || 0));
    g.commission = r2(g.commission + (inv.totalCommission || 0));
    g.taxable = r2(g.taxable + (inv.gstTaxableValue || 0));
    g.cgst = r2(g.cgst + taxOf(inv, 'CGST'));
    g.sgst = r2(g.sgst + taxOf(inv, 'SGST'));
    g.igst = r2(g.igst + taxOf(inv, 'IGST'));
    groups.set(k, g);
  };
  for (const inv of bills) {
    if (inv.billKind === 'bill_of_supply') {
      add('8', 'Exempt: inter-dealer foreign currency (Bill of Supply)', inv);
      continue;
    }
    const inter = taxOf(inv, 'IGST') > 0;
    if (gstinOf(inv)) add('4A', `B2B to registered customers (${inter ? 'inter-state, IGST' : 'intra-state, CGST + SGST'})`, inv);
    else if (inter) add('7', `B2C inter-state: ${placeOfSupply(inv, ownState)}`, inv);
    else add('7', `B2C intra-state: ${ownState}`, inv);
  }
  const order = { '4A': 1, '7': 2, '8': 3 };
  const rows = [...groups.values()]
    .sort((a, b) => order[a.section] - order[b.section] || a.particulars.localeCompare(b.particulars))
    .map((g) => ({ ...g, section: `Table ${g.section}`, totalTax: r2(g.cgst + g.sgst + g.igst) }));
  const columns = [
    col('section', 'GSTR-1', 8, { nowrap: true }),
    col('particulars', 'Particulars', 34),
    col('bills', 'Bills', 6, { align: 'right' }),
    col('grossInr', 'Gross FX value', 13, { number: true }),
    col('serviceValue', 'Value of supply (Rule 32)', 12, { number: true }),
    col('commission', 'Commission', 10, { number: true }),
    col('taxable', 'Taxable value', 12, { number: true }),
    col('cgst', 'CGST', 10, { number: true }),
    col('sgst', 'SGST', 10, { number: true }),
    col('igst', 'IGST', 10, { number: true }),
    col('totalTax', 'Total GST', 11, { number: true })
  ];
  const totalsRow = { particulars: 'Total', bills: rows.reduce((s, r) => s + r.bills, 0) };
  for (const k of ['grossInr', 'serviceValue', 'commission', 'taxable', 'cgst', 'sgst', 'igst', 'totalTax']) totalsRow[k] = sum(rows, k);
  const exempt = rows.filter((r) => r.section === 'Table 8');
  const taxableRows = rows.filter((r) => r.section !== 'Table 8');
  return {
    columns,
    rows,
    totalsRow,
    notes: [
      `GSTR-3B 3.1(a) outward taxable supplies: taxable value ${fmtInr(sum(taxableRows, 'taxable'))}, IGST ${fmtInr(sum(rows, 'igst'))}, CGST ${fmtInr(sum(rows, 'cgst'))}, SGST ${fmtInr(sum(rows, 'sgst'))}.`,
      `GSTR-3B 3.1(c) exempt supplies: ${fmtInr(sum(exempt, 'grossInr'))}.`,
      'Value of supply is worked out under CGST Rule 32(2)(b) on the gross foreign exchange value; commission is added to it. SAC 997157.',
      'Reversed bills are left out. A bill reversed after its month was filed needs a credit note in the month it was reversed.'
    ]
  };
};

const fmtInr = (n) => `Rs ${r2(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const gstBills = async ({ from, to, branchCode }) => {
  const company = (await CompanySettings.findOne().lean()) || {};
  const ownState = stateLabel(toStateCode(company.stateCode)) || 'Own state';
  const bills = await billsBetween({ from, to, branchCode });
  const rows = bills.map((inv, i) => ({
    srNo: i + 1,
    date: toIstYmd(inv.invoiceDate),
    invoiceId: String(inv._id),
    billNo: inv.invoiceNumber,
    txType: inv.transactionType,
    name: nameOf(inv),
    gstin: gstinOf(inv),
    kind: inv.billKind === 'bill_of_supply' ? 'Exempt' : gstinOf(inv) ? 'B2B' : 'B2C',
    pos: placeOfSupply(inv, ownState),
    grossInr: r2(inv.grossInr),
    taxable: r2(inv.gstTaxableValue),
    cgst: taxOf(inv, 'CGST'),
    sgst: taxOf(inv, 'SGST'),
    igst: taxOf(inv, 'IGST'),
    totalTax: r2(inv.totalTaxes),
    irn: inv.einvoice?.irn ? `${inv.einvoice.status}: ${inv.einvoice.irn.slice(0, 12)}...` : inv.einvoice?.status && inv.einvoice.status !== 'not_applicable' ? inv.einvoice.status : ''
  }));
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('date', 'Date', 10, { date: true }),
    col('billNo', 'Bill No.', 14, { nowrap: true }),
    col('txType', 'Sale / Purchase', 8),
    col('name', 'Customer / Party', 18),
    col('gstin', 'GSTIN', 15, { nowrap: true }),
    col('kind', 'Type', 6),
    col('pos', 'Place of supply', 14),
    col('grossInr', 'Gross FX value', 12, { number: true }),
    col('taxable', 'Taxable value', 11, { number: true }),
    col('cgst', 'CGST', 9, { number: true }),
    col('sgst', 'SGST', 9, { number: true }),
    col('igst', 'IGST', 9, { number: true }),
    col('totalTax', 'Total GST', 10, { number: true }),
    col('irn', 'E-invoice', 14)
  ];
  const totalsRow = { billNo: `Total (${rows.length} bills)` };
  for (const k of ['grossInr', 'taxable', 'cgst', 'sgst', 'igst', 'totalTax']) totalsRow[k] = sum(rows, k);
  return { columns, rows, totalsRow, notes: ['Issued bills only. Reversed bills are left out.'] };
};

const tcsRegister = async ({ from, to, branchCode }) => {
  const bills = (await billsBetween({ from, to, branchCode, extra: { transactionType: 'Sale' } })).filter((inv) => (inv.tcs?.amount || 0) > 0 || inv.tcs?.exempt);
  const rows = bills.map((inv, i) => ({
    srNo: i + 1,
    date: toIstYmd(inv.invoiceDate),
    invoiceId: String(inv._id),
    billNo: inv.invoiceNumber,
    name: nameOf(inv),
    pan: panOf(inv),
    purpose: inv.tcs?.purposeGroup || inv.formA2?.purposeDescription || '',
    billAmount: r2(inv.grossInr),
    prior: r2(inv.tcs?.priorAmountThisYear),
    taxable: r2(inv.tcs?.taxableAmount),
    rate: inv.tcs?.rate || 0,
    tcs: r2(inv.tcs?.amount),
    remarks: inv.tcs?.exempt ? `Exempt: ${inv.tcs.exemptionRemarks || ''}` : ''
  }));
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('date', 'Date', 10, { date: true }),
    col('billNo', 'Bill No.', 14, { nowrap: true }),
    col('name', 'Collectee', 18),
    col('pan', 'PAN', 11, { nowrap: true }),
    col('purpose', 'Purpose', 14),
    col('billAmount', 'Amount received', 12, { number: true }),
    col('prior', 'Earlier this year', 12, { number: true }),
    col('taxable', 'Amount liable to TCS', 12, { number: true }),
    col('rate', 'Rate %', 6, { align: 'right' }),
    col('tcs', 'TCS collected', 11, { number: true }),
    col('remarks', 'Remarks', 14)
  ];
  return {
    columns,
    rows,
    totalsRow: { billNo: `Total (${rows.length} bills)`, billAmount: sum(rows, 'billAmount'), taxable: sum(rows, 'taxable'), tcs: sum(rows, 'tcs') },
    notes: ['TCS under section 206C(1G) is deposited by the 7th of the following month and reported quarterly in Form 27EQ.']
  };
};

/* ----------------------------------------------------------- Compliance */

const lrsDaily = async ({ from, to, branchCode }) => {
  const bills = (await billsBetween({ from, to, branchCode, extra: { transactionType: 'Sale', counterpartyType: 'public' } })).filter(
    (inv) => isResident(inv) && inv.formA2?.underLrs !== 'No'
  );
  const rows = [];
  for (const inv of bills) {
    const gross = inv.grossInr || 0;
    for (const item of inv.items || []) {
      rows.push({
        srNo: rows.length + 1,
        date: toIstYmd(inv.invoiceDate),
        invoiceId: String(inv._id),
        billNo: inv.invoiceNumber,
        name: nameOf(inv),
        pan: panOf(inv),
        purposeCode: inv.formA2?.purposeCode || '',
        purpose: inv.formA2?.purposeDescription || inv.purposeOfVisit || '',
        country: inv.countryToVisit || '',
        currency: item.currency,
        instrument: item.instrument || 'CN',
        foreignAmount: item.peAmount,
        inrAmount: r2(item.amount),
        usd: gross ? r2(((inv.usdEquivalent || 0) * item.amount) / gross) : 0,
        priorUsd: r2(inv.lrs?.priorUsdThisYear)
      });
    }
  }
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('date', 'Date', 10, { date: true }),
    col('billNo', 'Bill No.', 14, { nowrap: true }),
    col('name', 'Remitter', 18),
    col('pan', 'PAN', 11, { nowrap: true }),
    col('purposeCode', 'Purpose code', 8, { nowrap: true }),
    col('purpose', 'Purpose', 14),
    col('country', 'Country', 10),
    col('currency', 'Currency', 6, { nowrap: true }),
    col('instrument', 'Type', 5, { nowrap: true }),
    col('foreignAmount', 'FE Amount', 11, { number: true }),
    col('inrAmount', 'INR Amount', 12, { number: true }),
    col('usd', 'USD Equivalent', 11, { number: true }),
    col('priorUsd', 'PAN use earlier this FY (USD)', 12, { number: true })
  ];
  return {
    columns,
    rows,
    totalsRow: { billNo: `Total (${new Set(rows.map((r) => r.billNo)).size} bills)`, inrAmount: sum(rows, 'inrAmount'), usd: sum(rows, 'usd') },
    notes: [
      'FFMCs file the LRS daily return themselves on RBI CIMS (cims.rbi.org.in) from 1 January 2026 (A.P. (DIR Series) Circular No. 17 of 3 December 2025).',
      rows.length ? 'Sales of foreign exchange to residents under LRS on this day.' : 'No LRS sales on this day: file a nil return on CIMS.',
      'Match the columns to the template in the CIMS user manual before uploading.'
    ]
  };
};

/**
 * The CTR's people: everyone whose cash deals in the period include one above Rs 10 lakh, or whose
 * cash received or paid adds up to more than Rs 10 lakh. Each comes with all their cash bills.
 * The FINnet upload file (finnetExport.js) is built from the same list, so the two always match.
 */
export const ctrPeople = async ({ from, to, branchCode }) => {
  const bills = await billsBetween({ from, to, branchCode });
  const people = new Map();
  for (const inv of bills) {
    const cash = settlementOf(inv).cash;
    if (!cash) continue;
    const k = personKey(inv);
    const p = people.get(k) || { received: 0, paid: 0, maxSingle: 0, bills: [] };
    if (inv.transactionType === 'Sale') p.received = r2(p.received + cash);
    else p.paid = r2(p.paid + cash);
    p.maxSingle = Math.max(p.maxSingle, cash);
    p.bills.push({ inv, cash });
    people.set(k, p);
  }
  return [...people.values()].filter((p) => p.maxSingle > CTR_THRESHOLD_INR || p.received > CTR_THRESHOLD_INR || p.paid > CTR_THRESHOLD_INR);
};

const ctrReport = async ({ from, to, branchCode }) => {
  const rows = [];
  for (const p of await ctrPeople({ from, to, branchCode })) {
    for (const { inv, cash } of p.bills) {
      rows.push({
        srNo: rows.length + 1,
        date: toIstYmd(inv.invoiceDate),
        invoiceId: String(inv._id),
        billNo: inv.invoiceNumber,
        name: nameOf(inv),
        pan: panOf(inv),
        idNo: inv.customerSnapshot?.passportNumber || inv.partySnapshot?.rbiLicenseNo || '',
        address: inv.partyId ? inv.partySnapshot?.address : inv.customerSnapshot?.residentialAddress,
        branch: inv.branchCode,
        cashIn: inv.transactionType === 'Sale' ? cash : 0,
        cashOut: inv.transactionType === 'Purchase' ? cash : 0,
        monthIn: p.received,
        monthOut: p.paid
      });
    }
  }
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('date', 'Date', 10, { date: true }),
    col('billNo', 'Bill No.', 14, { nowrap: true }),
    col('name', 'Name', 18),
    col('pan', 'PAN', 11, { nowrap: true }),
    col('idNo', 'Passport / ID', 12),
    col('address', 'Address', 20),
    col('branch', 'Branch', 6, { nowrap: true }),
    col('cashIn', 'Cash received', 12, { number: true }),
    col('cashOut', 'Cash paid', 12, { number: true }),
    col('monthIn', 'Month total received', 12, { number: true }),
    col('monthOut', 'Month total paid', 12, { number: true })
  ];
  return {
    columns,
    rows,
    totalsRow: { billNo: `Total (${rows.length} bills)`, cashIn: sum(rows, 'cashIn'), cashOut: sum(rows, 'cashOut') },
    notes: [
      'Cash deals above Rs 10 lakh, and every cash deal of a customer whose cash received or paid in the month adds up to more than Rs 10 lakh (PMLA Rule 3).',
      'File on FIU-IND FINnet by the 15th of the following month. Customers are matched by PAN, else by customer record.',
      rows.length ? '' : 'No cash transactions to report this month.'
    ].filter(Boolean)
  };
};

const strAlerts = async ({ from, to, branchCode }) => {
  const bills = await billsBetween({ from, to, branchCode, statuses: ['issued', 'reversed'] });
  const flags = [];
  const flag = (inv, type, detail) =>
    flags.push({
      date: toIstYmd(inv.invoiceDate),
      invoiceId: String(inv._id),
      billNo: inv.invoiceNumber,
      name: nameOf(inv),
      pan: panOf(inv),
      flag: type,
      detail,
      cash: settlementOf(inv).cash,
      total: r2(inv.totalInvoiceValue)
    });

  // Same customer, same day: several sale bills whose cash adds up to the limit.
  const byDay = new Map();
  const byPerson = new Map();
  for (const inv of bills) {
    const k = personKey(inv);
    if (!byPerson.has(k)) byPerson.set(k, []);
    byPerson.get(k).push(inv);
    if (inv.status !== 'issued' || inv.transactionType !== 'Sale' || inv.counterpartyType !== 'public') continue;
    const dk = `${k}|${toIstYmd(inv.invoiceDate)}`;
    if (!byDay.has(dk)) byDay.set(dk, []);
    byDay.get(dk).push(inv);
  }
  for (const list of byDay.values()) {
    const cash = r2(list.reduce((s, inv) => s + settlementOf(inv).cash, 0));
    if (list.length > 1 && cash >= CASH_LIMIT_INR) {
      for (const inv of list) flag(inv, 'Split bills', `${list.length} bills the same day, cash Rs ${cash.toLocaleString('en-IN')} together (limit below Rs 50,000)`);
    }
  }
  for (const [, list] of byPerson) {
    const issued = list.filter((inv) => inv.status === 'issued');
    if (issued.length >= 5 && !issued[0].partyId) flag(issued[issued.length - 1], 'Frequent customer', `${issued.length} bills in this period`);
  }
  for (const inv of bills) {
    const s = settlementOf(inv);
    const isPublic = inv.counterpartyType === 'public';
    if (inv.status === 'reversed') flag(inv, 'Reversed bill', inv.reversal?.reason || 'No reason given');
    if (inv.status !== 'issued') continue;
    if (isPublic && inv.transactionType === 'Sale' && s.cash >= 45000 && s.cash < CASH_LIMIT_INR) flag(inv, 'Cash just under limit', `Cash Rs ${s.cash.toLocaleString('en-IN')}`);
    if (s.cash > CTR_THRESHOLD_INR) flag(inv, 'Cash above Rs 10 lakh', 'Goes in the CTR too');
    const risk = inv.riskCategory === 'HIGH' || inv.customerId?.riskCategory === 'HIGH';
    if (risk) flag(inv, 'High-risk customer', 'Marked high risk in KYC');
    const payer = String(inv.paidByPan || '').toUpperCase();
    if (payer && panOf(inv) && payer !== panOf(inv)) flag(inv, 'Paid by someone else', `Payer ${inv.paidByName || ''} PAN ${payer}`.trim());
    if (isPublic && !panOf(inv) && (inv.totalInvoiceValue || 0) >= CASH_LIMIT_INR) flag(inv, 'No PAN', 'Bill of Rs 50,000 or more without a PAN');
    if (inv.backdate?.isBackdated) flag(inv, 'Late entry', `Keyed in ${inv.backdate.daysLate || ''} day(s) after the deal`.replace('  ', ' '));
  }
  flags.sort((a, b) => a.date.localeCompare(b.date) || String(a.billNo).localeCompare(String(b.billNo)));
  const rows = flags.map((f, i) => ({ srNo: i + 1, ...f }));
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('date', 'Date', 10, { date: true }),
    col('billNo', 'Bill No.', 14, { nowrap: true }),
    col('name', 'Name', 18),
    col('pan', 'PAN', 11, { nowrap: true }),
    col('flag', 'Red flag', 14),
    col('detail', 'Detail', 26),
    col('cash', 'Cash', 11, { number: true }),
    col('total', 'Bill total', 12, { number: true })
  ];
  return {
    columns,
    rows,
    totalsRow: { billNo: `${rows.length} flags`, cash: undefined },
    notes: [
      'These are pointers for the Principal Officer, not reports. Look at each one with the customer\'s KYC.',
      'If you conclude a deal is suspicious, file an STR on FIU-IND FINnet within 7 working days. Never tell the customer.'
    ]
  };
};

/* -------------------------------------------------------------- Accounts */

export const ACCOUNTS = {
  cash: 'Cash in hand',
  card: 'Card settlements receivable',
  cheque: 'Cheques in hand',
  bank: 'Bank',
  sale: 'Sale of foreign currency',
  purchase: 'Purchase of foreign currency',
  commission: 'Commission income',
  other: 'Other charges collected',
  cgst: 'Output CGST payable',
  sgst: 'Output SGST payable',
  igst: 'Output IGST payable',
  tcs: 'TCS payable',
  roundOff: 'Round off'
};

/**
 * Double-entry vouchers for one issued bill. Every voucher balances.
 *   Sale:     Dr cash / bank (bill total)   Cr sale, commission, GST, TCS, other, round off
 *   Purchase: Dr purchase (gross value)     Cr cash / bank (paid out), commission, GST, other, round off
 */
export const journalFor = (inv) => {
  const lines = [];
  const put = (account, dr, cr) => {
    const net = r2(dr - cr);
    if (net > 0) lines.push({ account, debit: net, credit: 0 });
    if (net < 0) lines.push({ account, debit: 0, credit: -net });
  };
  const s = settlementOf(inv);
  const sale = inv.transactionType === 'Sale';
  const money = (amt, account) => (sale ? put(account, amt, 0) : put(account, 0, amt));
  money(s.cash, ACCOUNTS.cash);
  money(s.card, ACCOUNTS.card);
  money(s.cheque, ACCOUNTS.cheque);
  money(s.bank, ACCOUNTS.bank);
  if (sale) put(ACCOUNTS.sale, 0, inv.grossInr || 0);
  else put(ACCOUNTS.purchase, inv.grossInr || 0, 0);
  put(ACCOUNTS.commission, 0, inv.totalCommission || 0);
  put(ACCOUNTS.other, 0, inv.totalOtherCharges || 0);
  put(ACCOUNTS.cgst, 0, taxOf(inv, 'CGST'));
  put(ACCOUNTS.sgst, 0, taxOf(inv, 'SGST'));
  put(ACCOUNTS.igst, 0, taxOf(inv, 'IGST'));
  if (sale) put(ACCOUNTS.tcs, 0, inv.tcs?.amount || 0);
  // Whatever is left is the round off (and absorbs paise differences), so the voucher always balances.
  const diff = r2(lines.reduce((t, l) => t + l.debit - l.credit, 0));
  if (diff) put(ACCOUNTS.roundOff, diff < 0 ? -diff : 0, diff > 0 ? diff : 0);
  return lines;
};

/** The two sides of a cash or expense entry. An expense not paid in cash leaves the bank. */
export const journalForEntry = (e) => {
  const other = categoryOf(e)?.account || 'Other cash receipts and payments';
  const money = e.type === 'expense' && e.mode !== 'Cash' ? ACCOUNTS.bank : ACCOUNTS.cash;
  const [dr, cr] = e.type === 'cash_in' ? [money, other] : [other, money];
  return [
    { account: dr, debit: e.amount, credit: 0 },
    { account: cr, debit: 0, credit: e.amount }
  ];
};

// Bills and cash / expense entries of a period as one list of vouchers, in date order.
const vouchersBetween = async (q) => {
  const [bills, entries] = await Promise.all([billsBetween(q), entriesBetween(q)]);
  return [
    ...bills.map((inv) => ({ at: inv.invoiceDate, no: inv.invoiceNumber, link: { invoiceId: String(inv._id) }, narration: narrationOf(inv), lines: journalFor(inv) })),
    ...entries.map((e) => ({ at: e.entryDate, no: e.voucherNo, link: { entryId: String(e._id) }, narration: describeEntry(e), lines: journalForEntry(e) }))
  ].sort((a, b) => a.at - b.at);
};

const narrationOf = (inv) => `${inv.transactionType === 'Sale' ? 'Sold to' : 'Bought from'} ${nameOf(inv) || 'customer'}`;

const MODE_LABELS = { cash: 'Cash', card: 'Card', cheque: 'Cheque', bank: 'Transfer' };

const moneyBook = async ({ from, to, branchCode, modes, title }) => {
  const earlier = { from: '2000-01-01', to: prevDay(from), branchCode };
  const [billsBefore, entriesBefore, bills, entries] = await Promise.all([
    billsBetween(earlier),
    entriesBetween(earlier),
    billsBetween({ from, to, branchCode }),
    entriesBetween({ from, to, branchCode })
  ]);
  const netBill = (inv) => {
    const s = settlementOf(inv);
    const amt = modes.reduce((t, m) => t + s[m], 0);
    return r2(inv.transactionType === 'Sale' ? amt : -amt);
  };
  const netEntry = (e) => {
    const m = movesOf(e);
    return r2(modes.reduce((t, k) => t + (m[k] || 0), 0));
  };
  const opening = r2(billsBefore.reduce((t, inv) => t + netBill(inv), 0) + entriesBefore.reduce((t, e) => t + netEntry(e), 0));
  const lines = [
    ...bills.map((inv) => {
      const s = settlementOf(inv);
      return {
        at: inv.invoiceDate,
        net: netBill(inv),
        row: { invoiceId: String(inv._id), billNo: inv.invoiceNumber, particulars: narrationOf(inv), mode: modes.filter((m) => s[m]).map((m) => MODE_LABELS[m]).join(', ') }
      };
    }),
    ...entries.map((e) => ({
      at: e.entryDate,
      net: netEntry(e),
      row: { entryId: String(e._id), entryType: e.type, branchCode: e.branchCode, billNo: e.voucherNo, particulars: describeEntry(e), mode: e.type === 'expense' ? e.mode : 'Cash' }
    }))
  ]
    .filter((l) => l.net)
    .sort((a, b) => a.at - b.at);

  let balance = opening;
  const rows = [{ date: from, particulars: 'Opening balance', balance, _bold: true }];
  for (const { at, net, row } of lines) {
    balance = r2(balance + net);
    rows.push({ date: toIstYmd(at), ...row, receipt: net > 0 ? net : 0, payment: net < 0 ? -net : 0, balance });
  }
  const columns = [
    col('date', 'Date', 10, { date: true }),
    col('billNo', 'Voucher / Bill', 14, { nowrap: true }),
    col('particulars', 'Particulars', 28),
    ...(modes.length > 1 ? [col('mode', 'Mode', 10)] : []),
    col('receipt', 'Receipts (Dr)', 12, { number: true }),
    col('payment', 'Payments (Cr)', 12, { number: true }),
    col('balance', 'Balance', 13, { number: true })
  ];
  const body = rows.slice(1);
  const receipt = sum(body, 'receipt');
  const payment = sum(body, 'payment');
  return {
    columns,
    rows,
    totalsRow: { particulars: 'Closing balance', receipt, payment, balance },
    balances: { opening, receipt, payment, closing: balance },
    notes: [
      `${title}: opening ${fmtInr(opening)}, closing ${fmtInr(balance)}.`,
      'From issued bills, cash in / cash out entries and expenses. Reversed bills and cancelled entries are left out.'
    ]
  };
};

const expenseRegister = async ({ from, to, branchCode }) => {
  const entries = await entriesBetween({ from, to, branchCode, type: 'expense' });
  const rows = entries.map((e, i) => ({
    srNo: i + 1,
    date: toIstYmd(e.entryDate),
    voucherNo: e.voucherNo,
    branch: e.branchCode,
    category: categoryOf(e)?.label || e.category,
    party: e.party,
    note: e.note,
    mode: e.mode,
    referenceNo: e.referenceNo,
    amount: e.amount
  }));
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('date', 'Date', 10, { date: true }),
    col('voucherNo', 'Voucher', 14, { nowrap: true }),
    col('branch', 'Branch', 9, { nowrap: true }),
    col('category', 'Expense', 20),
    col('party', 'Paid to', 16),
    col('note', 'Note', 20),
    col('mode', 'Paid by', 10),
    col('referenceNo', 'Reference', 12),
    col('amount', 'Amount', 12, { number: true })
  ];
  return {
    columns,
    rows,
    totalsRow: { category: `Total (${rows.length} expense${rows.length === 1 ? '' : 's'})`, amount: sum(rows, 'amount') },
    notes: ['Cancelled expenses are left out.']
  };
};

const prevDay = (ymd) => toIstYmd(new Date(istDayStart(ymd).getTime() - 1));

const journal = async ({ from, to, branchCode }) => {
  const vouchers = await vouchersBetween({ from, to, branchCode });
  const rows = [];
  for (const v of vouchers) {
    v.lines.forEach((l, i) => {
      rows.push({
        ...(i === 0 ? v.link : {}),
        date: i === 0 ? toIstYmd(v.at) : '',
        billNo: i === 0 ? v.no : '',
        account: l.credit ? `    To ${l.account}` : l.account,
        debit: l.debit || '',
        credit: l.credit || ''
      });
    });
    rows.push({ date: '', billNo: '', account: `(${v.narration})`, debit: '', credit: '' });
  }
  const columns = [col('date', 'Date', 10, { date: true }), col('billNo', 'Voucher / Bill', 14, { nowrap: true }), col('account', 'Account', 34), col('debit', 'Debit', 13, { number: true }), col('credit', 'Credit', 13, { number: true })];
  return {
    columns,
    rows,
    totalsRow: { account: `Total (${vouchers.length} vouchers)`, debit: sum(rows, 'debit'), credit: sum(rows, 'credit') },
    notes: ['One voucher per issued bill, cash entry and expense. Reversed bills and cancelled entries are left out.']
  };
};

const trialBalance = async ({ from, to, branchCode }) => {
  const vouchers = await vouchersBetween({ from, to, branchCode });
  const acc = new Map();
  for (const v of vouchers) {
    for (const l of v.lines) {
      const a = acc.get(l.account) || { debit: 0, credit: 0 };
      a.debit = r2(a.debit + l.debit);
      a.credit = r2(a.credit + l.credit);
      acc.set(l.account, a);
    }
  }
  // Bill accounts in their usual order, then the cash entry and expense accounts by name.
  const order = Object.values(ACCOUNTS);
  const rank = (name) => (order.includes(name) ? order.indexOf(name) : order.length);
  const rows = [...acc.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([account, a], i) => {
      const net = r2(a.debit - a.credit);
      return { srNo: i + 1, account, debit: a.debit, credit: a.credit, drBalance: net > 0 ? net : 0, crBalance: net < 0 ? -net : 0 };
    });
  const columns = [
    col('srNo', 'Sr.', 4, { align: 'right' }),
    col('account', 'Account', 32),
    col('debit', 'Total debits', 13, { number: true }),
    col('credit', 'Total credits', 13, { number: true }),
    col('drBalance', 'Debit balance', 13, { number: true }),
    col('crBalance', 'Credit balance', 13, { number: true })
  ];
  return {
    columns,
    rows,
    totalsRow: { account: 'Total', debit: sum(rows, 'debit'), credit: sum(rows, 'credit'), drBalance: sum(rows, 'drBalance'), crBalance: sum(rows, 'crBalance') },
    notes: ['Movements in the period from issued bills, cash entries and expenses. Balances from before the period are not included.']
  };
};

/**
 * Trading profit per currency, with stock valued at weighted average cost.
 * Walks the whole stock ledger up to the end of the period so the average cost is right on day one.
 */
export const profitAndLoss = async ({ from, to, branchCode }) => {
  const start = istDayStart(from);
  const end = istDayEnd(to);
  const match = { entryDate: { $lt: end } };
  if (branchCode) match.branchCode = String(branchCode).toUpperCase();
  // Consolidated: moves between our own branches change nothing.
  else match.category = { $nin: ['transfer_in', 'transfer_out'] };
  const entries = await StockLedger.find(match).sort({ entryDate: 1, createdAt: 1, _id: 1 }).lean();
  const revIds = [...new Set(entries.filter((e) => e.category === 'reversal' && e.invoiceId).map((e) => String(e.invoiceId)))];
  const orig = new Map(
    (revIds.length ? await StockLedger.find({ invoiceId: { $in: revIds }, category: { $ne: 'reversal' } }).select('invoiceId category').lean() : []).map((o) => [String(o.invoiceId), o.category])
  );

  // Opening stock keyed in without a rate is valued at today's buying rate rather than at zero.
  const fallbackRate = new Map(
    (await CurrencyConfig.find().lean()).map((c) => [String(c.code || c.currencyCode || '').toUpperCase(), (c.buyRate || c.exchangeRate || 0) / (c.per || 1)])
  );
  const books = new Map();
  let unpricedOpening = 0;
  let unvalued = 0;
  const book = (e) => {
    const k = `${e.currencyCode}|${e.instrument || 'CN'}`;
    if (!books.has(k)) books.set(k, { currency: e.currencyCode, instrument: e.instrument || 'CN', qty: 0, value: 0, openQty: 0, openValue: 0, buyQty: 0, buyInr: 0, sellQty: 0, sellInr: 0, cogs: 0, writeOff: 0 });
    return books.get(k);
  };
  const avg = (b) => (b.qty > 0 ? b.value / b.qty : 0);
  const snapOpening = (b) => {
    if (!b.snapped) {
      b.openQty = r2(b.qty);
      b.openValue = r2(b.value);
      b.snapped = true;
    }
  };

  for (const e of entries) {
    const b = book(e);
    const inPeriod = e.entryDate >= start;
    if (inPeriod) snapOpening(b);
    const qIn = e.qtyIn || 0;
    const qOut = e.qtyOut || 0;
    let value = e.inrValue || r2((qIn || qOut) * (e.rate || 0));
    if (!value && e.category === 'opening' && qIn) {
      value = r2(qIn * (fallbackRate.get(e.currencyCode) || 0));
      if (value) unpricedOpening += 1;
      else unvalued += 1;
    }
    const cat = e.category === 'reversal' ? orig.get(String(e.invoiceId)) || '' : e.category;
    const isSale = cat.startsWith('sale_') || cat === 'export';
    const isBuy = cat.startsWith('purchase_') || cat === 'import';

    if (e.category === 'reversal') {
      if (isSale && qIn) {
        // A sale undone: stock comes back at today's average cost and the sale drops out.
        const cost = avg(b) * qIn;
        b.qty += qIn;
        b.value += cost;
        if (inPeriod) {
          b.sellQty -= qIn;
          b.sellInr -= value;
          b.cogs -= cost;
        }
      } else if (isBuy && qOut) {
        b.qty -= qOut;
        b.value -= value;
        if (inPeriod) {
          b.buyQty -= qOut;
          b.buyInr -= value;
        }
      }
      continue;
    }
    if (qIn) {
      b.qty += qIn;
      b.value += value;
      if (inPeriod && isBuy) {
        b.buyQty += qIn;
        b.buyInr += value;
      }
      // Opening stock keyed in during the period adds to the opening, as FLM 1 / FLM 8 show it.
      if (inPeriod && e.category === 'opening') {
        b.openQty += qIn;
        b.openValue += value;
      }
    }
    if (qOut) {
      const cost = avg(b) * qOut;
      b.qty -= qOut;
      b.value -= cost;
      if (b.qty <= 1e-9) {
        b.qty = Math.max(b.qty, 0);
        if (b.qty === 0) b.value = 0;
      }
      if (inPeriod) {
        if (isSale) {
          b.sellQty += qOut;
          b.sellInr += value;
          b.cogs += cost;
        } else if (e.category === 'opening') b.writeOff += cost;
        else if (e.category === 'transfer_out') {
          // Sent to another branch at cost: not a sale.
        }
      }
    }
  }

  const rows = [];
  for (const b of [...books.values()].sort((x, y) => `${x.currency}${x.instrument}`.localeCompare(`${y.currency}${y.instrument}`))) {
    snapOpening(b);
    const margin = r2(b.sellInr - b.cogs - b.writeOff);
    const row = {
      currency: b.instrument === 'CN' ? b.currency : `${b.currency} ${b.instrument}`,
      openQty: r2(b.openQty),
      openValue: r2(b.openValue),
      buyQty: r2(b.buyQty),
      buyInr: r2(b.buyInr),
      sellQty: r2(b.sellQty),
      sellInr: r2(b.sellInr),
      closeQty: r2(b.qty),
      closeValue: r2(b.value),
      avgCost: b.qty > 0 ? Math.round((b.value / b.qty) * 10000) / 10000 : '',
      cogs: r2(b.cogs + b.writeOff),
      margin
    };
    if (Object.entries(row).some(([k, v]) => k !== 'currency' && k !== 'avgCost' && v)) rows.push(row);
  }

  const bills = await billsBetween({ from, to, branchCode });
  const commission = r2(bills.reduce((t, inv) => t + (inv.totalCommission || 0), 0));
  const other = r2(bills.reduce((t, inv) => t + (inv.totalOtherCharges || 0), 0));
  const roundOff = r2(bills.reduce((t, inv) => t + journalFor(inv).filter((l) => l.account === ACCOUNTS.roundOff).reduce((s, l) => s + l.credit - l.debit, 0), 0));
  const tradingMargin = sum(rows, 'margin');
  const net = r2(tradingMargin + commission + other + roundOff);
  const spent = new Map();
  for (const e of await entriesBetween({ from, to, branchCode, type: 'expense' })) {
    const label = categoryOf(e)?.label || e.category;
    spent.set(label, r2((spent.get(label) || 0) + e.amount));
  }
  const expenses = r2([...spent.values()].reduce((t, v) => t + v, 0));
  const netProfit = r2(net - expenses);

  const columns = [
    col('currency', 'Currency', 9, { nowrap: true }),
    col('openQty', 'Opening qty', 10, { number: true, group: 'Opening stock' }),
    col('openValue', 'Opening value', 12, { number: true, group: 'Opening stock' }),
    col('buyQty', 'Bought qty', 10, { number: true, group: 'Purchases' }),
    col('buyInr', 'Bought INR', 12, { number: true, group: 'Purchases' }),
    col('sellQty', 'Sold qty', 10, { number: true, group: 'Sales' }),
    col('sellInr', 'Sold INR', 12, { number: true, group: 'Sales' }),
    col('closeQty', 'Closing qty', 10, { number: true, group: 'Closing stock' }),
    col('closeValue', 'Closing value', 12, { number: true, group: 'Closing stock' }),
    col('avgCost', 'Avg cost', 9, { align: 'right' }),
    col('cogs', 'Cost of sales', 12, { number: true }),
    col('margin', 'Trading margin', 12, { number: true })
  ];
  const summary = [
    { currency: 'Trading margin on currency', margin: tradingMargin, _bold: true },
    { currency: 'Add: commission income', margin: commission },
    { currency: 'Add: other charges collected', margin: other },
    { currency: 'Add / less: round off', margin: roundOff },
    { currency: 'Profit before expenses', margin: net, _bold: true },
    ...[...spent.entries()].sort((a, b) => b[1] - a[1]).map(([label, amount]) => ({ currency: `Less: ${label}`, margin: -amount })),
    { currency: netProfit < 0 ? 'Net loss' : 'Net profit', margin: netProfit, _bold: true }
  ];
  return {
    columns,
    rows: [...rows, ...summary],
    totalsRow: null,
    profit: { tradingMargin, commission, other, roundOff, net, expenses, netProfit },
    notes: [
      'Stock is valued at weighted average cost. GST and TCS are not income and are left out.',
      expenses
        ? 'Expenses are the ones entered under Expenses for this period. Cash in and cash out entries are not income or expense.'
        : 'No expenses are entered for this period, so net profit is the same as profit before expenses. Add them under Expenses.',
      unpricedOpening ? `${unpricedOpening} opening stock entr${unpricedOpening === 1 ? 'y has' : 'ies have'} no rate and ${unpricedOpening === 1 ? 'is' : 'are'} valued at today's buying rate. Enter opening stock with its rate for an exact figure.` : '',
      unvalued ? `${unvalued} opening stock entr${unvalued === 1 ? 'y has' : 'ies have'} no rate and the currency has no buying rate set, so ${unvalued === 1 ? 'it counts' : 'they count'} at zero cost.` : ''
    ].filter(Boolean)
  };
};

/* ---------------------------------------------------------------- Runner */

const BUILDERS = {
  gstsummary: gstSummary,
  gstbills: gstBills,
  tcs: tcsRegister,
  lrsdaily: lrsDaily,
  ctr: ctrReport,
  stralerts: strAlerts,
  cashbook: (q) => moneyBook({ ...q, modes: ['cash'], title: 'Cash' }),
  bankbook: (q) => moneyBook({ ...q, modes: ['card', 'cheque', 'bank'], title: 'Bank' }),
  expenses: expenseRegister,
  journal,
  trialbalance: trialBalance,
  pl: profitAndLoss
};

export const buildBusinessReport = async (id, query, branchCode) => {
  const def = BUSINESS_REPORTS.find((r) => r.id === id);
  if (!def) throw new AppError('Unknown report', 404);
  const today = toIstYmd();
  let from;
  let to;
  let period;
  if (def.period === 'day') {
    from = to = query.date || today;
    period = ['As on', displayDate(from)];
  } else if (def.period === 'month') {
    const month = query.month || today.slice(0, 7);
    ({ from, to } = monthBounds(month));
    period = ['For the month', `${displayDate(from)} to ${displayDate(to)}`];
  } else {
    from = query.from || today;
    to = query.to || from;
    if (to < from) throw new AppError('The "To" date is before the "From" date', 400);
    period = ['Period', from === to ? displayDate(from) : `${displayDate(from)} to ${displayDate(to)}`];
  }
  const branch = branchCode || 'ALL';
  const { notes = [], ...table } = await BUILDERS[id]({ from, to, branchCode });
  return {
    def,
    from,
    to,
    branchCode: branch,
    table: {
      title: businessTitle(def),
      sheetName: def.name.replace(/[^A-Za-z0-9 ()&-]/g, ' ').slice(0, 30),
      meta: [['Branch', branch === 'ALL' ? 'All branches (consolidated)' : branch], period],
      notes,
      periodLine: [`${period[0]}: ${period[1]}`, `Branch: ${branch}`].join('  |  '),
      ...table
    }
  };
};
