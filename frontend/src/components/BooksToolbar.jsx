import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, FileSpreadsheet } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { istMonthStart, istToday } from '../utils/istDate';

export const inr = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputCls = 'h-10 px-3 text-sm border border-slate-200 rounded-lg bg-white';
const btn = 'inline-flex items-center gap-1.5 h-10 px-3 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50';

/** Period and branch for the Cash Book and Expenses screens. Only admins can look past their own branch. */
export function useBooksFilter(startOfPeriod) {
  const { user, can } = useAuth();
  const [branchCode, setBranchCode] = useState(user?.branchCode || '');
  const [from, setFrom] = useState(startOfPeriod);
  const [to, setTo] = useState(istToday());
  return {
    branchCode, setBranchCode, from, setFrom, to, setTo,
    allBranches: can('reports.consolidated'),
    // New entries go to the branch on screen, or the user's own when all branches are showing.
    entryBranch: branchCode || user?.branchCode || '',
    params: { branchCode, from, to },
    valid: Boolean(from && to && from <= to)
  };
}

export default function BooksToolbar({ filter, reportId }) {
  const { branchCode, setBranchCode, from, setFrom, to, setTo, allBranches, params, valid } = filter;
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    if (allBranches) api.get('/branches').then((r) => setBranches(r.data.items || [])).catch(() => {});
  }, [allBranches]);
  const codes = [...new Set([...(branchCode ? [branchCode] : []), ...branches.map((b) => b.code)])].sort();
  const period = (start) => () => {
    setFrom(start);
    setTo(istToday());
  };
  const isPeriod = (start) => from === start && to === istToday();

  const download = async (type) => {
    try {
      const res = await api.get(`/reports/business/${reportId}`, { params: { ...params, export: type }, responseType: 'blob' });
      const name = (res.headers['content-disposition'] || '').match(/filename="([^"]+)"/)?.[1] || `${reportId}.${type}`;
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

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
      <div className="flex gap-2">
        {[['Today', istToday()], ['This month', istMonthStart()]].map(([label, start]) => (
          <button key={label} type="button" onClick={period(start)} aria-pressed={isPeriod(start)} className={`${btn} ${isPeriod(start) ? '!bg-navy-50 !border-navy-200 !text-navy-800' : ''}`}>
            {label}
          </button>
        ))}
      </div>
      <label>
        <span className="block text-[11px] text-slate-500 mb-1">From</span>
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
      </label>
      <label>
        <span className="block text-[11px] text-slate-500 mb-1">To</span>
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inputCls} />
      </label>
      {allBranches && (
        <label>
          <span className="block text-[11px] text-slate-500 mb-1">Branch</span>
          <select value={branchCode} onChange={(e) => setBranchCode(e.target.value)} className={inputCls}>
            <option value="">All branches</option>
            {codes.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      )}
      <div className="flex gap-2 lg:ml-auto">
        <button type="button" disabled={!valid} onClick={() => download('xlsx')} className={btn}><FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Excel</button>
        <button type="button" disabled={!valid} onClick={() => download('pdf')} className={btn}><Download className="w-4 h-4 text-rose-700" /> PDF</button>
      </div>
    </div>
  );
}

export function FigureCard({ label, value, tone = 'text-slate-900', hint, testId }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 min-w-0" data-testid={testId}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1 text-base sm:text-xl font-bold tabular-nums truncate ${tone}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}
