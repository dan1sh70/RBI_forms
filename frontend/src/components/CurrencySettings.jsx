import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Search, X } from 'lucide-react';
import api from '../api/client';

const EMPTY_NEW = { code: '', name: '', symbol: '', decimals: 2, per: 1, exchangeRate: '', buyRate: '', sellRate: '', reorderLevel: 0 };
const inUse = (c) => c.isActive !== false && (Number(c.exchangeRate) > 0 || Number(c.buyRate) > 0 || Number(c.sellRate) > 0 || Number(c.stockBalance) !== 0);
const cell = 'px-2 py-1 border border-slate-200 rounded-md disabled:bg-slate-50 disabled:border-transparent';

/**
 * Settings > Currencies & Rates. Every ISO 4217 currency is in the master; this screen lets an
 * admin set rates, add a currency that is not listed, edit its details, or deactivate it.
 * Deactivated currencies drop out of new bills and stock entries; their history is kept.
 */
export default function CurrencySettings({ currencies, setCurrencies, isAdmin }) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState('in_use');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY_NEW);
  const [saving, setSaving] = useState(false);

  const counts = useMemo(() => ({
    in_use: currencies.filter(inUse).length,
    active: currencies.filter((c) => c.isActive !== false).length,
    inactive: currencies.filter((c) => c.isActive === false).length,
    all: currencies.length
  }), [currencies]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return currencies.filter((c) => {
      if (view === 'in_use' && !inUse(c)) return false;
      if (view === 'active' && c.isActive === false) return false;
      if (view === 'inactive' && c.isActive !== false) return false;
      return !q || c.code.toLowerCase().includes(q) || String(c.name || '').toLowerCase().includes(q);
    });
  }, [currencies, query, view]);

  const edit = (id, patch) => setCurrencies((prev) => prev.map((c) => (c._id === id ? { ...c, ...patch, _dirty: true } : c)));
  const replace = (cur) => setCurrencies((prev) => prev.map((c) => (c._id === cur._id ? cur : c)));

  const save = async (c, patch = {}) => {
    const next = { ...c, ...patch };
    try {
      const { data } = await api.put(`/currencies/${c._id}`, {
        name: next.name,
        symbol: next.symbol || '',
        decimals: Number(next.decimals ?? 2),
        exchangeRate: Number(next.exchangeRate || 0),
        buyRate: Number(next.buyRate || 0),
        sellRate: Number(next.sellRate || 0),
        per: Number(next.per || 1),
        reorderLevel: Number(next.reorderLevel || 0),
        isActive: next.isActive !== false
      });
      replace(data.currency);
      return data.currency;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
      return null;
    }
  };

  const toggleActive = async (c) => {
    const activate = c.isActive === false;
    if (!activate && Number(c.stockBalance) !== 0 &&
      !window.confirm(`${c.code} still has ${Number(c.stockBalance).toLocaleString('en-IN')} in stock. Deactivate anyway? It will no longer appear on new bills.`)) return;
    const saved = await save(c, { isActive: activate });
    if (saved) toast.success(`${c.code} ${activate ? 'activated' : 'deactivated'}`);
  };

  const addCurrency = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...draft, code: draft.code.trim().toUpperCase() };
      ['decimals', 'per', 'exchangeRate', 'buyRate', 'sellRate', 'reorderLevel'].forEach((k) => { body[k] = Number(body[k] || 0); });
      if (!body.per) body.per = 1;
      const { data } = await api.post('/currencies', body);
      setCurrencies((prev) => [...prev, data.currency].sort((a, b) => a.code.localeCompare(b.code)));
      toast.success(`${data.currency.code} added`);
      setDraft(EMPTY_NEW);
      setAdding(false);
      setView('active');
      setQuery(data.currency.code);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add currency');
    } finally {
      setSaving(false);
    }
  };

  const field = (k, label, props = {}) => (
    <label className="flex flex-col gap-1 text-xs text-slate-600">
      {label}
      <input value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="px-3 py-2 text-sm border border-slate-200 rounded-lg" {...props} />
    </label>
  );

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search code or name" data-testid="currency-search"
            className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg w-56" />
        </div>
        <div className="segmented">
          {[['in_use', 'In use'], ['active', 'All active'], ['inactive', 'Inactive'], ['all', 'All']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setView(id)} className={`segmented-item ${view === id ? 'is-active' : ''}`}>
              {label} <span className="text-slate-400 ml-1">{counts[id]}</span>
            </button>
          ))}
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setAdding((a) => !a)} data-testid="add-currency"
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-sm bg-navy-800 hover:bg-navy-700 text-white rounded-lg">
            {adding ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {adding ? 'Cancel' : 'Add currency'}
          </button>
        )}
      </div>

      {adding && (
        <form onSubmit={addCurrency} className="rounded-lg border border-navy-100 bg-[#f5f7fc] p-4 space-y-3" data-testid="add-currency-form">
          <div className="text-sm font-semibold text-navy-800">New currency</div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {field('code', 'Code (3 letters)', { required: true, maxLength: 3, placeholder: 'e.g. XYZ', className: 'px-3 py-2 text-sm border border-slate-200 rounded-lg uppercase' })}
            <div className="sm:col-span-2">{field('name', 'Name', { required: true, placeholder: 'e.g. Example Dollar' })}</div>
            {field('symbol', 'Symbol')}
            {field('decimals', 'Decimals', { type: 'number', min: 0, max: 4 })}
            {field('per', 'Quoted per', { type: 'number', min: 1, title: '100 for currencies quoted per 100 units, like JPY' })}
            {field('exchangeRate', 'Reference rate (₹)', { type: 'number', min: 0, step: '0.0001' })}
            {field('buyRate', 'We buy at (₹)', { type: 'number', min: 0, step: '0.0001' })}
            {field('sellRate', 'We sell at (₹)', { type: 'number', min: 0, step: '0.0001' })}
            {field('reorderLevel', 'Reorder level', { type: 'number', min: 0 })}
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">Rates can be left blank and set later. Add opening stock on the Currency Stock page.</p>
            <button disabled={saving} className="px-4 py-2 text-sm bg-navy-800 hover:bg-navy-700 text-white rounded-lg disabled:opacity-60">{saving ? 'Adding…' : 'Add currency'}</button>
          </div>
        </form>
      )}

      <p className="text-xs text-slate-500">
        Every ISO 4217 currency is listed. Set a rate to start dealing in one; buy and sell rates fill in automatically on new bills.
        Deactivate a currency to hide it from new bills and stock entries. Stock comes from the stock ledger; change it on the Currency Stock page.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="currency-table">
          <thead>
            <tr className="text-left border-b border-[#eef1f7] text-xs text-slate-500">
              <th className="pb-2.5 pr-2">Code</th>
              <th className="pb-2.5 pr-2">Name</th>
              <th className="pb-2.5 pr-2">Symbol</th>
              <th className="pb-2.5 pr-2">Dec.</th>
              <th className="pb-2.5 pr-2">Reference rate</th>
              <th className="pb-2.5 pr-2">We buy at</th>
              <th className="pb-2.5 pr-2">We sell at</th>
              <th className="pb-2.5 pr-2">Per</th>
              <th className="pb-2.5 pr-2">Stock</th>
              <th className="pb-2.5 pr-2">Reorder</th>
              <th className="pb-2.5 pr-2">Status</th>
              {isAdmin && <th className="pb-2.5" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef1f7]">
            {shown.map((c) => {
              const inactive = c.isActive === false;
              return (
                <tr key={c._id} className={inactive ? 'opacity-60' : ''} data-testid={`currency-row-${c.code}`}>
                  <td className="py-2 pr-2 font-semibold text-slate-900">{c.code}</td>
                  <td className="py-2 pr-2"><input disabled={!isAdmin} value={c.name || ''} onChange={(e) => edit(c._id, { name: e.target.value })} className={`${cell} w-48`} /></td>
                  <td className="py-2 pr-2"><input disabled={!isAdmin} value={c.symbol || ''} onChange={(e) => edit(c._id, { symbol: e.target.value })} className={`${cell} w-16`} /></td>
                  <td className="py-2 pr-2"><input type="number" min="0" max="4" disabled={!isAdmin} value={c.decimals ?? 2} onChange={(e) => edit(c._id, { decimals: e.target.value })} className={`${cell} w-14`} /></td>
                  {['exchangeRate', 'buyRate', 'sellRate'].map((f) => (
                    <td key={f} className="py-2 pr-2">
                      <input type="number" min="0" step="0.0001" disabled={!isAdmin} value={c[f] || ''} placeholder="—" onChange={(e) => edit(c._id, { [f]: e.target.value })} className={`${cell} w-24`} />
                    </td>
                  ))}
                  <td className="py-2 pr-2"><input type="number" min="1" disabled={!isAdmin} value={c.per ?? 1} onChange={(e) => edit(c._id, { per: e.target.value })} className={`${cell} w-16`} /></td>
                  <td className="py-2 pr-2 tabular-nums">{Number(c.stockBalance || 0).toLocaleString('en-IN')}</td>
                  <td className="py-2 pr-2"><input type="number" min="0" disabled={!isAdmin} value={c.reorderLevel ?? 0} onChange={(e) => edit(c._id, { reorderLevel: e.target.value })} className={`${cell} w-20`} /></td>
                  <td className="py-2 pr-2">
                    {isAdmin ? (
                      <button type="button" onClick={() => toggleActive(c)} title={inactive ? 'Activate' : 'Deactivate'}
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${inactive ? 'bg-slate-50 text-slate-500 border-slate-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                        {inactive ? 'Inactive' : 'Active'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">{inactive ? 'Inactive' : 'Active'}</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="py-2 text-right">
                      <button type="button" disabled={!c._dirty} onClick={async () => { if (await save(c)) toast.success(`${c.code} saved`); }}
                        className="px-3 py-1 text-xs bg-navy-800 hover:bg-navy-700 text-white rounded-md disabled:opacity-40">Save</button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && <div className="empty-state auto">No currencies match.</div>}
      </div>
    </div>
  );
}
