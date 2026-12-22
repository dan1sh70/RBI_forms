import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDownLeft, ArrowUpRight, ReceiptText } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import BooksToolbar, { FigureCard, inr, useBooksFilter } from '../components/BooksToolbar';
import CashEntryModal, { CancelEntryModal } from '../components/CashEntryModal';
import Pagination, { useClientPage } from '../components/Pagination';
import { showDate } from '../components/ReportStatement';
import { istToday } from '../utils/istDate';

const addBtn = 'inline-flex items-center justify-center gap-1.5 h-10 px-4 text-sm font-medium text-white rounded-lg';

export default function CashBookPage() {
  const { can } = useAuth();
  const filter = useBooksFilter(istToday());
  const [report, setReport] = useState(null);
  const [adding, setAdding] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const { branchCode, from, to, valid } = filter;

  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!valid) return;
    const call = (latest.current += 1);
    try {
      const { data } = await api.get('/reports/business/cashbook', { params: { branchCode, from, to } });
      if (call === latest.current) setReport(data.report);
    } catch (err) {
      if (call === latest.current) toast.error(err.response?.data?.message || 'Could not load the cash book');
    }
  }, [branchCode, from, to, valid]);
  useEffect(() => { load(); }, [load]);

  // The first row is the opening balance, which has its own card and its own line.
  const lines = report?.rows.slice(1);
  const pg = useClientPage(lines, 'cashBook', [report], 50);
  const b = report?.balances || { opening: 0, receipt: 0, payment: 0, closing: 0 };
  const closeAdd = useCallback(() => setAdding(null), []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Cash Book</h1>
          <p className="mt-2 text-xs text-slate-500">Every rupee in and out of the cash drawer. Cash bills and cash expenses come in by themselves.</p>
        </div>
        <div className="grid grid-cols-3 gap-2 w-full sm:w-auto">
          <button type="button" onClick={() => setAdding('cash_in')} className={`${addBtn} bg-emerald-700 hover:bg-emerald-800`} data-testid="add-cash-in"><ArrowDownLeft className="w-4 h-4" /> Cash in</button>
          <button type="button" onClick={() => setAdding('cash_out')} className={`${addBtn} bg-rose-700 hover:bg-rose-800`} data-testid="add-cash-out"><ArrowUpRight className="w-4 h-4" /> Cash out</button>
          <button type="button" onClick={() => setAdding('expense')} className={`${addBtn} bg-navy-800 hover:bg-navy-700`}><ReceiptText className="w-4 h-4" /> Expense</button>
        </div>
      </div>

      <BooksToolbar filter={filter} reportId="cashbook" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <FigureCard label="Opening cash" value={inr(b.opening)} testId="cash-opening" />
        <FigureCard label="Cash in" value={inr(b.receipt)} tone="text-emerald-700" testId="cash-in" />
        <FigureCard label="Cash out" value={inr(b.payment)} tone="text-rose-700" testId="cash-out" />
        <FigureCard label="Closing cash" value={inr(b.closing)} tone={b.closing < 0 ? 'text-rose-700' : 'text-navy-800'} testId="cash-closing" />
      </div>
      {b.closing < 0 && (
        <p className="rounded-lg bg-amber-50 ring-1 ring-amber-200 p-3 text-xs text-amber-900">
          The balance is below zero, so some cash has not been entered yet. Add your opening cash balance or cash withdrawn from the bank with Cash in.
        </p>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Particulars</th>
                <th className="px-4 py-3 text-right">Cash in</th>
                <th className="px-4 py-3 text-right">Cash out</th>
                <th className="px-4 py-3 text-right">Balance</th>
                {can('cash.cancel') && <th className="px-4 py-3" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {pg.rows.map((r) => (
                <tr key={r.entryId || r.invoiceId}>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{showDate(r.date)}</td>
                  <td className="px-4 py-3 min-w-48">
                    <div className="text-slate-900">{r.particulars}</div>
                    <div className="text-[11px] text-slate-500 whitespace-nowrap">{r.billNo}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{r.receipt ? inr(r.receipt) : ''}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-rose-700">{r.payment ? inr(r.payment) : ''}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">{inr(r.balance)}</td>
                  {can('cash.cancel') && (
                    <td className="px-4 py-3 text-right">
                      {r.entryId && can('cash.cancel', r.branchCode) && (
                        <button type="button" onClick={() => setCancelling({ id: r.entryId, voucherNo: r.billNo })} className="text-xs text-rose-700 hover:underline">Cancel</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {report && !lines.length && (
                <tr><td colSpan={6}><div className="empty-state auto">No cash moved in this period. Use Cash in or Cash out to add an entry.</div></td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={pg.page} pageSize={pg.pageSize} total={pg.total} onPageChange={pg.setPage} onPageSizeChange={pg.setPageSize} testId="cashbook-pagination" />
      </div>

      {adding && <CashEntryModal type={adding} branchCode={filter.entryBranch} onClose={closeAdd} onSaved={() => { setAdding(null); load(); }} />}
      {cancelling && <CancelEntryModal entry={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); load(); }} />}
    </div>
  );
}
