import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import AuthCard from '../components/AuthCard';
import PasswordForm from '../components/PasswordForm';
import { Field, inputCls, btnPrimary } from './platform/ui';

const BackLink = () => <Link to="/login" className="inline-block mt-5 text-[13px] font-semibold text-teal-700 hover:underline">Back to sign in</Link>;

/** Shown instead of the app while the password is one that somebody else chose. */
export function ChooseOwnPassword() {
  const { user, refresh, logout } = useAuth();
  return (
    <AuthCard title="Choose your own password" text="Your current password is a temporary one. Pick a new password that only you know to continue.">
      <PasswordForm
        currentLabel="Temporary password"
        min={user?.isSuperadmin ? 10 : 8}
        button="Save and continue"
        onSave={async (body) => {
          await api.post('/auth/change-password', body);
          toast.success('Password changed');
          await refresh();
        }}
      />
      <button onClick={logout} className="mt-5 text-[13px] font-semibold text-teal-700 hover:underline">Sign out</button>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the email');
    } finally {
      setBusy(false);
    }
  };
  if (sent) {
    return <AuthCard title="Check your email" text={`If ${email} has a HoldOnn login, a link to choose a new password is on its way. It works for 30 minutes.`}><BackLink /></AuthCard>;
  }
  return (
    <AuthCard title="Forgot your password?" text="Enter the email you sign in with and we'll send you a link to choose a new password.">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Email address"><input required autoFocus type="email" autoComplete="username" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {error && <p role="alert" className="text-[13px] text-rose-700">{error}</p>}
        <button disabled={busy} className={btnPrimary}>{busy ? 'Sending...' : 'Send link'}</button>
      </form>
      <BackLink />
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  // After the #, so the link's secret never reaches a server log.
  const [token] = useState(() => window.location.hash.slice(1));
  return (
    <AuthCard title="Choose a new password" text="You will be signed out on every device and can then sign in with the new password.">
      <PasswordForm
        askCurrent={false}
        button="Save new password"
        onSave={async ({ newPassword }) => {
          await api.post('/auth/reset-password', { token, newPassword });
          toast.success('Password changed. Please sign in.');
          navigate('/login', { replace: true });
        }}
      />
      <BackLink />
    </AuthCard>
  );
}
