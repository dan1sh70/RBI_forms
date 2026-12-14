import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { InstallButton } from '../pwa/PwaUi';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@holdonn.in');
  const [password, setPassword] = useState('Password123!');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      toast.success('Welcome back to HoldOnn');
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#0a1430] bg-[radial-gradient(60rem_40rem_at_10%_-10%,rgba(37,99,235,0.35),transparent),radial-gradient(40rem_30rem_at_110%_110%,rgba(255,153,51,0.18),transparent)] flex items-center justify-center p-4 pt-[calc(1rem+env(safe-area-inset-top))]">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl shadow-black/40 p-7 sm:p-9 border-t-4 border-saffron-500">
        <div className="flex flex-col items-center text-center mb-7">
          <img src="/favicon.svg" alt="" className="w-16 h-16 rounded-2xl shadow-lg shadow-teal-900/25 mb-4" />
          <h1 className="text-2xl font-bold text-slate-900">Sign in to HoldOnn</h1>
          <p className="text-sm text-slate-500 mt-1">Forex billing &amp; RBI documents</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 h-12 text-sm border border-slate-300 rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 h-12 text-sm border border-slate-300 rounded-xl"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-semibold text-sm rounded-xl shadow-lg shadow-teal-900/20 transition-colors disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-4 flex justify-center">
          <InstallButton className="h-10 px-4 text-sm text-teal-800 bg-teal-50 hover:bg-teal-100" />
        </div>

        <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500 space-y-1">
          <div>Default Admin: <span className="font-mono text-slate-700">admin@holdonn.in</span> / <span className="font-mono text-slate-700">Password123!</span></div>
          <div>Default Staff: <span className="font-mono text-slate-700">staff@holdonn.in</span> / <span className="font-mono text-slate-700">Password123!</span></div>
        </div>
      </div>
    </div>
  );
}
