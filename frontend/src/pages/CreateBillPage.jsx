import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, FileCheck2, Save, Send, Plus, Trash2, ScanLine, Loader2, Repeat2, Keyboard, ChevronDown, Calculator, Printer, CheckCircle2, UserPlus } from 'lucide-react';
import api from '../api/client';
import CurrencyPicker from '../components/CurrencyPicker';
import SignaturePad from '../components/SignaturePad';
import StateSelect, { StateCodeSelect } from '../components/StateSelect';
import PdfPreviewModal from '../components/PdfPreviewModal';
import { useAuth } from '../context/AuthContext';
import BackdateCard, { useBackdatePolicy, backdateProblem, backdateReady } from '../components/BackdateCard';
import ExpiredIdDialog from '../components/ExpiredIdDialog';
import { todayYmd, pastExpiryMessage, expiredIdMessages } from '../utils/idExpiry';
import ScanReview from '../components/ScanReview';
import { enterToAdvance, focusField, loadDefaults, saveDefaults, printPdf, MOBILE_RE, NO_AUTOFILL, PIN_RE, onlyMobileDigits } from '../utils/billSpeed';

const COUNTERPARTIES = [
  { id: 'public', label: 'Individual / Corporate (public)' },
  { id: 'ad_ffmc', label: 'Authorised Dealer / FFMC' },
  { id: 'rmc', label: 'RMC' },
  { id: 'franchisee', label: 'Franchisee' },
  { id: 'foreign_correspondent', label: 'Foreign correspondent' }
];
const INSTRUMENTS = [
  { id: 'CN', label: 'Notes' },
  { id: 'CARD', label: 'Card' },
  { id: 'TC', label: 'TC' }
];
const INDIAN_STATES = [
  'Andhra Pradesh (37)', 'Arunachal Pradesh (12)', 'Assam (18)', 'Bihar (10)', 'Chhattisgarh (22)',
  'Delhi (07)', 'Goa (30)', 'Gujarat (24)', 'Haryana (06)', 'Himachal Pradesh (02)',
  'Jammu & Kashmir (01)', 'Jharkhand (20)', 'Karnataka (29)', 'Kerala (32)', 'Madhya Pradesh (23)',
  'Maharashtra (27)', 'Manipur (14)', 'Meghalaya (17)', 'Mizoram (15)', 'Nagaland (13)',
  'Odisha (21)', 'Punjab (03)', 'Rajasthan (08)', 'Sikkim (11)', 'Tamil Nadu (33)',
  'Telangana (36)', 'Tripura (16)', 'Uttar Pradesh (09)', 'Uttarakhand (05)', 'West Bengal (19)'
];
const AIRWAYS_LIST = [
  'AIR INDIA', 'INDIGO', 'EMIRATES', 'QATAR AIRWAYS', 'ETIHAD AIRWAYS',
  'LUFTHANSA', 'BRITISH AIRWAYS', 'SINGAPORE AIRLINES', 'AIR ARABIA',
  'FLYDUBAI', 'SPICEJET', 'AKASA AIR', 'THAI AIRWAYS', 'OTHER'
];
const ID_TYPES = ['', 'Aadhaar', 'Voter ID', 'Driving Licence', 'Visa', 'Other'];
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const COUNTRIES = ['United States', 'United Kingdom', 'United Arab Emirates', 'Thailand', 'Singapore', 'Malaysia', 'Saudi Arabia', 'Canada', 'Australia', 'Germany', 'France', 'Italy', 'Switzerland', 'Japan', 'China', 'Hong Kong', 'Indonesia', 'Vietnam', 'Sri Lanka', 'Maldives', 'Turkey', 'Qatar', 'Oman', 'Kuwait', 'Bahrain', 'New Zealand', 'Russia', 'Egypt', 'South Africa', 'Netherlands', 'Spain', 'Ireland', 'Mauritius'];
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';

const Field = ({ label, children, className = '' }) => (
  <div className={className}>
    <label className="block text-[11px] text-slate-500 mb-0.5">{label}</label>
    {children}
  </div>
);
const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg';
const errCls = '!border-rose-400 bg-rose-50/60';
const DEFAULTS_KEY = 'retailBillDefaults';
const looksLikeMobile = (s) => /^\+?[0-9]{8,15}$/.test(s);
const looksLikePassport = (s) => /^[A-Z][0-9]{7}$/.test(s);
const hasRate = (c) => Number(c.sellRate) > 0 || Number(c.buyRate) > 0 || Number(c.exchangeRate) > 0;

// "Issue, print & next" starts a fresh bill in place (no page reload) and keeps the bill just
// issued at hand for a reprint.
// With `backdated`, the same screen makes a back-dated bill (late entry): admin-only, with a date and a reason.
const SCAN_DOCS = [
  { id: 'passport', label: 'Scan Passport', name: 'passport', frame: 'whole photo page, with the two code lines at the bottom', hint: 'Take or upload a photo of the passport photo page' },
  { id: 'passportBack', label: 'Scan Passport Back', name: 'passport back page', frame: 'whole last page, with the address and PIN code', hint: 'Take or upload a photo of the last page of the passport, for the address' },
  { id: 'pan', label: 'Scan PAN', name: 'PAN card', frame: 'whole card', hint: 'Take or upload a photo of the PAN card' }
];
const ADDRESS_KEYS = ['buildingFlat', 'streetName', 'location', 'city', 'state', 'pinCode', 'country'];

export default function CreateBillPage({ backdated = false }) {
  const [run, setRun] = useState({ n: 0, last: null });
  return <CreateBillForm key={run.n} backdated={backdated} lastIssued={run.last} onNext={(last = null) => { window.scrollTo({ top: 0 }); setRun((r) => ({ n: r.n + 1, last })); }} />;
}

function CreateBillForm({ lastIssued, onNext, backdated = false }) {
  const { user } = useAuth();
  const { policy: latePolicy } = useBackdatePolicy(backdated);
  const [late, setLate] = useState({ date: '', time: '', reason: '' });
  const [lateErrors, setLateErrors] = useState(false);
  // Pop-up for an expired passport or ID; a bill cannot be made on one.
  const [expiredMsgs, setExpiredMsgs] = useState([]);
  const billYmd = () => (backdated && late.date ? late.date : todayYmd());
  const defaults = useRef(loadDefaults(DEFAULTS_KEY)).current;
  const [panInput, setPanInput] = useState('');
  const [matches, setMatches] = useState([]);
  const [activeMatch, setActiveMatch] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [payMode, setPayMode] = useState(null);
  const panRef = useRef(null);
  const firstAmountRef = useRef(null);
  const [lastBill, setLastBill] = useState(null);
  const [showMore, setShowMore] = useState(false);
  // A returning customer's KYC shows as a short summary; the full form opens only to edit it.
  const [editKyc, setEditKyc] = useState(false);
  // A new customer's optional KYC (address details, passport, payer, risk) stays folded until needed.
  const [kycMore, setKycMore] = useState(false);
  const [customer, setCustomer] = useState(null);
  const [currencies, setCurrencies] = useState([]);
  const [balances, setBalances] = useState([]);

  const [transactionType, setTransactionType] = useState('Sale');
  const [counterpartyType, setCounterpartyType] = useState('public');
  const [lines, setLines] = useState([]);
  const [header, setHeader] = useState({
    entity: 'Individual',
    leadNo: '',
    agentName: '',
    marketingRef: '',
    deliveryPerson: '',
    reference: '',
    remark: '',
    branchCode: user?.branchCode || ''
  });
  const [tourPackage, setTourPackage] = useState(false);
  const [educationLoan, setEducationLoan] = useState(false);
  const [preview, setPreview] = useState(null);
  const [canIssue, setCanIssue] = useState(true);
  // How the INR side is paid. Left blank, the whole bill counts as cash for the RBI cash limits.
  const [payment, setPayment] = useState({ cashInr: '', cardInr: '', chequeInr: '', bankTransferInr: '' });
  const paymentBody = () => Object.fromEntries(Object.entries(payment).map(([k, v]) => [k, Number(v || 0)]));
  const [previewError, setPreviewError] = useState('');

  const [countryToVisit, setCountryToVisit] = useState('');
  const [purposeOfVisit, setPurposeOfVisit] = useState('');
  // Never filled in for the staff: it is the customer's declaration, and it ticks the Annexure and Form A2.
  const [purposeCode, setPurposeCode] = useState('');
  const [manualBillRef, setManualBillRef] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [descriptionOfService] = useState('Foreign Exchange Services');
  const [paidByName, setPaidByName] = useState('');
  const [paidByPan, setPaidByPan] = useState('');
  const [formA2, setFormA2] = useState({
    durationDays: '',
    airlineTicketNo: '',
    pnrNo: '',
    dateOfTravel: '',
    remitterName: '',
    relationship: 'Self',
    beneficiaryName: '',
    beneficiaryAddress: '',
    bankName: '',
    bankAddress: '',
    accountIbanNo: '',
    swiftOrSort: '',
    transitCode: '',
    bsbCode: '',
    underLrs: 'Yes'
  });

  const [annexure, setAnnexure] = useState({
    currencyNotes: '',
    travelCard: '',
    hospitalNameAddress: '',
    othersSpecify: ''
  });

  const [femaPayment, setFemaPayment] = useState({
    cash: '',
    remitterPan: '',
    chequeDdNo: '',
    bankNameBranch: '',
    dated: '',
    drawnOn: '',
    cardNo: '',
    cardHolderName: '',
    bankTransferFrom: ''
  });

  const [customerSignature, setCustomerSignature] = useState('');
  const [authorisedSignatory, setAuthorisedSignatory] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  // Every bill starts with all four pages ticked. Leaving one out is for that bill only, and is not remembered.
  const [selectedForms, setSelectedForms] = useState(['page1', 'page2', 'page3', 'page4']);

  const formOptions = [
    { id: 'page1', label: 'Page 1 — Tax Invoice / Cash Memo' },
    { id: 'page2', label: 'Page 2 — Form A2' },
    { id: 'page3', label: 'Page 3 — Annexure (Purpose Codes)' },
    { id: 'page4', label: 'Page 4 — FEMA Declaration u/s 10(5)' }
  ];

  const branch = (user?.role === 'admin' ? header.branchCode : user?.branchCode) || '';

  useEffect(() => {
    api.get('/currencies').then((r) => {
      const curr = (r.data.items || []).filter((c) => c.isActive !== false);
      setCurrencies(curr);
      // Start with the currency this counter used last (USD the first time).
      const start = curr.find((c) => c.code === defaults.currency) || curr.find((c) => c.code === 'USD') || curr[0];
      if (start) setLines([{ ...newLine(start, 'Sale'), instrument: defaults.instrument || 'CN' }]);
    });
  }, []);

  useEffect(() => {
    api.get('/stock/balances', { params: { branchCode: branch } }).then((r) => setBalances(r.data.items || [])).catch(() => {});
  }, [branch]);

  // Default rate for a line: our sell rate when selling, buy rate when buying, else the reference rate.
  const defaultRate = (c, type) => (type === 'Sale' ? c.sellRate : c.buyRate) || c.exchangeRate || 0;
  function newLine(c, type = transactionType) {
    return { currency: c.code, instrument: 'CN', foreignAmount: '', rate: defaultRate(c, type), per: c.per || 1, commissionPercent: 0 };
  }

  const updateLine = (idx, patch) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const changeLineCurrency = (idx, code) => {
    const c = currencies.find((x) => x.code === code);
    if (c) updateLine(idx, { currency: code, rate: defaultRate(c, transactionType), per: c.per || 1 });
  };
  const changeType = (type) => {
    setTransactionType(type);
    setLines((prev) =>
      prev.map((l) => {
        const c = currencies.find((x) => x.code === l.currency);
        return c ? { ...l, rate: defaultRate(c, type) } : l;
      })
    );
  };

  const stockOf = (code, instrument) =>
    balances.find((b) => b.currencyCode === code && b.instrument === instrument && b.branchCode === branch)?.balance ?? 0;

  // Stock needed per currency+instrument on this bill, to warn before saving.
  const stockShort = useMemo(() => {
    // A late entry is checked against the stock on its own day by the server, not today's balance.
    if (backdated || transactionType !== 'Sale') return [];
    const need = {};
    lines.forEach((l) => {
      const k = `${l.currency}|${l.instrument}`;
      need[k] = (need[k] || 0) + Number(l.foreignAmount || 0);
    });
    return Object.entries(need)
      .filter(([k, q]) => q > stockOf(...k.split('|')))
      .map(([k, q]) => `${k.replace('|', ' ')}: need ${q}, have ${stockOf(...k.split('|'))}`);
  }, [lines, balances, transactionType, branch]);

  // Ask the server for totals, GST and TCS, so the screen always matches the saved bill.
  const previewTimer = useRef(null);
  useEffect(() => {
    const usable = lines.filter((l) => Number(l.foreignAmount) > 0 && Number(l.rate) > 0);
    if (!usable.length) {
      setPreview(null);
      return;
    }
    clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(async () => {
      try {
        const { data } = await api.post('/invoices/preview', {
          customerId: customer?._id,
          panNumber: customer?.panNumber,
          customer: customer || undefined,
          transactionType,
          counterpartyType,
          lines: usable,
          branchCode: header.branchCode,
          formA2: { purposeCode },
          tourPackage,
          educationLoan,
          placeOfSupply,
          tcsExempt: customer?.tcsExempt,
          tcsExemptionRemarks: customer?.tcsExemptionRemarks,
          countryToVisit,
          payment: paymentBody(),
          ...(backdated && late.date ? { backdate: { date: late.date, time: late.time } } : {})
        });
        setPreview(data.bill);
        setCanIssue(data.canIssue !== false);
        setPreviewError('');
      } catch (err) {
        setPreviewError(err.response?.data?.message || 'Could not calculate totals');
      }
    }, 350);
    return () => clearTimeout(previewTimer.current);
  }, [lines, transactionType, counterpartyType, purposeCode, tourPackage, educationLoan, customer?._id, customer?.tcsExempt, customer?.stateCode, customer?.state, customer?.riskCategory, header.branchCode, payment, countryToVisit, placeOfSupply, late.date, late.time]);

  const handlePanLookup = async () => {
    const pan = panInput.trim().toUpperCase();
    if (!PAN_RE.test(pan)) return toast.error('Please enter a valid PAN (e.g. ABCDE1234F)');
    try {
      const { data } = await api.get(`/customers/pan/${pan}`);
      if (data.found) {
        selectCustomer(data.customer);
      } else {
        // Keep anything already typed or scanned (e.g. from a passport) for a new customer.
        startNewCustomer({ panNumber: pan });
      }
    } catch {
      toast.error('PAN lookup failed');
    }
  };

  const setCust = (patch) => setCustomer((c) => ({ ...c, ...patch }));
  const kycIncomplete = Boolean(customer?._id) && (!customer.fullName || !(customer.residentialAddress || customer.city));

  // A returning customer: show the KYC summary and go straight to the amount.
  const selectCustomer = (c) => {
    setMatches([]);
    setScanReview(null);
    setEditKyc(false);
    setCustomer(c);
    setPanInput(c.panNumber || '');
    toast.success(`Loaded customer: ${c.fullName}`);
    const expired = expiredIdMessages(c, billYmd());
    if (expired.length) {
      setEditKyc(true);
      setExpiredMsgs(expired);
    }
    loadLastBill(c._id);
    setTimeout(() => focusField(firstAmountRef.current), 50);
  };
  // A new customer: whatever was typed in the search box (PAN, mobile, passport or name) is kept.
  // Details already on the form stay only for the same person: once it has a PAN, searching for anyone
  // else starts blank, so the last customer's address is never printed on the next one's bill.
  const startNewCustomer = (patch = {}) => {
    setMatches([]);
    setCustomer((c) => ({ fullName: '', mobile: '', email: '', nationality: 'Indian', country: 'India', riskCategory: 'LOW', aadhaarSeedingStatus: 'unknown', ...(c && !c._id && (!c.panNumber || c.panNumber === patch.panNumber) ? c : {}), ...patch }));
    toast('New customer. Fill in name and city; the rest is optional.');
    setTimeout(() => focusField(document.getElementById(patch.panNumber ? 'kyc-name' : 'kyc-pan')), 60);
  };
  // A PAN typed into a new customer's form may already be on file: load that customer instead.
  const checkPanExisting = async (pan) => {
    try {
      const { data } = await api.get(`/customers/pan/${pan}`);
      if (data.found) selectCustomer(data.customer);
    } catch {
      /* lookup failure: carry on as a new customer */
    }
  };
  const startNewFromQuery = () => {
    const q = panInput.trim().toUpperCase();
    if (PAN_RE.test(q)) return startNewCustomer({ panNumber: q });
    if (looksLikeMobile(q)) return startNewCustomer({ mobile: q, panNumber: '' });
    if (looksLikePassport(q)) return startNewCustomer({ passportNumber: q, panNumber: '' });
    return startNewCustomer({ fullName: q, panNumber: '' });
  };

  // Look the PAN up as soon as all 10 characters are typed: no button press needed.
  // Anything else (mobile, passport, name) searches as you type; a single exact mobile match loads at once.
  useEffect(() => {
    const q = panInput.trim();
    if (PAN_RE.test(q)) {
      setMatches([]);
      if (q !== customer?.panNumber) handlePanLookup();
      return undefined;
    }
    if (q.length < 3 || (customer?._id && q === customer.panNumber)) {
      setMatches([]);
      return undefined;
    }
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/customers', { params: { q, limit: 6 } });
        const items = data.items || [];
        const digits = q.replace(/\D/g, '');
        const exact = items.filter((c) => digits.length >= 10 && String(c.mobile || '').replace(/\D/g, '').endsWith(digits));
        if (exact.length === 1 && /^[0-9]{10,}$/.test(q)) return selectCustomer(exact[0]);
        setMatches(items.length ? items : [{ _new: true }]);
        setActiveMatch(0);
      } catch {
        setMatches([]);
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panInput]);

  const onLookupKey = (e) => {
    if (e.key === 'ArrowDown' && matches.length) {
      e.preventDefault();
      setActiveMatch((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp' && matches.length) {
      e.preventDefault();
      setActiveMatch((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Escape') {
      setMatches([]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const m = matches[activeMatch];
      if (m && !m._new) selectCustomer(m);
      else if (m?._new) startNewFromQuery();
      else if (PAN_RE.test(panInput)) handlePanLookup();
      else if (panInput.trim().length >= 3) startNewFromQuery();
    }
  };

  // ---- Speed-ups for the counter ----
  const loadLastBill = (customerId) => {
    setLastBill(null);
    if (!customerId) return;
    api.get(`/customers/${customerId}/last-bill`).then((r) => setLastBill(r.data.invoice)).catch(() => {});
  };
  // Copy the customer's last bill: same type, currencies, purpose and travel details, at TODAY's rates.
  const repeatLastBill = () => {
    const b = lastBill;
    if (!b) return;
    const type = b.transactionType === 'Purchase' ? 'Purchase' : 'Sale';
    setTransactionType(type);
    setCounterpartyType(b.counterpartyType || 'public');
    setLines(
      (b.items || []).map((i) => {
        const c = currencies.find((x) => x.code === i.currency);
        return { currency: i.currency, instrument: i.instrument || 'CN', foreignAmount: i.peAmount, rate: c ? defaultRate(c, type) : i.rate, per: i.per || 1, commissionPercent: i.commissionPercent || 0 };
      })
    );
    if (b.formA2?.purposeCode) setPurposeCode(b.formA2.purposeCode);
    if (b.purposeOfVisit) setPurposeOfVisit(b.purposeOfVisit);
    setCountryToVisit(b.countryToVisit || '');
    setEducationLoan(Boolean(b.educationLoan));
    setFormA2((f) => ({ ...f, beneficiaryName: b.formA2?.beneficiaryName || '', bankName: b.formA2?.bankName || '', accountIbanNo: b.formA2?.accountIbanNo || '', swiftOrSort: b.formA2?.swiftOrSort || '', beneficiaryAddress: b.formA2?.beneficiaryAddress || '', bankAddress: b.formA2?.bankAddress || '', transitCode: b.formA2?.transitCode || '', bsbCode: b.formA2?.bsbCode || '', underLrs: b.formA2?.underLrs || 'Yes', remitterName: b.formA2?.remitterName || '', relationship: b.formA2?.relationship || 'Self' }));
    setAnnexure((a) => ({ ...a, hospitalNameAddress: b.annexure?.hospitalNameAddress || '' }));
    toast.success(`Copied ${b.invoiceNumber || 'the last bill'} at today's rates. Check the amounts.`);
    setTimeout(() => firstAmountRef.current?.focus(), 50);
  };
  // Type the rupee amount the customer wants to spend; we work out the foreign amount (whole units).
  const setLineFromInr = (idx, inrText) => {
    const l = lines[idx];
    const inrVal = Number(inrText || 0);
    const fe = Number(l.rate) > 0 ? Math.floor((inrVal * (Number(l.per) || 1)) / Number(l.rate)) : 0;
    updateLine(idx, { foreignAmount: fe ? String(fe) : '' });
  };
  // One tap: the whole bill paid one way. The amount then follows the total as lines change.
  const payAllBy = (key) => setPayMode((m) => (m === key ? null : key));
  const payTotal = Math.round(preview?.totalInvoiceValue || 0);
  useEffect(() => {
    if (!payMode) return;
    const want = payTotal ? String(payTotal) : '';
    if (payment[payMode] !== want || Object.entries(payment).some(([k, v]) => k !== payMode && v)) {
      setPayment({ cashInr: '', cardInr: '', chequeInr: '', bankTransferInr: '', [payMode]: want });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payMode, payTotal]);

  // Scan a passport photo page, a passport back page (address) or a PAN card. The reading is done on our server. Values it is sure of
  // fill the empty fields; the rest wait in the review box until the staff member accepts them.
  const scanInput = useRef(null);
  const scanDoc = useRef('passport');
  const [scanning, setScanning] = useState('');
  const [scanReview, setScanReview] = useState(null);
  const startScan = (docType) => {
    scanDoc.current = docType;
    scanInput.current?.click();
  };
  const shrinkImage = (file) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 2600 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(img.src);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  const newScanCustomer = { country: 'India', riskCategory: 'LOW', aadhaarSeedingStatus: 'unknown' };
  // A PAN that is sure (or accepted by the staff member): load the customer if already on file.
  const applyPan = async (pan, extra = {}) => {
    let existing = null;
    try {
      const { data: found } = await api.get(`/customers/pan/${pan}`);
      if (found.found) existing = found.customer;
    } catch {
      /* lookup failure: treat as new */
    }
    if (existing) {
      selectCustomer(existing);
      return existing;
    }
    setPanInput(pan);
    // Details already scanned from this customer's passport are kept.
    setCustomer((c) => {
      const base = c && !c._id && (!c.panNumber || c.panNumber === pan) ? c : newScanCustomer;
      return { ...base, nationality: base.nationality || 'Indian', panNumber: pan, ...Object.fromEntries(Object.entries(extra).filter(([k, v]) => v && !base[k])) };
    });
    toast.success(`PAN ${pan} read.`);
    return null;
  };
  // The address from the passport back page. The GST state code is left for the staff member to choose.
  const applyAddressScan = (f, doubtful) => {
    const form = customer || {};
    const same = (a, b) => String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase();
    // Mixing two addresses would give a wrong one: with an address on the form, every change waits in the box.
    const hasAddress = Boolean(form.residentialAddress || form.buildingFlat || form.streetName || form.location || form.pinCode);
    const fill = {};
    const items = [];
    ADDRESS_KEYS.forEach((key) => {
      if (doubtful.includes(key)) items.push({ key, value: f[key] || '', current: form[key] });
      else if (f[key] && !same(form[key], f[key])) {
        if (hasAddress || form[key]) items.push({ key, value: f[key], current: form[key] });
        else fill[key] = f[key];
      } else if (!f[key] && hasAddress && form[key]) items.push({ key, value: '', clear: true, current: form[key] }); // left over from another address
    });
    if (Object.keys(fill).length) setCustomer((c) => ({ ...newScanCustomer, nationality: 'Indian', ...c, ...fill, residentialAddress: '' }));
    setKycMore(true);
    if (customer?._id && items.length) setEditKyc(true);
    setScanReview(items.length ? { docType: 'passportBack', items } : null);
    if (items.length) toast('Some address details need your check.', { icon: '⚠️' });
    else if (Object.keys(fill).length) toast.success('Address filled in. Please compare it with the passport, and choose the GST state code.', { duration: 7000 });
    else toast.success('The address on the form matches the passport.');
  };
  const handleScan = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const docType = scanDoc.current;
    const docName = SCAN_DOCS.find((d) => d.id === docType).name;
    setScanning(docType);
    setScanReview(null);
    try {
      const image = await shrinkImage(file);
      const { data } = await api.post('/kyc/scan', { image, docType });
      if (!data.found) {
        if (data.otherDocument) {
          const other = SCAN_DOCS.find((d) => d.id === data.otherDocument);
          toast.error(`This looks like a ${other.name}. Use ${other.label} instead.`);
        }
        else toast.error(`Could not read the ${docName}. Take the photo again: ${SCAN_DOCS.find((d) => d.id === docType).frame}, flat, in focus, no glare.`, { duration: 7000 });
        return;
      }
      const f = data.fields;
      if (docType === 'passportBack') {
        applyAddressScan(f, data.doubtful);
        return;
      }
      const keys = docType === 'pan' ? ['panNumber', 'fullName', 'dateOfBirth'] : ['passportNumber', 'fullName', 'dateOfBirth', 'passportExpiryDate', 'nationality'];
      const sure = Object.fromEntries(keys.filter((k) => f[k] && !data.doubtful.includes(k)).map((k) => [k, f[k]]));
      const items = keys.filter((k) => !sure[k]).map((key) => ({ key, value: f[key] || '' }));
      let form = customer || {};
      if (docType === 'pan') {
        if (sure.panNumber) {
          const { panNumber, ...extra } = sure;
          const keep = customer && !customer._id && (!customer.panNumber || customer.panNumber === panNumber);
          form = (await applyPan(panNumber, extra)) || (keep ? { ...customer, panNumber } : { panNumber });
        } else setCustomer((c) => ({ ...newScanCustomer, nationality: 'Indian', ...sure, ...Object.fromEntries(Object.entries(c || {}).filter(([, v]) => v)) }));
      } else {
        const expired = sure.passportExpiryDate && pastExpiryMessage(sure.passportExpiryDate, 'Passport', billYmd());
        if (expired) {
          delete sure.passportExpiryDate;
          setExpiredMsgs([expired]);
        }
        setCustomer((c) => ({ ...newScanCustomer, panNumber: panInput && PAN_RE.test(panInput) ? panInput : '', ...sure, ...Object.fromEntries(Object.entries(c || {}).filter(([, v]) => v)) }));
        setKycMore(true);
      }
      // A sure reading never replaces what the form already has: a difference is shown instead.
      const same = (a, b) => String(a).slice(0, String(b).length).trim().toUpperCase() === String(b).trim().toUpperCase();
      Object.entries(sure).forEach(([key, value]) => {
        if (form[key] && !same(form[key], value)) items.push({ key, value, current: form[key] });
      });
      // A blank the form already holds needs no action.
      const open = items.filter((i) => i.value || !form[i.key]);
      setScanReview(open.length ? { docType, items: open } : null);
      if (open.length) toast(`Some ${docName} details need your check.`, { icon: '⚠️' });
      else if (docType === 'passport') toast.success(`Passport ${f.passportNumber} read and its check digits match. Add the issue date and place.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Scan failed');
    } finally {
      setScanning('');
    }
  };
  const dropReviewItem = (item) => setScanReview((r) => (r ? { ...r, items: r.items.filter((i) => i.key !== item.key) } : r));
  const acceptReviewItem = (item) => {
    dropReviewItem(item);
    if (item.key === 'panNumber') applyPan(item.value);
    else if (item.key === 'passportExpiryDate') pickExpiry(item.key, item.value, 'Passport');
    else if (ADDRESS_KEYS.includes(item.key)) {
      setCust({ [item.key]: item.value, residentialAddress: '' });
      if (item.key === 'state' && customer?.stateCode) toast('The state has changed. Check the GST state code too.', { icon: '⚠️' });
    }
    else setCust({ [item.key]: item.value });
  };
  const acceptAllReviewItems = (items) => items.forEach(acceptReviewItem);
  const dateVal = (v) => (v ? String(v).slice(0, 10) : '');
  // An expiry date already past cannot be picked: show the pop-up and clear the field.
  const pickExpiry = (field, value, docName) => {
    const msg = pastExpiryMessage(value, docName, billYmd());
    if (msg) {
      setCust({ [field]: '' });
      setExpiredMsgs([msg]);
    } else setCust({ [field]: value });
  };

  // Keyboard: Ctrl/Cmd+Enter issue, Ctrl/Cmd+S draft, Alt+N add currency, F2 jump to PAN.
  const actionsRef = useRef({});
  useEffect(() => {
    panRef.current?.focus();
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) actionsRef.current.issuePreview?.();
        else actionsRef.current.issue?.();
      } else if (mod && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        actionsRef.current.draft?.();
      } else if (e.altKey && (e.code === 'KeyN')) {
        e.preventDefault();
        actionsRef.current.addLine?.();
      } else if (e.altKey && e.code === 'KeyR') {
        e.preventDefault();
        actionsRef.current.repeat?.();
      } else if (e.key === 'F2') {
        e.preventDefault();
        panRef.current?.focus();
        panRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // What still stops this bill from being saved, checked as you type. Each entry names the field
  // to jump to, so the counter fixes it in place instead of reading an error and hunting for it.
  const problems = useMemo(() => {
    const p = [];
    if (!customer) {
      p.push({ id: 'bill-lookup', label: 'Customer (PAN, mobile or passport)' });
    } else {
      const c = customer;
      if (!PAN_RE.test(c.panNumber || '')) p.push({ id: 'kyc-pan', label: 'PAN', kyc: true });
      if (!String(c.fullName || '').trim()) p.push({ id: 'kyc-name', label: 'Name', kyc: true });
      if (c.mobile && !MOBILE_RE.test(String(c.mobile))) p.push({ id: 'kyc-mobile', label: 'Valid mobile (or leave it empty)', kyc: true });
      if (!c.residentialAddress && !String(c.city || '').trim()) p.push({ id: 'kyc-city', label: 'City', kyc: true });
      if (c.pinCode && (c.country || 'India') === 'India' && !PIN_RE.test(c.pinCode)) p.push({ id: 'kyc-pin', label: '6-digit PIN code', kyc: true });
      if (c.payerPan && !PAN_RE.test(c.payerPan)) p.push({ id: 'payer-pan', label: 'Payer PAN format', kyc: true });
      if (c.tcsExempt && !String(c.tcsExemptionRemarks || '').trim()) p.push({ id: 'kyc-tcs-remarks', label: 'TCS exemption remark', kyc: true });
      if (pastExpiryMessage(c.passportExpiryDate, 'Passport', billYmd())) p.push({ id: 'kyc-passport-expiry', label: 'Valid passport (expired)', kyc: true, expired: true });
      if (pastExpiryMessage(c.otherIdValidTill, c.otherIdType || 'ID', billYmd())) p.push({ id: 'kyc-other-id-expiry', label: `Valid ${c.otherIdType || 'ID'} (expired)`, kyc: true, expired: true });
    }
    if (!purposeCode && transactionType === 'Sale' && counterpartyType === 'public') p.push({ id: 'bill-purpose', label: 'Purpose' });
    if (!lines.some((l) => Number(l.foreignAmount) > 0)) p.push({ id: 'fe-amount-0', label: 'Currency amount' });
    return p;
  }, [customer, lines, late.date, purposeCode, transactionType, counterpartyType]);
  const invalid = (id) => showErrors && problems.some((x) => x.id === id);
  const goToProblem = (prob) => {
    if (!prob) return;
    if (prob.kyc && customer?._id && !editKyc) setEditKyc(true);
    if (['kyc-pin', 'payer-pan', 'kyc-tcs-remarks', 'kyc-passport-expiry', 'kyc-other-id-expiry'].includes(prob.id)) setKycMore(true);
    setTimeout(() => {
      const el = document.getElementById(prob.id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      focusField(el);
    }, 60);
  };

  // mode: 'next' = issue, print at once and start the next bill; 'preview' = open the PDF viewer.
  const handleCreateAndGenerate = async (issueImmediately = true, mode = 'preview') => {
    if (backdated) {
      const lateProblem = backdateProblem(latePolicy, late);
      if (lateProblem) {
        setLateErrors(true);
        document.querySelector('[data-testid="backdate-card"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return toast.error(lateProblem);
      }
    }
    if (problems.length) {
      setShowErrors(true);
      const expiredProb = problems.find((x) => x.expired);
      if (expiredProb) {
        goToProblem(expiredProb);
        setExpiredMsgs(expiredIdMessages(customer, billYmd()));
        return;
      }
      goToProblem(problems[0]);
      return toast.error(`Still needed: ${problems.map((x) => x.label).join(', ')}`);
    }
    const usable = lines.filter((l) => Number(l.foreignAmount) > 0);
    if (issueImmediately && stockShort.length) return toast.error(`Not enough stock: ${stockShort.join('; ')}`);

    setSubmitting(true);
    try {
      let customerId = customer._id;
      if (!customerId) {
        const cRes = await api.post('/customers', customer);
        customerId = cRes.data.customer._id;
        setCustomer(cRes.data.customer);
      } else {
        await api.put(`/customers/${customerId}`, customer);
      }

      const invRes = await api.post('/invoices', {
        customerId,
        transactionType,
        counterpartyType,
        lines: usable,
        ...header,
        riskCategory: customer.riskCategory,
        payment: paymentBody(),
        tourPackage,
        educationLoan,
        countryToVisit,
        purposeOfVisit,
        manualBillRef,
        placeOfSupply,
        descriptionOfService,
        paidByName: paidByName || customer.fullName,
        paidByPan: paidByPan || customer.panNumber,
        issueImmediately,
        formA2: { ...formA2, purposeCode, purposeDescription: purposeOfVisit },
        annexure: {
          currencyNotes: annexure.currencyNotes || usable.filter((l) => l.instrument === 'CN').map((l) => `${l.currency} ${l.foreignAmount}`).join(', '),
          travelCard: annexure.travelCard || usable.filter((l) => l.instrument === 'CARD').map((l) => `${l.currency} ${l.foreignAmount}`).join(', '),
          hospitalNameAddress: annexure.hospitalNameAddress,
          purposeCheckboxes: {
            leisureTravel: purposeCode === 'S0306',
            higherStudies: purposeCode === 'S0305',
            medicalTreatment: purposeCode === 'S0304',
            filmShooting: purposeCode === 'S1101',
            // Business travel and pilgrimage have no box of their own, so they print under Others.
            others: Boolean(annexure.othersSpecify) || ['S0301', 'S0303'].includes(purposeCode),
            othersSpecify: annexure.othersSpecify || (['S0301', 'S0303'].includes(purposeCode) ? purposeOfVisit : '')
          }
        },
        femaDeclaration: { paymentDetails: femaPayment },
        signatures: { customerSignature, authorisedSignatory },
        ...(backdated ? { backdate: late } : {})
      });

      const invoice = invRes.data.invoice;
      const pdfRes = await api.post(`/pdfs/generate/${invoice._id}`, { selectedForms });
      saveDefaults(DEFAULTS_KEY, { currency: usable[0].currency, instrument: usable[0].instrument });
      const doc = pdfRes.data.document;
      if (issueImmediately && mode === 'next') {
        toast.success(`Issued ${invoice.invoiceNumber}. Printing…`);
        printPdf(doc._id, () => document.getElementById('bill-lookup')?.focus()).catch(() => toast.error('Could not print automatically. Use Reprint above the form.'));
        onNext({ invoiceNumber: invoice.invoiceNumber, name: customer.fullName, total: invoice.totalInvoiceValue, doc });
        return;
      }
      toast.success(issueImmediately ? `Issued ${invoice.invoiceNumber}` : 'Saved draft and generated preview PDF');
      setPreviewDoc(doc);
      if (issueImmediately) api.get('/stock/balances', { params: { branchCode: branch } }).then((r) => setBalances(r.data.items || []));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create bill');
    } finally {
      setSubmitting(false);
    }
  };

  // A new line gets the next rated currency not already on the bill, with the cursor in it.
  const addLine = () => {
    if (!currencies.length) return;
    const used = new Set(lines.map((l) => l.currency));
    const c = currencies.find((x) => hasRate(x) && !used.has(x.code)) || currencies[0];
    setLines((prev) => [...prev, newLine(c)]);
    setTimeout(() => document.getElementById(`line-currency-${lines.length}`)?.focus(), 30);
  };
  actionsRef.current = {
    issue: () => !submitting && canIssue && handleCreateAndGenerate(true, 'next'),
    issuePreview: () => !submitting && canIssue && handleCreateAndGenerate(true, 'preview'),
    draft: () => !submitting && handleCreateAndGenerate(false),
    addLine,
    repeat: () => lastBill && customer?._id && repeatLastBill()
  };

  const sel = (value, onChange, options) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      {options.map((o) => (
        <option key={o.id ?? o} value={o.id ?? o}>{o.label ?? (o || 'Select')}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-6" onKeyDown={enterToAdvance}>
      <div>
        <h1 className="page-title">{backdated ? 'Back-dated Bill (late entry)' : 'Create New Bill'}</h1>
        <p className="text-xs text-slate-500">
          Buy or sell several currencies on one bill. Stock, GST and TCS are worked out as you type. Press Enter to move to the next field.
        </p>
      </div>

      {backdated && <BackdateCard policy={latePolicy} value={late} onChange={setLate} showErrors={lateErrors} />}

      {lastIssued && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900" data-testid="last-issued">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Issued <b>{lastIssued.invoiceNumber}</b> for {lastIssued.name} · {inr(lastIssued.total)}. Ready for the next customer.
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={() => printPdf(lastIssued.doc._id).catch(() => toast.error('Could not print'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs font-semibold hover:bg-emerald-100">
              <Printer className="w-3.5 h-3.5" /> Reprint
            </button>
            <button type="button" onClick={() => setPreviewDoc(lastIssued.doc)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs font-semibold hover:bg-emerald-100">
              <FileCheck2 className="w-3.5 h-3.5" /> Open PDF
            </button>
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-5">
          {/* Step 1: Customer KYC */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="step-title"><span className="step-num">1</span>Customer (pax) KYC</h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[14rem] basis-full sm:basis-auto">
                <input
                  id="bill-lookup"
                  ref={panRef}
                  type="text"
                  maxLength={40}
                  autoComplete="off"
                  value={panInput}
                  onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                  onKeyDown={onLookupKey}
                  onBlur={() => setTimeout(() => setMatches([]), 150)}
                  placeholder="PAN, mobile, passport or name"
                  className={`w-full px-3 h-10 text-sm border border-slate-200 rounded-xl font-mono uppercase ${invalid('bill-lookup') ? errCls : ''}`}
                  data-testid="customer-lookup"
                />
                {matches.length > 0 && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden" data-testid="customer-matches">
                    {matches.map((m, i) => (
                      <button key={m._id || 'new'} type="button" onMouseDown={(e) => e.preventDefault()}
                        onClick={() => (m._new ? startNewFromQuery() : selectCustomer(m))}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-3 ${i === activeMatch ? 'bg-teal-50' : 'hover:bg-slate-50'}`}>
                        {m._new ? (
                          <span className="inline-flex items-center gap-2 text-teal-800 font-medium"><UserPlus className="w-3.5 h-3.5" /> No match. Add a new customer with “{panInput}”</span>
                        ) : (
                          <>
                            <span className="font-medium text-slate-900 truncate">{m.fullName}</span>
                            <span className="font-mono text-slate-500 shrink-0">{m.panNumber} · {m.mobile || '—'}{m.passportNumber ? ` · ${m.passportNumber}` : ''}</span>
                          </>
                        )}
                      </button>
                    ))}
                    {!matches[0]?._new && (
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={startNewFromQuery}
                        className="w-full text-left px-3 py-2 text-xs border-t border-slate-100 text-teal-800 hover:bg-slate-50 inline-flex items-center gap-2">
                        <UserPlus className="w-3.5 h-3.5" /> New customer instead
                      </button>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => (PAN_RE.test(panInput) ? handlePanLookup() : matches[activeMatch] && !matches[activeMatch]._new ? selectCustomer(matches[activeMatch]) : panInput.trim().length >= 3 ? startNewFromQuery() : toast.error('Type a PAN, mobile, passport or name'))}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 h-10 whitespace-nowrap bg-navy-800 text-white text-sm font-semibold rounded-xl hover:bg-navy-700"
              >
                <Search className="w-4 h-4" />
                Find
              </button>
              {SCAN_DOCS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => startScan(d.id)}
                  disabled={Boolean(scanning)}
                  title={d.hint}
                  data-testid={`scan-${d.id}`}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 h-10 whitespace-nowrap bg-white border border-[#dfe5f3] text-navy-800 text-sm font-semibold rounded-xl hover:bg-navy-50 disabled:opacity-60"
                >
                  {scanning === d.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}
                  {scanning === d.id ? 'Reading…' : d.label}
                </button>
              ))}
              <input ref={scanInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleScan} data-testid="kyc-scan-input" />
            </div>
            <ScanReview review={scanReview} onUse={acceptReviewItem} onUseAll={acceptAllReviewItems} onSkip={dropReviewItem} onRescan={() => startScan(scanReview.docType)} />
            {lastBill && customer?._id && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-teal-50 border border-teal-100 px-3 py-2 text-xs text-teal-900">
                <span>
                  Last bill {lastBill.invoiceNumber || '(draft)'} on {new Date(lastBill.invoiceDate).toLocaleDateString('en-IN')}:{' '}
                  {lastBill.transactionType === 'Purchase' ? 'bought' : 'sold'} {(lastBill.items || []).map((i) => `${i.currency} ${Number(i.peAmount).toLocaleString('en-IN')}`).join(', ')}
                  {lastBill.countryToVisit ? `, ${lastBill.countryToVisit}` : ''}
                </span>
                <button type="button" onClick={repeatLastBill} data-testid="repeat-last-bill"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 text-white font-medium">
                  <Repeat2 className="w-3.5 h-3.5" /> Repeat at today&apos;s rates <kbd className="ml-1 text-[10px] opacity-70">Alt+R</kbd>
                </button>
              </div>
            )}

            {customer && customer._id && !editKyc && !kycIncomplete && (
              <div className="flex flex-wrap items-start justify-between gap-3 pt-2 border-t border-slate-100 text-sm" data-testid="kyc-summary">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1 text-xs">
                  <div><div className="text-slate-500">Name</div><div className="font-medium text-slate-900">{customer.fullName}</div></div>
                  <div><div className="text-slate-500">Mobile</div><div className="text-slate-800">{customer.mobile || '—'}</div></div>
                  <div><div className="text-slate-500">Passport</div><div className="text-slate-800">{customer.passportNumber || '—'}{customer.passportExpiryDate ? ` (till ${new Date(customer.passportExpiryDate).toLocaleDateString('en-IN')})` : ''}</div></div>
                  <div><div className="text-slate-500">Risk</div><div className="text-slate-800">{customer.riskCategory || 'LOW'}</div></div>
                  <div className="col-span-2 sm:col-span-4"><div className="text-slate-500">Address</div><div className="text-slate-800">{customer.residentialAddress || [customer.buildingFlat, customer.streetName, customer.city, customer.state, customer.pinCode].filter(Boolean).join(', ')}</div></div>
                </div>
                <button type="button" onClick={() => setEditKyc(true)} className="text-xs font-medium text-teal-700 hover:underline">Edit KYC</button>
              </div>
            )}
            {customer && (!customer._id || editKyc || kycIncomplete) && (
              <div className="space-y-4 pt-2 border-t border-slate-100 text-sm">
                {/* The fields a bill needs come first (mobile is optional); Enter walks name → mobile → city → country → amount. */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Field label="PAN *">
                    <input {...NO_AUTOFILL} id="kyc-pan" data-next="#kyc-name" maxLength={10} value={customer.panNumber || ''}
                      disabled={Boolean(customer._id)}
                      onChange={(e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); setCust({ panNumber: v }); if (PAN_RE.test(v)) checkPanExisting(v); }}
                      className={`${inputCls} font-mono uppercase disabled:bg-slate-50 ${invalid('kyc-pan') || (customer.panNumber?.length === 10 && !PAN_RE.test(customer.panNumber)) ? errCls : ''}`} placeholder="ABCDE1234F" />
                  </Field>
                  <Field label="Full name *"><input {...NO_AUTOFILL} id="kyc-name" data-next="#kyc-mobile" value={customer.fullName || ''} onChange={(e) => setCust({ fullName: e.target.value })} className={`${inputCls} ${invalid('kyc-name') ? errCls : ''}`} /></Field>
                  <Field label="Mobile (optional)">
                    <input {...NO_AUTOFILL} id="kyc-mobile" data-next="#kyc-city" inputMode="numeric" placeholder="10-digit mobile" value={customer.mobile || ''} onChange={(e) => setCust({ mobile: onlyMobileDigits(e.target.value) })}
                      className={`${inputCls} ${invalid('kyc-mobile') || (customer.mobile && !MOBILE_RE.test(String(customer.mobile))) ? errCls : ''}`} />
                    {customer.mobile && !MOBILE_RE.test(String(customer.mobile)) && <p className="mt-1 text-xs text-red-600">Enter a 10-digit mobile number, or leave it empty</p>}
                  </Field>
                  <Field label="City *"><input {...NO_AUTOFILL} id="kyc-city" data-next="#bill-country" value={customer.city || ''} onChange={(e) => setCust({ city: e.target.value, residentialAddress: '' })} className={`${inputCls} ${invalid('kyc-city') ? errCls : ''}`} /></Field>
                </div>
                {!customer._id && !kycMore && (
                  <button type="button" onClick={() => setKycMore(true)} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline" data-testid="kyc-more">
                    <ChevronDown className="w-3.5 h-3.5" /> More KYC: date of birth, full address, passport and other ID, payer, risk and TCS
                  </button>
                )}
                {(customer._id || kycMore) && (<>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Field label="Date of birth"><input type="date" max={todayYmd()} value={dateVal(customer.dateOfBirth)} onChange={(e) => setCust({ dateOfBirth: e.target.value })} className={inputCls} /></Field>
                  <Field label="Email"><input {...NO_AUTOFILL} value={customer.email || ''} onChange={(e) => setCust({ email: e.target.value })} className={inputCls} /></Field>
                  <Field label="Occupation"><input {...NO_AUTOFILL} value={customer.occupation || ''} onChange={(e) => setCust({ occupation: e.target.value })} className={inputCls} /></Field>
                  <Field label="Nationality"><input {...NO_AUTOFILL} value={customer.nationality || ''} onChange={(e) => setCust({ nationality: e.target.value })} className={inputCls} /></Field>
                </div>

                <div className="text-xs font-medium text-slate-500">Address</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field label="Building / flat"><input {...NO_AUTOFILL} value={customer.buildingFlat || ''} onChange={(e) => setCust({ buildingFlat: e.target.value, residentialAddress: '' })} className={inputCls} /></Field>
                  <Field label="Street"><input {...NO_AUTOFILL} value={customer.streetName || ''} onChange={(e) => setCust({ streetName: e.target.value, residentialAddress: '' })} className={inputCls} /></Field>
                  <Field label="Locality"><input {...NO_AUTOFILL} value={customer.location || ''} onChange={(e) => setCust({ location: e.target.value, residentialAddress: '' })} className={inputCls} /></Field>
                  {/* The home state and the GST state can differ, so neither one fills in the other. */}
                  <Field label="State"><StateSelect {...NO_AUTOFILL} data-testid="kyc-state" value={customer.state} foreign={!/^(india)?$/i.test((customer.country || '').trim())} onChange={(p) => setCust({ state: p.state, residentialAddress: '' })} className={inputCls} /></Field>
                  <Field label="PIN code"><input {...NO_AUTOFILL} id="kyc-pin" inputMode="numeric" maxLength={6} value={customer.pinCode || ''} onChange={(e) => setCust({ pinCode: e.target.value, residentialAddress: '' })} className={`${inputCls} ${customer.pinCode?.length >= 6 && (customer.country || 'India') === 'India' && !PIN_RE.test(customer.pinCode) ? errCls : ''}`} /></Field>
                  <Field label="Country"><input {...NO_AUTOFILL} value={customer.country || ''} onChange={(e) => setCust({ country: e.target.value, residentialAddress: '' })} className={inputCls} /></Field>
                  <Field label="GST state code"><StateCodeSelect {...NO_AUTOFILL} data-testid="kyc-state-code" value={customer.stateCode} foreign={!/^(india)?$/i.test((customer.country || '').trim())} onChange={(p) => setCust({ stateCode: p.stateCode })} className={inputCls} /></Field>
                  <Field label="GSTIN / UIN"><input {...NO_AUTOFILL} value={customer.gstinUin || ''} onChange={(e) => setCust({ gstinUin: e.target.value.toUpperCase() })} className={inputCls} /></Field>
                </div>

                <div className="text-xs font-medium text-slate-500">Passport and other ID</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Field label="Passport no."><input {...NO_AUTOFILL} value={customer.passportNumber || ''} onChange={(e) => setCust({ passportNumber: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} /></Field>
                  <Field label="Issued at"><input {...NO_AUTOFILL} value={customer.passportPlaceOfIssue || ''} onChange={(e) => setCust({ passportPlaceOfIssue: e.target.value })} className={inputCls} /></Field>
                  <Field label="Issue date"><input type="date" max={todayYmd()} value={dateVal(customer.passportIssueDate)} onChange={(e) => setCust({ passportIssueDate: e.target.value })} className={inputCls} /></Field>
                  <Field label="Expiry date"><input id="kyc-passport-expiry" data-testid="kyc-passport-expiry" type="date" min={billYmd()} value={dateVal(customer.passportExpiryDate)} onChange={(e) => pickExpiry('passportExpiryDate', e.target.value, 'Passport')} className={`${inputCls} ${invalid('kyc-passport-expiry') ? errCls : ''}`} /></Field>
                  <Field label="Other ID type">{sel(customer.otherIdType || '', (v) => setCust({ otherIdType: v }), ID_TYPES)}</Field>
                  <Field label="ID no."><input {...NO_AUTOFILL} value={customer.otherIdNumber || ''} onChange={(e) => setCust({ otherIdNumber: e.target.value.toUpperCase() })} className={inputCls} /></Field>
                  <Field label="Valid till"><input id="kyc-other-id-expiry" data-testid="kyc-other-id-expiry" type="date" min={billYmd()} value={dateVal(customer.otherIdValidTill)} onChange={(e) => pickExpiry('otherIdValidTill', e.target.value, customer.otherIdType || 'ID')} className={`${inputCls} ${invalid('kyc-other-id-expiry') ? errCls : ''}`} /></Field>
                  <Field label="Aadhaar–PAN seeding">
                    {sel(customer.aadhaarSeedingStatus || 'unknown', (v) => setCust({ aadhaarSeedingStatus: v }), [
                      { id: 'unknown', label: 'Not checked' },
                      { id: 'seeded', label: 'Seeded' },
                      { id: 'not_seeded', label: 'Not seeded' }
                    ])}
                  </Field>
                </div>

                <div className="text-xs font-medium text-slate-500">Payer, risk and TCS</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Field label="Payer name (if not self)"><input {...NO_AUTOFILL} value={customer.payerName || ''} onChange={(e) => setCust({ payerName: e.target.value })} className={inputCls} /></Field>
                  <Field label="Payer PAN (optional)">
                    <input {...NO_AUTOFILL}
                      id="payer-pan"
                      maxLength={10}
                      placeholder="ABCDE1234F"
                      value={customer.payerPan || ''}
                      onChange={(e) => setCust({ payerPan: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                      className={`${inputCls} font-mono ${customer.payerPan && !PAN_RE.test(customer.payerPan) ? 'border-red-400 bg-red-50' : ''}`}
                    />
                    {customer.payerPan && !PAN_RE.test(customer.payerPan) && (
                      <p className="mt-0.5 text-[11px] text-red-600">Use the format ABCDE1234F, or leave it empty if the pax pays.</p>
                    )}
                  </Field>
                  <Field label="Relation to pax"><input {...NO_AUTOFILL} value={customer.payerRelation || ''} onChange={(e) => setCust({ payerRelation: e.target.value })} className={inputCls} /></Field>
                  <Field label="Risk category">{sel(customer.riskCategory || 'LOW', (v) => setCust({ riskCategory: v }), ['LOW', 'MEDIUM', 'HIGH'])}</Field>
                  <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-1">
                    <input type="checkbox" checked={Boolean(customer.tcsExempt)} onChange={(e) => setCust({ tcsExempt: e.target.checked })} />
                    Govt. TCS exemption
                  </label>
                  {customer.tcsExempt && (
                    <Field label="Exemption remarks *" className="sm:col-span-3">
                      <input id="kyc-tcs-remarks" value={customer.tcsExemptionRemarks || ''} onChange={(e) => setCust({ tcsExemptionRemarks: e.target.value })} className={`${inputCls} ${invalid('kyc-tcs-remarks') ? errCls : ''}`} />
                    </Field>
                  )}
                </div>
                {customer.panNumber && customer.aadhaarSeedingStatus === 'not_seeded' && (
                  <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                    PAN is not linked to Aadhaar. An inoperative PAN may attract a higher TCS rate; check before issuing.
                  </p>
                )}
                </>)}
              </div>
            )}
          </div>

          {/* Step 2: Bill and currency lines */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="step-title"><span className="step-num">2</span>Bill and currencies</h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <Field label="Transaction type">{sel(transactionType, changeType, [{ id: 'Sale', label: 'Sale' }, { id: 'Purchase', label: 'Purchase' }])}</Field>
              <Field label="Dealing with">{sel(counterpartyType, setCounterpartyType, COUNTERPARTIES)}</Field>
              <Field label="Entity">{sel(header.entity, (v) => setHeader({ ...header, entity: v }), ['Individual', 'Corporate'])}</Field>
              <Field label="Branch">
                <input
                  disabled={user?.role !== 'admin'}
                  value={user?.role === 'admin' ? header.branchCode : user?.branchCode || ''}
                  onChange={(e) => setHeader({ ...header, branchCode: e.target.value.toUpperCase() })}
                  className={`${inputCls} disabled:bg-slate-50`}
                />
              </Field>
              <Field label="Purpose">
                <select id="bill-purpose" value={purposeCode} onChange={(e) => { setPurposeCode(e.target.value); setPurposeOfVisit(e.target.selectedOptions[0].dataset.label); }} className={`${inputCls} ${invalid('bill-purpose') ? errCls : ''}`}>
                  <option value="" data-label="">Select purpose</option>
                  <option value="S0301" data-label="Business Travel">S0301 Business travel</option>
                  <option value="S0303" data-label="Pilgrimage">S0303 Pilgrimage</option>
                  <option value="S0304" data-label="Medical Treatment">S0304 Medical treatment</option>
                  <option value="S0305" data-label="Education">S0305 Education</option>
                  <option value="S0306" data-label="Leisure Travel">S0306 Other / leisure travel</option>
                  <option value="S1101" data-label="Film Shooting">S1101 Film shooting</option>
                </select>
              </Field>
              <Field label="Country to visit">
                <input id="bill-country" data-next="#fe-amount-0" list="country-list" value={countryToVisit} onChange={(e) => setCountryToVisit(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter completes a partly typed country ("thai" → Thailand) before moving on.
                    if (e.key !== 'Enter' || !countryToVisit.trim()) return;
                    const q = countryToVisit.trim().toLowerCase();
                    const hit = COUNTRIES.find((c) => c.toLowerCase() === q) || COUNTRIES.find((c) => c.toLowerCase().startsWith(q));
                    if (hit) setCountryToVisit(hit);
                  }}
                  className={inputCls} placeholder="Type, then Enter" />
                <datalist id="country-list">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label="Date of travel"><input type="date" value={formA2.dateOfTravel} onChange={(e) => setFormA2({ ...formA2, dateOfTravel: e.target.value })} className={inputCls} /></Field>
              <Field label="Days abroad"><input type="number" min="1" value={formA2.durationDays} onChange={(e) => setFormA2({ ...formA2, durationDays: e.target.value })} className={inputCls} /></Field>
              <button type="button" onClick={() => setShowMore((v) => !v)} className="self-end inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 py-2">
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMore ? 'rotate-180' : ''}`} /> {showMore ? 'Fewer fields' : 'More fields (agent, lead, reference…)'}
              </button>
              {showMore && (<Field label="Marketing ref."><input value={header.marketingRef} onChange={(e) => setHeader({ ...header, marketingRef: e.target.value })} className={inputCls} /></Field>)}
              {showMore && (<Field label="Agent (if any)"><input value={header.agentName} onChange={(e) => setHeader({ ...header, agentName: e.target.value })} className={inputCls} /></Field>)}
              {showMore && (<Field label="Delivery person"><input value={header.deliveryPerson} onChange={(e) => setHeader({ ...header, deliveryPerson: e.target.value })} className={inputCls} /></Field>)}
              {showMore && (<Field label="Lead no."><input value={header.leadNo} onChange={(e) => setHeader({ ...header, leadNo: e.target.value })} className={inputCls} /></Field>)}
              {showMore && (<Field label="Reference"><input value={header.reference} onChange={(e) => setHeader({ ...header, reference: e.target.value })} className={inputCls} /></Field>)}
              {showMore && (<Field label="Remark"><input value={header.remark} onChange={(e) => setHeader({ ...header, remark: e.target.value })} className={inputCls} /></Field>)}
              {transactionType === 'Sale' && purposeCode === 'S0305' && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={educationLoan} onChange={(e) => setEducationLoan(e.target.checked)} />
                  Paid from an education loan
                </label>
              )}
              {transactionType === 'Sale' && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={tourPackage} onChange={(e) => setTourPackage(e.target.checked)} />
                  Overseas tour package
                </label>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm line-items">
                <thead>
                  <tr className="text-left text-[11px] font-medium text-slate-500 border-b border-slate-100">
                    <th className="pb-2 pr-2">Currency</th>
                    <th className="pb-2 pr-2">Type</th>
                    <th className="pb-2 pr-2">FE amount</th>
                    <th className="pb-2 pr-2">Rate</th>
                    <th className="pb-2 pr-2">Per</th>
                    <th className="pb-2 pr-2">Comm. %</th>
                    <th className="pb-2 pr-2 text-right">INR (or type ₹)</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, idx) => {
                    const stock = stockOf(l.currency, l.instrument);
                    const inrValue = (Number(l.foreignAmount || 0) * Number(l.rate || 0)) / (Number(l.per) || 1);
                    return (
                      <tr key={idx} className="align-top">
                        <td className="py-1.5 pr-2 w-28" data-label="Currency">
                          <CurrencyPicker id={`line-currency-${idx}`} data-next={`#fe-amount-${idx}`} currencies={currencies} value={l.currency} onChange={(code) => changeLineCurrency(idx, code)} className={inputCls} />
                          <div className={`text-[10px] mt-0.5 ${transactionType === 'Sale' && stock < Number(l.foreignAmount || 0) ? 'text-rose-600' : 'text-slate-400'}`}>
                            Stock {stock.toLocaleString('en-IN')}
                          </div>
                        </td>
                        <td className="py-1.5 pr-2 w-24" data-label="Type">
                          <select value={l.instrument} onChange={(e) => updateLine(idx, { instrument: e.target.value })} className={inputCls}>
                            {INSTRUMENTS.map((i) => (
                              <option key={i.id} value={i.id}>{i.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 pr-2" data-label="FE amount"><input id={`fe-amount-${idx}`} data-next={idx === lines.length - 1 ? '#issue-next' : `#fe-amount-${idx + 1}`} ref={idx === 0 ? firstAmountRef : undefined} type="number" min="0" step="0.01" value={l.foreignAmount} onFocus={(e) => e.target.select()} onChange={(e) => updateLine(idx, { foreignAmount: e.target.value })} className={`${inputCls} ${idx === 0 && invalid('fe-amount-0') ? errCls : ''}`} data-testid={`fe-amount-${idx}`} /></td>
                        <td className="py-1.5 pr-2" data-label="Rate"><input type="number" min="0" step="0.0001" value={l.rate} onFocus={(e) => e.target.select()} onChange={(e) => updateLine(idx, { rate: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-20" data-label="Per"><input type="number" min="1" value={l.per} onChange={(e) => updateLine(idx, { per: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-20" data-label="Comm. %"><input type="number" min="0" step="0.01" value={l.commissionPercent} onChange={(e) => updateLine(idx, { commissionPercent: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-32" data-label="INR">
                          <input type="number" min="0" step="1" title="Or type the rupee amount; the foreign amount is worked out in whole units"
                            value={inrValue ? Math.round(inrValue) : ''} onChange={(e) => setLineFromInr(idx, e.target.value)} data-testid={`inr-amount-${idx}`}
                            className={`${inputCls} text-right font-medium`} placeholder="₹" />
                        </td>
                        <td className="py-1.5 pt-3" data-cell="remove">
                          {lines.length > 1 && (
                            <button type="button" onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-rose-600" title="Remove line">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Add currency <kbd className="text-[10px] text-slate-400">Alt+N</kbd>
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-medium text-slate-500">
                {transactionType === 'Sale' ? 'Customer pays us by' : 'We pay the customer by'} (INR; leave blank if all cash)
              </div>
              <div className="flex flex-wrap gap-2">
                {[['cashInr', 'All cash'], ['cardInr', 'All card'], ['chequeInr', 'All cheque'], ['bankTransferInr', 'All bank transfer']].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => payAllBy(k)} aria-pressed={payMode === k}
                    className={`px-2.5 py-1 text-xs rounded-full border ${payMode === k ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{label}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                {[
                  ['cashInr', 'Cash'],
                  ['cardInr', 'Card'],
                  ['chequeInr', 'Cheque / DD'],
                  ['bankTransferInr', 'Bank transfer']
                ].map(([k, label]) => (
                  <Field key={k} label={label}>
                    <input type="number" min="0" value={payment[k]} onChange={(e) => { setPayMode(null); setPayment({ ...payment, [k]: e.target.value }); }} className={inputCls} />
                  </Field>
                ))}
              </div>
            </div>
          </div>

          {/* Step 3: Form A2, Annexure & FEMA Details */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <details className="group">
            <summary className="cursor-pointer list-none flex items-center justify-between">
              <h2 className="step-title"><span className="step-num">3</span><span>Form A2, Annexure &amp; FEMA details <span className="font-normal text-slate-500">(optional: filled in automatically)</span></span></h2>
              <ChevronDown className="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform" />
            </summary>
            <p className="text-xs text-slate-500 mt-2">
              Name, address, passport, purpose, currency amounts, payment and the FFMC certificate are taken from the bill. Fill these only for a remittance or when the customer gives ticket or bank details.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm mt-3">
              <input placeholder="Manual Bill Ref" value={manualBillRef} onChange={(e) => setManualBillRef(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
              <select
                value={placeOfSupply}
                onChange={(e) => setPlaceOfSupply(e.target.value.toUpperCase())}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white uppercase"
              >
                <option value="">Select State / Place of Supply</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st.toUpperCase()}>
                    {st}
                  </option>
                ))}
              </select>
              <input placeholder="Paid By Name" value={paidByName} onChange={(e) => setPaidByName(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
              <input placeholder="Paid By PAN" maxLength={10} value={paidByPan} onChange={(e) => setPaidByPan(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
              <select
                value={formA2.airways || ''}
                onChange={(e) => {
                  const airline = e.target.value;
                  setFormA2({
                    ...formA2,
                    airways: airline,
                    airlineTicketNo: airline && !formA2.airlineTicketNo ? `${airline} - ` : formA2.airlineTicketNo
                  });
                }}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white uppercase"
              >
                <option value="">Select Airways / Airline</option>
                {AIRWAYS_LIST.map((air) => (
                  <option key={air} value={air}>{air}</option>
                ))}
              </select>
              <input placeholder="Airline / Ticket No" value={formA2.airlineTicketNo} onChange={(e) => setFormA2({ ...formA2, airlineTicketNo: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
              <input placeholder="PNR No" aria-label="PNR No" maxLength={10} value={formA2.pnrNo} onChange={(e) => setFormA2({ ...formA2, pnrNo: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
              <input placeholder="Beneficiary Name" value={formA2.beneficiaryName} onChange={(e) => setFormA2({ ...formA2, beneficiaryName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Beneficiary Bank Name" value={formA2.bankName} onChange={(e) => setFormA2({ ...formA2, bankName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Account / IBAN No" value={formA2.accountIbanNo} onChange={(e) => setFormA2({ ...formA2, accountIbanNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="SWIFT / Sort Code" value={formA2.swiftOrSort} onChange={(e) => setFormA2({ ...formA2, swiftOrSort: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Beneficiary Address" value={formA2.beneficiaryAddress} onChange={(e) => setFormA2({ ...formA2, beneficiaryAddress: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Beneficiary Bank Address" value={formA2.bankAddress} onChange={(e) => setFormA2({ ...formA2, bankAddress: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Transit Code" value={formA2.transitCode} onChange={(e) => setFormA2({ ...formA2, transitCode: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="BSB Code" value={formA2.bsbCode} onChange={(e) => setFormA2({ ...formA2, bsbCode: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Remitter Name (blank = payer)" value={formA2.remitterName} onChange={(e) => setFormA2({ ...formA2, remitterName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Remitter's relationship to the traveller" value={formA2.relationship} onChange={(e) => setFormA2({ ...formA2, relationship: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <select value={formA2.underLrs} onChange={(e) => setFormA2({ ...formA2, underLrs: e.target.value })} aria-label="Whether under LRS" className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                <option value="Yes">Under LRS: Yes</option>
                <option value="No">Under LRS: No</option>
              </select>
              <input placeholder="Currency notes (Page 3; filled from lines if blank)" value={annexure.currencyNotes} onChange={(e) => setAnnexure({ ...annexure, currencyNotes: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Travel card (Page 3; filled from lines if blank)" value={annexure.travelCard} onChange={(e) => setAnnexure({ ...annexure, travelCard: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Cash Amount (FEMA)" value={femaPayment.cash} onChange={(e) => setFemaPayment({ ...femaPayment, cash: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Cheque / DD No" value={femaPayment.chequeDdNo} onChange={(e) => setFemaPayment({ ...femaPayment, chequeDdNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Bank Name & Branch" value={femaPayment.bankNameBranch} onChange={(e) => setFemaPayment({ ...femaPayment, bankNameBranch: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Credit/Debit Card No" value={femaPayment.cardNo} onChange={(e) => setFemaPayment({ ...femaPayment, cardNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Card Holder Name" value={femaPayment.cardHolderName} onChange={(e) => setFemaPayment({ ...femaPayment, cardHolderName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Bank Transfer From A/C" value={femaPayment.bankTransferFrom} onChange={(e) => setFemaPayment({ ...femaPayment, bankTransferFrom: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
            </div>
            </details>
          </div>

          {/* Step 4: Signatures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SignaturePad label="Customer Signature" value={customerSignature} onChange={setCustomerSignature} />
            <SignaturePad label="Authorised Signatory" value={authorisedSignatory} onChange={setAuthorisedSignatory} />
          </div>
        </div>

        {/* Live Summary */}
        <div className="space-y-4">
          <div id="bill-summary" className="relative overflow-hidden bg-white rounded-2xl border p-5 space-y-4 xl:sticky xl:top-24"><span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-navy-700 via-teal-500 to-saffron-500" />
            <h2 className="step-title"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />Live bill summary</h2>
            {previewError && <p className="text-xs text-rose-600">{previewError}</p>}
            {preview?.compliance?.blocks?.map((b) => (
              <p key={b} className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">{b}</p>
            ))}
            {preview?.compliance?.warnings?.map((w) => (
              <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">{w}</p>
            ))}
            {stockShort.length > 0 && (
              <p className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Not enough stock: {stockShort.join('; ')}</p>
            )}
            {preview ? (
              <div className="space-y-1.5 text-sm">
                {preview.items.map((i) => (
                  <div key={i.srNo} className="flex justify-between text-slate-600">
                    <span>{i.currency} {i.peAmount} {i.instrument !== 'CN' ? `(${i.instrument})` : ''} @ {i.rate}</span>
                    <span>{inr(i.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 border-t border-slate-100 font-medium text-slate-900">
                  <span>Currency value</span>
                  <span>{inr(preview.grossInr)}</span>
                </div>
                {preview.totalCommission > 0 && (
                  <div className="flex justify-between text-slate-600"><span>Commission</span><span>{inr(preview.totalCommission)}</span></div>
                )}
                <div className="flex justify-between text-xs text-slate-500">
                  <span>GST taxable value (Rule 32)</span>
                  <span>{inr(preview.gstTaxableValue)}</span>
                </div>
                {preview.taxes.map((t) => (
                  <div key={t.code} className="flex justify-between text-slate-600"><span>{t.name}</span><span>{inr(t.amount)}</span></div>
                ))}
                {transactionType === 'Sale' && (
                  <div className="flex justify-between text-slate-600">
                    <span title={`This PAN's sales earlier this year: ${inr(preview.tcs.priorAmountThisYear)}`}>
                      TCS {preview.tcs.exempt ? '(exempt)' : preview.tcs.rate ? `${preview.tcs.rate}%` : ''}
                    </span>
                    <span>{inr(preview.tcs.amount)}</span>
                  </div>
                )}
                {preview.tcs.amount > 0 && (
                  <p className="text-[11px] text-slate-500">
                    TCS on {inr(preview.tcs.taxableAmount)} above the yearly limit. Earlier sales to this PAN this year:{' '}
                    {inr(preview.tcs.priorAmountThisYear)}.
                  </p>
                )}
                {transactionType === 'Sale' && counterpartyType === 'public' && preview.usdEquivalent > 0 && preview.lrs?.limitUsd > 0 && (
                  <div className="text-[11px] text-slate-500" data-testid="lrs-usage">
                    <div className="flex justify-between">
                      <span>LRS used this year (with this bill)</span>
                      <span className="tabular-nums">
                        USD {Math.round(preview.lrs.priorUsdThisYear + preview.usdEquivalent).toLocaleString('en-IN')} of {Number(preview.lrs.limitUsd).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="h-1.5 mt-1 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-navy-800" style={{ width: `${Math.min(100, ((preview.lrs.priorUsdThisYear + preview.usdEquivalent) / preview.lrs.limitUsd) * 100)}%` }} />
                    </div>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-500"><span>Round off</span><span>{inr(preview.roundOff)}</span></div>
                <div className="mt-2 px-4 py-3.5 rounded-xl bg-gradient-to-br from-[#eef3ff] to-[#f7f9ff] ring-1 ring-[#e1e8f8] flex justify-between items-center">
                  <span className="font-semibold text-navy-800 text-[13px]">{transactionType === 'Sale' ? 'Customer pays' : 'We pay customer'}</span>
                  <span className="text-[22px] font-bold text-navy-800 tabular-nums tracking-tight">{inr(preview.totalInvoiceValue)}</span>
                </div>
              </div>
            ) : (
              <div className="empty-state !py-6"><div className="empty-icon"><Calculator className="w-5 h-5" /></div><div>Enter a currency amount to see totals.</div></div>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <div className="text-xs font-medium text-slate-500">Forms to print</div>
              {formOptions.map((opt) => {
                const checked = selectedForms.includes(opt.id);
                return (
                  <label key={opt.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedForms((prev) => (e.target.checked ? [...prev, opt.id] : prev.filter((id) => id !== opt.id)))
                      }
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>

            <div className="space-y-2 pt-2">
              {problems.length > 0 && (customer || preview) && (
                <div className={`text-[11px] rounded-lg px-3 py-2 ${showErrors ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-600'}`} data-testid="still-needed">
                  Still needed:{' '}
                  {problems.map((x, i) => (
                    <span key={x.id}>
                      {i > 0 && ', '}
                      <button type="button" onClick={() => goToProblem(x)} className="underline underline-offset-2 font-medium">{x.label}</button>
                    </span>
                  ))}
                </div>
              )}
              <button
                id="issue-next"
                type="button"
                disabled={submitting || !canIssue}
                title={canIssue ? 'Issues the bill, prints it and clears the screen for the next customer' : 'Fix the items in red, or save as a draft for a manager to issue'}
                onClick={() => handleCreateAndGenerate(true, 'next')}
                className="w-full h-11 bg-navy-800 hover:bg-navy-700 focus:ring-4 focus:ring-teal-200 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 disabled:opacity-60"
                data-testid="issue-print-next"
              >
                <Printer className="w-4 h-4" />
                {submitting ? 'Processing...' : 'Issue, print & next bill'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting || !canIssue}
                  onClick={() => handleCreateAndGenerate(true, 'preview')}
                  className="h-10 bg-white hover:bg-navy-50 text-navy-800 border border-[#dfe5f3] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  Issue &amp; preview
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreateAndGenerate(false)}
                  className="h-10 bg-white hover:bg-navy-50 text-navy-800 border border-[#dfe5f3] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save draft
                </button>
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-slate-500 pt-1" data-testid="shortcut-hint">
                <Keyboard className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>Enter next field · {MOD}+Enter issue, print &amp; next · {MOD}+Shift+Enter issue &amp; preview · {MOD}+S draft · Alt+N add currency · Alt+R repeat last bill · F2 new customer</span>
              </div>
              {previewDoc && (
                <button type="button" onClick={() => onNext(null)}
                  className="w-full py-2 text-sm font-medium rounded-lg border border-teal-200 text-teal-800 bg-teal-50 hover:bg-teal-100">
                  Start the next bill
                </button>
              )}
            </div>

            {previewDoc && (
              <button
                type="button"
                onClick={() => setPreviewDoc(previewDoc)}
                className="w-full py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5"
              >
                <FileCheck2 className="w-4 h-4" />
                Open PDF preview
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tablets and small laptops: the summary sits below the form, so keep the total in view. */}
      {preview && (
        <div className="xl:hidden sticky bottom-0 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-white/85 backdrop-blur-xl border-t border-[#e8ecf5] shadow-[0_-8px_24px_-12px_rgba(27,37,89,0.2)] flex items-center justify-between gap-3">
          <div className="text-sm">
            <span className="text-slate-500">{transactionType === 'Sale' ? 'Customer pays' : 'We pay customer'} </span>
            <span className="font-bold text-navy-800 text-lg">{inr(preview.totalInvoiceValue)}</span>
            {preview.compliance?.blocks?.length > 0 && <span className="ml-2 text-xs font-medium text-rose-700">{preview.compliance.blocks.length} problem(s) to fix</span>}
          </div>
          <button type="button" onClick={() => document.getElementById('bill-summary')?.scrollIntoView({ behavior: 'smooth' })}
            className="h-10 px-4 text-sm font-semibold rounded-xl bg-navy-800 hover:bg-navy-700 text-white">
            Review and issue
          </button>
        </div>
      )}

      {previewDoc && (
        <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />
      )}
      <ExpiredIdDialog messages={expiredMsgs} onClose={() => setExpiredMsgs([])} />
    </div>
  );
}
