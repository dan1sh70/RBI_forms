import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
  const location = useLocation();
  const state = params.get('state') || '';
  const urlQ = params.get('q') || '';
  const [q, setQ] = useState(urlQ);
  const [counts, setCounts] = useState(null);
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(0);
  const { page, setPage, pageSize, setPageSize } = usePaging('platformCompanies', [q, state]);
  const loadSeq = useRef(0);

  // The search box in the top bar lands here with ?q=
  useEffect(() => { if (urlQ) setQ(urlQ); }, [location.key]);
  useEffect(() => { api.get('/platform/overview').then((r) => setCounts(r.data.counts)).catch(() => {}); }, []);
  const setFilter = (id) => setParams(id ? { state: id } : {});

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
          <p className="text-sm text-slate-500">Who has access to HoldOnn, on which plan, and until when.</p>
        </div>
        <Link to="/platform/companies/new" className={btnPrimary}>
          <Plus className="w-4 h-4" /> New company
        </Link>
      </div>

      <div className="bg-white rounded-2xl border overflow-hidden rise">
        <div className="flex gap-1 px-3 sm:px-4 pt-3 overflow-x-auto border-b border-[#eef1f7]" role="tablist">
          {FILTERS.map((f) => {
            const active = state === f.id;
            return (
              <button key={f.id || 'all'} type="button" role="tab" aria-selected={active} onClick={() => setFilter(f.id)}
                className={`relative shrink-0 inline-flex items-center gap-2 px-3.5 h-10 text-sm font-semibold rounded-t-lg transition-colors ${active ? 'text-navy-800' : 'text-slate-500 hover:text-navy-800'}`}>
                {f.label}
                {counts && (
                  <span className={`min-w-6 px-1.5 h-5 inline-flex items-center justify-center rounded-full text-[11px] ${active ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    {counts[f.id || 'total'] || 0}
                  </span>
                )}
                {active && <span className="absolute left-2 right-2 -bottom-px h-[3px] rounded-t bg-saffron-500" />}
              </button>
            );
          })}
        </div>
        <div className="p-3 sm:p-4 bg-[#f8f9fd] border-b border-[#eef1f7]">
          <div className="relative max-w-xl">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code, contact or city" className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-xl" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="px-5 py-3">Company</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Plan</th>
                <th className="px-3 py-3">Subscription ends</th>
                <th className="px-3 py-3">Usage</th>
                <th className="px-5 py-3 text-right">Bills</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {items === null &&
                [0, 1, 2].map((i) => (
                  <tr key={i}><td colSpan={6} className="px-5 py-4"><div className="skeleton h-5 w-full" /></td></tr>
                ))}
              {items?.length === 0 && (
                <tr><td colSpan={6}><div className="empty-state auto">No companies match.</div></td></tr>
              )}
              {items?.map((t) => (
                <tr key={t._id} onClick={() => navigate(`/platform/companies/${t._id}`)} className="cursor-pointer hover:bg-[#f6f8fe]" data-testid="company-row">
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
