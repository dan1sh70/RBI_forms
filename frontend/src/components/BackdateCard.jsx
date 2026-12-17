import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, AlertTriangle } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

// The company's rules for back-dated bills, as the server sees them for this user.
export function useBackdatePolicy(enabled = true) {
  const [policy, setPolicy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return;
    api.get('/backdate/policy')
      .then((r) => setPolicy(r.data.policy))
      .catch((err) => setError(err.response?.data?.message || 'Could not load the back-dating rules'));
  }, [enabled]);
  return { policy, error };
}

export const backdateReady = (policy) => Boolean(policy?.enabled && policy?.allowedForUser && policy?.windowOpen);

// Why a back-dated bill can't be made right now, or '' when it can.
export const backdateBlocker = (policy) => {
  if (!policy) return '';
  if (!policy.allowedForUser) return policy.whoCan === 'admins' ? 'This company allows only administrators to make back-dated bills.' : 'Your role is not allowed to make back-dated bills.';
  if (!policy.enabled) return 'Back-dated bills are switched off for this company. An administrator can turn them on in Settings, Back-dated bills.';
  if (!policy.windowOpen) return 'There is no earlier day left in the current financial year to back-date to.';
  return '';
};

/** The late-entry block at the top of a back-dated bill: deal date, time and the reason. */
export default function BackdateCard({ policy, value, onChange, showErrors = false }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const blocker = backdateBlocker(policy);
  const minReason = policy?.minReasonLength || 10;
  const reasonShort = String(value.reason || '').trim().length < minReason;
  const fmt = (ymd) => (ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  return (
    <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-5 space-y-4" data-testid="backdate-card">
      <div className="flex items-start gap-3">
        <History className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-sm text-amber-900">
          <div className="font-semibold">Late entry: back-dated bill</div>
          <p className="text-xs mt-0.5 text-amber-800">
            For a deal that really happened on an earlier day (system down, missed entry). The bill, its stock movement and the FLM
            registers take the deal&apos;s date. It is marked <b>Late entry</b> on the bill list and registers, and the real entry time,
            your name and the reason are kept in the audit log.
          </p>
        </div>
      </div>
      {blocker ? (
        <div className="flex items-center gap-2 rounded-lg bg-white border border-amber-200 px-3 py-2 text-sm text-amber-900" data-testid="backdate-blocked">
          <AlertTriangle className="w-4 h-4 text-amber-600" /> {blocker}
          {policy && policy.allowedForUser && !policy.enabled && isAdmin && <Link to="/settings" className="ml-auto font-semibold underline">Settings</Link>}
        </div>
      ) : policy && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
          <div>
            <label className="block text-[11px] text-amber-900 mb-0.5">Date of the deal</label>
            <input type="date" required min={policy.earliest} max={policy.latest} value={value.date}
              onChange={(e) => onChange({ ...value, date: e.target.value })}
              className={`w-full px-3 py-2 border rounded-lg bg-white ${showErrors && !value.date ? 'border-red-400 ring-2 ring-red-100' : 'border-amber-200'}`}
              data-testid="backdate-date" />
          </div>
          <div>
            <label className="block text-[11px] text-amber-900 mb-0.5">Time (optional)</label>
            <input type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })}
              className="w-full px-3 py-2 border border-amber-200 rounded-lg bg-white" data-testid="backdate-time" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-amber-900 mb-0.5">Reason for the late entry (required)</label>
            <input value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} maxLength={300}
              placeholder="e.g. System down on 12 Dec, deal written on paper bill 0042"
              className={`w-full px-3 py-2 border rounded-lg bg-white ${showErrors && reasonShort ? 'border-red-400 ring-2 ring-red-100' : 'border-amber-200'}`}
              data-testid="backdate-reason" />
          </div>
          <p className="sm:col-span-4 text-[11px] text-amber-800">
            Allowed from {fmt(policy.earliest)} to {fmt(policy.latest)}.{' '}
            {policy.numbering === 'separate' ? 'It gets a number from the separate late-entry series (L…).' : 'It gets the next number in that financial year’s series.'}{' '}
            Enter the rates as they were on that day. If that day is already closed, reopen it from Day close on RBI Reports first.
          </p>
        </div>
      )}
    </div>
  );
}

// Checks before saving a back-dated bill. Returns the first problem, or ''.
export const backdateProblem = (policy, value) => {
  const blocker = backdateBlocker(policy);
  if (blocker) return blocker;
  if (!value.date) return 'Choose the date of the deal';
  if (String(value.reason || '').trim().length < (policy?.minReasonLength || 10)) return `Give the reason for the late entry (at least ${policy?.minReasonLength || 10} characters)`;
  return '';
};
