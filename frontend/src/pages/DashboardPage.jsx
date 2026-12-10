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
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {greeting}, {user?.name?.split(' ')[0] || 'Team'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {data.scope === 'ALL' ? 'All branches' : `Branch ${data.scope || user?.branchCode || ''}`}: today&apos;s business at a glance.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/bills/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0f766e] hover:bg-[#0d645d] text-white text-sm font-medium rounded-lg shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create new bill
          </Link>
          <Link
            to="/customers"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium rounded-lg transition-colors"
          >
            <Search className="w-4 h-4" />
            Find customer
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Kpi icon={TrendingUp} tone="bg-blue-50 text-blue-700" label="Sold today" loading={loading}
          value={formatInr(data.stats.salesToday?.inr)} sub={`${data.stats.salesToday?.count || 0} bills`} />
        <Kpi icon={TrendingDown} tone="bg-orange-50 text-orange-700" label="Bought today" loading={loading}
          value={formatInr(data.stats.purchasesToday?.inr)} sub={`${data.stats.purchasesToday?.count || 0} bills`} />
        <Kpi icon={ShieldCheck} tone="bg-amber-50 text-amber-700" label="Drafts / needs approval" loading={loading}
          value={data.stats.needsApproval} sub={data.stats.einvoiceFailed ? `${data.stats.einvoiceFailed} e-invoice to retry` : 'All e-invoices fine'} />
        <Link to="/reports" className="bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 hover:bg-slate-50">
          <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Day-end close</div>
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
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200/80 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent transactions</h2>
            <Link to="/bills" className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1">
              View all transactions <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                  <th className="pb-2.5">Invoice/ref</th>
                  <th className="pb-2.5">Customer</th>
                  <th className="pb-2.5">Currency</th>
                  <th className="pb-2.5">INR amount</th>
                  <th className="pb-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      No transactions yet. Create your first forex bill to get started.
                    </td>
                  </tr>
                ) : (
                  data.recentInvoices.map((inv) => (
                    <tr key={inv._id} className="hover:bg-slate-50/60">
                      <td className="py-3 font-medium text-teal-700">
                        <Link to={`/bills/${inv._id}`}>{inv.invoiceNumber || 'DRAFT'}</Link>
                      </td>
                      <td className="py-3 text-slate-800">{inv.customerSnapshot?.fullName || '—'}</td>
                      <td className="py-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium">
                          {inv.currencyCode} {inv.transactionType}
                        </span>
                      </td>
                      <td className="py-3 font-medium text-slate-900">{formatInr(inv.totalInvoiceValue)}</td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            inv.status === 'issued'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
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

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Needs your attention</h2>
          <Link
            to="/bills?status=draft"
            className="flex items-center justify-between p-3.5 rounded-xl bg-rose-50/70 border border-rose-100 hover:bg-rose-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Drafts pending issue</div>
                <div className="text-xs text-slate-600">{data.stats.needsApproval} bills awaiting finalization</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>

          <Link
            to="/customers"
            className="flex items-center justify-between p-3.5 rounded-xl bg-amber-50/70 border border-amber-100 hover:bg-amber-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <UserCheck className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-slate-900">KYC review</div>
                <div className="text-xs text-slate-600">{data.stats.pendingKycCount} customers pending verification</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>

          <Link
            to="/stock"
            className="flex items-center justify-between p-3.5 rounded-xl bg-orange-50/70 border border-orange-100 hover:bg-orange-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Package className="w-5 h-5 text-orange-600 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-slate-900">Currency stock alerts</div>
                <div className="text-xs text-slate-600">
                  {lowStockCurrencies.length > 0
                    ? `${lowStockCurrencies.map((c) => c.code).join(', ')} below reorder level`
                    : 'All currency stocks healthy'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>
        </div>
      </div>

      {/* Bottom Grid: Currency Stock + Quick Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200/80 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Live currency stock{branches.length > 1 ? ' by branch' : ''}</h2>
            <Link to="/stock" className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1">
              Stock ledger <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                  <th className="pb-2">Currency</th>
                  {branches.length > 1 && branches.map((b) => <th key={b} className="pb-2 pl-3 text-right">{b}</th>)}
                  <th className="pb-2 pl-3 text-right">Total</th>
                  <th className="pb-2 pl-3 text-right">Buy / Sell</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.stock.map((c) => (
                  <tr key={c.code} className={c.low ? 'bg-amber-50/60' : ''}>
                    <td className="py-2 font-medium text-slate-800">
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

        <div className="bg-white rounded-xl border border-slate-200/80 p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">Quick actions</h2>
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/bills/new"
              className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <FilePlus2 className="w-4 h-4 text-teal-700" />
              Create new bill
            </Link>
            <Link
              to="/customers"
              className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <UserPlus className="w-4 h-4 text-teal-700" />
              Add customer
            </Link>
            <Link
              to="/settings"
              className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <RefreshCw className="w-4 h-4 text-teal-700" />
              Update rates
            </Link>
            <Link
              to="/pdfs"
              className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <FileCheck2 className="w-4 h-4 text-teal-700" />
              PDF archive
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon: Icon, tone, label, value, sub, loading }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 min-w-0">
      <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <div className="text-xs font-medium text-slate-500">{label}</div>
        <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5 tabular-nums truncate">{loading ? '...' : value}</div>
        {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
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
    <div className="bg-white rounded-xl border border-slate-200/80 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Foreign currency sold and bought, last 14 days</h2>
          <p className="text-xs text-slate-500">INR value of currency (before charges), issued bills only</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          {SERIES.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
          <button type="button" onClick={() => setShowTable((v) => !v)} className="text-teal-700 hover:underline">
            {showTable ? 'Show chart' : 'Show table'}
          </button>
        </div>
      </div>
      {!hasData ? (
        <div className="py-10 text-center text-xs text-slate-400">No issued bills in the last 14 days.</div>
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
                  <rect x={slot * i} y="0" width={slot} height={H} fill={hover === i ? '#f1f5f9' : 'transparent'} />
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
            <div className="absolute top-0 pointer-events-none bg-white border border-slate-200 shadow-sm rounded-lg px-3 py-2 text-xs"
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
