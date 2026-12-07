import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  Banknote,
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
  FileCheck2
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState({
    stats: { transactionsToday: 0, forexExchangedToday: 0, needsApproval: 0, pendingKycCount: 0 },
    recentInvoices: [],
    currencies: []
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

  const lowStockCurrencies = data.currencies.filter((c) => c.stockBalance <= c.reorderLevel);

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Good morning, {user?.name?.split(' ')[0] || 'Team'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">Here&apos;s what&apos;s happening at your branch today.</p>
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Transactions today</div>
            <div className="text-2xl font-bold text-slate-900 mt-0.5">
              {loading ? '...' : data.stats.transactionsToday}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Banknote className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Forex exchanged today</div>
            <div className="text-2xl font-bold text-slate-900 mt-0.5">
              {loading ? '...' : formatInr(data.stats.forexExchangedToday)}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Drafts / Needs approval</div>
            <div className="text-2xl font-bold text-slate-900 mt-0.5">
              {loading ? '...' : data.stats.needsApproval}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Daily close</div>
            <div className="mt-1 inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              Not started
            </div>
          </div>
        </div>
      </div>

      {/* Middle Grid: Recent Transactions + Needs your attention */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200/80 p-5">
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
                          {inv.status === 'issued' ? 'Issued' : 'Draft'}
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
            to="/settings"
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200/80 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Currency stock at this branch</h2>
            <Link to="/settings" className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1">
              Manage stock <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {data.currencies.map((c) => {
              const isLow = c.stockBalance <= c.reorderLevel;
              return (
                <div
                  key={c._id}
                  className={`p-4 rounded-xl border ${
                    isLow ? 'bg-amber-50/70 border-amber-200' : 'bg-emerald-50/40 border-emerald-100'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-600">{c.code}</div>
                  <div className="text-lg font-bold text-slate-900 mt-1">
                    {c.symbol}
                    {Number(c.stockBalance || 0).toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Rate: ₹{c.exchangeRate}</div>
                </div>
              );
            })}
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
