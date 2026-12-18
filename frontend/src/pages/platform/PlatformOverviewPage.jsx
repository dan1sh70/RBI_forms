import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, Clock, AlertTriangle, Ban, Users, Plus, IndianRupee } from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import SkylineIllustration from '../../components/SkylineIllustration';
import { StateBadge, fmtDate, fmtDateTime, fmtInr, actionLabel, describeDetails, Kpi } from './ui';

export default function PlatformOverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get('/platform/overview').then((r) => setData(r.data));
  }, []);

  const c = data?.counts || {};
  const hour = Number(new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const tiles = [
    { label: 'Companies', value: c.total, icon: Building2, tone: 'bg-gradient-to-br from-navy-100 to-navy-50 text-navy-700', accent: 'from-navy-500', to: '/platform/companies' },
    { label: 'Active', value: c.active, icon: CheckCircle2, tone: 'bg-gradient-to-br from-emerald-100 to-emerald-50 text-emerald-700', accent: 'from-emerald-500', to: '/platform/companies?state=active' },
    { label: 'On trial', value: c.trial, icon: Clock, tone: 'bg-gradient-to-br from-[#e8efff] to-[#f3f6ff] text-teal-700', accent: 'from-teal-500', to: '/platform/companies?state=trial' },
    { label: 'Expired', value: c.expired, icon: AlertTriangle, tone: 'bg-gradient-to-br from-rose-100 to-rose-50 text-rose-700', accent: 'from-rose-500', to: '/platform/companies?state=expired' },
    { label: 'Suspended', value: c.suspended, icon: Ban, tone: 'bg-gradient-to-br from-saffron-100 to-saffron-50 text-saffron-700', accent: 'from-saffron-500', to: '/platform/companies?state=suspended' }
  ];

  return (
    <div className="space-y-6 stagger">
      <section className="relative overflow-hidden rounded-2xl border border-[#e1e6f0] bg-gradient-to-br from-[#eef3ff] via-[#f5f8ff] to-white px-5 py-6 sm:px-8 sm:py-8 shadow-[0_1px_2px_rgba(27,37,89,0.04),0_18px_40px_-28px_rgba(27,37,89,0.35)]">
        <div aria-hidden="true" className="absolute -right-24 -top-40 w-[520px] h-[520px] rounded-full bg-gradient-to-b from-white/80 to-transparent" />
        <SkylineIllustration className="absolute right-0 bottom-0 h-[150px] lg:h-[170px] w-[620px] max-w-[55%] opacity-70 pointer-events-none hidden md:block" />
        <div className="relative flex flex-col gap-5 md:max-w-[52%]">
          <div>
            <div className="inline-flex items-center gap-2 h-6 px-2.5 rounded-full bg-white/80 border border-[#e1e7f6] text-[11px] font-semibold text-navy-600">
              All companies
              <span className="text-slate-300">·</span>
              {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
            </div>
            <h1 className="mt-3 text-[26px] sm:text-[32px] leading-tight font-medium text-navy-800 tracking-tight">
              {greeting}, <span className="font-extrabold">{user?.name === 'HoldOnn Superadmin' ? 'Superadmin' : user?.name?.split(' ')[0]}</span>
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">Every company using HoldOnn, and which subscriptions need attention.</p>
            <div className="mt-2 h-1 w-10 rounded-full bg-saffron-500" />
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
            <Link to="/platform/companies/new" className="inline-flex items-center justify-center gap-2 h-11 px-3 sm:px-5 whitespace-nowrap bg-navy-800 hover:bg-navy-700 text-white text-[13px] sm:text-sm font-semibold rounded-xl transition-colors">
              <Plus className="w-4 h-4" strokeWidth={2.5} /> New company
            </Link>
            <Link to="/platform/companies" className="inline-flex items-center justify-center gap-2 h-11 px-3 sm:px-5 whitespace-nowrap bg-white/90 hover:bg-white text-navy-800 border border-[#dfe5f3] text-[13px] sm:text-sm font-semibold rounded-xl shadow-sm shadow-navy-900/5 transition-colors">
              <Building2 className="w-4 h-4" /> All companies
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
        {tiles.map(({ to, value, ...t }) => (
          <Link key={t.label} to={to} className="relative overflow-hidden bg-white rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 min-w-0">
            <Kpi {...t} value={value || 0} loading={!data} />
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-navy-800">Renewals due in the next 30 days</h2>
            <span className="text-xs text-slate-500">{c.expiringSoon || 0} compan{c.expiringSoon === 1 ? 'y' : 'ies'}</span>
          </div>
          {data && data.expiring.length === 0 && <div className="empty-state auto">Nothing due soon.</div>}
          <div className="divide-y divide-[#eef1f7]">
            {(data?.expiring || []).map((t) => (
              <Link key={t._id} to={`/platform/companies/${t._id}`} className="flex items-center gap-3 py-3 hover:bg-[#f6f8fe] -mx-2 px-2 rounded-lg">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-navy-800 truncate">{t.name}</div>
                  <div className="text-xs text-slate-500">{t.code} · {t.planName}</div>
                </div>
                <StateBadge state={t.state} />
                <div className="text-right shrink-0 sm:w-36">
                  <div className={`text-sm font-semibold ${t.daysLeft <= 7 ? 'text-rose-600' : 'text-amber-700'}`}>{t.daysLeft} day{t.daysLeft === 1 ? '' : 's'} left</div>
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
              <h2 className="text-[15px] font-semibold text-navy-800">Recent activity</h2>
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
