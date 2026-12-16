import { Lock, LogOut, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Shown instead of the app when the company is suspended or its subscription has run out.
export default function AccessPaused() {
  const { user, logout, refresh } = useAuth();
  const t = user?.tenant;
  const suspended = t?.state === 'suspended';
  const title = suspended ? 'Access suspended' : t?.subscriptionType === 'trial' ? 'Your free trial has ended' : 'Your subscription has expired';
  const body = suspended
    ? `${t?.name || 'Your company'}'s access to HoldOnn has been paused by HoldOnn. Your data is safe and nothing has been deleted.`
    : `${t?.name || 'Your company'}'s HoldOnn ${t?.subscriptionType === 'trial' ? 'trial' : 'subscription'} ended on ${fmt(t?.endDate)}. Your bills, customers and stock are safe and will be back as soon as it is renewed.`;

  return (
    <div className="min-h-dvh flex items-center justify-center bg-canvas px-4" data-testid="access-paused">
      <div className="w-full max-w-md card p-7 sm:p-8 text-center rise">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-navy-800">{title}</h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">{body}</p>
        <div className="mt-5 rounded-xl bg-[#f5f7fc] border border-[#e5e9f3] px-4 py-3 text-left text-[13px] text-slate-600">
          <div className="font-semibold text-navy-800 mb-1 flex items-center gap-2">
            <Mail className="w-4 h-4" /> To renew
          </div>
          Contact HoldOnn support with your company code <span className="font-mono font-semibold text-navy-800">{t?.code}</span>. Once it is renewed, press "Check again".
        </div>
        <div className="mt-6 flex gap-2 justify-center">
          <button onClick={refresh} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold">
            <RefreshCw className="w-4 h-4" /> Check again
          </button>
          <button onClick={logout} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/** Thin strip at the top of the app while on trial or close to renewal. */
export function SubscriptionBanner() {
  const { user } = useAuth();
  const t = user?.tenant;
  if (!t || t.blocked || t.daysLeft === null || t.daysLeft === undefined) return null;
  const trial = t.state === 'trial';
  if (!trial && t.daysLeft > 14) return null;
  const urgent = t.daysLeft <= 3;
  const days = `${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'}`;
  return (
    <div
      data-testid="subscription-banner"
      className={`px-4 py-2 text-center text-[12.5px] font-medium border-b ${urgent ? 'bg-red-50 text-red-800 border-red-100' : 'bg-amber-50 text-amber-900 border-amber-100'}`}
    >
      {trial ? `Free trial: ${days} left (until ${fmt(t.endDate)}).` : `Subscription renews in ${days} (on ${fmt(t.endDate)}).`} Contact HoldOnn support to {trial ? 'subscribe' : 'renew'}.
    </div>
  );
}
