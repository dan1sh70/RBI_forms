import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FileText, Printer, CheckCircle2, Undo2, XCircle, Send, QrCode, Plus, Search, CalendarDays, Building2, UserRound, X,
  TrendingUp, TrendingDown, Clock
} from 'lucide-react';
import api from '../api/client';
import PdfPreviewModal from '../components/PdfPreviewModal';
import Pagination, { usePaging } from '../components/Pagination';
import { useAuth } from '../context/AuthContext';

const inrFull = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const inrShort = (n) => {
  const v = Number(n || 0);
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`;
  return `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
};
const billCount = (n) => `${n || 0} ${n === 1 ? 'bill' : 'bills'}`;
const dateStr = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const lineSummary = (inv) => (inv.items?.length ? inv.items : [{ currency: inv.currencyCode, peAmount: inv.foreignAmount }]);

function SummaryTile({ label, value, sub, tone, icon: Icon }) {
  return (
    <div className="relative overflow-hidden bg-white rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center gap-2.5 sm:gap-3.5 min-w-0">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <div className="eyebrow truncate">{label}</div>
        <div className="text-lg sm:text-xl font-bold text-navy-800 tabular-nums tracking-tight truncate mt-0.5">{value}</div>
        <div className="text-[11px] text-slate-400 truncate">{sub}</div>
      </div>
    </div>
  );
}

function TypeChip({ type }) {
  const sale = type !== 'Purchase';
  return (
    <span className={`inline-flex items-center px-1.5 py-px rounded text-[10px] font-bold uppercase tracking-wide ${sale ? 'bg-teal-50 text-teal-700' : 'bg-saffron-50 text-saffron-700'}`}>
      {sale ? 'Sell' : 'Buy'}
    </span>
  );
}

// Corporate bills (Bill of Supply to another FFMC / AD / RMC) get a small tag next to the party name.
function CorporateChip({ inv }) {
  if (inv.billKind !== 'bill_of_supply') return null;
  return (
    <span className="inline-flex items-center px-1.5 py-px rounded text-[10px] font-bold uppercase tracking-wide bg-indigo-50 text-indigo-700" title="Bulk purchase / sale with a bank or company">
      Bulk
    </span>
  );
}

// A back-dated bill (late entry) always shows as one: its date is the deal's day, not the day it was keyed in.
export function LateChip({ inv }) {
  const b = inv.backdate;
  if (!b?.isBackdated) return null;
  const entered = b.enteredAt ? new Date(b.enteredAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <span className="inline-flex items-center px-1.5 py-px rounded text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 ring-1 ring-amber-200"
      title={`Late entry: keyed in ${entered}${b.enteredByName ? ` by ${b.enteredByName}` : ''}${b.daysLate ? `, ${b.daysLate} day(s) after the bill date` : ''}. Reason: ${b.reason}`}
      data-testid="late-chip">
      Late entry
    </span>
  );
}

function Initials({ name }) {
  const text = String(name || '?').split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-[#eaf0ff] to-[#dfe6fb] text-navy-700 ring-1 ring-navy-200/60 flex items-center justify-center text-[11px] font-bold">{text}</div>
  );
}

const STATUS_STYLE = {
  issued: { cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15', dot: 'bg-emerald-500', label: 'Issued' },
  draft: { cls: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500', label: 'Draft' },
  reversed: { cls: 'bg-rose-50 text-rose-700 ring-rose-600/15', dot: 'bg-rose-500', label: 'Reversed' },
  cancelled: { cls: 'bg-slate-100 text-slate-600 ring-slate-500/15', dot: 'bg-slate-400', label: 'Cancelled' }
};

function StatusBadge({ inv, compact = false }) {
  const st = STATUS_STYLE[inv.status] || { ...STATUS_STYLE.cancelled, label: inv.status };
  const ei = inv.einvoice?.status && inv.einvoice.status !== 'not_applicable' ? inv.einvoice : null;
  const sent = (inv.deliveries || []).filter((d) => d.status === 'sent').length;
  return (
    <div className="space-y-1">
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ring-1 ring-inset ${st.cls}`}
        title={inv.reversal?.reason ? `Reversed: ${inv.reversal.reason}` : ''}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
        {st.label}
      </span>
      {!compact && ei && (
        <div
          className={`flex items-center gap-1 text-[11px] ${
            ei.status === 'generated' ? 'text-emerald-700' : ei.status === 'failed' || ei.status === 'cancel_window_passed' ? 'text-rose-700' : 'text-slate-500'
          }`}
          title={ei.irn ? `IRN ${ei.irn}${ei.error ? `\n${ei.error}` : ''}` : ei.error}
        >
          <QrCode className="w-3 h-3" />
          {{ generated: `IRN${ei.mode === 'sandbox' ? ' (sandbox)' : ''}`, failed: 'IRN failed', cancelled: 'IRN cancelled', cancel_window_passed: 'Credit note needed', pending: 'IRN pending' }[ei.status]}
        </div>
      )}
      {!compact && sent > 0 && (
        <div
          className="flex items-center gap-1 text-[11px] text-slate-500"
          title={inv.deliveries.map((d) => `${new Date(d.at).toLocaleString('en-IN')} ${d.channel} → ${d.to}: ${d.status}${d.error ? ` (${d.error})` : ''}`).join('\n')}
        >
          <Send className="w-3 h-3" /> Sent {sent}×
        </div>
      )}
    </div>
  );
}

export default function BillsPage({ corporate = false }) {
  const { user, can } = useAuth();
  const [branchFilter, setBranchFilter] = useState('');
  const [searchParams] = useSearchParams();
  const [invoices, setInvoices] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [createdBy, setCreatedBy] = useState('');
  const [lateOnly, setLateOnly] = useState(searchParams.get('late') === '1');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [reversing, setReversing] = useState(null); // invoice being reversed
  const [reverseReason, setReverseReason] = useState('');
  const [sending, setSending] = useState(null); // invoice being sent to the customer
  const [sendForm, setSendForm] = useState({ channel: 'email', to: '' });
  const [sendBusy, setSendBusy] = useState(false);
  const [integrations, setIntegrations] = useState(null);
  const [period, setPeriod] = useState('');
  const [summary, setSummary] = useState(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  // Any filter or tab change goes back to page 1; rows per page is remembered per list.
  const { page, setPage, pageSize, setPageSize } = usePaging(corporate ? 'bulkBills' : 'bills', [q, status, createdBy, branchFilter, period, corporate, lateOnly]);
  const loadSeq = useRef(0);

  const openSend = (inv) => {
    setSending(inv);
    setSendForm({ channel: 'email', to: inv.customerSnapshot?.email || '' });
    if (!integrations) api.get('/integrations/status').then((r) => setIntegrations(r.data)).catch(() => {});
  };
  const pickChannel = (channel) =>
    setSendForm({ channel, to: channel === 'email' ? sending.customerSnapshot?.email || '' : sending.customerSnapshot?.mobile || '' });
  const handleSend = async () => {
    setSendBusy(true);
    try {
      await api.post(`/invoices/${sending._id}/send`, sendForm);
      toast.success(`${sending.invoiceNumber} sent by ${sendForm.channel === 'email' ? 'email' : 'WhatsApp'} to ${sendForm.to}`);
      setSending(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Sending failed', { duration: 8000 });
    } finally {
      setSendBusy(false);
    }
  };
  const handleEinvoice = async (inv) => {
    try {
      const { data } = await api.post(`/invoices/${inv._id}/einvoice`);
      if (data.einvoice?.status === 'generated') toast.success(`IRN generated for ${inv.invoiceNumber}`);
      else toast.error(data.einvoice?.error || 'E-invoice failed');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'E-invoice failed');
    }
  };

  const periodRange = () => {
    if (!period) return {};
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = new Date();
    if (period === 'today') return { fromDate: ymd(now) };
    if (period === 'fy') return { fromDate: `${now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1}-04-01` };
    const from = new Date(now);
    from.setDate(now.getDate() - Number(period) + 1);
    return { fromDate: ymd(from) };
  };

  const load = async () => {
    const seq = ++loadSeq.current; // only the latest request may fill the table
    setLoading(true);
    try {
      const { data } = await api.get('/invoices', {
        params: { q, status, createdBy, branchCode: branchFilter, ...periodRange(), page, limit: pageSize, ...(corporate ? { billKind: 'bill_of_supply' } : {}), ...(lateOnly ? { backdated: '1' } : {}) }
      });
      if (seq !== loadSeq.current) return;
      // A page past the end (e.g. after the last bill on it was cancelled) steps back to the last page.
      if (!data.items?.length && data.total && page > 1) {
        setPage(Math.max(1, Math.ceil(data.total / pageSize)));
        return;
      }
      setInvoices(data.items || []);
      setSummary(data.summary || null);
      setTotal(data.total || 0);
    } catch {
      if (seq === loadSeq.current) toast.error('Could not load bills');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };

  // Filters apply by themselves; typing in the search waits a moment first.
  useEffect(() => {
    const t = setTimeout(() => load(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, status, createdBy, branchFilter, period, corporate, lateOnly, page, pageSize]);

  useEffect(() => {
    if (user?.role === 'admin') {
      api.get('/staff').then((r) => setVendors(r.data.items || [])).catch(() => {});
    }
  }, [user]);

  const handleIssue = async (id) => {
    try {
      await api.post(`/invoices/${id}/issue`);
      toast.success('Invoice issued with sequential FY number');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Issue failed');
    }
  };

  const handleReverse = async () => {
    if (reverseReason.trim().length < 3) return toast.error('Give a reason for the reversal');
    try {
      await api.post(`/invoices/${reversing._id}/reverse`, { reason: reverseReason.trim() });
      toast.success(`${reversing.invoiceNumber} reversed and stock restored`);
      setReversing(null);
      setReverseReason('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reversal failed');
    }
  };

  const handleCancelDraft = async (id) => {
    try {
      await api.post(`/invoices/${id}/cancel`);
      toast.success('Draft cancelled');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Cancel failed');
    }
  };

  const handleGeneratePdf = async (id) => {
    try {
      const { data } = await api.post(`/pdfs/generate/${id}`);
      setPreviewDoc(data.document);
      load();
    } catch {
      toast.error('PDF generation failed');
    }
  };

  const filtersActive = Boolean(q || createdBy || branchFilter || period || lateOnly);
  const clearFilters = () => {
    setQ('');
    setLateOnly(false);
    setCreatedBy('');
    setBranchFilter('');
    setPeriod('');
  };
  const counts = summary?.counts || {};
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const tabs = [
    { id: '', label: 'All', count: allCount },
    { id: 'issued', label: 'Issued', count: counts.issued || 0 },
    { id: 'draft', label: 'Drafts', count: counts.draft || 0 },
    { id: 'reversed', label: 'Reversed', count: counts.reversed || 0 },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled || 0 }
  ];

  // Compact hides the words on the less common buttons (desktop table).
  const actionsFor = (inv, compact = false) => {
    const btn = 'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors';
    const issued = inv.status === 'issued';
    return (
      <>
        {inv.status === 'draft' && (
          <>
            <button onClick={() => handleIssue(inv._id)} className={`${btn} bg-navy-800 border-navy-800 text-white hover:bg-navy-700`}>
              <CheckCircle2 className="w-3.5 h-3.5" /> Issue
            </button>
            <button onClick={() => handleCancelDraft(inv._id)} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`} title="Cancel this draft" aria-label="Cancel this draft">
              <XCircle className="w-3.5 h-3.5" /> {!compact && 'Cancel'}
            </button>
          </>
        )}
        {issued && inv.billKind !== 'bill_of_supply' && inv.customerSnapshot?.gstinUin && inv.einvoice?.status !== 'generated' && (
          <button onClick={() => handleEinvoice(inv)} className={`${btn} border-indigo-200 text-indigo-700 hover:bg-indigo-50`}>
            <QrCode className="w-3.5 h-3.5" /> {inv.einvoice?.status === 'failed' ? 'Retry IRN' : 'Get IRN'}
          </button>
        )}
        <button onClick={() => handleGeneratePdf(inv._id)} className={`${btn} border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100`} title={inv.billKind === 'bill_of_supply' ? 'Open the Purchase / Sell Memo' : 'Open the 4-page A4 bill'}>
          <Printer className="w-3.5 h-3.5" /> PDF
        </button>
        {issued && (
          <button onClick={() => openSend(inv)} className={`${btn} border-slate-200 text-slate-700 hover:bg-slate-50`} title="Email or WhatsApp the bill" aria-label="Send the bill">
            <Send className="w-3.5 h-3.5" /> {!compact && 'Send'}
          </button>
        )}
        {issued && can('invoice.reverse', inv.branchCode) && (
          <button
            onClick={() => setReversing(inv)}
            className={`${btn} border-transparent text-rose-700 hover:bg-rose-50 hover:border-rose-200`}
            title="Reverse this bill and restore stock"
            aria-label="Reverse this bill"
          >
            <Undo2 className="w-3.5 h-3.5" /> {!compact && 'Reverse'}
          </button>
        )}
      </>
    );
  };

  const filterIcon = 'w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{corporate ? 'Bulk Purchase / Sale Bills' : 'All Bills'}</h1>
          <p className="text-sm text-slate-500">
            {corporate ? 'Purchase and sell memos for currency bought or sold in bulk with banks and companies.' : 'Find any bill, issue drafts, print, send or reverse.'}
          </p>
        </div>
        <Link
          to={corporate ? '/corporate/bills/new' : '/bills/new'}
          className="hidden sm:inline-flex items-center gap-2 h-10 px-4 bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold rounded-xl shadow-sm shadow-blue-900/20"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} /> {corporate ? 'New bulk bill' : 'New bill'}
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 stagger">
        <SummaryTile label="Bills" value={allCount} sub={filtersActive ? 'matching your filters' : 'in total'} tone="bg-gradient-to-br from-navy-100 to-navy-50 text-navy-700" icon={FileText} />
        <SummaryTile label="Sold (issued)" value={inrShort(summary?.sold?.value)} sub={billCount(summary?.sold?.count)} tone="bg-gradient-to-br from-[#e8efff] to-[#f3f6ff] text-teal-700" icon={TrendingUp} />
        <SummaryTile label="Bought (issued)" value={inrShort(summary?.bought?.value)} sub={billCount(summary?.bought?.count)} tone="bg-gradient-to-br from-saffron-100 to-saffron-50 text-saffron-700" icon={TrendingDown} />
        <SummaryTile label="Drafts to finish" value={counts.draft || 0} sub={counts.draft ? 'waiting to be issued' : 'nothing pending'} tone="bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700" icon={Clock} />
      </div>

      <div className="bg-white rounded-2xl border overflow-hidden rise">
        {/* Status tabs */}
        <div className="flex gap-1 px-3 sm:px-4 pt-3 overflow-x-auto border-b border-[#eef1f7]" role="tablist">
          {tabs.map((t) => {
            const active = status === t.id;
            return (
              <button
                key={t.id || 'all'}
                role="tab"
                aria-selected={active}
                data-testid={`status-tab-${t.id || 'all'}`}
                onClick={() => setStatus(t.id)}
                className={`relative shrink-0 inline-flex items-center gap-2 px-3.5 h-10 text-sm font-semibold rounded-t-lg transition-colors ${active ? 'text-navy-800' : 'text-slate-500 hover:text-navy-800'}`}
              >
                {t.label}
                <span className={`min-w-6 px-1.5 h-5 inline-flex items-center justify-center rounded-full text-[11px] ${active ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {t.count}
                </span>
                {active && <span className="absolute left-2 right-2 -bottom-px h-[3px] rounded-t bg-saffron-500" />}
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5 p-3 sm:p-4 bg-[#f8f9fd] border-b border-[#eef1f7]">
          <div className="relative flex-1 min-w-[220px]">
            <Search className={filterIcon} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search bill no., customer name or PAN"
              data-testid="bills-search"
              className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div className="relative flex-1 min-w-[170px] sm:flex-none">
            <CalendarDays className={filterIcon} />
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              aria-label="Date"
              className="w-full h-10 pl-9 pr-8 text-sm border border-slate-200 rounded-xl"
              data-testid="bills-period"
            >
              <option value="">Any date</option>
              <option value="today">Today</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="fy">This financial year</option>
            </select>
          </div>
          {can('reports.consolidated') && (
            <div className="relative">
              <Building2 className={filterIcon} />
              <input
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value.toUpperCase())}
                placeholder="All branches"
                className="h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-xl w-40"
              />
            </div>
          )}
          {user?.role === 'admin' && (
            <div className="relative">
              <UserRound className={filterIcon} />
              <select
                value={createdBy}
                onChange={(e) => setCreatedBy(e.target.value)}
                aria-label="Made by"
                className="h-10 pl-9 pr-8 text-sm border border-slate-200 rounded-xl max-w-[220px]"
              >
                <option value="">Everyone</option>
                {vendors.map((v) => (
                  <option key={v._id} value={v._id}>
                    {v.name} ({v.role})
                  </option>
                ))}
              </select>
            </div>
          )}
          <label className="inline-flex items-center gap-2 h-10 px-3 text-sm border border-slate-200 rounded-xl cursor-pointer select-none" title="Only back-dated bills (late entries)">
            <input type="checkbox" checked={lateOnly} onChange={(e) => setLateOnly(e.target.checked)} className="w-4 h-4" data-testid="bills-late-only" />
            Late entries
          </label>
          {filtersActive && (
            <button onClick={clearFilters} className="inline-flex items-center gap-1 h-10 px-3 text-sm font-medium text-slate-500 hover:text-slate-800" data-testid="bills-clear">
              <X className="w-4 h-4" /> Clear
            </button>
          )}
        </div>

        {/* Table for tablets and desktops */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm" data-testid="bills-table">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="py-3 pl-5 pr-3">Bill</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Currency</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 hidden xl:table-cell">Made by</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {loading && !invoices.length && [0, 1, 2].map((i) => (
                <tr key={`sk${i}`}>
                  <td colSpan={7} className="py-4 px-5"><div className="skeleton h-9" /></td>
                </tr>
              ))}
              {invoices.map((inv) => (
                <tr key={inv._id} className="group hover:bg-[#f6f8fe] transition-colors">
                  <td className="py-3.5 pl-5 pr-3 align-top">
                    <div className="font-semibold text-teal-700 font-mono text-[13px]">{inv.invoiceNumber || 'Draft'}</div>
                    <div className="flex items-center gap-1.5 mt-1 text-xs text-slate-500">
                      <TypeChip type={inv.transactionType} />
                      <CorporateChip inv={inv} />
                      <LateChip inv={inv} />
                      <span>{dateStr(inv.invoiceDate)}</span>
                      <span className="text-slate-300">·</span>
                      <span>{inv.branchCode}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 align-top">
                    <div className="flex items-center gap-2.5">
                      <Initials name={inv.customerSnapshot?.fullName} />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate max-w-[220px]">{inv.customerSnapshot?.fullName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {inv.partySnapshot?.partyCode ? `${inv.partySnapshot.partyCode} · ` : ''}{inv.customerSnapshot?.panNumber}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-3 align-top">
                    <div className="flex flex-wrap gap-1">
                      {lineSummary(inv).map((it, i) => (
                        <span key={i} className="inline-flex items-baseline gap-1 px-2 py-0.5 rounded-md bg-navy-50 text-xs text-navy-700 tabular-nums ring-1 ring-navy-100">
                          <b className="font-semibold">{it.currency}</b> {Number(it.peAmount || 0).toLocaleString('en-IN')}
                          {it.instrument && it.instrument !== 'CN' && <span className="text-[10px] text-slate-400">{it.instrument}</span>}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 align-top text-right font-bold text-navy-800 tabular-nums whitespace-nowrap">{inrFull(inv.totalInvoiceValue)}</td>
                  <td className="py-3.5 px-3 align-top"><StatusBadge inv={inv} /></td>
                  <td className="py-3.5 px-3 align-top hidden xl:table-cell text-xs text-slate-600">
                    <div className="font-medium text-slate-700">{inv.createdBy?.name || '—'}</div>
                    <div className="text-[11px] text-slate-400 capitalize">{inv.createdBy?.role || ''}</div>
                  </td>
                  <td className="py-3 pl-3 pr-5 align-top">
                    <div className="flex flex-wrap justify-end gap-1.5">{actionsFor(inv, true)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Cards for phones */}
        <div className="md:hidden divide-y divide-[#eef1f7]" data-testid="bills-cards">
          {invoices.map((inv) => (
            <div key={inv._id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Initials name={inv.customerSnapshot?.fullName} />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{inv.customerSnapshot?.fullName}</div>
                    <div className="text-xs font-mono text-teal-700">{inv.invoiceNumber || 'Draft'}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-navy-800 tabular-nums">{inrFull(inv.totalInvoiceValue)}</div>
                  <div className="text-[11px] text-slate-500">{dateStr(inv.invoiceDate)}</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <TypeChip type={inv.transactionType} />
                <CorporateChip inv={inv} />
                <LateChip inv={inv} />
                {lineSummary(inv).map((it, i) => (
                  <span key={i} className="px-2 py-0.5 rounded-md bg-navy-50 text-xs text-navy-700 tabular-nums ring-1 ring-navy-100">
                    <b className="font-semibold">{it.currency}</b> {Number(it.peAmount || 0).toLocaleString('en-IN')}
                  </span>
                ))}
                <span className="ml-auto"><StatusBadge inv={inv} compact /></span>
              </div>
              <div className="flex flex-wrap gap-1.5">{actionsFor(inv)}</div>
            </div>
          ))}
        </div>

        {!loading && invoices.length === 0 && (
          <div className="py-14 px-6 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-b from-[#eef2ff] to-[#f6f8fe] ring-1 ring-[#e1e7f8] text-navy-500 flex items-center justify-center mb-3">
              <FileText className="w-6 h-6" />
            </div>
            <div className="font-semibold text-navy-800">No bills found</div>
            <div className="text-sm text-slate-500 mt-1">
              {filtersActive || status ? 'Try another search or clear the filters.' : 'Bills you create will show up here.'}
            </div>
            {(filtersActive || status) && (
              <button
                onClick={() => { clearFilters(); setStatus(''); }}
                className="mt-4 h-9 px-4 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {invoices.length > 0 && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            loading={loading}
            onPageChange={(n) => { setPage(n); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            onPageSizeChange={setPageSize}
            testId="bills-pagination"
          />
        )}
      </div>

      {sending && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Send {sending.invoiceNumber} to {sending.customerSnapshot?.fullName}</h2>
            <div className="flex gap-2">
              {[['email', 'Email'], ['whatsapp', 'WhatsApp']].map(([k, label]) => (
                <button key={k} type="button" onClick={() => pickChannel(k)}
                  className={`flex-1 px-3 py-1.5 text-sm rounded-lg border ${sendForm.channel === k ? 'border-teal-600 bg-teal-50 text-teal-800 font-medium' : 'border-slate-200 text-slate-600'}`}>
                  {label}
                </button>
              ))}
            </div>
            <input
              value={sendForm.to}
              onChange={(e) => setSendForm((f) => ({ ...f, to: e.target.value }))}
              placeholder={sendForm.channel === 'email' ? 'customer@example.com' : 'Mobile with country code, e.g. +91 98765 43210'}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            {integrations && !integrations[sendForm.channel]?.configured && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                {sendForm.channel === 'email' ? 'Email' : 'WhatsApp'} is not set up on the server yet. Your administrator needs to add:{' '}
                <span className="font-mono">{integrations[sendForm.channel].missing.join(', ')}</span>
              </p>
            )}
            <p className="text-[11px] text-slate-500">The 4-page PDF is generated fresh and attached. Every send is logged on the bill.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSending(null)} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg">Close</button>
              <button onClick={handleSend} disabled={sendBusy || !sendForm.to.trim()} className="px-3 py-1.5 text-sm bg-navy-800 text-white rounded-lg disabled:opacity-60">
                {sendBusy ? 'Sending…' : 'Send bill'}
              </button>
            </div>
          </div>
        </div>
      )}

      {reversing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Reverse {reversing.invoiceNumber}</h2>
            <p className="text-xs text-slate-500">
              The bill keeps its number and is marked reversed. Its currency goes back into (or out of) stock through
              contra entries, so the audit trail stays complete.
            </p>
            <input
              autoFocus
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleReverse()}
              placeholder="Reason (required)"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => { setReversing(null); setReverseReason(''); }} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg">
                Keep bill
              </button>
              <button onClick={handleReverse} className="px-3 py-1.5 text-sm bg-rose-600 text-white rounded-lg">
                Reverse bill
              </button>
            </div>
          </div>
        </div>
      )}

      {previewDoc && (
        <PdfPreviewModal
          documentId={previewDoc._id}
          fileName={previewDoc.fileName}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
