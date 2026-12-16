import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Pencil } from 'lucide-react';
import api from '../../api/client';
import { Field, Modal, inputCls, btnPrimary, btnGhost, fmtInr } from './ui';

const blank = { name: '', description: '', priceInr: 0, billingCycleMonths: 12, maxUsers: 5, maxBranches: 1, trialDays: 14, isActive: true };

export default function PlatformPlansPage() {
  const [plans, setPlans] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/platform/plans').then((r) => setPlans(r.data.items));
  useEffect(() => { load(); }, []);

  const save = async () => {
    setBusy(true);
    try {
      if (editing._id) await api.put(`/platform/plans/${editing._id}`, editing);
      else await api.post('/platform/plans', editing);
      toast.success('Plan saved');
      setEditing(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save plan');
    } finally {
      setBusy(false);
    }
  };
  const set = (k) => (e) => setEditing((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Plans</h1>
          <p className="text-sm text-slate-500 mt-1">What you sell. A company keeps the limits it was given, so editing a plan only affects companies put on it afterwards.</p>
        </div>
        <button className={btnPrimary} onClick={() => setEditing({ ...blank })}><Plus className="w-4 h-4" /> New plan</button>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 stagger">
        {(plans || []).map((p) => (
          <div key={p._id} className={`card p-5 rise ${p.isActive ? '' : 'opacity-60'}`}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-lg font-bold text-navy-800">{p.name}</div>
                <div className="text-xs text-slate-500">{p.description}</div>
              </div>
              <button onClick={() => setEditing({ ...p })} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-navy-800 hover:bg-navy-50" aria-label={`Edit ${p.name}`}>
                <Pencil className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 text-2xl font-bold text-navy-800">{fmtInr(p.priceInr)}<span className="text-sm font-medium text-slate-500"> / {p.billingCycleMonths} months</span></div>
            <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
              <li>Up to <b>{p.maxUsers}</b> active users</li>
              <li>Up to <b>{p.maxBranches}</b> branch{p.maxBranches === 1 ? '' : 'es'}</li>
              <li>{p.trialDays}-day free trial</li>
            </ul>
            <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
              {p.companyCount} compan{p.companyCount === 1 ? 'y' : 'ies'} on this plan{!p.isActive && ' · not offered'}
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <Modal title={editing._id ? `Edit ${editing.name}` : 'New plan'} onClose={() => setEditing(null)} footer={<><button className={btnGhost} onClick={() => setEditing(null)}>Cancel</button><button className={btnPrimary} disabled={busy} onClick={save}>Save plan</button></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className={inputCls} value={editing.name} onChange={set('name')} /></Field>
            <Field label="Price (₹)"><input type="number" min={0} className={inputCls} value={editing.priceInr} onChange={set('priceInr')} /></Field>
            <Field label="Description" className="col-span-2"><input className={inputCls} value={editing.description} onChange={set('description')} /></Field>
            <Field label="Billing cycle (months)"><input type="number" min={1} className={inputCls} value={editing.billingCycleMonths} onChange={set('billingCycleMonths')} /></Field>
            <Field label="Trial days"><input type="number" min={0} className={inputCls} value={editing.trialDays} onChange={set('trialDays')} /></Field>
            <Field label="Max active users"><input type="number" min={1} className={inputCls} value={editing.maxUsers} onChange={set('maxUsers')} /></Field>
            <Field label="Max branches"><input type="number" min={1} className={inputCls} value={editing.maxBranches} onChange={set('maxBranches')} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={editing.isActive} onChange={set('isActive')} /> Offered to new companies</label>
        </Modal>
      )}
    </div>
  );
}
