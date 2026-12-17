import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { History, FilePlus2, Briefcase, Download, ChevronDown, AlertTriangle } from 'lucide-react';
import Pagination, { usePaging } from '../components/Pagination';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useBackdatePolicy, backdateBlocker } from '../components/BackdateCard';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDay = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const fmtAt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const ACTIONS = {
  CREATE_BACKDATED_DRAFT: 'Saved as late-entry draft',
  ISSUE_BACKDATED_INVOICE: 'Issued as late entry',
  UPDATE_DRAFT_INVOICE: 'Draft edited',
  REVERSE_INVOICE: 'Reversed',
  CANCEL_DRAFT_INVOICE: 'Draft cancelled',
  GENERATE_EINVOICE: 'E-invoice'
};

// The back-dated bills section: make a late entry, and the late-entry register with its audit trail.
export default function BackdatedBillsPage() {
  const { can, user } = useAuth();
  const { policy } = useBackdatePolicy();
  const now = new Date();
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const [from, setFrom] = useState(`${fyStartYear}-04-01`);
  const [to, setTo] = useState(ymdLocal(now));
  const [on, setOn] = useState('bill');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const [total, setTotal] = useState(0);
  const [exporting, setExporting] = useState(false);
  const { page, setPage, pageSize, setPageSize } = usePaging('lateRegister', [from, to, on]);
  const loadSeq = useRef(0);

  useEffect(() => {
    const seq = ++loadSeq.current;
    setLoading(true);
    api.get('/backdate/register', { params: { from, to, on, page, limit: pageSize } })
      .then((r) => {
        if (seq !== loadSeq.current) return;
        setItems(r.data.items || []);
        setTotal(r.data.total || 0);
      })
      .catch((err) => seq === loadSeq.current && toast.error(err.response?.data?.message || 'Could not load late entries'))
      .finally(() => seq === loadSeq.current && setLoading(false));
  }, [from, to, on, page, pageSize]);

  const blocker = backdateBlocker(policy);
  const canMake = can('invoice.backdate') && policy?.allowedForUser !== false;

  // The CSV holds the whole period, not just the page on screen.
  const exportCsv = async () => {
    setExporting(true);
    let all;
    try {
      all = (await api.get('/backdate/register', { params: { from, to, on } })).data.items || [];
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not export late entries');
      return;
    } finally {
      setExporting(false);
    }
    const head = ['Bill no.', 'Bill date', 'Entered at', 'Entered by', 'Days late', 'Reason', 'Type', 'Branch', 'Customer / party', 'PAN', 'Currencies', 'Total INR', 'Status'];
    const rows = all.map((r) => [r.invoiceNumber || 'Draft', r.billDate, fmtAt(r.enteredAt), r.enteredByName, r.daysLate, r.reason, r.transactionType, r.branchCode, r.name, r.pan, r.currencies, r.totalInvoiceValue, r.status]);
    const csv = [head, ...rows].map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `late-entries-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title inline-flex items-center gap-2"><History className="w-6 h-6 text-amber-600" /> Back-dated Bills</h1>
          <p className="text-sm text-slate-500 max-w-2xl">
            Late entry of deals that really happened on an earlier day, such as when the system was down or an entry was missed. Each one is
            dated on the deal&apos;s day, so stock and the FLM registers for that day update, and it stays marked as a late entry with the
            real entry time, user and reason.
          </p>
        </div>
        {canMake && (
          <div className="flex flex-wrap gap-2">
            <Link to="/bills/backdated/new" aria-disabled={Boolean(blocker)}
              className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold text-white ${blocker ? 'bg-slate-300 pointer-events-none' : 'bg-amber-600 hover:bg-amber-700'}`}
              data-testid="new-backdated-bill">
              <FilePlus2 className="w-4 h-4" /> Back-dated bill
            </Link>
            <Link to="/corporate/bills/backdated/new" aria-disabled={Boolean(blocker)}
              className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold ${blocker ? 'bg-slate-100 text-slate-400 pointer-events-none' : 'bg-white border border-amber-300 text-amber-800 hover:bg-amber-50'}`}>
              <Briefcase className="w-4 h-4" /> Back-dated bulk bill
            </Link>
          </div>
        )}
      </div>

      {policy && (
        <div className={`flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border px-4 py-3 text-sm ${blocker ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700'}`} data-testid="backdate-policy">
          {blocker ? (
            <span className="inline-flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-600" /> {blocker}
              {policy.allowedForUser && !policy.enabled && user?.role === 'admin' && <Link to="/settings" className="font-semibold underline">Open Settings</Link>}
            </span>
          ) : (
            <>
              <span><b>Switched on</b> for this company</span>
              <span>Allowed from <b>{fmtDay(policy.earliest)}</b> to <b>{fmtDay(policy.latest)}</b></span>
              <span>Numbering: <b>{policy.numbering === 'separate' ? 'separate late-entry series (L…)' : 'next number in the year’s series'}</b></span>
            </>
          )}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-end gap-3 p-4 border-b border-[#eef1f7]">
          <h2 className="font-semibold text-slate-900 mr-auto">Late-entry register</h2>
          <label className="text-xs text-slate-500">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="block mt-0.5 h-9 px-2 text-sm border border-slate-200 rounded-lg" /></label>
          <label className="text-xs text-slate-500">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="block mt-0.5 h-9 px-2 text-sm border border-slate-200 rounded-lg" /></label>
          <label className="text-xs text-slate-500">Period by
            <select value={on} onChange={(e) => setOn(e.target.value)} className="block mt-0.5 h-9 px-2 text-sm border border-slate-200 rounded-lg">
              <option value="bill">Bill date</option>
              <option value="entered">Date entered</option>
            </select>
          </label>
          <button type="button" onClick={exportCsv} disabled={!total || exporting} className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50">
            <Download className="w-4 h-4" /> CSV
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="late-register">
            <thead>
              <tr className="text-left border-b border-[#eef1f7] text-xs text-slate-500">
                <th className="py-2.5 pl-4 pr-2">Bill</th>
                <th className="py-2.5 px-2">Bill date</th>
                <th className="py-2.5 px-2">Entered</th>
                <th className="py-2.5 px-2">Reason</th>
                <th className="py-2.5 px-2">Customer / party</th>
                <th className="py-2.5 px-2 text-right">Total</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 pr-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {items.map((r) => (
                <Fragment key={r._id}>
                  <tr className="align-top">
                    <td className="py-3 pl-4 pr-2">
                      <Link to={`/${r.billKind === 'bill_of_supply' ? 'corporate/bills' : 'bills'}?q=${encodeURIComponent(r.invoiceNumber || r.name)}`} className="font-mono font-semibold text-teal-700 hover:underline">{r.invoiceNumber || 'Draft'}</Link>
                      <div className="text-[11px] text-slate-500">{r.transactionType} · {r.branchCode}</div>
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap font-medium">{fmtDay(r.billDate)}</td>
                    <td className="py-3 px-2 whitespace-nowrap">
                      <div>{fmtAt(r.enteredAt)}</div>
                      <div className="text-[11px] text-slate-500">{r.enteredByName} · {r.daysLate} day{r.daysLate === 1 ? '' : 's'} late</div>
                    </td>
                    <td className="py-3 px-2 max-w-xs text-slate-700">{r.reason}</td>
                    <td className="py-3 px-2">
                      <div className="font-medium text-slate-900">{r.name}</div>
                      <div className="text-[11px] text-slate-500">{r.currencies}</div>
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold whitespace-nowrap">{inr(r.totalInvoiceValue)}</td>
                    <td className="py-3 px-2 capitalize">{r.status}</td>
                    <td className="py-3 pr-4 text-right">
                      <button type="button" onClick={() => setOpen(open === r._id ? null : r._id)} className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900">
                        Trail <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open === r._id ? 'rotate-180' : ''}`} />
                      </button>
                    </td>
                  </tr>
                  {open === r._id && (
                    <tr className="bg-slate-50">
                      <td colSpan={8} className="px-4 py-3">
                        <ol className="space-y-1 text-xs text-slate-700">
                          {r.trail.map((t, i) => (
                            <li key={i}><span className="text-slate-500">{fmtAt(t.at)}</span> · {ACTIONS[t.action] || t.action} · {t.userName}</li>
                          ))}
                          {!r.trail.length && <li className="text-slate-500">No audit entries found.</li>}
                        </ol>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!loading && !items.length && (
                <tr><td colSpan={8}><div className="empty-state auto">No late entries in this period.</div></td></tr>
              )}
              {loading && !items.length && (
                <tr><td colSpan={8} className="py-4 px-4"><div className="skeleton h-9" /></td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          loading={loading}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          className="rounded-b-2xl"
          testId="late-pagination"
        />
      </div>
    </div>
  );
}
