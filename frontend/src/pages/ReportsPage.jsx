import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, FileSpreadsheet, Lock, Unlock, RefreshCw, Printer } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import PdfPreviewModal from '../components/PdfPreviewModal';
import Pagination, { useClientPage } from '../components/Pagination';

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n ?? '');

const TABS = [
  { id: 'flm', label: 'FLM Reports' },
  { id: 'register', label: 'Purchase & Sales Registers' },
  { id: 'ratio', label: '75% Sales Ratio' },
  { id: 'dayclose', label: 'Day-End Close' }
];

const INSTRUMENTS = [
  { id: 'CN', label: 'Currency notes' },
  { id: 'CARD', label: 'Forex cards' },
  { id: 'TC', label: "Travellers' cheques" }
];

const inputCls = 'px-3 py-2 text-sm border border-slate-200 rounded-lg';

// Every RBI FLM report, under its exact name (the server holds the same list and builds each one).
const FLM_LIST = [
  { id: 'flm1', code: 'FLM 1', name: 'Daily Sale Purchase Summary', period: 'day', instrumentPick: true },
  { id: 'flm2', code: 'FLM 2', name: 'Encashed TC Balance', period: 'day' },
  { id: 'flm3', code: 'FLM 3', name: 'Public Purchase', period: 'range' },
  { id: 'flm4', code: 'FLM 4', name: 'Bulk Purchase', period: 'range' },
  { id: 'flm5', code: 'FLM 5', name: 'Retail Sale Details of Passenger', period: 'range' },
  { id: 'flm6', code: 'FLM 6', name: 'Bulk Sale', period: 'range' },
  { id: 'flm7', code: 'FLM 7', name: 'Surrender Statement', period: 'range' },
  { id: 'flm8', code: 'FLM 8', name: 'Monthly Sale Purchase Summary', period: 'month', instrumentPick: true },
  { id: 'flm8n', code: 'FLM 8', name: 'Monthly CN Summary (New Format)', period: 'month' },
  { id: 'flm9', code: 'FLM 9', name: 'Quarterly CN Summary (New Format)', period: 'quarter' },
  { id: 'aboveusd', code: '', name: 'Transactions Above USD', period: 'range', usdPick: true }
];
const istQuarter = () => {
  const d = istToday();
  return `${d.slice(0, 4)}-Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}`;
};
const quarterOptions = () => {
  const y = Number(istToday().slice(0, 4));
  const out = [];
  for (let yy = y + 1; yy >= y - 3; yy -= 1) for (let q = 4; q >= 1; q -= 1) out.push({ id: `${yy}-Q${q}`, label: `${yy} Q${q} (${['Jan-Mar', 'Apr-Jun', 'Jul-Sep', 'Oct-Dec'][q - 1]})` });
  return out;
};

// One generic table for every FLM report: the same columns the PDF and Excel carry.
// The report arrives whole (its totals, Excel, PDF and print cover every row). Transaction lists (date-range
// reports) show a page at a time on screen; the day / month / quarter summaries stay one statement.
function FlmTable({ report, onOpenBill, paged }) {
  const pg = useClientPage(report.rows, 'flmReport', [report], 10);
  const rows = paged ? pg.rows : report.rows;
  const offset = paged ? pg.offset : 0;
  if (!report.rows.length) return <div className="empty-state auto">Nothing to report for this period.</div>;
  const cell = (c, v) => (c.number ? fmt(v) : v ?? '');
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
    <div className="overflow-x-auto px-3 pt-3">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left font-medium text-slate-500 border-b border-slate-200">
            {report.columns.map((c) => (
              <th key={c.key + c.label} className={`pb-2 pr-3 align-bottom ${c.number || c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#eef1f7]">
          {rows.map((r, i) => (
            <tr key={offset + i} className={`${r._bold ? 'font-semibold bg-slate-50' : ''} ${r.status === 'reversed' ? 'text-slate-400 line-through' : ''}`}>
              {report.columns.map((c) => (
                <td key={c.key + c.label} className={`py-1.5 pr-3 ${c.number || c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                  {c.key === 'billNo' && r.invoiceId ? (
                    <button
                      type="button"
                      onClick={() => onOpenBill(r.invoiceId)}
                      title="Open this bill"
                      className="text-teal-700 hover:underline font-medium whitespace-nowrap"
                    >
                      {r.billNo}
                    </button>
                  ) : (
                    cell(c, r[c.key])
                  )}
                </td>
              ))}
            </tr>
          ))}
          {report.totalsRow && (
            <tr className="font-semibold bg-slate-50">
              {report.columns.map((c) => (
                <td key={c.key + c.label} className={`py-1.5 pr-3 ${c.number ? 'text-right tabular-nums' : ''}`}>{cell(c, report.totalsRow[c.key])}</td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
    {paged ? (
      <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPageChange={pg.setPage} onPageSizeChange={pg.setPageSize} testId="flm-pagination" />
    ) : (
      <div className="h-3" />
    )}
    </div>
  );
}

// The purchase / sales register rows, a page at a time on screen.
function RegisterRows({ rows, children }) {
  const pg = useClientPage(rows, 'registerReport', [rows]);
  return children(pg);
}

export default function ReportsPage() {
  const { user, can } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [tab, setTab] = useState('flm');
  const [flmId, setFlmId] = useState('flm1');
  const flmDef = FLM_LIST.find((f) => f.id === flmId);
  const [quarter, setQuarter] = useState(istQuarter());
  const [minUsd, setMinUsd] = useState('10000');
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
  const viewKey = tab === 'flm' ? `flm:${flmId}` : tab;
  const report = loaded.tab === viewKey ? loaded.report : null;
  const [ratioTouched, setRatioTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [closes, setCloses] = useState([]);
  const [closeDate, setCloseDate] = useState(istToday());

  const params = () => {
    const p = { branchCode };
    if (tab === 'flm') {
      if (flmDef.period === 'day') p.date = date;
      if (flmDef.period === 'month') p.month = month;
      if (flmDef.period === 'quarter') p.quarter = quarter;
      if (flmDef.period === 'range') Object.assign(p, { from, to });
      if (flmDef.instrumentPick) p.instrument = instrument;
      if (flmDef.usdPick) p.minUsd = minUsd;
    }
    if (tab === 'register') Object.assign(p, { from, to, type: regType, party: regParty, format: regFormat });
    // First view of the ratio tab: let the server pick the current quarter.
    if (tab === 'ratio' && ratioTouched) Object.assign(p, { from, to });
    return p;
  };
  const path = { flm: `/reports/flm/${flmId}`, register: '/reports/register', ratio: '/reports/sales-purchase-ratio' }[tab];

  const load = async () => {
    if (tab === 'dayclose') {
      const { data } = await api.get('/day-close', { params: { branchCode } });
      setCloses(data.items || []);
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.get(path, { params: params() });
      setLoaded({ tab: viewKey, report: data.report });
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
  }, [tab, flmId]);

  // Each report row links back to its bill: open the bill's own PDF, as the Bills page does.
  const [billDoc, setBillDoc] = useState(null);
  const openBill = async (invoiceId) => {
    try {
      const { data } = await api.post(`/pdfs/generate/${invoiceId}`);
      setBillDoc(data.document);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not open this bill');
    }
  };

  // Print: open the RBI-format PDF in a new tab and bring up the print dialog there.
  const print = async () => {
    const w = window.open('', '_blank');
    try {
      const res = await api.get(path, { params: { ...params(), export: 'pdf' }, responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      if (w) {
        w.location.href = url;
        w.onload = () => w.print();
      } else window.open(url, '_blank');
    } catch {
      w?.close();
      toast.error('Could not open the report for printing');
    }
  };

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
        <h1 className="page-title">RBI Reports</h1>
        <p className="text-xs text-slate-500">
          FLM registers and statements built from your bills and stock ledger. Leave the branch blank for a consolidated view.
        </p>
      </div>

      <div className="segmented">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`segmented-item ${tab === t.id ? 'is-active' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'flm' && (
        <div className="bg-white rounded-xl border border-slate-200 p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1">
          {FLM_LIST.map((f) => (
            <button
              key={f.id}
              onClick={() => setFlmId(f.id)}
              className={`text-left px-3 py-2 rounded-lg text-sm ${flmId === f.id ? 'bg-navy-800 text-white' : 'hover:bg-slate-50 text-slate-700'}`}
            >
              {f.code && <span className="font-semibold mr-1.5">{f.code}</span>}
              {f.name}
            </button>
          ))}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {branchInput}
          {tab === 'flm' && flmDef.period === 'day' && labelled('As on', <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />)}
          {tab === 'flm' && flmDef.period === 'month' && labelled('Month', <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls} />)}
          {tab === 'flm' && flmDef.period === 'quarter' && labelled('Quarter', select(quarter, setQuarter, quarterOptions()))}
          {tab === 'flm' && flmDef.usdPick && labelled('USD and above', <input type="number" min="1" value={minUsd} onChange={(e) => setMinUsd(e.target.value)} className={`${inputCls} w-32`} />)}
          {(tab === 'register' || tab === 'ratio' || (tab === 'flm' && flmDef.period === 'range')) && (
            <>
              {labelled('From', <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />)}
              {labelled('To', <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />)}
            </>
          )}
          {tab === 'flm' && flmDef.instrumentPick && labelled('Instrument', select(instrument, setInstrument, INSTRUMENTS))}
          {tab === 'register' && (
            <>
              {labelled('Register', select(regType, setRegType, [{ id: 'Sale', label: 'Sales' }, { id: 'Purchase', label: 'Purchases' }]))}
              {labelled('With', select(regParty, setRegParty, [{ id: 'public', label: 'Public' }, { id: 'dealers', label: 'ADs / FFMCs / franchisees / abroad' }]))}
              {labelled('View', select(regFormat, setRegFormat, [{ id: 'detail', label: 'Detail' }, { id: 'summary', label: 'Summary by currency' }, { id: 'purpose', label: 'Purpose-wise' }]))}
            </>
          )}
          {tab === 'dayclose' && labelled('Day to close', <input type="date" value={closeDate} max={istToday()} onChange={(e) => setCloseDate(e.target.value)} className={inputCls} />)}

          {tab === 'dayclose' ? (
            <button onClick={doClose} className="inline-flex items-center gap-1.5 px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm rounded-lg">
              <Lock className="w-4 h-4" /> Close day
            </button>
          ) : (
            <button onClick={load} className="inline-flex items-center gap-1.5 px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm rounded-lg">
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
              <button onClick={print} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-200 rounded-lg">
                <Printer className="w-4 h-4 text-slate-600" /> Print
              </button>
            </>
          )}
        </div>

        {tab === 'flm' && report && (
          <>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{report.title}</h2>
              <div className="text-xs text-slate-500">{report.periodLine}</div>
            </div>
            <FlmTable report={report} onOpenBill={openBill} paged={flmDef?.period === 'range'} />
            <p className="text-[11px] text-slate-400">Click a bill number to open that bill. Late entries are shown on their deal date and say so in Remarks.</p>
          </>
        )}

        {tab === 'register' && report && (
          <div className="overflow-x-auto">
            {report.rows && (
              <RegisterRows rows={report.rows}>
              {(pg) => (
              <div className="rounded-xl border border-slate-200 overflow-hidden mb-4">
              <div className="overflow-x-auto px-3 pt-3">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left font-medium text-slate-500 border-b border-slate-200">
                    {['Date', 'Bill no.', 'Name', 'PAN', 'Passport / ID', 'Country', 'Purpose', 'Currency', 'FE amount', 'Rate', 'INR', 'Remarks'].map((h) => (
                      <th key={h} className={`pb-2 pr-3 ${['FE amount', 'Rate', 'INR'].includes(h) ? 'text-right' : ''}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f7]">
                  {pg.rows.map((r, i) => (
                    <tr key={pg.offset + i} className={r.status === 'reversed' ? 'text-slate-400 line-through' : ''}>
                      <td className="py-1.5 pr-3">{r.date}</td>
                      <td className="py-1.5 pr-3 text-teal-700">
                        <button type="button" onClick={() => openBill(r.invoiceId)} title="Open this bill" className="hover:underline font-medium">{r.billNo}</button>
                        {r.lateEntry && <span className="ml-1.5 px-1 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800 no-underline" title="Back-dated bill (late entry)">Late</span>}
                      </td>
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
                  {!pg.total && (
                    <tr><td colSpan={12}><div className="empty-state auto">Nothing to report for this period.</div></td></tr>
                  )}
                </tbody>
              </table>
              </div>
              <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPageChange={pg.setPage} onPageSizeChange={pg.setPageSize} testId="register-pagination" />
              </div>
              )}
              </RegisterRows>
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
                <tbody className="divide-y divide-[#eef1f7]">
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
              <tbody className="divide-y divide-[#eef1f7]">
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
                    <td colSpan={6}><div className="empty-state auto">No days closed yet.</div></td>
                  </tr>
                )}
              </tbody>
            </table>
          </>
        )}
      </div>

      {billDoc && <PdfPreviewModal documentId={billDoc._id} fileName={billDoc.fileName} onClose={() => setBillDoc(null)} />}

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
