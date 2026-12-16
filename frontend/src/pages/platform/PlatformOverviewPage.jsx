import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, Clock, AlertTriangle, Ban, Users, Plus, IndianRupee } from 'lucide-react';
import api from '../../api/client';
import { StateBadge, fmtDate, fmtDateTime, fmtInr, actionLabel, describeDetails, btnPrimary } from './ui';

export default function PlatformOverviewPage() {
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get('/platform/overview').then((r) => setData(r.data));
  }, []);

  const c = data?.counts || {};
  const tiles = [
    { label: 'Companies', value: c.total, icon: Building2, cls: 'text-navy-700 bg-navy-50', to: '/platform/companies' },
    { label: 'Active (paid)', value: c.active, icon: CheckCircle2, cls: 'text-emerald-700 bg-emerald-50', to: '/platform/companies?state=active' },
    { label: 'On trial', value: c.trial, icon: Clock, cls: 'text-sky-700 bg-sky-50', to: '/platform/companies?state=trial' },
    { label: 'Expired', value: c.expired, icon: AlertTriangle, cls: 'text-red-700 bg-red-50', to: '/platform/companies?state=expired' },
    { label: 'Suspended', value: c.suspended, icon: Ban, cls: 'text-slate-700 bg-slate-100', to: '/platform/companies?state=suspended' }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Platform overview</h1>
          <p className="text-sm text-slate-500 mt-1">Every company using HoldOnn, their subscriptions and what needs attention.</p>
        </div>
        <Link to="/platform/companies/new" className={btnPrimary}>
          <Plus className="w-4 h-4" /> New company
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 stagger">
        {tiles.map(({ label, value, icon: Icon, cls, to }) => (
          <Link key={label} to={to} className="card card-link p-4 rise">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${cls}`}>
              <Icon className="w-[18px] h-[18px]" />
            </div>
            <div className="mt-3 text-2xl font-bold text-navy-800 tabular-nums">{data ? value || 0 : <span className="skeleton inline-block w-8 h-6" />}</div>
            <div className="text-xs text-slate-500 font-medium">{label}</div>
          </Link>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-navy-800">Renewals due in the next 30 days</h2>
            <span className="text-xs text-slate-500">{c.expiringSoon || 0} compan{c.expiringSoon === 1 ? 'y' : 'ies'}</span>
          </div>
          {data && data.expiring.length === 0 && <div className="empty-state auto py-8 text-sm text-slate-500">Nothing due soon.</div>}
          <div className="divide-y divide-slate-100">
            {(data?.expiring || []).map((t) => (
              <Link key={t._id} to={`/platform/companies/${t._id}`} className="flex items-center gap-3 py-3 hover:bg-slate-50/60 -mx-2 px-2 rounded-lg">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-navy-800 truncate">{t.name}</div>
                  <div className="text-xs text-slate-500">{t.code} · {t.planName}</div>
                </div>
                <StateBadge state={t.state} />
                <div className="text-right w-36">
                  <div className={`text-sm font-semibold ${t.daysLeft <= 7 ? 'text-red-600' : 'text-amber-700'}`}>{t.daysLeft} day{t.daysLeft === 1 ? '' : 's'} left</div>
                  <div className="text-[11px] text-slate-500">{fmtDate(t.endDate)}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500"><Users className="w-3.5 h-3.5" /> Active users</div>
                <div className="text-xl font-bold text-navy-800 mt-1 tabular-nums">{data?.userCount ?? '—'}</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500"><IndianRupee className="w-3.5 h-3.5" /> Renewals this year</div>
                <div className="text-xl font-bold text-navy-800 mt-1 tabular-nums">{data ? fmtInr(data.renewalsThisYearInr) : '—'}</div>
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-semibold text-navy-800">Recent activity</h2>
              <Link to="/platform/audit" className="text-xs font-semibold text-teal-700">View all</Link>
            </div>
            <div className="space-y-3">
              {(data?.recent || []).map((l) => (
                <div key={l._id} className="text-[13px]">
                  <div className="text-navy-800"><span className="font-semibold">{actionLabel(l.action)}</span> · {l.details?.company}</div>
                  <div className="text-[11.5px] text-slate-500">{describeDetails(l)}</div>
                  <div className="text-[11px] text-slate-400">{l.userName} · {fmtDateTime(l.createdAt)}</div>
                </div>
              ))}
              {data && !data.recent.length && <div className="text-sm text-slate-500">No activity yet.</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
