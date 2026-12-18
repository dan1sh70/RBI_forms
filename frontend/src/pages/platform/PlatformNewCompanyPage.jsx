import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft } from 'lucide-react';
import api from '../../api/client';
import { CustomPlanFields, Field, inputCls, btnPrimary, btnGhost, fmtInr, fmtDate } from './ui';

const codeFrom = (name) =>
  name
    .toUpperCase()
    .replace(/PVT|LTD|PRIVATE|LIMITED|FOREX|MONEY|CHANGERS?|&/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);

export default function PlatformNewCompanyPage() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [saving, setSaving] = useState(false);
  const [codeTouched, setCodeTouched] = useState(false);
  const [f, setF] = useState({
    name: '', code: '', city: '', gstinNo: '', contactPhone: '',
    adminName: '', adminEmail: '', adminPassword: '',
    planId: '', maxBranches: '', maxUsersPerBranch: '', priceInr: '', subscriptionType: 'trial', trialDays: '', months: '', amountInr: '', reference: '', notes: ''
  });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    api.get('/platform/plans').then((r) => {
      const active = r.data.items.filter((p) => p.isActive);
      setPlans(active);
      // Don't undo a choice made while the plans were still loading.
      if (active[0]) setF((x) => ({ ...x, planId: x.planId || active[0]._id }));
    });
  }, []);

  const custom = f.planId === 'custom';
  const plan = plans.find((p) => p._id === f.planId);
  const endsOn = useMemo(() => {
    const d = new Date();
    if (f.subscriptionType === 'trial') d.setDate(d.getDate() + Number(f.trialDays || plan?.trialDays || 14));
    else {
      d.setMonth(d.getMonth() + Number(f.months || plan?.billingCycleMonths || 12));
      d.setDate(d.getDate() - 1);
    }
    return d;
  }, [f.subscriptionType, f.trialDays, f.months, plan]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.post('/platform/tenants', f);
      toast.success(`${data.tenant.name} is ready. ${data.admin.email} can sign in now.`);
      navigate(`/platform/companies/${data.tenant.id}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create the company');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-5">
      <div>
        <Link to="/platform/companies" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-navy-800 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Companies
        </Link>
        <h1 className="page-title">New company</h1>
        <p className="text-sm text-slate-500">Creates the company with its own empty books, a Head Office branch, all currencies and an administrator login.</p>
      </div>

      <section className="card p-5 space-y-4">
        <h2 className="step-title"><span className="step-num">1</span> Company</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Company name">
            <input required className={inputCls} value={f.name} placeholder="Sunrise Forex Pvt Ltd" onChange={(e) => setF((x) => ({ ...x, name: e.target.value, code: codeTouched ? x.code : codeFrom(e.target.value) }))} />
          </Field>
          <Field label="Company code" hint="Short and unique. Users quote it when they contact you.">
            <input required className={`${inputCls} font-mono uppercase`} value={f.code} onChange={(e) => { setCodeTouched(true); set('code')(e); }} />
          </Field>
          <Field label="City"><input className={inputCls} value={f.city} onChange={set('city')} /></Field>
          <Field label="GSTIN (optional)"><input className={`${inputCls} uppercase`} value={f.gstinNo} onChange={set('gstinNo')} /></Field>
          <Field label="Phone"><input className={inputCls} value={f.contactPhone} onChange={set('contactPhone')} /></Field>
        </div>
      </section>

      <section className="card p-5 space-y-4">
        <h2 className="step-title"><span className="step-num">2</span> Administrator login</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Full name"><input required className={inputCls} value={f.adminName} onChange={set('adminName')} /></Field>
          <Field label="Email"><input required type="email" className={inputCls} value={f.adminEmail} onChange={set('adminEmail')} /></Field>
          <Field label="Temporary password" hint="At least 8 characters"><input required minLength={8} className={inputCls} value={f.adminPassword} onChange={set('adminPassword')} /></Field>
        </div>
      </section>

      <section className="card p-5 space-y-4">
        <h2 className="step-title"><span className="step-num">3</span> Plan and subscription</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {plans.map((p) => (
            <button type="button" key={p._id} onClick={() => setF((x) => ({ ...x, planId: p._id }))}
              className={`text-left rounded-xl border p-4 transition-colors ${f.planId === p._id ? 'border-navy-700 bg-navy-50 ring-1 ring-navy-700' : 'border-slate-200 hover:border-navy-300'}`}>
              <div className="font-semibold text-navy-800">{p.name}</div>
              <div className="text-xs text-slate-500 mt-0.5">{fmtInr(p.priceInr)} / {p.billingCycleMonths} mo</div>
              <div className="text-xs text-slate-600 mt-2">{p.maxUsers} users · {p.maxBranches} branch{p.maxBranches === 1 ? '' : 'es'}</div>
            </button>
          ))}
          <button type="button" data-testid="plan-custom" onClick={() => setF((x) => ({ ...x, planId: 'custom' }))}
            className={`text-left rounded-xl border p-4 transition-colors ${custom ? 'border-navy-700 bg-navy-50 ring-1 ring-navy-700' : 'border-dashed border-slate-300 hover:border-navy-300'}`}>
            <div className="font-semibold text-navy-800">Custom</div>
            <div className="text-xs text-slate-500 mt-0.5">Your own price</div>
            <div className="text-xs text-slate-600 mt-2">Set branches and employees</div>
          </button>
        </div>
        {custom && <CustomPlanFields f={f} set={set} />}
        <div className="segmented">
          <button type="button" className={`segmented-item ${f.subscriptionType === 'trial' ? 'is-active' : ''}`} onClick={() => setF((x) => ({ ...x, subscriptionType: 'trial' }))}>Free trial</button>
          <button type="button" className={`segmented-item ${f.subscriptionType === 'paid' ? 'is-active' : ''}`} onClick={() => setF((x) => ({ ...x, subscriptionType: 'paid' }))}>Paid subscription</button>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          {f.subscriptionType === 'trial' ? (
            <Field label="Trial length (days)"><input type="number" min={1} className={inputCls} placeholder={String(plan?.trialDays ?? 14)} value={f.trialDays} onChange={set('trialDays')} /></Field>
          ) : (
            <>
              <Field label="Months"><input type="number" min={1} className={inputCls} placeholder={String(plan?.billingCycleMonths ?? 12)} value={f.months} onChange={set('months')} /></Field>
              <Field label="Amount received (₹)"><input type="number" min={0} className={inputCls} placeholder={String((custom ? f.priceInr : plan?.priceInr) ?? '')} value={f.amountInr} onChange={set('amountInr')} /></Field>
              <Field label="Payment reference"><input className={inputCls} placeholder="NEFT / UPI / cheque no." value={f.reference} onChange={set('reference')} /></Field>
            </>
          )}
        </div>
        <div className="text-sm text-slate-600">Access until <span className="font-semibold text-navy-800">{fmtDate(endsOn)}</span>.</div>
        <Field label="Internal notes (only superadmins see these)">
          <textarea rows={2} className={`${inputCls} h-auto py-2`} value={f.notes} onChange={set('notes')} />
        </Field>
      </section>

      <div className="flex gap-2">
        <button disabled={saving} className={btnPrimary}>{saving ? 'Creating…' : 'Create company'}</button>
        <Link to="/platform/companies" className={btnGhost}>Cancel</Link>
      </div>
    </form>
  );
}
