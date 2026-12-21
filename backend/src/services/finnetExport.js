import Invoice from '../models/Invoice.js';
import CompanySettings from '../models/CompanySettings.js';
import { AppError } from '../utils/AppError.js';
import { makeZip } from '../utils/zip.js';
import { ctrPeople, settlementOf, nameOf, panOf } from './businessReports.js';
import { monthBounds } from './flmReports.js';

/**
 * Bulk upload files for FIU-IND's FINGate 2.0 portal (FINnet 2.0), for a money changer reporting
 * under "FI/NBFC/Others":
 *
 *   CTR  = KCS1 / KCS2 (who) + TC2 (cash at branch)
 *   STR  = KCS1 / KCS2 (who) + GT1 (general transaction) + GS1 (grounds of suspicion)
 *
 * Field names, formats and allowed values follow FIU-IND's "User Manual - FINGate 2.0 - Reports"
 * v1.6 (section 12, bulk templates and JSON structure) and "Reporting Format" v1.14.
 *
 * Walk-in customers of a money changer hold no account with us, so they go in as non-customers
 * with the simplified KYC (KCS1 for people, KCS2 for companies). Those need no FIU code lists,
 * where the full KYC (KC1 / KC2) needs FIU's metadata IDs for state, district, occupation and so on.
 *
 * FINGate takes one .zip with no folders, holding one JSON file whose top-level keys are the
 * formats (KCS1, TC2, ...), each a list of records. Records of one report share its report
 * reference number. Empty values are left out, as the manual says to leave unused fields blank.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const ist = (d) => new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString();
export const fiuDate = (d) => {
  if (!d) return '';
  const s = ist(d);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
};
export const fiuTime = (d) => (d ? ist(d).slice(11, 19) : '');

const r2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const clip = (s, n) => String(s || '').trim().slice(0, n).trim();
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null));

// Names: letters and apostrophes only (FINGate rejects digits and other characters).
const letters = (s) => String(s || '').replace(/[^A-Za-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const splitName = (full) => {
  const words = letters(full).split(' ').filter(Boolean);
  if (!words.length) return { firstName: '' };
  if (words.length === 1) return { firstName: words[0], lastNameNotAvailable: 'NA' };
  return { firstName: words[0], middleName: words.slice(1, -1).join(' '), lastName: words[words.length - 1] };
};

// FINGate writes Indian mobiles as 91-9562013300; only a clean 10-digit Indian number is sent.
export const fiuMobile = (m) => {
  let d = String(m || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1{9}$/.test(d) ? `91-${d}` : '';
};

const isPan = (p) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p);
// The 4th letter of a PAN says who holds it: P is a person; C, F, H, T, ... are companies and firms.
const isCompany = (inv) => Boolean(inv.partyId) || (isPan(panOf(inv)) && panOf(inv)[3] !== 'P') || Boolean(inv.customerSnapshot?.gstinUin);

// Our reference for a non-customer (16 characters at most): the PAN, else the customer or party record.
const personRef = (inv) => {
  const pan = panOf(inv);
  if (isPan(pan)) return pan;
  const id = String(inv.partyId || inv.customerId?._id || inv.customerId || inv._id);
  return `${inv.partyId ? 'P' : 'C'}${id.slice(-15)}`.toUpperCase();
};

const alnum = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

// Report reference numbers: at most 20 letters and digits (no dashes), unique within our own filings.
// CTR202612HO0001 = CTR, December 2026, branch HO, first person. STR261221083015 = STR made 21-12-26 08:30:15 IST.
const reportRef = (kind, period, branchCode, n) => `${kind}${period}${alnum(branchCode).slice(0, 6)}${String(n).padStart(4, '0')}`.slice(0, 20);

/** Simplified KYC of the person or company on a bill, for one report. */
const kycRecord = (inv, ref, warn) => {
  const c = inv.customerId && typeof inv.customerId === 'object' ? inv.customerId : {};
  const pan = panOf(inv);
  const panFields = isPan(pan) ? { panNumber: pan } : { panAvailability: 'NA' };
  if (!isPan(pan)) warn(`${nameOf(inv) || inv.invoiceNumber}: no PAN on bill ${inv.invoiceNumber}. FIU accepts only a limited number of reports without one.`);

  if (isCompany(inv)) {
    const p = inv.partySnapshot || {};
    const cs = inv.customerSnapshot || {};
    return {
      format: 'KCS2',
      record: compact({
        reportRefNo: ref,
        fullName: clip(String(nameOf(inv)).replace(/\s+/g, ' '), 100),
        ...panFields,
        gstin: clip(p.gstinUin || cs.gstinUin, 15).toUpperCase(),
        mobileNo: fiuMobile(p.contactNo || cs.mobile || c.mobile),
        registeredAddress: clip(p.address || cs.residentialAddress, 255),
        stateName: clip(p.state || c.state, 50)
      })
    };
  }

  const cs = inv.customerSnapshot || {};
  const name = splitName(cs.fullName || nameOf(inv));
  if (!name.firstName) warn(`Bill ${inv.invoiceNumber}: the customer's name has no letters FINnet accepts.`);
  const idType = String(c.otherIdType || '').toLowerCase();
  const idNo = alnum(c.otherIdNumber);
  const street = [c.buildingFlat, c.streetName].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
  const line1 = clip(street || cs.residentialAddress, 255);
  const locality = clip(c.location || c.city, 255);
  const indian = !c.country || /^india$/i.test(String(c.country).trim());
  const pin = String(c.pinCode || '').replace(/\s/g, '');
  return {
    format: 'KCS1',
    record: compact({
      reportRefNo: ref,
      firstName: name.firstName,
      middleName: name.middleName,
      lastName: name.lastName,
      lastNameNotAvailable: name.lastNameNotAvailable,
      dateOfBirth: fiuDate(c.dateOfBirth),
      ...panFields,
      ckycAvailability: 'NA',
      passportNumber: clip(alnum(cs.passportNumber), 30),
      voterId: idType.includes('voter') ? clip(idNo, 15) : '',
      driversLicenseNumber: idType.includes('driv') ? clip(idNo, 20) : '',
      nregaCard: idType.includes('nrega') && idNo.length === 16 ? idNo : '',
      mobileNo: fiuMobile(cs.mobile || c.mobile),
      addressLine1: line1.length >= 5 ? line1 : '',
      locality: locality.length >= 5 ? locality : '',
      pinCode: indian && /^\d{6}$/.test(pin) ? pin : '',
      nonIndPinCode: !indian && pin ? clip(pin, 12) : '',
      stateName: clip(c.state, 50),
      cityVillageTownName: clip(c.city, 50)
    })
  };
};

const addKyc = (out, seen, inv, ref, warn) => {
  const key = `${ref}|${personRef(inv)}`;
  if (seen.has(key)) return;
  seen.add(key);
  const { format, record } = kycRecord(inv, ref, warn);
  out[format].push(record);
};

const bundle = (jsonName, data) => makeZip([{ name: jsonName, data: JSON.stringify(data, null, 2) }]);

/* ------------------------------------------------------------------ CTR */

/**
 * One CTR per person: their KYC, and each of their cash bills of the month as a TC2 row.
 * A sale is cash received by us (Deposit); a purchase is cash paid out (Withdrawal).
 */
export const buildCtrFinnet = async ({ month, branchCode }) => {
  const { from, to } = monthBounds(month);
  const people = await ctrPeople({ from, to, branchCode });
  const data = { KCS1: [], KCS2: [], TC2: [] };
  const warnings = [];
  const warn = (w) => warnings.push(w);
  const seen = new Set();
  const period = month.replace('-', '');
  people.forEach((p, i) => {
    const ref = reportRef('CTR', period, branchCode, i + 1);
    const last = p.bills[p.bills.length - 1].inv;
    addKyc(data, seen, last, ref, warn);
    for (const { inv, cash } of p.bills) {
      const pan = panOf(inv);
      const who = personRef(inv);
      data.TC2.push(
        compact({
          reportType: 'CTR',
          reportRefNo: ref,
          accountNumber: who,
          txnBranchCode: clip(inv.branchCode, 30),
          depositeWithdrawl: inv.transactionType === 'Sale' ? 'Deposit' : 'Withdrawal',
          transactionId: clip(inv.invoiceNumber, 50),
          transactionDate: fiuDate(inv.invoiceDate),
          transactionTime: fiuTime(inv.invoiceDate),
          amount: r2(cash),
          instrumentType: 'Cash',
          nonCustRefNo: who,
          relationshiFlag: 'Non-Customer',
          withdrawerPan: isPan(pan) ? pan : ''
        })
      );
    }
  });
  for (const k of Object.keys(data)) if (!data[k].length) delete data[k];
  const name = `FINnet_CTR_${month}${branchCode ? `_${alnum(branchCode)}` : ''}`;
  return {
    reports: people.length,
    transactions: data.TC2?.length || 0,
    warnings,
    data,
    fileName: `${name}.zip`,
    zip: people.length ? bundle(`${name}.json`, data) : null
  };
};

/* ------------------------------------------------------------------ STR */

const MODES = [
  ['cash', 'Cash'],
  ['card', 'Card'],
  ['cheque', 'Cheque'],
  ['bank', ''] // bank transfer: not in FINnet's instrument list; picked on the portal
];

/**
 * One STR from the bills the Principal Officer picked: the KYC of everyone on them, each bill's
 * money movement as GT1 rows (one per way it was paid), and the grounds of suspicion (GS1).
 *
 * gos: { fundSource, fundDestination, narration, suspicionDueTo, sourceOfAlert, redFlagIndicator,
 *        otherRedFlag, offenceType, otherOffence }. The four tags are the entry IDs (or, for the
 * source of alert, the exact text) from FIU's metadata files under Learning and Resources on FINGate.
 */
export const buildStrFinnet = async ({ billIds = [], billNumbers = [], reportRefNo = '', gos = {}, branchCode = null }) => {
  const ids = [...new Set(billIds.map(String).filter((s) => /^[a-f0-9]{24}$/i.test(s)))];
  const numbers = [...new Set(billNumbers.map((s) => String(s).trim()).filter(Boolean))];
  if (!ids.length && !numbers.length) throw new AppError('Pick at least one bill for the STR', 400);
  const or = [];
  if (ids.length) or.push({ _id: { $in: ids } });
  if (numbers.length) or.push({ invoiceNumber: { $in: numbers } });
  const match = { $or: or, status: { $in: ['issued', 'reversed'] } };
  if (branchCode) match.branchCode = String(branchCode).toUpperCase();
  const bills = await Invoice.find(match)
    .sort({ invoiceDate: 1, invoiceNumber: 1 })
    .populate('customerId', 'dateOfBirth buildingFlat streetName location city state country pinCode mobile otherIdType otherIdNumber')
    .lean();
  const found = new Set(bills.map((b) => b.invoiceNumber));
  const missing = numbers.filter((n) => !found.has(n));
  if (missing.length) throw new AppError(`No issued bill numbered ${missing.join(', ')}${branchCode ? ` in branch ${branchCode}` : ''}`, 400);
  if (!bills.length) throw new AppError('None of those bills were found', 400);

  const need = { fundSource: 'Source of funds', fundDestination: 'Destination of funds', narration: 'Narration' };
  const lacking = Object.entries(need).filter(([k]) => !String(gos[k] || '').trim()).map(([, label]) => label);
  if (lacking.length) throw new AppError(`Fill in: ${lacking.join(', ')}`, 400);

  const company = (await CompanySettings.findOne().lean()) || {};
  const ours = clip(letters(company.companyName) || 'Reporting entity', 100);
  const ref = alnum(reportRefNo).slice(0, 20) || `STR${ist(new Date()).replace(/\D/g, '').slice(2, 14)}`;
  const warnings = [];
  const warn = (w) => warnings.push(w);
  const data = { KCS1: [], KCS2: [], GT1: [], GS1: [] };
  const seen = new Set();

  for (const inv of bills) {
    addKyc(data, seen, inv, ref, warn);
    const s = settlementOf(inv);
    const used = MODES.filter(([k]) => s[k] > 0);
    const them = clip(letters(nameOf(inv)), 100);
    const theirMobile = fiuMobile(inv.customerSnapshot?.mobile || inv.partySnapshot?.contactNo || inv.customerId?.mobile);
    const sale = inv.transactionType === 'Sale';
    const fc = (inv.items || []).map((it) => `${it.currency} ${Number(it.peAmount || 0).toLocaleString('en-IN')}`).join(', ');
    const what = `${sale ? 'Sale' : 'Purchase'} of ${fc || inv.currencyCode} on bill ${inv.invoiceNumber}${inv.status === 'reversed' ? ' (reversed)' : ''}`;
    const singleCcy = new Set((inv.items || []).map((it) => it.currency)).size === 1;
    if (used.some(([k]) => k === 'bank')) warn(`Bill ${inv.invoiceNumber}: paid by bank transfer. FINnet's instrument list has no bank transfer, so choose the instrument type for that row on the portal.`);
    for (const [k, label] of used) {
      data.GT1.push(
        compact({
          reportReferenceNo: ref,
          relationFlag: 'Non-Customer',
          instrumentType: label,
          instrumentId: k === 'cash' ? 'Cash' : k === 'bank' ? '' : clip(alnum(inv.invoiceNumber).padEnd(5, '0'), 30),
          transactionDate: fiuDate(inv.invoiceDate),
          transactionTime: fiuTime(inv.invoiceDate),
          transactionAmount: r2(s[k]),
          amountFc: used.length === 1 && singleCcy ? r2((inv.items || []).reduce((t, it) => t + (Number(it.peAmount) || 0), 0)) : '',
          purposeOfTransaction: clip(what, 100),
          senderName: sale ? them : ours,
          senderNameAvailable: (sale ? them : ours) ? '' : 'NA',
          senderMobileNo: sale ? theirMobile : fiuMobile(company.contactNo),
          senderIfscNotAvailable: 'NA',
          senderAcDeclaration: 'NA',
          beneficiaryName: sale ? ours : them,
          beneficiaryNameAvailable: (sale ? ours : them) ? '' : 'NA',
          beneficiaryMobileNo: sale ? fiuMobile(company.contactNo) : theirMobile,
          beneficiaryIfscAvailable: 'NA',
          beneficiaryAcNoAvailable: 'NA',
          reportType: 'STR'
        })
      );
    }
  }

  const tags = { suspicionDueTo: 'Suspicion due to', sourceOfAlert: 'Source of alert', redFlagIndicator: 'Red flag indicator', offenceType: 'Type of suspicion' };
  const blankTags = Object.entries(tags).filter(([k]) => !String(gos[k] || '').trim()).map(([, l]) => l);
  if (blankTags.length) warn(`Still to choose on the portal (from FIU's lists): ${blankTags.join(', ')}.`);
  data.GS1.push(
    compact({
      reportReferenceNo: ref,
      kycFundSource: clip(gos.fundSource, 1000),
      kycFundDestination: clip(gos.fundDestination, 1000),
      gosTag1: clip(gos.suspicionDueTo, 50),
      gosTag2: clip(gos.sourceOfAlert, 100),
      gosTag3: clip(gos.redFlagIndicator, 50),
      otherRedFlagIndicator: clip(gos.otherRedFlag, 50),
      gosTextNarration: clip(gos.narration, 20000),
      gosTag4: clip(gos.offenceType, 50),
      otherOffenceType: clip(gos.otherOffence, 50)
    })
  );
  for (const k of Object.keys(data)) if (!data[k].length) delete data[k];
  const name = `FINnet_STR_${ref}`;
  return { reportRefNo: ref, bills: bills.length, warnings, data, fileName: `${name}.zip`, zip: bundle(`${name}.json`, data) };
};
