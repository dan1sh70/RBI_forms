import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Plus, Trash2, Send, Save, FileCheck2, Search, Edit3, Info } from 'lucide-react';
import api from '../api/client';
import SignaturePad from '../components/SignaturePad';
import PdfPreviewModal from '../components/PdfPreviewModal';
import { useAuth } from '../context/AuthContext';
import { PartyFormModal, partyTypeShort } from './CorporatePartiesPage';

const INSTRUMENTS = [
  { id: 'CN', label: 'CN' },
  { id: 'CARD', label: 'Card' },
  { id: 'TC', label: 'TC' }
];
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Field = ({ label, children, className = '' }) => (
  <div className={className}>
    <label className="block text-[11px] text-slate-500 mb-0.5">{label}</label>
    {children}
  </div>
);
const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg';

export default function CreateCorporateBillPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [parties, setParties] = useState([]);
  const [party, setParty] = useState(null);
  const [partyQuery, setPartyQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [partyModal, setPartyModal] = useState(null); // {} new, party edit

  const [currencies, setCurrencies] = useState([]);
  const [balances, setBalances] = useState([]);
  const [transactionType, setTransactionType] = useState('Sale');
  const [lines, setLines] = useState([]);
  const [invoiceDate, setInvoiceDate] = useState(todayYmd());
  const [manualBillRef, setManualBillRef] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [header, setHeader] = useState({ marketingRef: '', deliveryPerson: '', reference: '', remark: '', branchCode: user?.branchCode || '' });
  const [payment, setPayment] = useState({ cashInr: '', cardInr: '', chequeInr: '', bankTransferInr: '' });
  const [eref, setEref] = useState({ receiptNo: '', bank: '', chqNo: '', chqDt: '' });
  const [customerSignature, setCustomerSignature] = useState('');
  const [authorisedSignatory, setAuthorisedSignatory] = useState('');
  const [copies, setCopies] = useState(['bos_original', 'bos_duplicate']);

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
      const start = curr.find((c) => c.code === 'USD') || curr[0];
      if (start) setLines([newLine(start, 'Sale')]);
    });
    api.get('/corporate-parties', { params: { active: 'true' } }).then((r) => {
      const items = r.data.items || [];
      setParties(items);
      const pre = searchParams.get('party');
      if (pre) {
        const found = items.find((p) => p._id === pre);
        if (found) pickParty(found);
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
  const changeType = (type) => {
    setTransactionType(type);
    setLines((prev) => prev.map((l) => {
      const c = currencies.find((x) => x.code === l.currency);
      return c ? { ...l, rate: defaultRate(c, type) } : l;
    }));
  };
  const stockOf = (code, instrument) =>
    balances.find((b) => b.currencyCode === code && b.instrument === instrument && b.branchCode === branch)?.balance ?? 0;
  const stockShort = useMemo(() => {
    if (!isSale) return [];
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

  function pickParty(p) {
    setParty(p);
    setPartyQuery('');
    setPickerOpen(false);
    setPlaceOfSupply([p.stateCode, p.state].filter(Boolean).join(' ').toUpperCase());
  }
  const matches = useMemo(() => {
    const q = partyQuery.trim().toLowerCase();
    return parties
      .filter((p) => !q || [p.partyName, p.partyCode, p.gstinUin, p.panNumber, p.city].some((v) => String(v || '').toLowerCase().includes(q)))
      .slice(0, 8);
  }, [parties, partyQuery]);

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
          lines: usable,
          invoiceDate,
          branchCode: header.branchCode,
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
  }, [lines, transactionType, party?._id, invoiceDate, header.branchCode, payment]);

  const payAllBy = (key) => {
    const total = Math.round(preview?.totalInvoiceValue || 0);
    setPayment({ cashInr: '', cardInr: '', chequeInr: '', bankTransferInr: '', [key]: total ? String(total) : '' });
  };

  const submit = async (issueImmediately) => {
    if (!party) return toast.error('Choose the party you are billing');
    const usable = lines.filter((l) => Number(l.foreignAmount) > 0);
    if (!usable.length) return toast.error('Add at least one currency line with an amount');
    if (issueImmediately && stockShort.length) return toast.error(`Not enough stock: ${stockShort.join('; ')}`);
    setSubmitting(true);
    try {
      const { data } = await api.post('/invoices', {
        partyId: party._id,
        transactionType,
        lines: usable,
        invoiceDate,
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
      const pdf = await api.post(`/pdfs/generate/${inv._id}`, { selectedForms: copies });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">New Corporate Bill</h1>
          <p className="text-xs text-slate-500">
            Bill of Supply for currency sold to or bought from another FFMC, AD bank, RMC or franchisee. No GST: inter se dealer trades are exempt.
          </p>
        </div>
        <Link to="/corporate/bills" className="text-xs font-medium text-teal-700 hover:underline">All corporate bills →</Link>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-5">
          {/* 1. Party */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">1. {isSale ? 'Party whom the invoice is billed' : 'Party we buy from'}</h2>
              <button type="button" onClick={() => setPartyModal({})} className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline">
                <Plus className="w-3.5 h-3.5" /> New party
              </button>
            </div>
            {!party || pickerOpen ? (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-[1.1rem] -translate-y-1/2" />
                <input
                  autoFocus
                  value={partyQuery}
                  onChange={(e) => setPartyQuery(e.target.value)}
                  placeholder="Search party by name, code, GSTIN or PAN..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
                  data-testid="party-search"
                />
                <div className="mt-2 border border-slate-100 rounded-lg divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {matches.length === 0 && (
                    <div className="px-3 py-4 text-xs text-slate-500">
                      No party found. <button type="button" className="text-teal-700 font-medium hover:underline" onClick={() => setPartyModal({ partyName: partyQuery.toUpperCase() })}>Add “{partyQuery || 'new party'}”</button>
                    </div>
                  )}
                  {matches.map((p) => (
                    <button key={p._id} type="button" onClick={() => pickParty(p)} className="w-full text-left px-3 py-2.5 hover:bg-teal-50/60 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0"><Building2 className="w-4 h-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 truncate">{p.partyName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{p.partyCode} · {p.gstinUin || p.panNumber || 'no GSTIN'} · {partyTypeShort(p.partyType)}</div>
                      </div>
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
                  <button type="button" onClick={() => setPickerOpen(true)} className="text-xs font-medium text-teal-700 hover:underline">Change party</button>
                  <button type="button" onClick={() => setPartyModal(party)} className="text-xs font-medium text-slate-600 hover:underline inline-flex items-center gap-1"><Edit3 className="w-3 h-3" /> Edit</button>
                </div>
              </div>
            )}
          </div>

          {/* 2. Bill and currencies */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">2. Bill and currencies</h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
              <Field label="Transaction">
                <select value={transactionType} onChange={(e) => changeType(e.target.value)} className={inputCls} data-testid="corp-type">
                  <option value="Sale">Sale to party</option>
                  <option value="Purchase">Purchase from party</option>
                </select>
              </Field>
              <Field label="Date of invoice"><input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className={inputCls} /></Field>
              <Field label="Manual bill ref."><input value={manualBillRef} onChange={(e) => setManualBillRef(e.target.value.toUpperCase())} className={`${inputCls} uppercase`} /></Field>
              <Field label="Branch">
                <input disabled={user?.role !== 'admin'} value={user?.role === 'admin' ? header.branchCode : user?.branchCode || ''}
                  onChange={(e) => setHeader({ ...header, branchCode: e.target.value.toUpperCase() })} className={`${inputCls} disabled:bg-slate-50`} />
              </Field>
              <Field label="Place of supply"><input value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value.toUpperCase())} className={`${inputCls} uppercase`} placeholder="e.g. 19 WEST BENGAL" /></Field>
              <Field label="Marketing ref."><input value={header.marketingRef} onChange={(e) => setHeader({ ...header, marketingRef: e.target.value })} className={inputCls} /></Field>
              <Field label="Delivery person"><input value={header.deliveryPerson} onChange={(e) => setHeader({ ...header, deliveryPerson: e.target.value })} className={inputCls} /></Field>
              <Field label="Reference"><input value={header.reference} onChange={(e) => setHeader({ ...header, reference: e.target.value })} className={inputCls} /></Field>
              <Field label="Remark" className="sm:col-span-4"><input value={header.remark} onChange={(e) => setHeader({ ...header, remark: e.target.value })} className={inputCls} placeholder="Printed on the bill" /></Field>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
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
                        <td className="py-1.5 pr-2 w-28">
                          <select value={l.currency} onChange={(e) => changeLineCurrency(idx, e.target.value)} className={inputCls}>
                            {currencies.map((c) => <option key={c._id} value={c.code}>{c.code}</option>)}
                          </select>
                          <div className={`text-[10px] mt-0.5 ${isSale && stock < Number(l.foreignAmount || 0) ? 'text-rose-600' : 'text-slate-400'}`}>Stock {stock.toLocaleString('en-IN')}</div>
                        </td>
                        <td className="py-1.5 pr-2 w-28">
                          <select value={l.instrument} onChange={(e) => updateLine(idx, { instrument: e.target.value })} className={inputCls}>
                            {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                          </select>
                        </td>
                        <td className="py-1.5 pr-2"><input type="number" min="0" step="0.01" value={l.foreignAmount} onChange={(e) => updateLine(idx, { foreignAmount: e.target.value })} className={inputCls} data-testid={`corp-fe-${idx}`} /></td>
                        <td className="py-1.5 pr-2"><input type="number" min="0" step="0.000001" value={l.rate} onChange={(e) => updateLine(idx, { rate: e.target.value })} className={inputCls} data-testid={`corp-rate-${idx}`} /></td>
                        <td className="py-1.5 pr-2 w-20"><input type="number" min="1" value={l.per} onChange={(e) => updateLine(idx, { per: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-20"><input type="number" min="0" step="0.01" value={l.commissionPercent} onChange={(e) => updateLine(idx, { commissionPercent: e.target.value })} className={inputCls} /></td>
                        <td className="py-1.5 pr-2 w-36 pt-3.5 text-right font-medium tabular-nums text-slate-900">{amount ? inr(amount) : '—'}</td>
                        <td className="py-1.5 pt-3">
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
            <button type="button" onClick={() => currencies.length && setLines([...lines, newLine(currencies[0])])} className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline">
              <Plus className="w-3.5 h-3.5" /> Add currency
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-medium text-slate-500">{isSale ? 'Party pays us by' : 'We pay the party by'} (INR)</div>
              <div className="flex flex-wrap gap-2">
                {[['bankTransferInr', 'All NEFT/RTGS'], ['chequeInr', 'All cheque'], ['cashInr', 'All cash']].map(([k, label]) => (
                  <button key={k} type="button" disabled={!preview} onClick={() => payAllBy(k)} className="px-2.5 py-1 text-xs rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50">{label}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                {[['bankTransferInr', 'Bank transfer'], ['chequeInr', 'Cheque / DD'], ['cashInr', 'Cash'], ['cardInr', 'Card']].map(([k, label]) => (
                  <Field key={k} label={label}><input type="number" min="0" value={payment[k]} onChange={(e) => setPayment({ ...payment, [k]: e.target.value })} className={inputCls} /></Field>
                ))}
                <Field label="Electronic ref. no. (UTR)"><input value={eref.receiptNo} onChange={(e) => setEref({ ...eref, receiptNo: e.target.value.toUpperCase() })} className={`${inputCls} uppercase`} /></Field>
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
          <div id="bill-summary" className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 xl:sticky xl:top-24">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Bill of Supply – {isSale ? 'Sale' : 'Purchase'}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-50 text-indigo-700">Corporate</span>
            </div>
            {previewError && <p className="text-xs text-rose-600">{previewError}</p>}
            {preview?.compliance?.blocks?.map((b) => <p key={b} className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">{b}</p>)}
            {preview?.compliance?.warnings?.map((w) => <p key={w} className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2">{w}</p>)}
            {stockShort.length > 0 && <p className="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">Not enough stock: {stockShort.join('; ')}</p>}
            {!party && <p className="text-xs text-slate-400">Choose a party to start.</p>}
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
                <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
                  <span className="font-semibold text-slate-900">{isSale ? 'Party pays' : 'We pay party'}</span>
                  <span className="text-xl font-bold text-[#1d4ed8] tabular-nums">{inr(preview.totalInvoiceValue)}</span>
                </div>
                <p className="text-[11px] text-slate-500 italic">{preview.totalInvoiceValueInWords}</p>
              </div>
            )}
            {party && !preview && !previewError && <p className="text-xs text-slate-400">Enter a currency amount to see totals.</p>}

            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <div className="text-xs font-medium text-slate-500">Copies to print</div>
              {[['bos_original', 'Original copy'], ['bos_duplicate', 'Duplicate copy']].map(([id, label]) => (
                <label key={id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={copies.includes(id)} onChange={(e) => setCopies((prev) => (e.target.checked ? [...prev, id] : prev.filter((x) => x !== id)))} />
                  {label}
                </label>
              ))}
            </div>

            <div className="space-y-2 pt-2">
              <button type="button" disabled={submitting || !canIssue || !party} onClick={() => submit(true)} data-testid="corp-issue"
                className="w-full py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-60">
                <Send className="w-4 h-4" /> {submitting ? 'Processing...' : 'Issue bill and print'}
              </button>
              <button type="button" disabled={submitting || !party} onClick={() => submit(false)}
                className="w-full py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-60">
                <Save className="w-4 h-4" /> Save as draft and preview
              </button>
              {issued && (
                <>
                  <button type="button" onClick={() => setPreviewDoc(previewDoc)} className="w-full py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5">
                    <FileCheck2 className="w-4 h-4" /> Open PDF ({issued.invoiceNumber || 'draft'})
                  </button>
                  <button type="button" onClick={() => window.location.assign('/corporate/bills/new')} className="w-full py-2 text-sm font-medium rounded-lg border border-teal-200 text-teal-800 bg-teal-50 hover:bg-teal-100">
                    Start the next corporate bill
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
            pickParty(p);
            setPartyModal(null);
          }}
        />
      )}
      {previewDoc && <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />}
    </div>
  );
}
