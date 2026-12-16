// Small shared pieces for the superadmin portal.

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtInr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
export const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export const inputCls = 'w-full h-10 px-3 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:border-navy-400';
export const btnPrimary = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold disabled:opacity-50';
export const btnGhost = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
export const btnDanger = 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-red-200 bg-white text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50';

const STATE_STYLE = {
  active: ['Active', 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'],
  trial: ['Trial', 'bg-sky-50 text-sky-700 ring-sky-600/20'],
  expired: ['Expired', 'bg-red-50 text-red-700 ring-red-600/20'],
  suspended: ['Suspended', 'bg-slate-100 text-slate-700 ring-slate-500/30']
};

export function StateBadge({ state }) {
  const [label, cls] = STATE_STYLE[state] || [state, 'bg-slate-50 text-slate-600 ring-slate-500/20'];
  return <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11.5px] font-semibold ring-1 ring-inset ${cls}`}>
    <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
    {label}
  </span>;
}

/** "12 days left", "ended 3 days ago", "no end date". */
export function DaysLeft({ access, endDate }) {
  if (!endDate) return <span className="text-slate-500">No end date</span>;
  const d = access?.daysLeft;
  if (d === null || d === undefined) return null;
  if (d < 0) return <span className="text-red-600 font-medium">Ended {Math.abs(d)} day{Math.abs(d) === 1 ? '' : 's'} ago</span>;
  const cls = d <= 7 ? 'text-red-600 font-semibold' : d <= 30 ? 'text-amber-700 font-medium' : 'text-slate-600';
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

export function Modal({ title, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/40 sheet-fade" onMouseDown={onClose}>
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl pop-in" onMouseDown={(e) => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-navy-800">{title}</h2>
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
  CREATE_PLAN: 'Created plan',
  UPDATE_PLAN: 'Updated plan',
  CREATE_SUPERADMIN: 'Added superadmin',
  LOGIN: 'Signed in',
  LOGOUT: 'Signed out'
};
export const actionLabel = (a) => ACTION_LABELS[a] || a.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** One line describing an audit entry's details. */
export const describeDetails = (log) => {
  const d = log.details || {};
  const parts = [];
  if (d.email) parts.push(d.email);
  if (d.role) parts.push(`role ${d.role}`);
  if (d.isActive !== undefined) parts.push(d.isActive ? 'activated' : 'deactivated');
  if (d.passwordReset) parts.push('password reset');
  if (d.reason) parts.push(`reason: ${d.reason}`);
  if (d.to !== undefined) parts.push(`until ${d.to ? fmtDate(d.to) : 'no end date'}`);
  if (d.amountInr) parts.push(fmtInr(d.amountInr));
  if (d.reference) parts.push(`ref ${d.reference}`);
  if (d.plan) parts.push(`plan ${d.plan}`);
  if (d.after?.planName) parts.push(`plan ${d.after.planName}, ${d.after.limits?.maxUsers} users, ${d.after.limits?.maxBranches} branches`);
  if (d.name && log.resourceType === 'Plan') parts.push(d.name);
  return parts.join(' · ');
};
