import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import api from '../../api/client';
import Pagination, { usePaging } from '../../components/Pagination';
import { StateBadge, DaysLeft, Usage, fmtDate, btnPrimary } from './ui';

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'trial', label: 'Trial' },
  { id: 'expired', label: 'Expired' },
  { id: 'suspended', label: 'Suspended' }
];

export default function PlatformCompaniesPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const state = params.get('state') || '';
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(0);
  const { page, setPage, pageSize, setPageSize } = usePaging('platformCompanies', [q, state]);
  const loadSeq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      const seq = ++loadSeq.current;
      api.get('/platform/tenants', { params: { q, state, page, limit: pageSize } }).then((r) => {
        if (seq !== loadSeq.current) return;
        setItems(r.data.items);
        setTotal(r.data.total || 0);
      });
    }, q ? 150 : 0);
    return () => clearTimeout(t);
  }, [q, state, page, pageSize]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Companies</h1>
          <p className="text-sm text-slate-500 mt-1">Who has access to HoldOnn, on which plan, and until when.</p>
        </div>
        <Link to="/platform/companies/new" className={btnPrimary}>
          <Plus className="w-4 h-4" /> New company
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="segmented">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => setParams(f.id ? { state: f.id } : {})} className={`segmented-item ${state === f.id ? "is-active" : ""}`} aria-pressed={state === f.id}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code, contact or city" className="w-full h-10 pl-9 pr-3 border border-slate-200 rounded-lg text-sm bg-white" />
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 bg-[#f8f9fc] border-b border-slate-100">
                <th className="px-5 py-3 font-semibold">Company</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Plan</th>
                <th className="px-3 py-3 font-semibold">Subscription ends</th>
                <th className="px-3 py-3 font-semibold">Usage</th>
                <th className="px-5 py-3 font-semibold text-right">Bills</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items === null &&
                [0, 1, 2].map((i) => (
                  <tr key={i}><td colSpan={6} className="px-5 py-4"><div className="skeleton h-5 w-full" /></td></tr>
                ))}
              {items?.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-500">No companies match.</td></tr>
              )}
              {items?.map((t) => (
                <tr key={t._id} onClick={() => navigate(`/platform/companies/${t._id}`)} className="cursor-pointer hover:bg-[#f8f9fc]" data-testid="company-row">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-navy-800">{t.name}</div>
                    <div className="text-xs text-slate-500">{t.code}{t.city ? ` · ${t.city}` : ''}{t.contactEmail ? ` · ${t.contactEmail}` : ''}</div>
                  </td>
                  <td className="px-3 py-3.5"><StateBadge state={t.access.state} /></td>
                  <td className="px-3 py-3.5 text-slate-700">{t.planName || '—'}</td>
                  <td className="px-3 py-3.5">
                    <div className="text-slate-700">{t.subscription?.endDate ? fmtDate(t.subscription.endDate) : '—'}</div>
                    <div className="text-xs"><DaysLeft access={t.access} endDate={t.subscription?.endDate} /></div>
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="flex gap-4">
                      <Usage label="Users" used={t.usage.users} max={t.limits.maxUsers} />
                      <Usage label="Branches" used={t.usage.branches} max={t.limits.maxBranches} />
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="font-semibold text-navy-800 tabular-nums">{t.invoiceCount}</div>
                    <div className="text-[11px] text-slate-500">{t.lastInvoiceAt ? `last ${fmtDate(t.lastInvoiceAt)}` : 'none yet'}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} testId="companies-pagination" />
      </div>
    </div>
  );
}
