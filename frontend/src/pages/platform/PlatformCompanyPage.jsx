import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Ban, CalendarPlus, CalendarClock, KeyRound, Pencil, PlayCircle, UserPlus } from 'lucide-react';
import api from '../../api/client';
import {
  CustomPlanFields, customPlanValues, StateBadge, DaysLeft, Usage, Field, Modal, inputCls, btnPrimary, btnGhost, btnDanger,
  fmtDate, fmtDateTime, fmtInr, toInputDate, actionLabel, describeDetails
} from './ui';

const ROLE_LABEL = { admin: 'Administrator', manager: 'Branch Manager', staff: 'Counter Staff', vendor: 'Vendor / Agent', agency_admin: 'Agency Admin' };
const errMsg = (err, fallback) => err.response?.data?.message || fallback;

export default function PlatformCompanyPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [modal, setModal] = useState(null); // 'renew' | 'set' | 'suspend' | 'edit' | 'user' | {resetFor}
  const [busy, setBusy] = useState(false);

  const load = () => api.get(`/platform/tenants/${id}`).then((r) => setData(r.data)).catch((e) => toast.error(errMsg(e, 'Could not load company')));
  useEffect(() => {
    load();
    api.get('/platform/plans').then((r) => setPlans(r.data.items));
  }, [id]);

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      setModal(null);
      await load();
    } catch (err) {
      toast.error(errMsg(err, 'Something went wrong'));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="space-y-4"><div className="skeleton h-10 w-72" /><div className="skeleton h-40 w-full" /></div>;
  const t = data.tenant;
  const state = t.access.state;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/platform/companies" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-navy-800 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Companies
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="page-title !mb-0">{t.name}</h1>
              <StateBadge state={state} />
            </div>
            <p className="text-sm text-slate-500">
              <span className="font-mono font-semibold text-navy-800">{t.code}</span>
              {t.city ? ` · ${t.city}` : ''} · customer since {fmtDate(t.createdAt)}
            </p>
            {state === 'suspended' && t.suspendedReason && <p className="text-sm text-slate-700 mt-1">Suspended: {t.suspendedReason}</p>}
          </div>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => setModal('edit')}><Pencil className="w-4 h-4" /> Edit</button>
            {state === 'suspended' ? (
              <button className={btnPrimary} disabled={busy} onClick={() => run(() => api.post(`/platform/tenants/${id}/activate`), 'Access restored')}>
                <PlayCircle className="w-4 h-4" /> Re-activate
              </button>
            ) : (
              <button className={btnDanger} onClick={() => setModal('suspend')}><Ban className="w-4 h-4" /> Suspend</button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-[15px] font-semibold text-navy-800">Subscription</h2>
            <div className="flex gap-2">
              <button className={btnGhost} onClick={() => setModal('set')}><CalendarClock className="w-4 h-4" /> Set end date</button>
              <button className={btnPrimary} onClick={() => setModal('renew')} data-testid="renew-button"><CalendarPlus className="w-4 h-4" /> Renew / extend</button>
            </div>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div><dt className="text-xs text-slate-500">Plan</dt><dd className="font-semibold text-navy-800 mt-0.5">{t.planName || '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Type</dt><dd className="font-semibold text-navy-800 mt-0.5">{t.subscription.type === 'trial' ? 'Free trial' : 'Paid'}</dd></div>
            <div><dt className="text-xs text-slate-500">Started</dt><dd className="font-semibold text-navy-800 mt-0.5">{fmtDate(t.subscription.startDate)}</dd></div>
            <div>
              <dt className="text-xs text-slate-500">Access until</dt>
              <dd className="font-semibold text-navy-800 mt-0.5">{t.subscription.endDate ? fmtDate(t.subscription.endDate) : 'No end date'}</dd>
              <dd className="text-xs"><DaysLeft access={t.access} endDate={t.subscription.endDate} /></dd>
            </div>
          </dl>
          <div className="mt-5 pt-4 border-t border-[#eef1f7] flex flex-wrap gap-8">
            <Usage label="Active users" used={t.usage.users} max={t.limits.maxUsers} />
            <Usage label="Active branches" used={t.usage.branches} max={t.limits.maxBranches} />
            {t.limits.maxUsersPerBranch > 0 && (
              <div>
                <div className="text-[11.5px] text-slate-500 mb-1">Employees per branch</div>
                <div className="font-semibold text-navy-800 tabular-nums">up to {t.limits.maxUsersPerBranch}</div>
              </div>
            )}
            {t.customPriceInr > 0 && (
              <div>
                <div className="text-[11.5px] text-slate-500 mb-1">Custom price</div>
                <div className="font-semibold text-navy-800 tabular-nums">{fmtInr(t.customPriceInr)}</div>
              </div>
            )}
            <div>
              <div className="text-[11.5px] text-slate-500 mb-1">Bills issued</div>
              <div className="font-semibold text-navy-800 tabular-nums">{t.invoiceCount}</div>
            </div>
            <div>
              <div className="text-[11.5px] text-slate-500 mb-1">Last sign-in</div>
              <div className="font-semibold text-navy-800">{fmtDateTime(t.lastLoginAt)}</div>
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-[15px] font-semibold text-navy-800 mb-3">Contact</h2>
          <dl className="space-y-2 text-sm">
            <div><dt className="text-xs text-slate-500">Name</dt><dd className="text-navy-800">{t.contactName || '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Email</dt><dd className="text-navy-800 break-all">{t.contactEmail || '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Phone</dt><dd className="text-navy-800">{t.contactPhone || '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">GSTIN</dt><dd className="text-navy-800 font-mono">{t.gstinNo || '—'}</dd></div>
            {t.notes && <div><dt className="text-xs text-slate-500">Notes</dt><dd className="text-slate-700 whitespace-pre-wrap">{t.notes}</dd></div>}
          </dl>
        </section>
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#eef1f7]">
          <h2 className="text-[15px] font-semibold text-navy-800">Users ({data.users.length})</h2>
          <button className={btnGhost} onClick={() => setModal('user')}><UserPlus className="w-4 h-4" /> Add user</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left bg-[#f8f9fd]">
                <th className="px-5 py-2.5">Name</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Branch</th>
                <th className="px-3 py-2.5">Last sign-in</th>
                <th className="px-3 py-2.5">Access</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {data.users.map((u) => (
                <tr key={u._id} className={u.isActive ? '' : 'opacity-60'}>
                  <td className="px-5 py-3">
                    <div className="font-medium text-navy-800">{u.name}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-3 py-3">
                    <select
                      value={u.role}
                      onChange={(e) => run(() => api.put(`/platform/tenants/${id}/users/${u._id}`, { role: e.target.value }), 'Role changed')}
                      className="h-8 px-2 border border-slate-200 rounded-md text-xs bg-white"
                    >
                      {['admin', 'manager', 'staff', 'vendor'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      {!['admin', 'manager', 'staff', 'vendor'].includes(u.role) && <option value={u.role}>{ROLE_LABEL[u.role] || u.role}</option>}
                    </select>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-slate-600">{u.branchCode}</td>
                  <td className="px-3 py-3 text-xs text-slate-600">{fmtDateTime(u.lastLoginAt)}</td>
                  <td className="px-3 py-3">
                    <button
                      onClick={() => run(() => api.put(`/platform/tenants/${id}/users/${u._id}`, { isActive: !u.isActive }), u.isActive ? 'User deactivated' : 'User activated')}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${u.isActive ? 'bg-emerald-500' : 'bg-slate-300'}`}
                      aria-label={u.isActive ? 'Deactivate user' : 'Activate user'}
                    >
                      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${u.isActive ? 'translate-x-4' : 'translate-x-0.5'}`} />
                    </button>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button onClick={() => setModal({ resetFor: u })} className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline">
                      <KeyRound className="w-3.5 h-3.5" /> Reset password
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card p-5">
          <h2 className="text-[15px] font-semibold text-navy-800 mb-3">Subscription history</h2>
          <div className="space-y-3">
            {t.renewals.length === 0 && <div className="text-sm text-slate-500">No changes recorded yet.</div>}
            {t.renewals.map((r) => (
              <div key={r._id} className="flex gap-3 text-sm">
                <div className="w-2 h-2 mt-1.5 rounded-full bg-navy-600 shrink-0" />
                <div className="flex-1">
                  <div className="text-navy-800">
                    <span className="font-semibold">{{ manual: 'End date set', trial: 'Trial', renewal: 'Renewal', change: 'Plan change' }[r.kind] || r.kind}</span> · {r.planName}
                    {r.amountInr ? <span className="text-emerald-700 font-semibold"> · {fmtInr(r.amountInr)}</span> : null}
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.fromDate ? fmtDate(r.fromDate) : 'start'} → {r.toDate ? fmtDate(r.toDate) : 'no end date'}
                    {r.reference ? ` · ref ${r.reference}` : ''}{r.note ? ` · ${r.note}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-400">{r.byName} · {fmtDateTime(r.at)}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-navy-800">Recent activity</h2>
            <Link to={`/platform/audit?tenantId=${id}`} className="text-xs font-semibold text-teal-700">Full audit log</Link>
          </div>
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
            {data.activity.map((l) => (
              <div key={l._id} className="text-[13px]">
                <span className="font-semibold text-navy-800">{actionLabel(l.action)}</span>
                <span className="text-slate-500"> · {l.userName}</span>
                {describeDetails(l) && <div className="text-xs text-slate-500">{describeDetails(l)}</div>}
                <div className="text-[11px] text-slate-400">{fmtDateTime(l.createdAt)}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {modal === 'renew' && <RenewModal t={t} plans={plans} busy={busy} onClose={() => setModal(null)} onSave={(body) => run(() => api.post(`/platform/tenants/${id}/subscription`, { mode: 'extend', ...body }), 'Subscription extended')} />}
      {modal === 'set' && <SetEndModal t={t} busy={busy} onClose={() => setModal(null)} onSave={(body) => run(() => api.post(`/platform/tenants/${id}/subscription`, { mode: 'set', ...body }), 'End date updated')} />}
      {modal === 'suspend' && <SuspendModal t={t} busy={busy} onClose={() => setModal(null)} onSave={(reason) => run(() => api.post(`/platform/tenants/${id}/suspend`, { reason }), `${t.name} suspended`)} />}
      {modal === 'edit' && <EditModal t={t} plans={plans} busy={busy} onClose={() => setModal(null)} onSave={(body) => run(() => api.put(`/platform/tenants/${id}`, body), 'Company updated')} />}
      {modal === 'user' && <UserModal busy={busy} onClose={() => setModal(null)} onSave={(body) => run(() => api.post(`/platform/tenants/${id}/users`, body), 'User added')} />}
      {modal?.resetFor && <ResetModal u={modal.resetFor} busy={busy} onClose={() => setModal(null)} onSave={(password) => run(() => api.put(`/platform/tenants/${id}/users/${modal.resetFor._id}`, { password }), 'Password reset')} />}
    </div>
  );
}

function RenewModal({ t, plans, busy, onClose, onSave }) {
  const plan = plans.find((p) => String(p._id) === String(t.planId));
  const [f, setF] = useState({ months: String(plan?.billingCycleMonths || 12), days: '', planId: t.planId || (t.limits.maxUsersPerBranch ? 'custom' : ''), ...customPlanValues(t), amountInr: plan ? String(plan.priceInr) : t.customPriceInr ? String(t.customPriceInr) : '', reference: '', note: '', subscriptionType: 'paid' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const end = t.subscription.endDate && new Date(t.subscription.endDate) > new Date() ? new Date(t.subscription.endDate) : new Date();
  const preview = new Date(end);
  preview.setMonth(preview.getMonth() + Number(f.months || 0));
  preview.setDate(preview.getDate() + Number(f.days || 0));
  return (
    <Modal title={`Renew ${t.name}`} onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} disabled={busy} onClick={() => onSave(f)}>Save renewal</button></>}>
      <p className="text-sm text-slate-600">Time is added to {t.subscription.endDate && new Date(t.subscription.endDate) > new Date() ? `the current end date (${fmtDate(t.subscription.endDate)})` : 'today, as the subscription has run out'}.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Add months"><input type="number" min={0} className={inputCls} value={f.months} onChange={set('months')} /></Field>
        <Field label="Add days"><input type="number" min={0} className={inputCls} value={f.days} onChange={set('days')} /></Field>
        <Field label="Plan">
          <select className={inputCls} value={f.planId} onChange={set('planId')}>
            {!t.planId && !t.limits.maxUsersPerBranch && <option value="">Keep current limits</option>}
            {plans.map((p) => <option key={p._id} value={p._id}>{p.name} · {p.maxUsers} users · {p.maxBranches} br.</option>)}
            <option value="custom">Custom</option>
          </select>
        </Field>
        <Field label="Type">
          <select className={inputCls} value={f.subscriptionType} onChange={set('subscriptionType')}>
            <option value="paid">Paid</option>
            <option value="trial">Extend trial</option>
          </select>
        </Field>
        <Field label="Amount received (₹)"><input type="number" min={0} className={inputCls} value={f.amountInr} onChange={set('amountInr')} /></Field>
        <Field label="Payment reference"><input className={inputCls} placeholder="NEFT / UPI / cheque" value={f.reference} onChange={set('reference')} /></Field>
      </div>
      {f.planId === 'custom' && <CustomPlanFields f={f} set={set} />}
      <Field label="Note"><input className={inputCls} value={f.note} onChange={set('note')} /></Field>
      <div className="rounded-lg bg-navy-50 px-3 py-2 text-sm text-navy-800">New end date: <span className="font-semibold">{fmtDate(preview)}</span></div>
    </Modal>
  );
}

function SetEndModal({ t, busy, onClose, onSave }) {
  const [endDate, setEnd] = useState(toInputDate(t.subscription.endDate));
  const [noExpiry, setNoExpiry] = useState(!t.subscription.endDate);
  const [note, setNote] = useState('');
  return (
    <Modal title="Set end date" onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} disabled={busy} onClick={() => onSave({ endDate, noExpiry, note })}>Save</button></>}>
      <p className="text-sm text-slate-600">Use this to correct a date, or to end access on a chosen day. A date in the past blocks the company straight away.</p>
      <Field label="Access until (inclusive)"><input type="date" disabled={noExpiry} className={inputCls} value={endDate} onChange={(e) => setEnd(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={noExpiry} onChange={(e) => setNoExpiry(e.target.checked)} /> No end date (never expires)</label>
      <Field label="Reason / note"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

function SuspendModal({ t, busy, onClose, onSave }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title={`Suspend ${t.name}?`} onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnDanger} disabled={busy} onClick={() => onSave(reason)}>Suspend access</button></>}>
      <p className="text-sm text-slate-600">All {t.usage.users} user{t.usage.users === 1 ? '' : 's'} are signed out on their next action and cannot sign in until you re-activate. No data is deleted.</p>
      <Field label="Reason (shown to the company's users)"><input autoFocus className={inputCls} placeholder="e.g. Payment overdue" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

function EditModal({ t, plans, busy, onClose, onSave }) {
  const [f, setF] = useState({
    name: t.name, contactName: t.contactName, contactEmail: t.contactEmail, contactPhone: t.contactPhone, city: t.city, gstinNo: t.gstinNo, notes: t.notes,
    planId: t.planId || (t.limits.maxUsersPerBranch ? 'custom' : ''), priceInr: '', maxUsersPerBranch: '', ...customPlanValues(t), maxUsers: t.limits.maxUsers, maxBranches: t.limits.maxBranches
  });
  const custom = f.planId === 'custom';
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pickPlan = (e) => {
    const p = plans.find((x) => x._id === e.target.value);
    setF((x) => ({ ...x, planId: e.target.value, ...(p ? { maxUsers: p.maxUsers, maxBranches: p.maxBranches } : {}) }));
  };
  return (
    <Modal title="Edit company" onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} disabled={busy} onClick={() => onSave({ ...f, applyPlanLimits: false })}>Save</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Company name" className="col-span-2"><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
        <Field label="Contact name"><input className={inputCls} value={f.contactName} onChange={set('contactName')} /></Field>
        <Field label="Contact email"><input className={inputCls} value={f.contactEmail} onChange={set('contactEmail')} /></Field>
        <Field label="Phone"><input className={inputCls} value={f.contactPhone} onChange={set('contactPhone')} /></Field>
        <Field label="City"><input className={inputCls} value={f.city} onChange={set('city')} /></Field>
        <Field label="Plan">
          <select className={inputCls} value={f.planId} onChange={pickPlan}>
            {!t.planId && !t.limits.maxUsersPerBranch && <option value="">Keep current limits</option>}
            {plans.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            <option value="custom">Custom</option>
          </select>
        </Field>
        <Field label="GSTIN"><input className={inputCls} value={f.gstinNo} onChange={set('gstinNo')} /></Field>
        {custom ? (
          <div className="col-span-2"><CustomPlanFields f={f} set={set} /></div>
        ) : (
          <>
            <Field label="Max active users"><input type="number" min={1} className={inputCls} value={f.maxUsers} onChange={set('maxUsers')} /></Field>
            <Field label="Max active branches"><input type="number" min={1} className={inputCls} value={f.maxBranches} onChange={set('maxBranches')} /></Field>
          </>
        )}
        <Field label="Internal notes" className="col-span-2"><textarea rows={2} className={`${inputCls} h-auto py-2`} value={f.notes} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  );
}

function UserModal({ busy, onClose, onSave }) {
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'admin' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Modal title="Add user" onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} disabled={busy} onClick={() => onSave(f)}>Add user</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Full name"><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
        <Field label="Email"><input type="email" className={inputCls} value={f.email} onChange={set('email')} /></Field>
        <Field label="Temporary password" hint="At least 8 characters"><input className={inputCls} value={f.password} onChange={set('password')} /></Field>
        <Field label="Role">
          <select className={inputCls} value={f.role} onChange={set('role')}>
            {['admin', 'manager', 'staff', 'vendor'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  );
}

function ResetModal({ u, busy, onClose, onSave }) {
  const [password, setPassword] = useState('');
  return (
    <Modal title={`Reset password for ${u.name}`} onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} disabled={busy || password.length < 8} onClick={() => onSave(password)}>Set password</button></>}>
      <p className="text-sm text-slate-600">Give the new password to {u.email} directly. They are signed out everywhere and choose their own password when they next sign in.</p>
      <Field label="New password" hint="At least 8 characters"><input autoFocus className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
    </Modal>
  );
}
