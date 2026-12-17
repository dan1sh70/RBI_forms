import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRightLeft, PackagePlus } from 'lucide-react';
import Pagination, { usePaging } from '../components/Pagination';
import api from '../api/client';
import CurrencyOptions from '../components/CurrencyOptions';
import { useAuth } from '../context/AuthContext';

const INSTRUMENTS = [
  { id: 'CN', label: 'Currency Notes' },
  { id: 'CARD', label: 'Forex Card' },
  { id: 'TC', label: "Travellers' Cheques" }
];

const CATEGORY_LABELS = {
  opening: 'Opening / adjustment',
  purchase_public: 'Purchase from public',
  purchase_ad_ffmc: 'Purchase from AD / FFMC',
  purchase_rmc: 'Purchase from RMC',
  purchase_franchisee: 'Purchase from franchisee',
  import: 'Import (foreign correspondent)',
  transfer_in: 'Transfer in',
  sale_public: 'Sale to public',
  sale_ad_ffmc: 'Sale to AD / FFMC',
  sale_rmc: 'Sale to RMC',
  sale_franchisee: 'Sale to franchisee',
  export: 'Export (foreign correspondent)',
  transfer_out: 'Transfer out',
  reversal: 'Reversal'
};

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function StockPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [balances, setBalances] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [currencies, setCurrencies] = useState([]);
  const [filterCurrency, setFilterCurrency] = useState('');
  const [transfer, setTransfer] = useState({ fromBranch: user?.branchCode || '', toBranch: '', currencyCode: 'USD', instrument: 'CN', quantity: '' });
  const [opening, setOpening] = useState({ branchCode: user?.branchCode || '', currencyCode: 'USD', instrument: 'CN', quantity: '', rate: '' });
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const { page, setPage, pageSize, setPageSize } = usePaging('stockLedger', [filterCurrency]);

  const load = async () => {
    try {
      const [b, l] = await Promise.all([
        api.get('/stock/balances'),
        api.get('/stock/ledger', { params: { currencyCode: filterCurrency, page, limit: pageSize } })
      ]);
      setBalances(b.data.items || []);
      setLedger(l.data.items || []);
      setLedgerTotal(l.data.total || 0);
    } catch {
      toast.error('Failed to load stock');
    }
  };

  useEffect(() => {
    api.get('/currencies').then((r) => setCurrencies(r.data.items || []));
  }, []);

  useEffect(() => {
    load();
  }, [filterCurrency, page, pageSize]);

  const reorderLevel = (code) => currencies.find((c) => c.code === code)?.reorderLevel || 0;

  const submitTransfer = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/stock/transfers', { ...transfer, quantity: Number(transfer.quantity) });
      toast.success(`Transfer ${data.transferId} posted`);
      setTransfer({ ...transfer, quantity: '' });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Transfer failed');
    }
  };

  const submitOpening = async (e) => {
    e.preventDefault();
    try {
      await api.post('/stock/opening', { ...opening, quantity: Number(opening.quantity), rate: Number(opening.rate || 0) });
      toast.success('Stock entry posted');
      setOpening({ ...opening, quantity: '', rate: '' });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Entry failed');
    }
  };

  const currencySelect = (value, onChange) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
      <CurrencyOptions currencies={currencies.filter((c) => c.isActive !== false)} />
    </select>
  );
  const instrumentSelect = (value, onChange) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
      {INSTRUMENTS.map((i) => (
        <option key={i.id} value={i.id}>{i.label}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Currency Stock</h1>
        <p className="text-xs text-slate-500">
          Live balances from the stock ledger. Every issued bill, transfer and reversal posts here automatically.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Balances by branch</h2>
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b border-[#eef1f7]">
              <th className="pb-2">Branch</th>
              <th className="pb-2">Currency</th>
              <th className="pb-2">Instrument</th>
              <th className="pb-2 text-right">In</th>
              <th className="pb-2 text-right">Out</th>
              <th className="pb-2 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef1f7]">
            {balances.map((b) => {
              const low = b.instrument === 'CN' && b.balance < reorderLevel(b.currencyCode);
              return (
                <tr key={`${b.branchCode}-${b.currencyCode}-${b.instrument}`}>
                  <td className="py-2">{b.branchCode}</td>
                  <td className="py-2 font-medium">{b.currencyCode}</td>
                  <td className="py-2 text-slate-600">{INSTRUMENTS.find((i) => i.id === b.instrument)?.label}</td>
                  <td className="py-2 text-right text-slate-600">{fmt(b.qtyIn)}</td>
                  <td className="py-2 text-right text-slate-600">{fmt(b.qtyOut)}</td>
                  <td className={`py-2 text-right font-semibold ${low ? 'text-rose-700' : 'text-slate-900'}`}>
                    {fmt(b.balance)}
                    {low && <span className="ml-1 text-[10px] font-medium">low</span>}
                  </td>
                </tr>
              );
            })}
            {balances.length === 0 && (
              <tr>
                <td colSpan={6}><div className="empty-state auto">No stock yet. Post opening stock to begin.</div></td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={submitTransfer} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4" /> Transfer between branches
          </h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <input
              placeholder="From branch"
              disabled={!isAdmin}
              value={transfer.fromBranch}
              onChange={(e) => setTransfer({ ...transfer, fromBranch: e.target.value.toUpperCase() })}
              className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
            <input
              placeholder="To branch"
              value={transfer.toBranch}
              onChange={(e) => setTransfer({ ...transfer, toBranch: e.target.value.toUpperCase() })}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
            {currencySelect(transfer.currencyCode, (v) => setTransfer({ ...transfer, currencyCode: v }))}
            {instrumentSelect(transfer.instrument, (v) => setTransfer({ ...transfer, instrument: v }))}
            <input
              type="number"
              min="0.01"
              step="0.01"
              placeholder="Quantity"
              value={transfer.quantity}
              onChange={(e) => setTransfer({ ...transfer, quantity: e.target.value })}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
            <button className="px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white rounded-lg">Post transfer</button>
          </div>
        </form>

        {isAdmin && (
          <form onSubmit={submitOpening} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <PackagePlus className="w-4 h-4" /> Opening stock or adjustment
            </h2>
            <p className="text-[11px] text-slate-500">Use a negative quantity to write stock off.</p>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <input
                placeholder="Branch"
                value={opening.branchCode}
                onChange={(e) => setOpening({ ...opening, branchCode: e.target.value.toUpperCase() })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              {currencySelect(opening.currencyCode, (v) => setOpening({ ...opening, currencyCode: v }))}
              {instrumentSelect(opening.instrument, (v) => setOpening({ ...opening, instrument: v }))}
              <input
                type="number"
                step="0.01"
                placeholder="Quantity"
                value={opening.quantity}
                onChange={(e) => setOpening({ ...opening, quantity: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                step="0.0001"
                placeholder="Cost rate (INR)"
                value={opening.rate}
                onChange={(e) => setOpening({ ...opening, rate: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button className="px-4 py-2 bg-navy-800 text-white rounded-lg">Post entry</button>
            </div>
          </form>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 pb-0 space-y-3 overflow-hidden">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Stock ledger</h2>
          <select value={filterCurrency} onChange={(e) => setFilterCurrency(e.target.value)} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg">
            <option value="">All currencies</option>
            <CurrencyOptions currencies={currencies} />
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2">Date</th>
                <th className="pb-2">Branch</th>
                <th className="pb-2">Currency</th>
                <th className="pb-2">Type</th>
                <th className="pb-2">Narration</th>
                <th className="pb-2 text-right">In</th>
                <th className="pb-2 text-right">Out</th>
                <th className="pb-2 text-right">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {ledger.map((e) => (
                <tr key={e._id}>
                  <td className="py-2 text-slate-600">{new Date(e.entryDate).toLocaleDateString('en-IN')}</td>
                  <td className="py-2">{e.branchCode}</td>
                  <td className="py-2 font-medium">
                    {e.currencyCode} <span className="text-[11px] text-slate-400">{e.instrument}</span>
                  </td>
                  <td className="py-2 text-xs">{CATEGORY_LABELS[e.category] || e.category}</td>
                  <td className="py-2 text-xs text-slate-600">{e.narration}</td>
                  <td className="py-2 text-right text-emerald-700">{e.qtyIn ? fmt(e.qtyIn) : ''}</td>
                  <td className="py-2 text-right text-rose-700">{e.qtyOut ? fmt(e.qtyOut) : ''}</td>
                  <td className="py-2 text-right text-slate-600">{e.rate ? e.rate : ''}</td>
                </tr>
              ))}
              {!ledger.length && (
                <tr><td colSpan={8} className="py-6 text-center text-xs text-slate-500">No ledger entries.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={ledgerTotal} onPageChange={setPage} onPageSizeChange={setPageSize} className="-mx-5" testId="ledger-pagination" />
      </div>
    </div>
  );
}
