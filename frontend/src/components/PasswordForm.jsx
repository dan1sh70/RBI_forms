import { useState } from 'react';
import { Field, inputCls, btnPrimary } from '../pages/platform/ui';

/** New password typed twice, with the current one when `askCurrent`. */
export default function PasswordForm({ askCurrent = true, currentLabel = 'Current password', min = 8, button = 'Change password', onSave, className = '' }) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) return setError('The two new passwords are different.');
    setBusy(true);
    setError('');
    try {
      await onSave({ currentPassword: f.current, newPassword: f.next });
      setF({ current: '', next: '', again: '' });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not change the password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`space-y-3 text-left ${className}`}>
      {askCurrent && <Field label={currentLabel}><input required type="password" autoComplete="current-password" className={inputCls} value={f.current} onChange={set('current')} /></Field>}
      <Field label="New password" hint={`At least ${min} characters`}><input required minLength={min} type="password" autoComplete="new-password" className={inputCls} value={f.next} onChange={set('next')} /></Field>
      <Field label="New password again"><input required type="password" autoComplete="new-password" className={inputCls} value={f.again} onChange={set('again')} /></Field>
      {error && <p role="alert" className="text-[13px] text-rose-700">{error}</p>}
      <button disabled={busy} className={btnPrimary}>{busy ? 'Saving...' : button}</button>
    </form>
  );
}
