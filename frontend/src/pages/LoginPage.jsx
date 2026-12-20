import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { InstallButton } from '../pwa/PwaUi';
import SkylineIllustration from '../components/SkylineIllustration';

const NAVY = '#1b2559';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const emailRef = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setBlocked('');
    try {
      const { user: u, twoFactorRequired } = await login(email, password, needCode ? code : undefined);
      if (twoFactorRequired) {
        setNeedCode(true);
        return;
      }
      toast.success('Welcome back to HoldOnn');
      navigate(u?.isSuperadmin ? '/platform' : '/');
    } catch (err) {
      const data = err.response?.data || {};
      if (['SUBSCRIPTION_EXPIRED', 'COMPANY_SUSPENDED', 'COMPANY_NOT_FOUND'].includes(data.code)) setBlocked(data.message);
      else toast.error(data.message || 'Login failed');
      setCode('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-dvh flex flex-col overflow-hidden bg-white">
      {/* Top navigation */}
      <header className="relative z-20 pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto h-16 sm:h-20 px-5 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="w-9 h-9 rounded-xl" />
            <div className="leading-tight">
              <div className="text-lg font-bold tracking-tight" style={{ color: NAVY }}>HoldOnn</div>
              <div className="hidden sm:block text-[11px] text-slate-500">Forex billing &amp; RBI documents</div>
            </div>
          </div>
          <nav className="flex items-center gap-2 sm:gap-6">
            <span className="hidden md:inline text-sm text-slate-500">Tax invoices</span>
            <span className="hidden md:inline text-sm text-slate-500">Bill of Supply</span>
            <span className="hidden md:inline text-sm text-slate-500">RBI forms</span>
            <InstallButton className="h-9 px-3 text-sm text-teal-800 hover:bg-teal-50" />
            <button
              type="button"
              onClick={() => emailRef.current?.focus()}
              className="h-10 px-5 rounded-lg text-xs font-semibold tracking-wider uppercase text-white shadow-md shadow-slate-900/20 transition-colors hover:opacity-90"
              style={{ backgroundColor: NAVY }}
            >
              Sign in
            </button>
          </nav>
        </div>
      </header>

      {/* Soft arch behind the hero */}
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-24 -translate-x-1/2 w-[1300px] h-[1300px] rounded-full bg-gradient-to-b from-[#edf2ff] via-[#f3f6ff] to-[#f7f9ff]"
      />

      <main className="relative z-10 flex-1 flex flex-col items-center px-4 pt-6 sm:pt-12 pb-[150px] sm:pb-[240px]">
        <h1 className="text-center text-[28px] leading-tight sm:text-5xl font-medium" style={{ color: NAVY }}>
          Forex billing, <span className="font-extrabold">made simple.</span>
        </h1>
        <p className="mt-3 max-w-xl text-center text-sm sm:text-base text-slate-500">
          Tax invoices, Bills of Supply and RBI documents for your forex desk, all in one place.
        </p>

        <div className="mt-7 sm:mt-9 w-full max-w-md bg-white rounded-2xl border border-slate-100 shadow-[0_24px_60px_-24px_rgba(27,37,89,0.35)] p-6 sm:p-8">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-lg font-semibold" style={{ color: NAVY }}>Sign in to your account</h2>
              <div className="mt-1.5 h-1 w-10 rounded-full bg-saffron-500" />
            </div>
            <ShieldCheck className="w-6 h-6 text-teal-600" />
          </div>

          {blocked && (
            <div role="alert" data-testid="login-blocked" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
              <div className="font-semibold mb-0.5">Access paused</div>
              {blocked}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needCode && (
              <div>
                <label htmlFor="login-code" className="block text-xs font-medium text-slate-700 mb-1.5">Code from your authenticator app</label>
                <input
                  id="login-code"
                  autoFocus
                  required
                  autoComplete="one-time-code"
                  placeholder="6-digit code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full px-3 h-12 text-sm font-mono tracking-widest border border-slate-300 rounded-xl"
                />
                <p className="mt-2 text-xs text-slate-500">
                  Lost your phone? Type one of your recovery codes instead.{' '}
                  <button type="button" className="font-semibold text-teal-700 hover:underline" onClick={() => { setNeedCode(false); setCode(''); setPassword(''); }}>Use another account</button>
                </p>
              </div>
            )}
            <div className={needCode ? 'hidden' : ''}>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">Email address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  ref={emailRef}
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 h-12 text-sm border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className={needCode ? 'hidden' : ''}>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">Password</label>
                <Link to="/forgot-password" className="text-xs font-semibold text-teal-700 hover:underline">Forgot password?</Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 h-12 text-sm border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 text-white font-semibold text-sm rounded-xl shadow-lg shadow-slate-900/20 transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: NAVY }}
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Authorised staff only. Ask your administrator for access.{' '}
            <Link to="/features" className="font-semibold text-teal-700 hover:underline">About HoldOnn</Link>
          </p>
        </div>
      </main>

      <SkylineIllustration className="absolute inset-x-0 bottom-0 w-full h-[150px] sm:h-[260px] pointer-events-none" />
    </div>
  );
}
