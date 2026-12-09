import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, FileSpreadsheet, Lock, Unlock, RefreshCw } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n ?? '');

const TABS = [
  { id: 'flm1', label: 'FLM 1 Daily Summary' },
  { id: 'register', label: 'Purchase & Sales Registers' },
  { id: 'flm8', label: 'FLM 8 Monthly' },
  { id: 'ratio', label: '75% Sales Ratio' },
  { id: 'dayclose', label: 'Day-End Close' }
];

const INSTRUMENTS = [
  { id: 'CN', label: 'Currency notes' },
  { id: 'CARD', label: 'Forex cards' },
  { id: 'TC', label: "Travellers' cheques" }
];

const inputCls = 'px-3 py-2 text-sm border border-slate-200 rounded-lg';

// FLM 1 and FLM 8 share a layout: particulars down the side, one column per currency.
function SummaryGrid({ report }) {
  if (!report.currencies.length) return <p className="text-xs text-slate-400 py-6 text-center">No stock movement in this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-200">
            <th className="pb-2 pr-4">Particulars</th>
            {report.currencies.map((c) => (
              <th key={c} className="pb-2 text-right pr-2">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {report.rows.map((r) => (
            <tr key={r.key} className={r.total ? 'font-semibold bg-slate-50' : ''}>
              <td className="py-1.5 pr-4 text-slate-700">{r.label}</td>
              {report.currencies.map((c) => (
                <td key={c} className="py-1.5 text-right pr-2 tabular-nums">{fmt(report.columns[c][r.key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsPage() {
  const { user, can } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [tab, setTab] = useState('flm1');
  const [branchCode, setBranchCode] = useState(isAdmin ? '' : user?.branchCode || '');
  const [date, setDate] = useState(istToday());
  const [month, setMonth] = useState(istToday().slice(0, 7));
  const [from, setFrom] = useState(istToday());
  const [to, setTo] = useState(istToday());
  const [instrument, setInstrument] = useState('CN');
  const [regType, setRegType] = useState('Sale');
  const [regParty, setRegParty] = useState('public');
  const [regFormat, setRegFormat] = useState('detail');
  const [loaded, setLoaded] = useState({ tab: null, report: null });
  // Only show a report on the tab it was loaded for, so switching tabs never renders the wrong shape.
  const report = loaded.tab === tab ? loaded.report : null;
  const [ratioTouched, setRatioTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [closes, setCloses] = useState([]);
  const [closeDate, setCloseDate] = useState(istToday());

  const params = () => {
    const p = { branchCode };
    if (tab === 'flm1') Object.assign(p, { date, instrument });
    if (tab === 'flm8') Object.assign(p, { month, instrument });
    if (tab === 'register') Object.assign(p, { from, to, type: regType, party: regParty, format: regFormat });
    // First view of the ratio tab: let the server pick the current quarter.
    if (tab === 'ratio' && ratioTouched) Object.assign(p, { from, to });
    return p;
  };
  const path = { flm1: '/reports/flm1', flm8: '/reports/flm8', register: '/reports/register', ratio: '/reports/sales-purchase-ratio' }[tab];

  const load = async () => {
    if (tab === 'dayclose') {
      const { data } = await api.get('/day-close', { params: { branchCode } });
      setCloses(data.items || []);
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.get(path, { params: params() });
      setLoaded({ tab, report: data.report });
      if (tab === 'ratio') {
        setFrom(data.report.from);
        setTo(data.report.to);
        setRatioTouched(true);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [tab]);

  const download = async (type) => {
    try {
      const res = await api.get(path, { params: { ...params(), export: type }, responseType: 'blob' });
      const name = (res.headers['content-disposition'] || '').match(/filename="([^"]+)"/)?.[1] || `report.${type}`;
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Export failed');
    }
  };

  const doClose = async () => {
    try {
      await api.post('/day-close', { branchCode: branchCode || user?.branchCode, businessDate: closeDate });
      toast.success(`${closeDate} closed`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not close the day');
    }
  };
  const [reopening, setReopening] = useState(null);
  const [reopenReason, setReopenReason] = useState('');
  const doReopen = async () => {
    try {
      await api.delete(`/day-close/${reopening.branchCode}/${reopening.businessDate}`, { data: { reason: reopenReason } });
      toast.success(`${reopening.businessDate} reopened`);
      setReopening(null);
      setReopenReason('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not reopen');
    }
  };

  const branchInput = (
    <div>
      <label className="block text-[11px] text-slate-500 mb-0.5">Branch</label>
      <input
        disabled={!isAdmin}
        value={branchCode}
        onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
        placeholder={tab === 'dayclose' ? `Your branch (${user?.branchCode || ''})` : 'All branches (consolidated)'}
        className={`${inputCls} w-52 disabled:bg-slate-50`}
      />
    </div>
  );
  const labelled = (label, el) => (
    <div>
      <label className="block text-[11px] text-slate-500 mb-0.5">{label}</label>
      {el}
    </div>
  );
  const select = (value, set, opts) => (
    <select value={value} onChange={(e) => set(e.target.value)} className={inputCls}>
      {opts.map((o) => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">RBI Reports</h1>
        <p className="text-xs text-slate-500">
          FLM registers and statements built from your bills and stock ledger. Leave the branch blank for a consolidated view.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${tab === t.id ? 'bg-[#0f766e] text-white' : 'bg-white text-slate-600 border border-slate-200'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {branchInput}
          {tab === 'flm1' && labelled('As on', <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />)}
          {tab === 'flm8' && labelled('Month', <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls} />)}
          {(tab === 'register' || tab === 'ratio') && (
            <>
              {labelled('From', <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />)}
              {labelled('To', <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />)}
            </>
          )}
          {(tab === 'flm1' || tab === 'flm8') && labelled('Instrument', select(instrument, setInstrument, INSTRUMENTS))}
          {tab === 'register' && (
            <>
              {labelled('Register', select(regType, setRegType, [{ id: 'Sale', label: 'Sales' }, { id: 'Purchase', label: 'Purchases' }]))}
              {labelled('With', select(regParty, setRegParty, [{ id: 'public', label: 'Public' }, { id: 'dealers', label: 'ADs / FFMCs / franchisees / abroad' }]))}
              {labelled('View', select(regFormat, setRegFormat, [{ id: 'detail', label: 'Detail' }, { id: 'summary', label: 'Summary by currency' }, { id: 'purpose', label: 'Purpose-wise' }]))}
            </>
          )}
          {tab === 'dayclose' && labelled('Day to close', <input type="date" value={closeDate} max={istToday()} onChange={(e) => setCloseDate(e.target.value)} className={inputCls} />)}

          {tab === 'dayclose' ? (
            <button onClick={doClose} className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-sm rounded-lg">
              <Lock className="w-4 h-4" /> Close day
            </button>
          ) : (
            <button onClick={load} className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-sm rounded-lg">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Show
            </button>
          )}
          {tab !== 'ratio' && tab !== 'dayclose' && (
            <>
              <button onClick={() => download('xlsx')} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Excel
              </button>
              <button onClick={() => download('pdf')} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg">
                <Download className="w-4 h-4 text-rose-700" /> PDF
              </button>
            </>
          )}
        </div>

        {tab === 'flm1' && report && (
          <>
            <div className="text-xs text-slate-500">
              Daily Summary and Balance Book (Annex IV) · {report.branchCode === 'ALL' ? 'All branches' : report.branchCode} · {report.from}
              {report.dayClosed && <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-900 text-white">Day closed</span>}
            </div>
            <SummaryGrid report={report} />
          </>
        )}
        {tab === 'flm8' && report && (
          <>
            <div className="text-xs text-slate-500">
              Monthly consolidated statement for {report.month}. FFMCs submit this to RBI through APConnect by the 10th of the next month.
            </div>
            <SummaryGrid report={report} />
          </>
        )}

        {tab === 'register' && report && (
          <div className="overflow-x-auto">
            {report.rows && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left font-medium text-slate-500 border-b border-slate-200">
                    {['Date', 'Bill no.', 'Name', 'PAN', 'Passport / ID', 'Country', 'Purpose', 'Currency', 'FE amount', 'Rate', 'INR', 'Remarks'].map((h) => (
                      <th key={h} className={`pb-2 pr-3 ${['FE amount', 'Rate', 'INR'].includes(h) ? 'text-right' : ''}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.rows.map((r, i) => (
                    <tr key={i} className={r.status === 'reversed' ? 'text-slate-400 line-through' : ''}>
                      <td className="py-1.5 pr-3">{r.date}</td>
                      <td className="py-1.5 pr-3 text-teal-700">{r.billNo}</td>
                      <td className="py-1.5 pr-3">{r.name}</td>
                      <td className="py-1.5 pr-3 font-mono">{r.pan}</td>
                      <td className="py-1.5 pr-3">{r.passportOrId}</td>
                      <td className="py-1.5 pr-3">{r.countryToVisit}</td>
                      <td className="py-1.5 pr-3">{r.purpose}</td>
                      <td className="py-1.5 pr-3">{r.currency} {r.instrument !== 'CN' ? r.instrument : ''}</td>
                      <td className="py-1.5 pr-3 text-right">{fmt(r.foreignAmount)}</td>
                      <td className="py-1.5 pr-3 text-right">{r.rate}</td>
                      <td className="py-1.5 pr-3 text-right">{fmt(r.inrAmount)}</td>
                      <td className="py-1.5 pr-3 no-underline">{r.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(report.summary || report.purposeWise) && (
              <table className="w-full text-sm max-w-2xl">
                <thead>
                  <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                    <th className="pb-2">{report.summary ? 'Currency / type' : 'Purpose'}</th>
                    <th className="pb-2 text-right">Lines</th>
                    <th className="pb-2 text-right">FE amount</th>
                    <th className="pb-2 text-right">INR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(report.summary || report.purposeWise).map((g) => (
                    <tr key={g.key}>
                      <td className="py-1.5">{g.key}</td>
                      <td className="py-1.5 text-right">{g.count}</td>
                      <td className="py-1.5 text-right">{fmt(g.foreignAmount)}</td>
                      <td className="py-1.5 text-right">{fmt(g.inrAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="pt-3 text-sm font-semibold text-slate-900">
              {report.totals.bills} bills · {fmt(report.totals.inrAmount)} INR
              <span className="ml-2 text-xs font-normal text-slate-500">Reversed bills are shown struck through and are not counted.</span>
            </div>
          </div>
        )}

        {tab === 'ratio' && report && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Notes sold to the public</div>
              <div className="text-lg font-semibold">₹{fmt(report.salesToPublicInr)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Notes bought from ADs / FFMCs</div>
              <div className="text-lg font-semibold">₹{fmt(report.purchasesFromAdFfmcInr)}</div>
            </div>
            <div className={`rounded-lg border p-4 ${report.meetsRequirement ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
              <div className="text-xs text-slate-500">Sales as % of those purchases (RBI minimum 75%)</div>
              <div className="text-lg font-semibold">{report.ratioPercent === null ? 'No purchases from ADs/FFMCs' : `${report.ratioPercent}%`}</div>
            </div>
          </div>
        )}

        {tab === 'dayclose' && (
          <>
            <p className="text-xs text-slate-500">
              Closing a day locks it for that branch: bills dated that day can't be issued, and no stock can be moved on it. Drafts can
              still be saved. Only an admin can reopen a day, with a reason.
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="pb-2">Day</th>
                  <th className="pb-2">Branch</th>
                  <th className="pb-2">Closed by</th>
                  <th className="pb-2">Closed at</th>
                  <th className="pb-2">Closing stock</th>
                  {isAdmin && <th className="pb-2" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closes.map((c) => (
                  <tr key={c._id}>
                    <td className="py-2 font-medium">{c.businessDate}</td>
                    <td className="py-2">{c.branchCode}</td>
                    <td className="py-2">{c.closedBy?.name}</td>
                    <td className="py-2 text-xs text-slate-500">{new Date(c.closedAt).toLocaleString('en-IN')}</td>
                    <td className="py-2 text-xs text-slate-600">
                      {c.closingBalances.map((b) => `${b.currencyCode}${b.instrument !== 'CN' ? ` ${b.instrument}` : ''} ${b.balance.toLocaleString('en-IN')}`).join(', ')}
                    </td>
                    {can('day.reopen', c.branchCode) && (
                      <td className="py-2 text-right">
                        <button onClick={() => setReopening(c)} className="inline-flex items-center gap-1 text-xs text-rose-700 hover:underline">
                          <Unlock className="w-3.5 h-3.5" /> Reopen
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {closes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-slate-400">No days closed yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </>
        )}
      </div>

      {reopening && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Reopen {reopening.businessDate} for {reopening.branchCode}</h2>
            <input autoFocus value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} placeholder="Reason (required)" className={`${inputCls} w-full`} />
            <div className="flex justify-end gap-2">
              <button onClick={() => setReopening(null)} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg">Keep closed</button>
              <button onClick={doReopen} className="px-3 py-1.5 text-sm bg-rose-600 text-white rounded-lg">Reopen day</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
