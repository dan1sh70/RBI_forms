import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, FileSpreadsheet, Lock, Unlock, RefreshCw, Printer, DollarSign, CalendarRange, FileArchive, ShieldAlert } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import PdfPreviewModal from '../components/PdfPreviewModal';
import { Statement, StatementTable, showDate } from '../components/ReportStatement';
import Pagination, { useClientPage } from '../components/Pagination';
import FinnetStrModal from '../components/FinnetStrModal';
import { downloadFinnet } from '../utils/finnetDownload';

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n ?? '');

const TABS = [
  { id: 'flm', label: 'FLM Reports' },
  { id: 'register', label: 'Purchase & Sales Registers' },
  { id: 'ratio', label: '75% Sales Ratio' },
  { id: 'gst', label: 'GST & TCS' },
  { id: 'compliance', label: 'FIU-IND & CIMS' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'dayclose', label: 'Day-End Close' }
];

// GST, compliance and accounts reports (the server holds the same list in businessReports.js).
const BIZ_LIST = [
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
const BIZ_TABS = ['gst', 'compliance', 'accounts'];
const BIZ_UNPAGED = new Set(['pl', 'trialbalance']);
const BIZ_INTRO = {
  gst: 'GST worked out on each bill under CGST Rule 32(2)(b), totalled the way GSTR-1 and GSTR-3B ask for it.',
  compliance: 'LRS daily return for RBI CIMS, and the cash and suspicious transaction reports FIU-IND expects from a money changer.',
  accounts: 'Books built from your bills, cash entries and expenses: cash and bank books, expenses, journal, trial balance and net profit.'
};

const INSTRUMENTS = [
  { id: 'CN', label: 'Currency notes' },
  { id: 'CARD', label: 'Forex cards' },
  { id: 'TC', label: "Travellers' cheques" }
];

const inputCls = 'h-10 px-3 text-sm border border-slate-200 rounded-lg';
const exportBtn = 'inline-flex items-center gap-1.5 h-10 px-3 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50';
const primaryBtn = 'inline-flex items-center gap-1.5 h-10 px-4 bg-navy-800 hover:bg-navy-700 text-white text-sm font-medium rounded-lg';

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
  { id: 'flm9', code: '', name: 'Quarterly CN Summary (New Format)', period: 'quarter' },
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

// Every FLM report is one statement: the same title block and columns the PDF carries.
// The report arrives whole (its totals, Excel, PDF and print cover every row). Transaction lists (date-range
// reports) show a page at a time on screen; the day / month / quarter summaries stay one statement.
function PagedStatement({ title, statement, columns, rows, totalsRow, paged, listKey, pageSize, testId, notes, renderCell }) {
  const pg = useClientPage(rows, listKey, [rows], pageSize);
  return (
    <Statement
      title={title}
      statement={statement}
      notes={notes}
      footer={paged && <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPageChange={pg.setPage} onPageSizeChange={pg.setPageSize} testId={testId} />}
    >
      <StatementTable columns={columns} rows={paged ? pg.rows : rows} totalsRow={totalsRow} renderCell={renderCell} />
    </Statement>
  );
}

const REGISTER_COLUMNS = [
  { key: 'date', label: 'Date', date: true },
  { key: 'billNo', label: 'Bill no.', nowrap: true },
  { key: 'name', label: 'Name' },
  { key: 'pan', label: 'PAN', nowrap: true },
  { key: 'passportOrId', label: 'Passport / ID' },
  { key: 'countryToVisit', label: 'Country' },
  { key: 'purpose', label: 'Purpose' },
  { key: 'currency', label: 'Currency', nowrap: true },
  { key: 'foreignAmount', label: 'FE amount', number: true },
  { key: 'rate', label: 'Rate', align: 'right' },
  { key: 'inrAmount', label: 'INR', number: true },
  { key: 'remarks', label: 'Remarks' }
];
const groupColumns = (label) => [
  { key: 'key', label },
  { key: 'count', label: 'Lines', align: 'right' },
  { key: 'foreignAmount', label: 'FE amount', number: true },
  { key: 'inrAmount', label: 'INR', number: true }
];

export default function ReportsPage() {
  const { user, can } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [tab, setTab] = useState('flm');
  const [flmId, setFlmId] = useState('flm1');
  const flmDef = FLM_LIST.find((f) => f.id === flmId);
  const [bizIds, setBizIds] = useState({ gst: 'gstsummary', compliance: 'lrsdaily', accounts: 'pl' });
  const isBiz = BIZ_TABS.includes(tab);
  const bizId = isBiz ? bizIds[tab] : null;
  const bizDef = BIZ_LIST.find((b) => b.id === bizId);
  // The period picker follows whichever report list is showing.
  const pickDef = tab === 'flm' ? flmDef : isBiz ? bizDef : null;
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
  const viewKey = tab === 'flm' ? `flm:${flmId}` : isBiz ? `${tab}:${bizId}` : tab;
  const report = loaded.tab === viewKey ? loaded.report : null;
  const [ratioTouched, setRatioTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [closes, setCloses] = useState(null);
  const [closeDate, setCloseDate] = useState(istToday());
  // FIU-IND FINnet upload files (admins): CTR for the month, STR from the bills ticked in the red-flag list.
  const [finnetNotes, setFinnetNotes] = useState(null);
  const [strBills, setStrBills] = useState([]);
  const [strOpen, setStrOpen] = useState(false);

  const params = () => {
    const p = { branchCode };
    if (pickDef) {
      if (pickDef.period === 'day') p.date = date;
      if (pickDef.period === 'month') p.month = month;
      if (pickDef.period === 'quarter') p.quarter = quarter;
      if (pickDef.period === 'range') Object.assign(p, { from, to });
      if (pickDef.instrumentPick) p.instrument = instrument;
      if (pickDef.usdPick) p.minUsd = minUsd;
    }
    if (tab === 'register') Object.assign(p, { from, to, type: regType, party: regParty, format: regFormat });
    // First view of the ratio tab: let the server pick the current quarter.
    if (tab === 'ratio' && ratioTouched) Object.assign(p, { from, to });
    return p;
  };
  const path = isBiz ? `/reports/business/${bizId}` : { flm: `/reports/flm/${flmId}`, register: '/reports/register', ratio: '/reports/sales-purchase-ratio' }[tab];

  const load = async () => {
    if (tab === 'dayclose') {
      const { data } = await api.get('/day-close', { params: { branchCode } });
      setCloses({ items: data.items || [], statement: data.statement });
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
  }, [tab, flmId, bizId]);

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

  const finnetCtr = async () => {
    try {
      const warnings = await downloadFinnet('get', '/reports/finnet/ctr', { params: { month, branchCode } });
      setFinnetNotes(warnings);
      toast.success('CTR file downloaded. Upload it on FINGate under Bulk Data Upload.');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const toggleStrBill = (billNo) => setStrBills((list) => (list.includes(billNo) ? list.filter((b) => b !== billNo) : [...list, billNo]));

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

  // Cells that are more than their value.
  const billLink = (r) => (
    <button type="button" onClick={() => openBill(r.invoiceId)} title="Open this bill" className="text-teal-700 hover:underline font-medium whitespace-nowrap">
      {r.billNo}
    </button>
  );
  const billCell = (c, r) => (c.key === 'billNo' && r.invoiceId ? billLink(r) : undefined);
  // Red-flag list: admins tick the bills that go into an STR.
  const bizCell = (c, r) => {
    if (bizId === 'stralerts' && isAdmin && c.key === 'srNo' && r.billNo) {
      return (
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={strBills.includes(r.billNo)} onChange={() => toggleStrBill(r.billNo)} aria-label={`Put bill ${r.billNo} in the STR`} />
          {r.srNo}
        </label>
      );
    }
    return billCell(c, r);
  };
  const registerCell = (c, r) => {
    if (c.key === 'billNo') {
      return (
        <>
          {billLink(r)}
          {r.lateEntry && <span className="ml-1.5 px-1 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800" title="Back-dated bill (late entry)">Late</span>}
        </>
      );
    }
    if (c.key === 'currency') return `${r.currency} ${r.instrument !== 'CN' ? r.instrument : ''}`.trim();
    return undefined;
  };
  const closeCell = (c, r) => {
    if (c.key === 'businessDate') return <span className="font-semibold">{showDate(r.businessDate)}</span>;
    if (c.key === 'closedBy') return r.closedBy?.name || '';
    if (c.key === 'closedAt') return new Date(r.closedAt).toLocaleString('en-IN');
    if (c.key === 'closingBalances') {
      return (
        <span className="flex flex-wrap gap-1.5">
          {r.closingBalances.map((b) => (
            <span key={b.currencyCode + b.instrument} className="inline-flex gap-1.5 px-2 py-0.5 rounded-md bg-navy-50 ring-1 ring-navy-100 tabular-nums">
              <span className="font-semibold text-navy-800">{b.currencyCode}{b.instrument !== 'CN' ? ` ${b.instrument}` : ''}</span>
              {b.balance.toLocaleString('en-IN')}
            </span>
          ))}
        </span>
      );
    }
    if (c.key === 'reopen' && can('day.reopen', r.branchCode)) {
      return (
        <button onClick={() => setReopening(r)} className="inline-flex items-center gap-1 text-xs text-rose-700 hover:underline">
          <Unlock className="w-3.5 h-3.5" /> Reopen
        </button>
      );
    }
    return undefined;
  };

  const branchInput = (
    <div>
      <label className="block text-[11px] text-slate-500 mb-1">Branch</label>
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
      <label className="block text-[11px] text-slate-500 mb-1">{label}</label>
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
        <p className="mt-2 text-xs text-slate-500">
          {isBiz ? BIZ_INTRO[tab] : 'FLM registers and statements built from your bills and stock ledger.'} Leave the branch blank for a consolidated view.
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
            <button key={f.id} onClick={() => setFlmId(f.id)} aria-pressed={flmId === f.id} className={`report-pick ${flmId === f.id ? 'is-active' : ''}`}>
              <span className="code">{f.code || (f.usdPick ? <DollarSign className="w-3.5 h-3.5" aria-hidden="true" /> : <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" />)}</span>
              {f.name}
            </button>
          ))}
        </div>
      )}

      {isBiz && (
        <div className="bg-white rounded-xl border border-slate-200 p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
          {BIZ_LIST.filter((b) => b.group === tab).map((b) => (
            <button key={b.id} onClick={() => setBizIds((m) => ({ ...m, [tab]: b.id }))} aria-pressed={bizId === b.id} className={`report-pick ${bizId === b.id ? 'is-active' : ''}`}>
              <span className="code">{b.code}</span>
              {b.name}
            </button>
          ))}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {branchInput}
          {pickDef?.period === 'day' && labelled('As on', <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />)}
          {pickDef?.period === 'month' && labelled('Month', <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls} />)}
          {pickDef?.period === 'quarter' && labelled('Quarter', select(quarter, setQuarter, quarterOptions()))}
          {tab === 'flm' && flmDef.usdPick && labelled('USD and above', <input type="number" min="1" value={minUsd} onChange={(e) => setMinUsd(e.target.value)} className={`${inputCls} w-32`} />)}
          {(tab === 'register' || tab === 'ratio' || pickDef?.period === 'range') && (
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
            <button onClick={doClose} className={primaryBtn}>
              <Lock className="w-4 h-4" /> Close day
            </button>
          ) : (
            <button onClick={load} className={primaryBtn}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Show
            </button>
          )}
          {tab !== 'ratio' && tab !== 'dayclose' && (
            <div className="flex gap-2 lg:ml-auto">
              <button onClick={() => download('xlsx')} className={exportBtn}>
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Excel
              </button>
              <button onClick={() => download('pdf')} className={exportBtn}>
                <Download className="w-4 h-4 text-rose-700" /> PDF
              </button>
              <button onClick={print} className={exportBtn}>
                <Printer className="w-4 h-4 text-slate-600" /> Print
              </button>
              {isAdmin && bizId === 'ctr' && tab === 'compliance' && (
                <button onClick={finnetCtr} className={exportBtn} data-testid="finnet-ctr">
                  <FileArchive className="w-4 h-4 text-navy-700" /> FINnet upload file
                </button>
              )}
              {isAdmin && bizId === 'stralerts' && tab === 'compliance' && (
                <button onClick={() => setStrOpen(true)} className={exportBtn} data-testid="finnet-str-open">
                  <ShieldAlert className="w-4 h-4 text-rose-700" /> Prepare STR{strBills.length ? ` (${strBills.length})` : ''}
                </button>
              )}
            </div>
          )}
        </div>

        {isAdmin && tab === 'compliance' && (bizId === 'ctr' || bizId === 'stralerts') && (
          <p className="text-xs text-slate-500">
            {bizId === 'ctr'
              ? 'FINnet upload file: a zip for FIU-IND\'s FINGate 2.0 portal (Bulk Data Upload, report type CTR, line of business as registered). Due by the 15th of next month.'
              : 'Tick the bills you have decided are suspicious, then Prepare STR to make the FINnet upload file with your grounds of suspicion.'}{' '}
            Customers go in as non-customers with simplified KYC (KCS1 / KCS2), since a walk-in holds no account with you. Branch codes must match the
            branches in your FINGate profile.
          </p>
        )}
        {finnetNotes && bizId === 'ctr' && finnetNotes.length > 0 && (
          <div className="rounded-lg bg-amber-50 ring-1 ring-amber-200 p-3 text-xs text-amber-900 space-y-1" data-testid="finnet-warnings">
            <p className="font-semibold">Check these before you upload</p>
            <ul className="list-disc pl-4 space-y-0.5">{finnetNotes.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        )}

        {tab === 'dayclose' && (
          <p className="text-xs text-slate-500">
            Closing a day locks it for that branch: bills dated that day can't be issued, and no stock can be moved on it. Drafts can
            still be saved. Only an admin can reopen a day, with a reason.
          </p>
        )}
      </div>

      {tab === 'flm' && report && (
        <PagedStatement
          title={report.title}
          statement={report.statement}
          columns={report.columns}
          rows={report.rows}
          totalsRow={report.totalsRow}
          paged={flmDef?.period === 'range'}
          listKey="flmReport"
          pageSize={10}
          testId="flm-pagination"
          notes={flmDef?.period === 'range' ? ['Click a bill number to open that bill. Late entries are shown on their deal date and say so in Remarks.'] : []}
          renderCell={billCell}
        />
      )}

      {isBiz && report && (
        <PagedStatement
          title={report.title}
          statement={report.statement}
          columns={report.columns}
          rows={report.rows}
          totalsRow={report.totalsRow}
          paged={bizDef?.period !== 'day' && !BIZ_UNPAGED.has(bizId) && report.rows.length > 25}
          listKey="bizReport"
          pageSize={25}
          testId="biz-pagination"
          renderCell={bizCell}
        />
      )}

      {tab === 'register' && report && (
        <PagedStatement
          title={report.title}
          statement={report.statement}
          columns={report.rows ? REGISTER_COLUMNS : groupColumns(report.summary ? 'Currency / type' : 'Purpose')}
          rows={report.rows || report.summary || report.purposeWise}
          totalsRow={{ [report.rows ? 'date' : 'key']: `Total (${report.totals.bills} bills)`, inrAmount: report.totals.inrAmount }}
          paged={Boolean(report.rows)}
          listKey="registerReport"
          testId="register-pagination"
          notes={report.rows ? ['Click a bill number to open that bill.'] : []}
          renderCell={registerCell}
        />
      )}

      {tab === 'ratio' && report && (
        <Statement title="Sales to the public as a share of purchases from ADs / FFMCs" statement={report.statement}>
          <div className="stmt-scroll">
            <table className="stmt-table is-ledger">
              <thead>
                <tr>
                  <th scope="col">Particulars</th>
                  <th scope="col" className="num">INR</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><span className="flex"><span className="stmt-num">A.</span>Notes sold to the public</span></td>
                  <td className="num">{fmt(report.salesToPublicInr)}</td>
                </tr>
                <tr>
                  <td><span className="flex"><span className="stmt-num">B.</span>Notes bought from ADs / FFMCs</span></td>
                  <td className="num">{fmt(report.purchasesFromAdFfmcInr)}</td>
                </tr>
                <tr className="is-total">
                  <td><span className="flex"><span className="stmt-num">C.</span>Sales as % of those purchases (A ÷ B)</span></td>
                  <td className="num">{report.ratioPercent === null ? 'No purchases from ADs/FFMCs' : `${report.ratioPercent}%`}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <span className={`inline-flex items-center h-7 px-3 rounded-md text-xs font-semibold ${report.meetsRequirement ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200' : 'bg-rose-50 text-rose-800 ring-1 ring-rose-200'}`}>
              {report.ratioPercent === null ? 'No purchases in this period to measure against' : report.meetsRequirement ? 'Meets the RBI minimum of 75%' : 'Below the RBI minimum of 75%'}
            </span>
            {report.ratioPercent !== null && (
              <div className="relative flex-1 min-w-[14rem] max-w-md pb-4">
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className={`h-full rounded-full ${report.meetsRequirement ? 'bg-emerald-600' : 'bg-rose-600'}`} style={{ width: `${Math.max(0, Math.min(100, report.ratioPercent))}%` }} />
                </div>
                <div className="absolute -top-1 left-3/4 h-4 w-0.5 bg-navy-800" />
                <div className="absolute bottom-0 left-3/4 -translate-x-1/2 text-[10px] font-semibold text-slate-500">75%</div>
              </div>
            )}
          </div>
        </Statement>
      )}

      {tab === 'dayclose' && closes && (
        <Statement title="Day-End Close" statement={closes.statement}>
          <StatementTable
            columns={[
              { key: 'businessDate', label: 'Day', date: true },
              { key: 'branchCode', label: 'Branch', nowrap: true },
              { key: 'closedBy', label: 'Closed by', nowrap: true },
              { key: 'closedAt', label: 'Closed at', nowrap: true },
              { key: 'closingBalances', label: 'Closing stock' },
              ...(closes.items.some((c) => can('day.reopen', c.branchCode)) ? [{ key: 'reopen', label: '', align: 'right' }] : [])
            ]}
            rows={closes.items}
            empty="No days closed yet."
            renderCell={closeCell}
          />
        </Statement>
      )}

      {strOpen && <FinnetStrModal billNumbers={strBills} branchCode={branchCode} onClose={() => setStrOpen(false)} />}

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
