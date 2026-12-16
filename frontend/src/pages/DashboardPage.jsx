import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  CalendarCheck,
  Plus,
  Search,
  ChevronRight,
  AlertTriangle,
  UserCheck,
  Package,
  FilePlus2,
  UserPlus,
  RefreshCw,
  FileCheck2,
  TrendingUp,
  TrendingDown
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import SkylineIllustration from '../components/SkylineIllustration';

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState({
    stats: { transactionsToday: 0, forexExchangedToday: 0, needsApproval: 0, pendingKycCount: 0, salesToday: {}, purchasesToday: {} },
    recentInvoices: [],
    currencies: [],
    stock: [],
    lowStock: [],
    trend: [],
    scope: ''
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/dashboard/stats')
      .then((res) => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const formatInr = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

  const lowStockCurrencies = data.stock.filter((c) => c.low);
  const branches = [...new Set(data.stock.flatMap((c) => Object.keys(c.byBranch || {})))].sort();
  const hour = Number(new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-6 stagger">
      {/* Greeting hero: the soft blue arch and skyline from the sign-in page */}
      <section className="relative overflow-hidden rounded-3xl border border-[#e3e9f7] bg-gradient-to-br from-[#eef3ff] via-[#f5f8ff] to-white px-5 py-6 sm:px-8 sm:py-8 shadow-[0_1px_2px_rgba(27,37,89,0.04),0_18px_40px_-28px_rgba(27,37,89,0.35)]">
        <div aria-hidden="true" className="absolute -right-24 -top-40 w-[520px] h-[520px] rounded-full bg-gradient-to-b from-white/80 to-transparent" />
        <SkylineIllustration className="absolute right-0 bottom-0 h-[150px] lg:h-[170px] w-[620px] max-w-[55%] opacity-70 pointer-events-none hidden md:block" />
        <div className="relative flex flex-col gap-5 md:max-w-[52%]">
          <div>
            <div className="inline-flex items-center gap-2 h-6 px-2.5 rounded-full bg-white/80 border border-[#e1e7f6] text-[11px] font-semibold text-navy-600">
              <span className={`w-1.5 h-1.5 rounded-full ${data.stats.dayClosed ? 'bg-slate-400' : 'bg-emerald-500 animate-pulse'}`} />
              {data.scope === 'ALL' ? 'All branches' : `Branch ${data.scope || user?.branchCode || ''}`}
              <span className="text-slate-300">·</span>
              {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
            </div>
            <h1 className="mt-3 text-[26px] sm:text-[32px] leading-tight font-medium text-navy-800 tracking-tight">
              {greeting}, <span className="font-extrabold">{user?.name?.split(' ')[0] || 'Team'}</span>
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">Here is today&apos;s business at a glance.</p>
            <div className="mt-2 h-1 w-10 rounded-full bg-saffron-500" />
          </div>
          <div className="relative grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
            <Link
              to="/bills/new"
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 h-11 px-3 sm:px-5 whitespace-nowrap bg-navy-800 hover:bg-navy-700 text-white text-[13px] sm:text-sm font-semibold rounded-xl transition-colors"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              Create new bill
            </Link>
            <Link
              to="/customers"
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 h-11 px-3 sm:px-5 whitespace-nowrap bg-white/90 hover:bg-white text-navy-800 border border-[#dfe5f3] text-[13px] sm:text-sm font-semibold rounded-xl shadow-sm shadow-navy-900/5 transition-colors"
            >
              <Search className="w-4 h-4" />
              Find customer
            </Link>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Kpi icon={TrendingUp} tone="bg-gradient-to-br from-[#e8efff] to-[#f3f6ff] text-teal-700" accent="from-teal-500" label="Sold today" loading={loading}
          value={formatInr(data.stats.salesToday?.inr)} sub={`${data.stats.salesToday?.count || 0} bills`} />
        <Kpi icon={TrendingDown} tone="bg-gradient-to-br from-saffron-100 to-saffron-50 text-saffron-700" accent="from-saffron-500" label="Bought today" loading={loading}
          value={formatInr(data.stats.purchasesToday?.inr)} sub={`${data.stats.purchasesToday?.count || 0} bills`} />
        <Kpi icon={ShieldCheck} tone="bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700" accent="from-amber-400" label="Drafts / needs approval" loading={loading}
          value={data.stats.needsApproval} sub={data.stats.einvoiceFailed ? `${data.stats.einvoiceFailed} e-invoice to retry` : 'All e-invoices fine'} />
        <Link to="/reports" className="relative overflow-hidden bg-white rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-navy-500 to-transparent" />
          <div className="w-9 h-9 sm:w-11 sm:h-11 shrink-0 rounded-xl bg-gradient-to-br from-navy-100 to-navy-50 text-navy-700 flex items-center justify-center">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="eyebrow">Day-end close</div>
            <div className={`mt-1 inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              data.stats.dayClosed ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
              {data.stats.dayClosed === null || data.stats.dayClosed === undefined ? 'Per branch' : data.stats.dayClosed ? 'Closed' : 'Open'}
            </div>
          </div>
        </Link>
      </div>

      <TrendChart trend={data.trend} formatInr={formatInr} />

      {/* Middle Grid: Recent Transactions + Needs your attention */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl border p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15px] font-semibold text-navy-800">Recent transactions</h2>
            <Link to="/bills" className="group text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1">
              View all transactions <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b border-[#eef1f7]">
                  <th className="pb-2.5 pr-4">Invoice/ref</th>
                  <th className="pb-2.5 pr-4">Customer</th>
                  <th className="pb-2.5 pr-4">Currency</th>
                  <th className="pb-2.5 pr-4 text-right">INR amount</th>
                  <th className="pb-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f7]">
                {data.recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <div className="empty-state">
                        <div className="empty-icon"><FilePlus2 className="w-5 h-5" /></div>
                        <div className="empty-title">No transactions yet</div>
                        <div>Create your first forex bill to get started.</div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  data.recentInvoices.map((inv) => (
                    <tr key={inv._id} className="hover:bg-[#f6f8fe]">
                      <td className="py-3 pr-4 font-semibold font-mono text-[13px] text-teal-700 whitespace-nowrap">
                        <Link to={`/bills/${inv._id}`}>{inv.invoiceNumber || 'DRAFT'}</Link>
                      </td>
                      <td className="py-3 pr-4 text-slate-800 font-medium max-w-[240px] truncate">{inv.customerSnapshot?.fullName || '—'}</td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-navy-50 text-navy-700 text-xs font-semibold">
                          {inv.currencyCode} {inv.transactionType}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-semibold text-navy-800 tabular-nums whitespace-nowrap">{formatInr(inv.totalInvoiceValue)}</td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            inv.status === 'issued'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10'
                              : 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/10'
                          }`}
                        >
                          {inv.status.charAt(0).toUpperCase() + inv.status.slice(1)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-5 sm:p-6 space-y-3">
          <h2 className="text-[15px] font-semibold text-navy-800">Needs your attention</h2>
          <Link
            to="/bills?status=draft"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#e8ecf5] hover:border-rose-200 hover:bg-rose-50/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"><AlertTriangle className="w-[18px] h-[18px]" /></span>
              <div>
                <div className="text-sm font-semibold text-slate-900">Drafts pending issue</div>
                <div className="text-xs text-slate-600">{data.stats.needsApproval} bills awaiting finalization</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </Link>

          <Link
            to="/customers"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#e8ecf5] hover:border-amber-200 hover:bg-amber-50/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0"><UserCheck className="w-[18px] h-[18px]" /></span>
              <div>
                <div className="text-sm font-semibold text-slate-900">KYC review</div>
                <div className="text-xs text-slate-600">{data.stats.pendingKycCount} customers pending verification</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </Link>

          <Link
            to="/stock"
            className="group flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#e8ecf5] hover:border-orange-200 hover:bg-orange-50/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0"><Package className="w-[18px] h-[18px]" /></span>
              <div>
                <div className="text-sm font-semibold text-slate-900">Currency stock alerts</div>
                <div className="text-xs text-slate-600">
                  {lowStockCurrencies.length > 0
                    ? `${lowStockCurrencies.map((c) => c.code).join(', ')} below reorder level`
                    : 'All currency stocks healthy'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </Link>
        </div>
      </div>

      {/* Bottom Grid: Currency Stock + Quick Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl border p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15px] font-semibold text-navy-800">Live currency stock{branches.length > 1 ? ' by branch' : ''}</h2>
            <Link to="/stock" className="group text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1">
              Stock ledger <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b border-[#eef1f7]">
                  <th className="pb-2">Currency</th>
                  {branches.length > 1 && branches.map((b) => <th key={b} className="pb-2 pl-3 text-right">{b}</th>)}
                  <th className="pb-2 pl-3 text-right">Total</th>
                  <th className="pb-2 pl-3 text-right">Buy / Sell</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f7]">
                {data.stock.map((c) => (
                  <tr key={c.code} className={c.low ? 'bg-amber-50/60' : 'hover:bg-[#f6f8fe]'}>
                    <td className="py-2.5 font-semibold text-navy-800">
                      {c.code}
                      {c.low && <span className="ml-2 text-[11px] font-semibold text-amber-700">⚠ below {Number(c.reorderLevel).toLocaleString('en-IN')}</span>}
                    </td>
                    {branches.length > 1 && branches.map((b) => (
                      <td key={b} className="py-2 pl-3 text-right tabular-nums text-slate-700">{Number(c.byBranch?.[b] || 0).toLocaleString('en-IN')}</td>
                    ))}
                    <td className="py-2 pl-3 text-right tabular-nums font-semibold text-slate-900">{c.symbol}{Number(c.balance || 0).toLocaleString('en-IN')}</td>
                    <td className="py-2 pl-3 text-right tabular-nums text-xs text-slate-500">₹{c.buyRate || '—'} / ₹{c.sellRate || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold text-navy-800 mb-4">Quick actions</h2>
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/bills/new"
              className="group flex flex-col items-start gap-2.5 p-3.5 rounded-xl border border-[#e8ecf5] hover:border-navy-200 hover:bg-[#f6f8fe] text-xs font-semibold text-navy-800 transition-colors"
            >
              <span className="w-8 h-8 rounded-lg bg-navy-50 text-teal-700 flex items-center justify-center transition-colors group-hover:bg-navy-800 group-hover:text-white"><FilePlus2 className="w-4 h-4" /></span>
              Create new bill
            </Link>
            <Link
              to="/customers"
              className="group flex flex-col items-start gap-2.5 p-3.5 rounded-xl border border-[#e8ecf5] hover:border-navy-200 hover:bg-[#f6f8fe] text-xs font-semibold text-navy-800 transition-colors"
            >
              <span className="w-8 h-8 rounded-lg bg-navy-50 text-teal-700 flex items-center justify-center transition-colors group-hover:bg-navy-800 group-hover:text-white"><UserPlus className="w-4 h-4" /></span>
              Add customer
            </Link>
            <Link
              to="/settings"
              className="group flex flex-col items-start gap-2.5 p-3.5 rounded-xl border border-[#e8ecf5] hover:border-navy-200 hover:bg-[#f6f8fe] text-xs font-semibold text-navy-800 transition-colors"
            >
              <span className="w-8 h-8 rounded-lg bg-navy-50 text-teal-700 flex items-center justify-center transition-colors group-hover:bg-navy-800 group-hover:text-white"><RefreshCw className="w-4 h-4" /></span>
              Update rates
            </Link>
            <Link
              to="/pdfs"
              className="group flex flex-col items-start gap-2.5 p-3.5 rounded-xl border border-[#e8ecf5] hover:border-navy-200 hover:bg-[#f6f8fe] text-xs font-semibold text-navy-800 transition-colors"
            >
              <span className="w-8 h-8 rounded-lg bg-navy-50 text-teal-700 flex items-center justify-center transition-colors group-hover:bg-navy-800 group-hover:text-white"><FileCheck2 className="w-4 h-4" /></span>
              PDF archive
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon: Icon, tone, accent = 'from-navy-500', label, value, sub, loading }) {
  return (
    <div className="relative overflow-hidden bg-white rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 min-w-0">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${accent} to-transparent`} />
      <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
        <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </div>
      <div className="min-w-0">
        <div className="eyebrow leading-snug">{label}</div>
        {loading ? (
          <div className="skeleton h-7 w-28 mt-1.5" />
        ) : (
          <div className="text-xl sm:text-[26px] font-bold text-navy-800 mt-1 tabular-nums tracking-tight truncate">{value}</div>
        )}
        {sub && <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

// Validated categorical pair (dataviz reference palette slots 1 and 2).
const SERIES = [
  { key: 'saleInr', label: 'Sold', color: '#257de0' },
  { key: 'purchaseInr', label: 'Bought', color: '#f47230' }
];

function TrendChart({ trend = [], formatInr }) {
  const [hover, setHover] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const max = Math.max(1, ...trend.flatMap((d) => [d.saleInr, d.purchaseInr]));
  const W = 700;
  const H = 180;
  const PAD_B = 22;
  const slot = trend.length ? W / trend.length : W;
  const barW = Math.max(4, Math.min(16, slot / 2 - 4));
  const y = (v) => (H - PAD_B) * (1 - v / max);
  const shortDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const hasData = trend.some((d) => d.saleInr || d.purchaseInr);

  return (
    <div className="bg-white rounded-2xl border p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-[15px] font-semibold text-navy-800">Foreign currency sold and bought, last 14 days</h2>
          <p className="text-xs text-slate-500">INR value of currency (before charges), issued bills only</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          {SERIES.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
          <button type="button" onClick={() => setShowTable((v) => !v)} className="h-7 px-2.5 rounded-lg border border-[#e1e6f2] text-navy-700 font-semibold hover:bg-navy-50">
            {showTable ? 'Show chart' : 'Show table'}
          </button>
        </div>
      </div>
      {!hasData ? (
        <div className="empty-state"><div className="empty-icon"><TrendingUp className="w-5 h-5" /></div><div className="empty-title">No issued bills yet</div><div>Sales and purchases from the last 14 days will chart here.</div></div>
      ) : showTable ? (
        <table className="w-full text-xs">
          <thead><tr className="text-left text-slate-500 border-b border-slate-100"><th className="py-1">Day</th><th className="py-1 text-right">Sold</th><th className="py-1 text-right">Bought</th></tr></thead>
          <tbody>{trend.map((d) => (
            <tr key={d.day} className="border-b border-slate-50"><td className="py-1">{shortDay(d.day)}</td><td className="py-1 text-right tabular-nums">{formatInr(d.saleInr)}</td><td className="py-1 text-right tabular-nums">{formatInr(d.purchaseInr)}</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-48" role="img" aria-label="Daily sold and bought value, last 14 days">
            {[0.5, 1].map((f) => (
              <g key={f}>
                <line x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} stroke="#e2e8f0" strokeDasharray="3 3" />
                <text x="2" y={y(max * f) + 11} fontSize="10" fill="#64748b">{formatInr(max * f)}</text>
              </g>
            ))}
            <line x1="0" x2={W} y1={H - PAD_B} y2={H - PAD_B} stroke="#cbd5e1" />
            {trend.map((d, i) => {
              const cx = slot * i + slot / 2;
              return (
                <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect x={slot * i} y="0" width={slot} height={H} fill={hover === i ? '#f1f4fb' : 'transparent'} />
                  {SERIES.map((s, k) => {
                    const v = d[s.key];
                    const top = y(v);
                    const h = Math.max(0, H - PAD_B - top);
                    const x = k === 0 ? cx - barW - 1 : cx + 1;
                    return h > 0 ? (
                      <path key={s.key} fill={s.color}
                        d={`M${x},${H - PAD_B} V${top + Math.min(4, h)} q0,-${Math.min(4, h)} ${Math.min(4, barW / 2)},-${Math.min(4, h)} H${x + barW - Math.min(4, barW / 2)} q${Math.min(4, barW / 2)},0 ${Math.min(4, barW / 2)},${Math.min(4, h)} V${H - PAD_B} Z`} />
                    ) : null;
                  })}
                  {(i % 2 === 0 || i === trend.length - 1) && (
                    <text x={cx} y={H - 6} fontSize="10" fill="#64748b" textAnchor="middle">{shortDay(d.day)}</text>
                  )}
                </g>
              );
            })}
          </svg>
          {hover !== null && trend[hover] && (
            <div className="absolute top-0 pointer-events-none bg-white/95 backdrop-blur border border-[#e1e6f2] shadow-lg shadow-navy-900/10 rounded-xl px-3 py-2 text-xs"
              style={{ left: `min(calc(${((hover + 0.5) / trend.length) * 100}% + 12px), calc(100% - 160px))` }}>
              <div className="font-semibold text-slate-800 mb-1">{shortDay(trend[hover].day)}</div>
              {SERIES.map((s) => (
                <div key={s.key} className="flex items-center gap-1.5 text-slate-700">
                  <span className="w-2 h-2 rounded-sm" style={{ background: s.color }} />
                  {s.label}: <span className="tabular-nums font-medium">{formatInr(trend[hover][s.key])}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
