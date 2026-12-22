import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import api from '../api/client';
import { istToday } from '../utils/istDate';

const COPY = {
  cash_in: { title: 'Cash in', what: 'Why is cash coming in?', party: 'Received from', save: 'Save cash in', btn: 'bg-emerald-700 hover:bg-emerald-800' },
  cash_out: { title: 'Cash out', what: 'Why is cash going out?', party: 'Paid to', save: 'Save cash out', btn: 'bg-rose-700 hover:bg-rose-800' },
  expense: { title: 'Add expense', what: 'Expense type', party: 'Paid to', save: 'Save expense', btn: 'bg-navy-800 hover:bg-navy-700' }
};

let optionsCache = null;
/** Categories and payment modes, as the server defines them. */
export function useCashOptions() {
  const [options, setOptions] = useState(optionsCache);
  useEffect(() => {
    if (optionsCache) return;
    api.get('/cash-entries/options')
      .then(({ data }) => {
        optionsCache = data;
        setOptions(data);
      })
      .catch(() => toast.error('Could not load the entry types'));
  }, []);
  return options;
}

const inputCls = 'w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-white';

function Field({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11px] text-slate-500 mb-1">{label}</span>
      {children}
    </label>
  );
}

/** Form for one cash in, cash out or expense entry. */
export default function CashEntryModal({ type, branchCode, onClose, onSaved }) {
  const copy = COPY[type];
  const options = useCashOptions();
  const [form, setForm] = useState({ amount: '', date: istToday(), category: '', mode: 'Cash', party: '', referenceNo: '', note: '' });
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const categories = options?.categories[type] || [];
  const needsNote = categories.find((c) => c.id === form.category)?.needsNote;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { data } = await api.post('/cash-entries', { ...form, type, branchCode, amount: Number(form.amount) });
      toast.success(`${data.entry.voucherNo} saved`);
      onSaved(data.entry);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save this entry');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
      <form onSubmit={save} role="dialog" aria-modal="true" aria-label={copy.title} data-testid="cash-entry-form" className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-lg my-auto space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{copy.title}</h2>
            <p className="text-xs text-slate-500">Branch {branchCode}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)">
            <input autoFocus required type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} className={`${inputCls} font-semibold`} name="amount" />
          </Field>
          <Field label="Date">
            <input required type="date" max={istToday()} value={form.date} onChange={set('date')} className={inputCls} name="date" />
          </Field>
          <Field label={copy.what} className={type === 'expense' ? '' : 'col-span-2'}>
            <select required value={form.category} onChange={set('category')} className={inputCls} name="category">
              <option value="">Choose...</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
          {type === 'expense' && (
            <Field label="Paid by">
              <select value={form.mode} onChange={set('mode')} className={inputCls} name="mode">
                {(options?.modes || ['Cash']).map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
          )}
          <Field label={`${copy.party} (optional)`}>
            <input value={form.party} onChange={set('party')} maxLength={120} className={inputCls} name="party" />
          </Field>
          <Field label="Bill / reference no. (optional)">
            <input value={form.referenceNo} onChange={set('referenceNo')} maxLength={60} className={inputCls} name="referenceNo" />
          </Field>
          <Field label={needsNote ? 'Note (required)' : 'Note (optional)'} className="col-span-2">
            <input required={needsNote} minLength={needsNote ? 3 : undefined} value={form.note} onChange={set('note')} maxLength={300} className={inputCls} name="note" />
          </Field>
        </div>
        {type === 'expense' && (
          <p className="text-xs text-slate-500">
            {form.mode === 'Cash' ? 'This will also show as a payment in the Cash Book.' : 'This will show in the Bank Book, not the Cash Book.'}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 text-sm border border-slate-200 rounded-lg">Close</button>
          <button disabled={saving} className={`h-10 px-4 text-sm font-medium text-white rounded-lg disabled:opacity-60 ${copy.btn}`}>{saving ? 'Saving...' : copy.save}</button>
        </div>
      </form>
    </div>
  );
}

/** Cancelling keeps the entry on record with a reason; it only leaves the books. */
export function CancelEntryModal({ entry, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.post(`/cash-entries/${entry.id}/cancel`, { reason });
      toast.success(`${entry.voucherNo} cancelled`);
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not cancel this entry');
      setSaving(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Cancel entry" className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Cancel {entry.voucherNo}?</h2>
        <p className="text-xs text-slate-500">It will be taken out of the books. The entry, your name and the reason stay on record.</p>
        <input autoFocus required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" className={inputCls} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 px-3 text-sm border border-slate-200 rounded-lg">Keep entry</button>
          <button disabled={saving} className="h-9 px-3 text-sm bg-rose-600 text-white rounded-lg disabled:opacity-60">Cancel entry</button>
        </div>
      </form>
    </div>
  );
}
