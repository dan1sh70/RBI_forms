import { KeyRound } from 'lucide-react';

/** Centred card for the small screens around signing in. */
export default function AuthCard({ title, text, children }) {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-md card p-7 sm:p-8 rise">
        <div className="w-12 h-12 rounded-2xl bg-navy-50 text-navy-700 flex items-center justify-center mb-4"><KeyRound className="w-6 h-6" /></div>
        <h1 className="text-xl font-bold text-navy-800">{title}</h1>
        {text && <p className="mt-2 mb-5 text-sm text-slate-600 leading-relaxed">{text}</p>}
        {children}
      </div>
    </div>
  );
}
