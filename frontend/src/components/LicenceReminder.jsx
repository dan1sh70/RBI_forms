import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

const HIDE_KEY = 'holdonn.licenceReminderHidden';
const fmt = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Settings calls this after saving, so the strip follows a new renewal date at once. */
export const refreshLicenceReminder = () => window.dispatchEvent(new Event('holdonn:licence'));

/** Strip on every screen from 3 months before the company's RBI licence is due for renewal. */
export default function LicenceReminder() {
  const { user } = useAuth();
  const [reminder, setReminder] = useState(null);
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(HIDE_KEY); } catch { return null; }
  });

  useEffect(() => {
    if (!user) return undefined;
    const load = () => api.get('/licence-reminder').then((r) => setReminder(r.data.reminder)).catch(() => {});
    // The installed app can stay open for days: look again whenever it comes back to the front.
    const onVisible = () => document.visibilityState === 'visible' && load();
    load();
    window.addEventListener('holdonn:licence', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('holdonn:licence', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.id]);

  if (!reminder) return null;
  const { renewalDate, daysLeft, licenceNo, licenceCategory } = reminder;
  const overdue = daysLeft < 0;
  const urgent = daysLeft <= 30;
  // Hiding lasts until the next day (daysLeft changes) and is not offered once the date has passed.
  const hideId = `${user?.tenant?.id}|${renewalDate}|${daysLeft}`;
  if (!overdue && hidden === hideId) return null;
  const hide = () => {
    setHidden(hideId);
    try { localStorage.setItem(HIDE_KEY, hideId); } catch { /* private mode: hidden until reload */ }
  };

  const name = `RBI licence${licenceNo ? ` ${licenceNo}` : ''}${licenceCategory ? ` (${licenceCategory})` : ''}`;
  const when = overdue
    ? `was due for renewal on ${fmt(renewalDate)}`
    : daysLeft === 0
      ? 'is due for renewal today'
      : `is due for renewal in ${daysLeft} day${daysLeft === 1 ? '' : 's'}, on ${fmt(renewalDate)}`;
  return (
    <div
      role="status"
      data-testid="licence-reminder"
      className={`px-4 py-2 flex items-center justify-center gap-2.5 text-[12.5px] font-medium border-b ${urgent ? 'bg-red-50 text-red-800 border-red-100' : 'bg-amber-50 text-amber-900 border-amber-100'}`}
    >
      <BellRing className="w-4 h-4 shrink-0" />
      <span className="min-w-0 break-words">
        {name} {when}.{' '}
        {user?.role === 'admin' && <Link to="/settings" className="underline font-semibold">Renewed? Update the date</Link>}
      </span>
      {!overdue && (
        <button type="button" onClick={hide} title="Hide for today" aria-label="Hide for today" className="p-1 shrink-0 rounded hover:bg-black/5">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
