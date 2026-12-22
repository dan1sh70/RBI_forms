import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import BooksToolbar, { FigureCard, inr, useBooksFilter } from '../components/BooksToolbar';
import CashEntryModal, { CancelEntryModal, useCashOptions } from '../components/CashEntryModal';
import Pagination, { usePaging } from '../components/Pagination';
import { istMonthStart } from '../utils/istDate';

export default function ExpensesPage() {
  const { can } = useAuth();
  const filter = useBooksFilter(istMonthStart());
  const options = useCashOptions();
  const [category, setCategory] = useState('');
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const { branchCode, from, to, valid } = filter;
  const { page, setPage, pageSize, setPageSize } = usePaging('expenses', [branchCode, from, to, category]);

  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!valid) return;
    const call = (latest.current += 1);
    try {
      const res = await api.get('/cash-entries', { params: { type: 'expense', branchCode, from, to, category, page, limit: pageSize } });
      if (call === latest.current) setData(res.data);
    } catch (err) {
      if (call === latest.current) toast.error(err.response?.data?.message || 'Could not load expenses');
    }
  }, [branchCode, from, to, valid, category, page, pageSize]);
  useEffect(() => { load(); }, [load]);

  const totals = data?.totals || { amount: 0, cash: 0, bank: 0, count: 0 };
  const groups = data?.byCategory || [];
  const closeAdd = useCallback(() => setAdding(false), []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Expenses</h1>
          <p className="mt-2 text-xs text-slate-500">Rent, salaries, travel and other running costs. They come off your profit in the Profit &amp; Loss report.</p>
        </div>
        <button type="button" onClick={() => setAdding(true)} data-testid="add-expense" className="inline-flex items-center justify-center gap-1.5 h-10 px-4 text-sm font-medium text-white rounded-lg bg-navy-800 hover:bg-navy-700 w-full sm:w-auto">
          <Plus className="w-4 h-4" /> Add expense
        </button>
      </div>

      <BooksToolbar filter={filter} reportId="expenses" />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="col-span-2 lg:col-span-1">
          <FigureCard label="Total expenses" value={inr(totals.amount)} hint={`${totals.count} ${totals.count === 1 ? 'entry' : 'entries'}`} testId="expense-total" />
        </div>
        <FigureCard label="Paid in cash" value={inr(totals.cash)} />
        <FigureCard label="Paid from bank" value={inr(totals.bank)} hint="Transfer, UPI, card, cheque" />
      </div>

      {groups.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Where the money went</h2>
          <ul className="space-y-3">
            {groups.map((g) => (
              <li key={g.category}>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-700">{g.label}</span>
                  <span className="font-semibold tabular-nums">{inr(g.amount)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-navy-600" style={{ width: `${Math.max(1, (g.amount / groups[0].amount) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#eef1f7]">
          <h2 className="text-sm font-semibold text-slate-900">Expense entries</h2>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Expense type" className="h-9 px-3 text-sm border border-slate-200 rounded-lg bg-white">
            <option value="">All types</option>
            {(options?.categories.expense || []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Expense</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Paid by</th>
                <th className="px-4 py-3">Entered by</th>
                {can('cash.cancel') && <th className="px-4 py-3" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {(data?.items || []).map((e) => {
                const off = e.status === 'cancelled';
                return (
                  <tr key={e._id} className={off ? 'bg-slate-50 text-slate-400' : ''}>
                    <td className="px-4 py-3 whitespace-nowrap">{new Date(e.entryDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}</td>
                    <td className="px-4 py-3 min-w-48">
                      <div className={off ? 'line-through' : 'font-medium text-slate-900'}>{e.categoryLabel}</div>
                      <div className="text-xs">{[e.party, e.note].filter(Boolean).join(' - ')}</div>
                      <div className="text-[11px] text-slate-500 whitespace-nowrap">{[e.voucherNo, e.branchCode].join(' · ')}</div>
                      {off && <div className="text-[11px] text-rose-700">Cancelled: {e.cancelReason}</div>}
                    </td>
                    <td className={`px-4 py-3 text-right tabular-nums font-semibold ${off ? 'line-through' : ''}`}>{inr(e.amount)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {e.mode}
                      {e.referenceNo && <div className="text-[11px] text-slate-500">{e.referenceNo}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{e.createdBy?.name || ''}</td>
                    {can('cash.cancel') && (
                      <td className="px-4 py-3 text-right">
                        {!off && can('cash.cancel', e.branchCode) && (
                          <button type="button" onClick={() => setCancelling({ id: e._id, voucherNo: e.voucherNo })} className="text-xs text-rose-700 hover:underline">Cancel</button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {data && !data.items.length && (
                <tr><td colSpan={6}><div className="empty-state auto">No expenses in this period. Use Add expense to enter one.</div></td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={data?.total || 0} onPageChange={setPage} onPageSizeChange={setPageSize} testId="expenses-pagination" />
      </div>

      {adding && <CashEntryModal type="expense" branchCode={filter.entryBranch} onClose={closeAdd} onSaved={() => { setAdding(false); load(); }} />}
      {cancelling && <CancelEntryModal entry={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); load(); }} />}
    </div>
  );
}
