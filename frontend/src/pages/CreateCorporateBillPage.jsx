import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Plus, Trash2, Send, Save, FileCheck2, Search, Edit3, Info, Calculator, Printer, CheckCircle2, Repeat2, ChevronDown, Keyboard, Clock } from 'lucide-react';
import api from '../api/client';
import CurrencyPicker from '../components/CurrencyPicker';
import SignaturePad from '../components/SignaturePad';
import PdfPreviewModal from '../components/PdfPreviewModal';
import { useAuth } from '../context/AuthContext';
import BackdateCard, { useBackdatePolicy, backdateProblem } from '../components/BackdateCard';
import { PartyFormModal, partyTypeShort, BULK_TYPES, bulkTypeOf, bulkTypeFor } from './CorporatePartiesPage';
import { enterToAdvance, focusField, loadDefaults, saveDefaults, printPdf } from '../utils/billSpeed';

const DEFAULTS_KEY = 'corporateBillDefaults';
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';
const hasRate = (c) => Number(c.sellRate) > 0 || Number(c.buyRate) > 0 || Number(c.exchangeRate) > 0;

const INSTRUMENTS = [
  { id: 'CN', label: 'CN' },
  { id: 'CARD', label: 'Card' },
  { id: 'TC', label: 'TC' }
];
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const Field = ({ label, children, className = '' }) => (
  <div className={className}>
    <label className="block text-[11px] text-slate-500 mb-0.5">{label}</label>
    {children}
  </div>
);
const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg';

// "Issue, print & next" starts a fresh bill in place and keeps the one just issued at hand.
// With `backdated`, the same screen makes a back-dated bill (late entry): admin-only, with a date and a reason.
export default function CreateCorporateBillPage({ backdated = false }) {
  const [run, setRun] = useState({ n: 0, last: null });
  return <CorporateBillForm key={run.n} backdated={backdated} lastIssued={run.last} onNext={(last = null) => { window.scrollTo({ top: 0 }); setRun((r) => ({ n: r.n + 1, last })); }} />;
}

function CorporateBillForm({ lastIssued, onNext, backdated = false }) {
  const { user, can } = useAuth();
  const { policy: latePolicy } = useBackdatePolicy(backdated);
  const [late, setLate] = useState({ date: '', time: '', reason: '' });
  const [lateErrors, setLateErrors] = useState(false);
  const [searchParams] = useSearchParams();
  const defaults = useRef(loadDefaults(DEFAULTS_KEY)).current;
  const [recent, setRecent] = useState([]); // latest bill per party, newest first
  const [activeMatch, setActiveMatch] = useState(0);
  const [showMore, setShowMore] = useState(false);
  // How the party pays. Defaults to the last mode used here (NEFT/RTGS the first time) and follows the total.
  const [payMode, setPayMode] = useState(defaults.payMode === undefined ? 'bankTransferInr' : defaults.payMode);
  const searchRef = useRef(null);
  const [parties, setParties] = useState([]);
  const [party, setParty] = useState(null);
  const [partyQuery, setPartyQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [partyModal, setPartyModal] = useState(null); // {} new, party edit

  const [currencies, setCurrencies] = useState([]);
  const [balances, setBalances] = useState([]);
  const [bulkType, setBulkType] = useState(() => (BULK_TYPES.some((t) => t.id === defaults.bulkType) ? defaults.bulkType : 'sale_ffmc'));
  const bulk = bulkTypeOf(bulkType);
  const transactionType = bulk.transactionType;
  const [lines, setLines] = useState([]);
  // A normal bill is dated now by the server. An earlier day only through the back-dated bill screen.
  const [manualBillRef, setManualBillRef] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [header, setHeader] = useState({ marketingRef: '', deliveryPerson: '', reference: '', remark: '', branchCode: user?.branchCode || '' });
  const [payment, setPayment] = useState({ cashInr: '', cardInr: '', chequeInr: '', bankTransferInr: '' });
  const [eref, setEref] = useState({ receiptNo: '', bank: '', chqNo: '', chqDt: '' });
  const [customerSignature, setCustomerSignature] = useState('');
  const [authorisedSignatory, setAuthorisedSignatory] = useState('');

  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [canIssue, setCanIssue] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [issued, setIssued] = useState(null);

  const branch = (user?.role === 'admin' ? header.branchCode : user?.branchCode) || '';
  const isSale = transactionType === 'Sale';
  const paymentBody = () => Object.fromEntries(Object.entries(payment).map(([k, v]) => [k, Number(v || 0)]));

  useEffect(() => {
    api.get('/currencies').then((r) => {
      const curr = (r.data.items || []).filter((c) => c.isActive !== false);
      setCurrencies(curr);
      const start = curr.find((c) => c.code === defaults.currency) || curr.find((c) => c.code === 'USD') || curr[0];
      if (start) setLines([newLine(start, transactionType)]);
    });
    // Parties billed lately go to the top of the picker, with their last bill ready to repeat.
    api.get('/invoices', { params: { billKind: 'bill_of_supply', limit: 60 } }).then((r) => {
      const seen = new Set();
      setRecent((r.data.items || []).filter((inv) => {
        const id = String(inv.partyId?._id || inv.partyId || '');
        if (!id || seen.has(id) || inv.status === 'cancelled') return false;
        seen.add(id);
        return true;
      }));
    }).catch(() => {});
    api.get('/corporate-parties', { params: { active: 'true' } }).then((r) => {
      const items = r.data.items || [];
      setParties(items);
      const pre = searchParams.get('party');
      if (pre) {
        const found = items.find((p) => p._id === pre);
        if (found) {
          fitBulkTypeTo(found);
          pickParty(found);
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.get('/stock/balances', { params: { branchCode: branch } }).then((r) => setBalances(r.data.items || [])).catch(() => {});
  }, [branch]);

  const defaultRate = (c, type) => (type === 'Sale' ? c.sellRate : c.buyRate) || c.exchangeRate || 0;
  function newLine(c, type = transactionType) {
    return { currency: c.code, instrument: 'CN', foreignAmount: '', rate: defaultRate(c, type), per: c.per || 1, commissionPercent: 0 };
  }
  const updateLine = (idx, patch) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const changeLineCurrency = (idx, code) => {
    const c = currencies.find((x) => x.code === code);
    if (c) updateLine(idx, { currency: code, rate: defaultRate(c, transactionType), per: c.per || 1 });
  };
  // A new transaction type: rates follow the direction, and a party of the wrong kind is dropped.
  const changeBulkType = (id) => {
    const next = bulkTypeOf(id);
    setBulkType(id);
    if (party && !next.partyTypes.includes(party.partyType)) {
      setParty(null);
      setPickerOpen(true);
      setTimeout(() => searchRef.current?.focus(), 30);
    }
    if (next.transactionType === transactionType) return;
    const type = next.transactionType;
    setLines((prev) => prev.map((l) => {
      const c = currencies.find((x) => x.code === l.currency);
      return c ? { ...l, rate: defaultRate(c, type) } : l;
    }));
  };
  const stockOf = (code, instrument) =>
    balances.find((b) => b.currencyCode === code && b.instrument === instrument && b.branchCode === branch)?.balance ?? 0;
  const stockShort = useMemo(() => {
    if (backdated || !isSale) return [];
    const need = {};
    lines.forEach((l) => {
      const k = `${l.currency}|${l.instrument}`;
      need[k] = (need[k] || 0) + Number(l.foreignAmount || 0);
    });
    return Object.entries(need)
      .filter(([k, q]) => q > stockOf(...k.split('|')))
      .map(([k, q]) => `${k.replace('|', ' ')}: need ${q}, have ${stockOf(...k.split('|'))}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, balances, isSale, branch]);

  // Keep the transaction type in step with a party picked from elsewhere (the party list, or one just added).
  function fitBulkTypeTo(p) {
    setBulkType((cur) => (bulkTypeOf(cur).partyTypes.includes(p.partyType)
      ? cur
      : (BULK_TYPES.find((t) => t.transactionType === bulkTypeOf(cur).transactionType && t.partyTypes.includes(p.partyType))
        || BULK_TYPES.find((t) => t.partyTypes.includes(p.partyType)))?.id || cur));
  }
  function pickParty(p) {
    setParty(p);
    setPartyQuery('');
    setPickerOpen(false);
    setPlaceOfSupply([p.stateCode, p.state].filter(Boolean).join(' ').toUpperCase());
    setTimeout(() => focusField(document.getElementById('corp-fe-0')), 50);
  }
  const recentIds = useMemo(() => recent.map((inv) => String(inv.partyId?._id || inv.partyId)), [recent]);
  const lastBillOf = (p) => p && recent.find((inv) => String(inv.partyId?._id || inv.partyId) === String(p._id));
  const matches = useMemo(() => {
    const q = partyQuery.trim().toLowerCase();
    const rank = (p) => {
      const i = recentIds.indexOf(String(p._id));
      return i === -1 ? Infinity : i;
    };
    return parties
      .filter((p) => bulk.partyTypes.includes(p.partyType))
      .filter((p) => !q || [p.partyName, p.partyCode, p.gstinUin, p.panNumber, p.city].some((v) => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 8);
  }, [parties, partyQuery, recentIds, bulk]);
  useEffect(() => setActiveMatch(0), [partyQuery]);
  const onPartyKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveMatch((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveMatch((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (matches[activeMatch]) pickParty(matches[activeMatch]);
      else setPartyModal({ partyName: partyQuery.toUpperCase(), partyType: newPartyType });
    } else if (e.key === 'Escape' && party) {
      setPickerOpen(false);
    }
  };

  // Copy this party's last bill: same type, currencies and amounts, at TODAY's rates, same payment mode.
  const repeatLast = () => {
    const b = lastBillOf(party);
    if (!b) return;
    const type = b.transactionType === 'Purchase' ? 'Purchase' : 'Sale';
    setBulkType(b.bulkType || bulkTypeFor(type, party.partyType) || bulkType);
    setLines((b.items || []).map((i) => {
      const c = currencies.find((x) => x.code === i.currency);
      return { currency: i.currency, instrument: i.instrument || 'CN', foreignAmount: i.peAmount, rate: c ? defaultRate(c, type) : i.rate, per: i.per || 1, commissionPercent: i.commissionPercent || 0 };
    }));
    const paid = Object.entries(b.payment || {}).filter(([k, v]) => k.endsWith('Inr') && Number(v) > 0);
    if (paid.length === 1) setPayMode(paid[0][0]);
    toast.success(`Copied ${b.invoiceNumber || 'the last bill'} at today's rates. Check the rate and amounts.`);
    setTimeout(() => focusField(document.getElementById('corp-fe-0')), 50);
  };

  // Server works out the totals, so the screen always matches the saved bill.
  const timer = useRef(null);
  useEffect(() => {
    const usable = lines.filter((l) => Number(l.foreignAmount) > 0 && Number(l.rate) > 0);
    if (!party || !usable.length) {
      setPreview(null);
      return;
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const { data } = await api.post('/invoices/preview', {
          partyId: party._id,
          transactionType,
          bulkType,
          lines: usable,
          ...(backdated && late.date ? { backdate: { date: late.date, time: late.time } } : {}),
          branchCode: header.branchCode,
          placeOfSupply,
          payment: paymentBody()
        });
        setPreview(data.bill);
        setCanIssue(data.canIssue !== false);
        setPreviewError('');
      } catch (err) {
        setPreviewError(err.response?.data?.message || 'Could not calculate totals');
      }
    }, 300);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, transactionType, party?._id, header.branchCode, payment, late.date, late.time, placeOfSupply]);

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

  const addLine = () => {
    if (!currencies.length) return;
    const used = new Set(lines.map((l) => l.currency));
    const c = currencies.find((x) => hasRate(x) && !used.has(x.code)) || currencies[0];
    setLines((prev) => [...prev, newLine(c)]);
    setTimeout(() => document.getElementById(`corp-currency-${lines.length}`)?.focus(), 30);
  };

  // mode: 'next' = issue, print at once and start the next bill; 'preview' = open the PDF viewer.
  const submit = async (issueImmediately, mode = 'preview') => {
    if (!party) {
      setPickerOpen(true);
      setTimeout(() => searchRef.current?.focus(), 30);
      return toast.error('Choose the party you are billing');
    }
    const usable = lines.filter((l) => Number(l.foreignAmount) > 0);
    if (!usable.length) {
      focusField(document.getElementById('corp-fe-0'));
      return toast.error('Add at least one currency line with an amount');
    }
    if (backdated) {
      const lateProblem = backdateProblem(latePolicy, late);
      if (lateProblem) {
        setLateErrors(true);
        document.querySelector('[data-testid="backdate-card"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return toast.error(lateProblem);
      }
    }
    if (issueImmediately && stockShort.length) return toast.error(`Not enough stock: ${stockShort.join('; ')}`);
    setSubmitting(true);
    try {
      const { data } = await api.post('/invoices', {
        partyId: party._id,
        transactionType,
        bulkType,
        lines: usable,
        ...(backdated ? { backdate: late } : {}),
        manualBillRef,
        placeOfSupply,
        descriptionOfService: 'Foreign Exchange Services',
        ...header,
        payment: paymentBody(),
        electronicReference: { ...eref, amount: preview?.totalInvoiceValue || 0 },
        signatures: { customerSignature, authorisedSignatory },
        issueImmediately
      });
      const inv = data.invoice;
      const pdf = await api.post(`/pdfs/generate/${inv._id}`, { selectedForms: ['bos'] });
      saveDefaults(DEFAULTS_KEY, { currency: usable[0].currency, payMode, bulkType });
      if (issueImmediately && mode === 'next') {
        toast.success(`Issued ${inv.invoiceNumber}. Printing…`);
        printPdf(pdf.data.document._id, () => searchRef.current?.focus()).catch(() => toast.error('Could not print automatically. Use Reprint above the form.'));
        onNext({ invoiceNumber: inv.invoiceNumber, name: party.partyName, total: inv.totalInvoiceValue, doc: pdf.data.document });
        return;
      }
      setIssued(inv);
      setPreviewDoc(pdf.data.document);
      toast.success(issueImmediately ? `Issued ${inv.invoiceNumber}` : 'Draft saved');
      if (issueImmediately) api.get('/stock/balances', { params: { branchCode: branch } }).then((r) => setBalances(r.data.items || []));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save the bill', { duration: 6000 });
    } finally {
      setSubmitting(false);
    }
  };

  const actionsRef = useRef({});
  actionsRef.current = {
    issue: () => !submitting && canIssue && submit(true, 'next'),
    issuePreview: () => !submitting && canIssue && submit(true, 'preview'),
    draft: () => !submitting && submit(false),
    addLine,
    repeat: () => party && repeatLast(),
    findParty: () => {
      setPickerOpen(true);
      setTimeout(() => searchRef.current?.focus(), 30);
    }
  };
  // Keyboard: Ctrl/Cmd+Enter issue, print & next; +Shift issue & preview; Ctrl/Cmd+S draft;
  // Alt+N add currency; Alt+R repeat the party's last bill; F2 pick another party.
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const a = actionsRef.current;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) a.issuePreview();
        else a.issue();
      } else if (mod && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        a.draft();
      } else if (e.altKey && e.code === 'KeyN') {
        e.preventDefault();
        a.addLine();
      } else if (e.altKey && e.code === 'KeyR') {
        e.preventDefault();
        a.repeat();
      } else if (e.key === 'F2') {
        e.preventDefault();
        a.findParty();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const partyLast = lastBillOf(party);
  const recentParties = recentIds.map((id) => parties.find((p) => String(p._id) === id)).filter((p) => p && bulk.partyTypes.includes(p.partyType)).slice(0, 6);
  // The "New …" buttons offer only the kinds of party this transaction type is with.
  const NEW_LABELS = { AD_CAT_I: 'New bank', FFMC: 'New FFMC / AD', RMC: 'New RMC', FRANCHISEE: 'New franchisee', CORPORATE: 'New individual / corporate', FOREIGN_CORRESPONDENT: 'New foreign correspondent' };
  const newButtons = bulk.partyTypes.filter((t) => NEW_LABELS[t]);
  const newPartyType = bulk.partyTypes.find((t) => t !== 'AD_CAT_I') || bulk.partyTypes[0];

  return (
    <div className="space-y-6" onKeyDown={enterToAdvance}>
      {lastIssued && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900" data-testid="last-issued">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Issued <b>{lastIssued.invoiceNumber}</b> to {lastIssued.name} · {inr(lastIssued.total)}. Ready for the next bill.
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{backdated ? 'Back-dated Bulk Purchase / Sale (late entry)' : isSale ? 'New Bulk Sale' : 'New Bulk Purchase'}</h1>
          <p className="text-xs text-slate-500">
            Currency bought or sold in bulk with banks, FFMCs/ADs, RMCs, franchisees, foreign correspondents or individuals/corporates. Prints as a Purchase Memo or Sell Memo. Trades between licensed dealers are GST-exempt; with an individual or corporate, GST applies.
          </p>
        </div>
        <Link to="/corporate/bills" className="text-xs font-medium text-teal-700 hover:underline">All bulk bills →</Link>
      </div>

      {backdated && <BackdateCard policy={latePolicy} value={late} onChange={setLate} showErrors={lateErrors} />}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-5">
          {/* 1. Party */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="step-title"><span className="step-num">1</span>Transaction and party</h2>
              <span className="flex items-center gap-3">
                {newButtons.map((t) => (
                  <button key={t} type="button" onClick={() => setPartyModal({ partyType: t })} className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline" data-testid={`new-party-${t}`}>
                    <Plus className="w-3.5 h-3.5" /> {NEW_LABELS[t]}
                  </button>
                ))}
              </span>
            </div>
            <div className="max-w-sm text-sm">
              <Field label="Transaction type">
                <select value={bulkType} onChange={(e) => changeBulkType(e.target.value)} className={inputCls} data-testid="corp-type">
                  {BULK_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </Field>
            </div>
            {!party || pickerOpen ? (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-[1.1rem] -translate-y-1/2" />
                <input
                  ref={searchRef}
                  autoFocus
                  value={partyQuery}
                  onChange={(e) => setPartyQuery(e.target.value)}
                  onKeyDown={onPartyKey}
                  placeholder={`Search ${bulk.partyTypes.map((t) => partyTypeShort(t)).join(' / ')} by name, code, GSTIN or PAN… (↑↓ then Enter)`}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
                  data-testid="party-search"
                />
                {recentParties.length > 0 && !partyQuery && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="recent-parties">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Clock className="w-3 h-3" /> Recent:</span>
                    {recentParties.map((p) => (
                      <button key={p._id} type="button" onClick={() => pickParty(p)}
                        className="px-2.5 py-1 text-xs rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-teal-50 hover:border-teal-200 max-w-[16rem] truncate">
                        {p.partyName}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 border border-slate-100 rounded-lg divide-y divide-[#eef1f7] max-h-72 overflow-y-auto">
                  {matches.length === 0 && (
                    <div className="px-3 py-4 text-xs text-slate-500">
                      No party found. <button type="button" className="text-teal-700 font-medium hover:underline" onClick={() => setPartyModal({ partyName: partyQuery.toUpperCase(), partyType: newPartyType })}>Add “{partyQuery || 'new party'}”</button>
                    </div>
                  )}
                  {matches.map((p, i) => (
                    <button key={p._id} type="button" onClick={() => pickParty(p)} onMouseEnter={() => setActiveMatch(i)}
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-3 ${i === activeMatch ? 'bg-teal-50' : 'hover:bg-teal-50/60'}`}>
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0"><Building2 className="w-4 h-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 truncate">{p.partyName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{p.partyCode} · {p.gstinUin || p.panNumber || 'no GSTIN'} · {partyTypeShort(p.partyType)}</div>
                      </div>
                      {recentIds.includes(String(p._id)) && <span className="text-[10px] text-slate-400 shrink-0">recent</span>}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-3 text-sm" data-testid="party-summary">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 text-xs flex-1">
                  <div className="col-span-2"><div className="text-slate-500">Party name</div><div className="font-semibold text-slate-900">{party.partyName}</div></div>
                  <div><div className="text-slate-500">Code / type</div><div className="text-slate-800 font-mono">{party.partyCode} · {partyTypeShort(party.partyType)}</div></div>
                  <div><div className="text-slate-500">PAN</div><div className="text-slate-800 font-mono">{party.panNumber || '—'}</div></div>
                  <div><div className="text-slate-500">GSTIN / UIN</div><div className="text-slate-800 font-mono">{party.gstinUin || '—'}</div></div>
                  <div><div className="text-slate-500">State code</div><div className="text-slate-800">{party.stateCode || '—'}</div></div>
                  <div><div className="text-slate-500">Contact</div><div className="text-slate-800">{party.contactNo || '—'}</div></div>
                  <div><div className="text-slate-500">RBI licence</div><div className="text-slate-800">{party.rbiLicenseNo || '—'}</div></div>
                  <div className="col-span-2 sm:col-span-4"><div className="text-slate-500">Address</div><div className="text-slate-800">{[party.address, party.city, party.state, party.pinCode].filter(Boolean).join(', ')}</div></div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <button type="button" onClick={() => actionsRef.current.findParty()} className="text-xs font-medium text-teal-700 hover:underline">Change party <kbd className="text-[10px] text-slate-400">F2</kbd></button>
                  <button type="button" onClick={() => setPartyModal(party)} className="text-xs font-medium text-slate-600 hover:underline inline-flex items-center gap-1"><Edit3 className="w-3 h-3" /> Edit</button>
                </div>
              </div>
            )}
            {party && !pickerOpen && partyLast && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-teal-50 border border-teal-100 px-3 py-2 text-xs text-teal-900" data-testid="corp-last-bill">
                <span>
                  Last bill {partyLast.invoiceNumber || '(draft)'} on {new Date(partyLast.invoiceDate).toLocaleDateString('en-IN')}:{' '}
                  {partyLast.transactionType === 'Purchase' ? 'bought' : 'sold'} {(partyLast.items || []).map((i) => `${i.currency} ${Number(i.peAmount).toLocaleString('en-IN')} @ ${i.rate}`).join(', ')}
                </span>
                <button type="button" onClick={repeatLast} data-testid="corp-repeat"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 text-white font-medium">
                  <Repeat2 className="w-3.5 h-3.5" /> Repeat at today&apos;s rates <kbd className="ml-1 text-[10px] opacity-70">Alt+R</kbd>
                </button>
              </div>
            )}
          </div>

          {/* 2. Bill and currencies */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="step-title"><span className="step-num">2</span>Bill and currencies</h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <Field label="Date of invoice">
                {backdated ? (
                  <input readOnly value={late.date || 'Choose above'} className={`${inputCls} bg-amber-50 text-amber-900`} title="Set in the late-entry block above" />
                ) : (
                  <input readOnly value={new Date().toLocaleDateString('en-IN')} className={`${inputCls} bg-slate-50`}
                    title={can('invoice.backdate') ? 'Bills are dated today. For an earlier day use Back-dated bills.' : 'Bills are dated today'} />
                )}
              </Field>
              <Field label="Manual bill ref."><input value={manualBillRef} onChange={(e) => setManualBillRef(e.target.value.toUpperCase())} className={`${inputCls} uppercase`} /></Field>
              <Field label="Branch">
                <input disabled={user?.role !== 'admin'} value={user?.role === 'admin' ? header.branchCode : user?.branchCode || ''}
                  onChange={(e) => setHeader({ ...header, branchCode: e.target.value.toUpperCase() })} className={`${inputCls} disabled:bg-slate-50`} />
              </Field>
              <Field label="Place of supply"><input value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value.toUpperCase())} className={`${inputCls} uppercase`} placeholder="e.g. 19 WEST BENGAL" /></Field>
              <button type="button" onClick={() => setShowMore((v) => !v)} className="self-end inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 py-2 sm:col-span-3 justify-self-start">
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMore ? 'rotate-180' : ''}`} /> {showMore ? 'Fewer fields' : 'More fields (marketing ref., delivery person, reference, remark)'}
              </button>
              {showMore && (<>
              <Field label="Marketing ref."><input value={header.marketingRef} onChange={(e) => setHeader({ ...header, marketingRef: e.target.value })} className={inputCls} /></Field>
              <Field label="Delivery person"><input value={header.deliveryPerson} onChange={(e) => setHeader({ ...header, deliveryPerson: e.target.value })} className={inputCls} /></Field>
              <Field label="Reference"><input value={header.reference} onChange={(e) => setHeader({ ...header, reference: e.target.value })} className={inputCls} /></Field>
              <Field label="Remark" className="sm:col-span-4"><input value={header.remark} onChange={(e) => setHeader({ ...header, remark: e.target.value })} className={inputCls} placeholder="Printed on the bill" /></Field>
              </>)}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm line-items">
                <thead>
                  <tr className="text-left text-[11px] font-medium text-slate-500 border-b border-slate-100">
                    <th className="pb-2 pr-2">Currency</th>
                    <th className="pb-2 pr-2">EX</th>
                    <th className="pb-2 pr-2">FE amount</th>
                    <th className="pb-2 pr-2">Rate</th>
                    <th className="pb-2 pr-2">Per</th>
                    <th className="pb-2 pr-2">Comm. %</th>
                    <th className="pb-2 pr-2 text-right">Amount (₹)</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, idx) => {
                    const stock = stockOf(l.currency, l.instrument);
                    const amount = (Number(l.foreignAmount || 0) * Number(l.rate || 0)) / (Number(l.per) || 1);
                    return (
                      <tr key={idx} className="align-top">
                        <td className="py-1.5 pr-2 w-28" data-label="Currency">
                          <CurrencyPicker id={`corp-currency-${idx}`} data-next={`#corp-fe-${idx}`} currencies={currencies} value={l.currency} onChange={(code) => changeLineCurrency(idx, code)} className={inputCls} />
                          <div className={`text-[10px] mt-0.5 ${isSale && stock < Number(l.foreignAmount || 0) ? 'text-rose-600' : 'text-slate-400'}`}>Stock {stock.toLocaleString('en-IN')}</div>
                        </td>
                        <td className="py-1.5 pr-2 w-28" data-label="EX">
                          <select value={l.instrument} onChange={(e) => updateLine(idx, { instrument: e.target.value })} className={inputCls}>
                            {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                          </select>
                        </td>
                        <td className="py-1.5 pr-2" data-label="FE amount"><input id={`corp-fe-${idx}`} data-next={`#corp-rate-${idx}`} type="number" min="0" step="0.01" value={l.foreignAmount} onFocus={(e) => e.target.select()} onChange={(e) => updateLine(idx, { foreignAmount: e.target.value })} className={inputCls} data-testid={`corp-fe-${idx}`} /></td>
                        <td className="py-1.5 pr-2" data-label="Rate"><input id={`corp-rate-${idx}`} data-next={idx < lines.length - 1 ? `#corp-fe-${idx + 1}` : payMode === 'bankTransferInr' ? '#corp-utr' : '#corp-issue-next'} type="number" min="0" step="0.000001" value={l.rate} onFocus={(e) => e.target.select()} onChange={(e) => updateLine(idx, { rate: e.target.value })} className={inputCls} data-testid={`corp-rate-${idx}`} /></td>
                        <td className="py-1.5 pr-2 w-20" data-label="Per"><input type="number" min="1" value={l.per} onChange={(e) => updateLine(idx, { per: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-20" data-label="Comm. %"><input type="number" min="0" step="0.01" value={l.commissionPercent} onChange={(e) => updateLine(idx, { commissionPercent: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-36 pt-3.5 text-right font-medium tabular-nums text-slate-900" data-label="Amount (₹)">{amount ? inr(amount) : '—'}</td>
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
            <button type="button" onClick={addLine} className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline">
              <Plus className="w-3.5 h-3.5" /> Add currency <kbd className="text-[10px] text-slate-400">Alt+N</kbd>
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-medium text-slate-500">{isSale ? 'Party pays us by' : 'We pay the party by'} (INR)</div>
              <div className="flex flex-wrap gap-2">
                {[['bankTransferInr', 'All NEFT/RTGS'], ['chequeInr', 'All cheque'], ['cashInr', 'All cash']].map(([k, label]) => (
                  <button key={k} type="button" onClick={() => payAllBy(k)} aria-pressed={payMode === k}
                    className={`px-2.5 py-1 text-xs rounded-full border ${payMode === k ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{label}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                {[['bankTransferInr', 'Bank transfer'], ['chequeInr', 'Cheque / DD'], ['cashInr', 'Cash'], ['cardInr', 'Card']].map(([k, label]) => (
                  <Field key={k} label={label}><input type="number" min="0" value={payment[k]} onChange={(e) => { setPayMode(null); setPayment({ ...payment, [k]: e.target.value }); }} className={inputCls} /></Field>
                ))}
                <Field label="Electronic ref. no. (UTR)"><input id="corp-utr" data-next="#corp-issue-next" value={eref.receiptNo} onChange={(e) => setEref({ ...eref, receiptNo: e.target.value.toUpperCase() })} className={`${inputCls} uppercase`} /></Field>
                <Field label="Bank"><input value={eref.bank} onChange={(e) => setEref({ ...eref, bank: e.target.value })} className={inputCls} /></Field>
                <Field label="Cheque no."><input value={eref.chqNo} onChange={(e) => setEref({ ...eref, chqNo: e.target.value })} className={inputCls} /></Field>
                <Field label="Cheque date"><input type="date" value={eref.chqDt} onChange={(e) => setEref({ ...eref, chqDt: e.target.value })} className={inputCls} /></Field>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SignaturePad label={isSale ? 'Customer signature' : 'Supplier signature'} value={customerSignature} onChange={setCustomerSignature} />
            <SignaturePad label="Authorised signatory" value={authorisedSignatory} onChange={setAuthorisedSignatory} />
          </div>
        </div>

        {/* Summary */}
        <div className="space-y-4">
          <div id="bill-summary" className="relative overflow-hidden bg-white rounded-2xl border p-5 space-y-4 xl:sticky xl:top-24"><span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-navy-700 via-teal-500 to-saffron-500" />
            <div className="flex items-center justify-between">
              <h2 className="step-title">{isSale ? 'Sell Memo' : 'Purchase Memo'}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-50 text-indigo-700">Bulk</span>
            </div>
            {previewError && <p className="text-xs text-rose-600">{previewError}</p>}
            {preview?.compliance?.blocks?.map((b) => <p key={b} className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">{b}</p>)}
            {preview?.compliance?.warnings?.map((w) => <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">{w}</p>)}
            {stockShort.length > 0 && <p className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Not enough stock: {stockShort.join('; ')}</p>}
            {!party && <div className="empty-state !py-6"><div className="empty-icon"><Building2 className="w-5 h-5" /></div><div>Choose a party to start.</div></div>}
            {party && preview && (
              <div className="space-y-1.5 text-sm" data-testid="corp-summary">
                {preview.items.map((i) => (
                  <div key={i.srNo} className="flex justify-between text-slate-600">
                    <span>{i.currency} {Number(i.peAmount).toLocaleString('en-IN')} {i.instrument} @ {i.rate}</span>
                    <span className="tabular-nums">{inr(i.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 border-t border-slate-100 font-medium text-slate-900"><span>Currency value</span><span className="tabular-nums">{inr(preview.grossInr)}</span></div>
                {preview.totalCommission > 0 && <div className="flex justify-between text-slate-600"><span>Commission</span><span>{inr(preview.totalCommission)}</span></div>}
                <div className="flex justify-between text-slate-600">
                  <span className="inline-flex items-center gap-1">GST <Info className="w-3 h-3 text-slate-400" title="Inter se sale/purchase of foreign currency amongst authorised dealers is exempt" /></span>
                  <span className="text-emerald-700 font-medium">Exempt</span>
                </div>
                <div className="flex justify-between text-xs text-slate-500"><span>Round off</span><span>{inr(preview.roundOff)}</span></div>
                <div className="mt-2 px-4 py-3.5 rounded-xl bg-gradient-to-br from-[#eef3ff] to-[#f7f9ff] ring-1 ring-[#e1e8f8] flex justify-between items-center">
                  <span className="font-semibold text-navy-800 text-[13px]">{isSale ? 'Party pays' : 'We pay party'}</span>
                  <span className="text-[22px] font-bold text-navy-800 tabular-nums tracking-tight">{inr(preview.totalInvoiceValue)}</span>
                </div>
                <p className="text-[11px] text-slate-500 italic">{preview.totalInvoiceValueInWords}</p>
              </div>
            )}
            {party && !preview && !previewError && <div className="empty-state !py-6"><div className="empty-icon"><Calculator className="w-5 h-5" /></div><div>Enter a currency amount to see totals.</div></div>}

            <div className="space-y-2 pt-2">
              <button id="corp-issue-next" type="button" disabled={submitting || !canIssue || !party} onClick={() => submit(true, 'next')} data-testid="corp-issue-next"
                title="Issues the bill, prints it and clears the screen for the next one"
                className="w-full h-11 bg-navy-800 hover:bg-navy-700 focus:ring-4 focus:ring-teal-200 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 disabled:opacity-60">
                <Printer className="w-4 h-4" /> {submitting ? 'Processing...' : 'Issue, print & next bill'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={submitting || !canIssue || !party} onClick={() => submit(true)} data-testid="corp-issue"
                  className="h-10 bg-white hover:bg-navy-50 text-navy-800 border border-[#dfe5f3] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-60">
                  <Send className="w-3.5 h-3.5" /> Issue &amp; preview
                </button>
                <button type="button" disabled={submitting || !party} onClick={() => submit(false)}
                  className="h-10 bg-white hover:bg-navy-50 text-navy-800 border border-[#dfe5f3] text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-60">
                  <Save className="w-3.5 h-3.5" /> Save draft
                </button>
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-slate-500 pt-1">
                <Keyboard className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>Enter next field · {MOD}+Enter issue, print &amp; next · {MOD}+Shift+Enter issue &amp; preview · {MOD}+S draft · Alt+N add currency · Alt+R repeat last bill · F2 change party</span>
              </div>
              {issued && (
                <>
                  <button type="button" onClick={() => setPreviewDoc(previewDoc)} className="w-full py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                    <FileCheck2 className="w-4 h-4" /> Open PDF ({issued.invoiceNumber || 'draft'})
                  </button>
                  <button type="button" onClick={() => onNext(null)} className="w-full py-2 text-sm font-medium rounded-lg border border-teal-200 text-teal-800 bg-teal-50 hover:bg-teal-100">
                    Start the next bulk bill
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {partyModal && (
        <PartyFormModal
          initial={partyModal._id ? partyModal : { ...partyModal }}
          onClose={() => setPartyModal(null)}
          onSaved={(p) => {
            setParties((prev) => [...prev.filter((x) => x._id !== p._id), p].sort((a, b) => a.partyName.localeCompare(b.partyName)));
            fitBulkTypeTo(p);
            pickParty(p);
            setPartyModal(null);
          }}
        />
      )}
      {previewDoc && <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />}
    </div>
  );
}
