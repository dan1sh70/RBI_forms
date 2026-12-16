import { Suspense } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, Building2, Layers, ScrollText, ShieldCheck, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const nav = [
  { to: '/platform', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/platform/companies', label: 'Companies', icon: Building2 },
  { to: '/platform/plans', label: 'Plans', icon: Layers },
  { to: '/platform/audit', label: 'Audit log', icon: ScrollText },
  { to: '/platform/admins', label: 'Superadmins', icon: ShieldCheck }
];

// The superadmin portal shell: a dark navy rail so it never looks like a company's own app.
export default function PlatformLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const initials = (user?.name || 'S').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-dvh flex bg-canvas">
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col bg-navy-900 text-white z-40">
        <div className="h-16 flex items-center gap-3 px-5 border-b border-white/10">
          <img src="/favicon.svg" alt="" className="w-9 h-9 rounded-xl ring-1 ring-white/20" />
          <div>
            <div className="font-bold text-[15px] leading-tight">HoldOnn</div>
            <div className="text-[10.5px] uppercase tracking-[0.16em] text-saffron-400 font-semibold">Superadmin</div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex items-center gap-3 h-10 px-3 rounded-lg text-[13.5px] font-medium transition-colors ${
                  isActive ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white hover:bg-white/5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r bg-saffron-500" />}
                  <Icon className="w-[18px] h-[18px]" />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10">
          <div className="flex items-center gap-3 px-2 py-2">
            <div className="w-9 h-9 rounded-full bg-saffron-500 text-navy-950 flex items-center justify-center text-xs font-bold">{initials}</div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold truncate">{user?.name}</div>
              <div className="text-[11px] text-white/55 truncate">{user?.email}</div>
            </div>
            <button onClick={logout} title="Sign out" className="w-8 h-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 md:pl-60 min-w-0">
        {/* Phone: a simple top bar with the same links */}
        <header className="md:hidden sticky top-0 z-30 bg-navy-900 text-white">
          <div className="h-12 flex items-center justify-between px-4">
            <span className="font-bold">HoldOnn <span className="text-saffron-400 text-xs uppercase tracking-widest ml-1">Superadmin</span></span>
            <button onClick={logout} className="text-white/70"><LogOut className="w-4 h-4" /></button>
          </div>
          <div className="flex overflow-x-auto px-2 pb-2 gap-1">
            {nav.map(({ to, label, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `px-3 h-8 flex items-center rounded-md text-xs whitespace-nowrap ${isActive ? 'bg-white/15' : 'text-white/70'}`}>
                {label}
              </NavLink>
            ))}
          </div>
        </header>
        <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div key={location.pathname} className="page-enter">
            <Suspense fallback={<div className="flex justify-center py-24"><div className="w-7 h-7 rounded-full border-[3px] border-navy-800/15 border-t-navy-800 animate-spin" /></div>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
