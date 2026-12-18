import { useState } from 'react';
import toast from 'react-hot-toast';
import { Copy, ShieldCheck } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import PasswordForm from '../components/PasswordForm';
import { Field, inputCls, btnPrimary, btnGhost, btnDanger, Modal } from './platform/ui';

const message = (err, fallback) => err.response?.data?.message || fallback;

// A person's own sign-in settings. Two-step sign-in is for superadmins.
export default function SecurityPage() {
  const { user, refresh } = useAuth();
  const [modal, setModal] = useState(null);

  const signOutOthers = async () => {
    try {
      await api.post('/auth/sign-out-everywhere');
      toast.success('Signed out on all other devices');
    } catch (err) {
      toast.error(message(err, 'Could not sign out the other devices'));
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="page-title">My security</h1>
        <p className="text-sm text-slate-500">How you sign in as {user.email}.</p>
      </div>

      {user.isSuperadmin && (
        <section className="card p-5" data-testid="two-step">
          <div className="flex flex-wrap items-start gap-3 justify-between">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-[15px] font-semibold text-navy-800 flex items-center gap-2">
                Two-step sign-in
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${user.twoFactorEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{user.twoFactorEnabled ? 'On' : 'Off'}</span>
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {user.twoFactorEnabled
                  ? 'Signing in needs your password and a code from your authenticator app.'
                  : 'Ask for a code from your phone as well as the password, so a stolen password is not enough to reach every company.'}
              </p>
            </div>
            {user.twoFactorEnabled
              ? <button className={btnDanger} onClick={() => setModal('off')}>Turn off</button>
              : <button className={btnPrimary} onClick={() => setModal('on')}><ShieldCheck className="w-4 h-4" /> Turn on</button>}
          </div>
        </section>
      )}

      <section className="card p-5">
        <h2 className="text-[15px] font-semibold text-navy-800">Change password</h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">Your other devices will be signed out.</p>
        <PasswordForm className="max-w-sm" min={user.isSuperadmin ? 10 : 8} onSave={async (body) => { await api.post('/auth/change-password', body); toast.success('Password changed'); }} />
      </section>

      <section className="card p-5 flex flex-wrap items-center gap-3 justify-between">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[15px] font-semibold text-navy-800">Other devices</h2>
          <p className="mt-1 text-sm text-slate-600">Lost a phone or used a shared computer? This device stays signed in.</p>
        </div>
        <button className={btnGhost} onClick={signOutOthers}>Sign out other devices</button>
      </section>

      {modal === 'on' && <TurnOn onClose={() => { setModal(null); refresh(); }} />}
      {modal === 'off' && <TurnOff onClose={() => { setModal(null); refresh(); }} />}
    </div>
  );
}

function TurnOn({ onClose }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!setup) setSetup((await api.post('/auth/two-factor/start', { password })).data);
      else setCodes((await api.post('/auth/two-factor/enable', { code })).data.recoveryCodes);
    } catch (err) {
      setError(message(err, 'Could not turn on two-step sign-in'));
    } finally {
      setBusy(false);
    }
  };

  if (codes) {
    // No closing by a stray click: the codes are shown only once.
    return (
      <Modal title="Keep these recovery codes" onClose={() => {}} footer={<button className={btnPrimary} onClick={onClose}>I have saved them</button>}>
        <p className="text-sm text-slate-600">Two-step sign-in is on. If you lose your phone, each code below signs you in once. They won't be shown again.</p>
        <div data-testid="recovery-codes" className="grid grid-cols-2 gap-2 rounded-xl bg-[#f5f7fc] border border-[#e5e9f3] p-4 font-mono text-[13px] text-navy-800">{codes.map((c) => <span key={c}>{c}</span>)}</div>
        <button className={btnGhost} onClick={() => navigator.clipboard.writeText(codes.join('\n')).then(() => toast.success('Codes copied'), () => toast.error('Could not copy. Please write them down.'))}><Copy className="w-4 h-4" /> Copy codes</button>
      </Modal>
    );
  }
  return (
    <form onSubmit={submit}>
      <Modal title="Turn on two-step sign-in" onClose={onClose} footer={<><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button className={btnPrimary} disabled={busy}>{setup ? 'Turn on' : 'Next'}</button></>}>
        {!setup ? (
          <Field label="Your password"><input autoFocus required type="password" autoComplete="current-password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        ) : (
          <>
            <p className="text-sm text-slate-600">Scan this with an authenticator app such as Google Authenticator or Microsoft Authenticator, then type the 6-digit code it shows.</p>
            <img src={setup.qr} alt="QR code for your authenticator app" className="mx-auto w-[200px] h-[200px]" />
            <p className="text-xs text-slate-500 break-all">Can't scan? Enter this key: <span data-testid="totp-key" className="font-mono text-navy-800">{setup.secret}</span></p>
            <Field label="6-digit code"><input autoFocus required inputMode="numeric" autoComplete="one-time-code" maxLength={7} className={`${inputCls} font-mono tracking-widest`} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
          </>
        )}
        {error && <p role="alert" className="text-[13px] text-rose-700">{error}</p>}
      </Modal>
    </form>
  );
}

function TurnOff({ onClose }) {
  const [f, setF] = useState({ password: '', code: '' });
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/two-factor/disable', f);
      toast.success('Two-step sign-in is off');
      onClose();
    } catch (err) {
      setError(message(err, 'Could not turn off two-step sign-in'));
    }
  };
  return (
    <form onSubmit={submit}>
      <Modal title="Turn off two-step sign-in" onClose={onClose} footer={<><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button className={btnDanger}>Turn off</button></>}>
        <p className="text-sm text-slate-600">After this, your password alone opens every company's data.</p>
        <Field label="Your password"><input autoFocus required type="password" autoComplete="current-password" className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Field label="Code from your app, or a recovery code"><input required autoComplete="one-time-code" className={inputCls} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
        {error && <p role="alert" className="text-[13px] text-rose-700">{error}</p>}
      </Modal>
    </form>
  );
}
