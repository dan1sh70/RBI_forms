// Small shared pieces for the superadmin portal, in the company app's look.
import { X } from 'lucide-react';

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtInr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
export const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export const inputCls = 'w-full h-10 px-3 border border-slate-200 text-sm';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl whitespace-nowrap bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold disabled:opacity-50';
export const btnGhost = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl whitespace-nowrap border border-[#dfe5f3] bg-white text-sm font-semibold text-navy-800 hover:bg-[#f6f8fe] disabled:opacity-50';
export const btnDanger = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl whitespace-nowrap border border-rose-200 bg-white text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50';

const STATE_STYLE = {
  active: ['Active', 'bg-emerald-50 text-emerald-700 ring-emerald-600/10'],
  trial: ['Trial', 'bg-teal-50 text-teal-700 ring-teal-600/10'],
  expired: ['Expired', 'bg-rose-50 text-rose-700 ring-rose-600/10'],
  suspended: ['Suspended', 'bg-slate-100 text-slate-700 ring-slate-500/10']
};

export function StateBadge({ state }) {
  const [label, cls] = STATE_STYLE[state] || [state, 'bg-slate-50 text-slate-600 ring-slate-500/10'];
  return <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ring-1 ring-inset ${cls}`}>
    {label}
  </span>;
}

/** "12 days left", "ended 3 days ago", "no end date". */
export function DaysLeft({ access, endDate }) {
  if (!endDate) return <span className="text-slate-500">No end date</span>;
  const d = access?.daysLeft;
  if (d === null || d === undefined) return null;
  if (d < 0) return <span className="text-rose-600 font-medium">Ended {Math.abs(d)} day{Math.abs(d) === 1 ? '' : 's'} ago</span>;
  const cls = d <= 7 ? 'text-rose-600 font-semibold' : d <= 30 ? 'text-amber-700 font-medium' : 'text-slate-600';
  return <span className={cls}>{d} day{d === 1 ? '' : 's'} left</span>;
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-medium text-slate-700 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export function Usage({ used, max, label }) {
  const pct = Math.min(100, Math.round(((used || 0) / (max || 1)) * 100));
  const full = used >= max;
  return (
    <div className="min-w-[110px]">
      <div className="flex justify-between text-[11.5px] mb-1">
        <span className="text-slate-500">{label}</span>
        <span className={full ? 'text-amber-700 font-semibold' : 'text-slate-700 font-medium'}>{used}/{max}</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full ${full ? 'bg-amber-500' : 'bg-navy-600'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** The limits and price of a custom plan; total logins are worked out from them. */
export function CustomPlanFields({ f, set, className = 'grid grid-cols-1 sm:grid-cols-3 gap-3' }) {
  const total = Number(f.maxBranches || 0) * Number(f.maxUsersPerBranch || 0);
  return (
    <div className="rounded-xl border border-[#dfe5f3] bg-[#f8f9fd] p-4 space-y-3" data-testid="custom-plan">
      <div className={className}>
        <Field label="Branches"><input required type="number" min={1} step={1} className={`${inputCls} bg-white`} placeholder="e.g. 4" value={f.maxBranches} onChange={set('maxBranches')} /></Field>
        <Field label="Employees per branch"><input required type="number" min={1} step={1} className={`${inputCls} bg-white`} placeholder="e.g. 6" value={f.maxUsersPerBranch} onChange={set('maxUsersPerBranch')} /></Field>
        <Field label="Price (₹)"><input type="number" min={0} className={`${inputCls} bg-white`} placeholder="e.g. 45000" value={f.priceInr} onChange={set('priceInr')} /></Field>
      </div>
      <p className="text-xs text-slate-600">
        {total > 0 ? <>Up to <span className="font-semibold text-navy-800">{total} active logins</span> in all. </> : null}
        Every active login counts as an employee of its branch, including the administrator.
      </p>
    </div>
  );
}

/** Form values for a company's custom plan, empty when it is on a ready-made one. */
export const customPlanValues = (t) => {
  const on = t.limits.maxUsersPerBranch > 0;
  return { maxBranches: on ? t.limits.maxBranches : '', maxUsersPerBranch: on ? t.limits.maxUsersPerBranch : '', priceInr: on ? t.customPriceInr || '' : '' };
};

export function Modal({ title, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onMouseDown={onClose}>
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white rounded-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-3 border-b border-[#eef1f7] flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-navy-800">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-6 py-4 space-y-3">{children}</div>
        {footer && <div className="px-6 pb-5 pt-1 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export const ACTION_LABELS = {
  CREATE_COMPANY: 'Created company',
  UPDATE_COMPANY: 'Updated company',
  SUSPEND_COMPANY: 'Suspended company',
  ACTIVATE_COMPANY: 'Re-activated company',
  UPDATE_SUBSCRIPTION: 'Changed subscription',
  CREATE_COMPANY_USER: 'Added user',
  UPDATE_COMPANY_USER: 'Updated user',
  CREATE_ORGANISATION: 'Created organisation',
  UPDATE_ORGANISATION: 'Updated organisation',
  CREATE_ORG_EMPLOYEE: 'Added agency employee',
  CREATE_PLAN: 'Created plan',
  UPDATE_PLAN: 'Updated plan',
  CREATE_SUPERADMIN: 'Added superadmin',
  UPDATE_SUPERADMIN: 'Updated superadmin',
  RESET_SUPERADMIN_ON_SERVER: 'Superadmin reset on the server',
  CHANGE_PASSWORD: 'Changed own password',
  FORGOT_PASSWORD: 'Asked for a password link',
  RESET_OWN_PASSWORD: 'Reset own password by email',
  SIGN_OUT_EVERYWHERE: 'Signed out other devices',
  ENABLE_TWO_STEP: 'Turned on two-step sign-in',
  DISABLE_TWO_STEP: 'Turned off two-step sign-in',
  LOGIN_FAILED: 'Failed sign-in',
  LOGIN: 'Signed in',
  LOGOUT: 'Signed out'
};
export const actionLabel = (a) => ACTION_LABELS[a] || a.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** One line describing an audit entry's details. */
export const describeDetails = (log) => {
  const d = log.details || {};
  const parts = [];
  if (d.organisation) parts.push(d.organisation);
  if (d.email) parts.push(d.email);
  if (d.role) parts.push(`role ${d.role}`);
  if (d.isActive !== undefined) parts.push(d.isActive ? 'activated' : 'deactivated');
  if (d.passwordReset) parts.push('password reset');
  if (d.twoStepOff) parts.push('two-step sign-in turned off');
  if (d.recoveryCode) parts.push('with a recovery code');
  if (d.reason) parts.push(`reason: ${d.reason}`);
  if (d.to !== undefined) parts.push(`until ${d.to ? fmtDate(d.to) : 'no end date'}`);
  if (d.amountInr) parts.push(fmtInr(d.amountInr));
  if (d.reference) parts.push(`ref ${d.reference}`);
  if (d.plan) parts.push(`plan ${d.plan}`);
  if (d.after?.planName) parts.push(`plan ${d.after.planName}, ${d.after.limits?.maxUsers} users, ${d.after.limits?.maxBranches} branches${d.after.limits?.maxUsersPerBranch ? `, ${d.after.limits.maxUsersPerBranch} per branch` : ''}`);
  if (d.name && log.resourceType === 'Plan') parts.push(d.name);
  if (log.ipAddress && /LOGIN|PASSWORD|TWO_STEP/.test(log.action)) parts.push(`from ${log.ipAddress.replace('::ffff:', '')}`);
  return parts.join(' · ');
};

/** Number tile with the coloured top rule, as on the company dashboard. */
export function Kpi({ icon: Icon, tone, accent, label, value, sub, loading }) {
  return (
    <>
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${accent} to-transparent`} />
      <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
        <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
      </div>
      <div className="min-w-0">
        <div className="eyebrow leading-snug">{label}</div>
        {loading ? <div className="skeleton h-7 w-16 mt-1.5" /> : <div className="text-xl sm:text-[26px] font-bold text-navy-800 mt-1 tabular-nums tracking-tight truncate">{value}</div>}
        {sub && <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>}
      </div>
    </>
  );
}
