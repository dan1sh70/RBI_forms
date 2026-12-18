import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Building2, Layers, ScrollText, ShieldCheck, LogOut, Plus, Search, Network,
  ChevronRight, KeyRound, PanelLeftClose, PanelLeftOpen, Menu, X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { InstallButton, OfflineBanner, UpdatePrompt } from '../../pwa/PwaUi';

const NEW_COMPANY = '/platform/companies/new';

const navGroups = [
  {
    title: 'Customers',
    items: [
      { to: '/platform', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/platform/companies', label: 'Companies', icon: Building2 },
      { to: '/platform/organisations', label: 'Organisations', icon: Network },
      { to: '/platform/plans', label: 'Plans', icon: Layers }
    ]
  },
  {
    title: 'Control',
    items: [
      { to: '/platform/audit', label: 'Audit log', icon: ScrollText },
      { to: '/platform/admins', label: 'Superadmins', icon: ShieldCheck },
      { to: '/platform/security', label: 'My security', icon: KeyRound }
    ]
  }
];

const titles = {
  '/platform': 'Overview',
  '/platform/companies': 'Companies',
  [NEW_COMPANY]: 'New company',
  '/platform/organisations': 'Organisations & Agencies',
  '/platform/organisations/new': 'New organisation',
  '/platform/plans': 'Plans',
  '/platform/audit': 'Audit log',
  '/platform/admins': 'Superadmins',
  '/platform/security': 'My security'
};

const tabs = [
  { to: '/platform', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/platform/companies', label: 'Companies', icon: Building2 },
  { to: NEW_COMPANY, label: 'New', icon: Plus, primary: true },
  { to: '/platform/plans', label: 'Plans', icon: Layers }
];

function BrandMark() {
  return <img src="/favicon.svg" alt="" className="w-8 h-8 rounded-[10px] shadow-md shadow-navy-900/20 ring-1 ring-navy-900/5" />;
}

function SuperadminTag() {
  return <span className="inline-flex items-center h-5 px-2 rounded-full bg-saffron-50 text-saffron-800 ring-1 ring-inset ring-saffron-200 text-[10.5px] font-semibold">Superadmin</span>;
}

// The superadmin portal uses the same frame as the company app (see components/Layout.jsx):
// white sidebar that folds to a rail, breadcrumb bar, and a tab bar on phones.
export default function PlatformLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const path = location.pathname.replace(/\/$/, '');
  const title = titles[path] || 'Company';
  const [search, setSearch] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('holdonn.sidebar') === 'collapsed'; } catch { return false; }
  });
  const toggleSidebar = () =>
    setCollapsed((c) => {
      try { localStorage.setItem('holdonn.sidebar', c ? 'expanded' : 'collapsed'); } catch { /* private mode */ }
      return !c;
    });

  // Ctrl/Cmd + \ folds or unfolds the sidebar, as in the company app.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { setMoreOpen(false); }, [location.pathname]);

  const initials = (user?.name || 'S').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const handleSearch = (e) => {
    e.preventDefault();
    if (!search.trim()) return;
    navigate(`/platform/companies?q=${encodeURIComponent(search.trim())}`);
    setSearch('');
  };

  return (
    <div className="min-h-dvh flex bg-canvas">
      <aside
        data-testid="platform-sidebar"
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col bg-white border-r border-[#e3e8f2] transition-[width] duration-200 ease-out ${collapsed ? 'w-[72px]' : 'w-64'}`}
      >
        <div className={`flex items-center h-14 border-b border-[#eef1f7] ${collapsed ? 'justify-center px-0' : 'gap-3 px-4'}`}>
          <BrandMark />
          {!collapsed && (
            <>
              <div className="flex-1 min-w-0">
                <div className="text-navy-800 font-bold text-[15px] leading-tight tracking-tight">HoldOnn</div>
                <div className="text-[10.5px] text-slate-500 truncate">Superadmin portal</div>
              </div>
              <button type="button" onClick={toggleSidebar} title="Collapse sidebar (Ctrl+\)" aria-label="Collapse sidebar"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-navy-800 hover:bg-navy-50">
                <PanelLeftClose className="w-[18px] h-[18px]" />
              </button>
            </>
          )}
        </div>

        <div className={collapsed ? 'px-3 pt-3 pb-2' : 'px-3 pt-3 pb-3'}>
          <NavLink to={NEW_COMPANY} title={collapsed ? 'New company' : undefined} aria-label="New company"
            className={`group flex items-center justify-center gap-2 h-10 rounded-lg bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold transition-colors ${collapsed ? 'w-12 mx-auto' : ''}`}>
            <span className="w-5 h-5 rounded-md bg-saffron-500 text-navy-950 flex items-center justify-center transition-transform group-hover:rotate-90">
              <Plus className="w-3.5 h-3.5" strokeWidth={3} />
            </span>
            {!collapsed && 'New company'}
          </NavLink>
        </div>

        <nav className={`flex-1 pb-3 px-3 overflow-y-auto overflow-x-hidden ${collapsed ? 'space-y-2' : 'space-y-4'}`}>
          {navGroups.map((g, gi) => (
            <div key={g.title}>
              {collapsed
                ? gi > 0 && <div className="mx-2 mb-2 border-t border-[#eef1f7]" />
                : <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{g.title}</div>}
              <div className="space-y-px">
                {g.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink key={to} to={to} end={end} title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      `group relative flex items-center h-9 rounded-lg text-[13px] transition-colors ${collapsed ? 'justify-center w-12 mx-auto' : 'gap-3 px-2.5'} ${
                        isActive ? 'bg-[#e9efff] text-navy-800 font-semibold' : 'text-slate-600 font-medium hover:bg-[#f2f5fb] hover:text-navy-800'
                      }`
                    }>
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r bg-saffron-500" />}
                        <Icon className={`w-[17px] h-[17px] shrink-0 transition-colors ${isActive ? 'text-teal-700' : 'text-slate-400 group-hover:text-navy-600'}`} />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-2.5 border-t border-[#eef1f7] space-y-1.5">
          {collapsed && (
            <button type="button" onClick={toggleSidebar} title="Expand sidebar (Ctrl+\)" aria-label="Expand sidebar"
              className="w-12 h-9 mx-auto rounded-lg flex items-center justify-center text-slate-400 hover:text-navy-800 hover:bg-navy-50">
              <PanelLeftOpen className="w-[18px] h-[18px]" />
            </button>
          )}
          <div className={`flex items-center rounded-lg ${collapsed ? 'flex-col gap-1.5 py-1' : 'gap-3 p-1.5 bg-[#f5f7fc] border border-[#eaeef6]'}`}>
            <div title={collapsed ? user?.name : undefined} className="w-8 h-8 shrink-0 rounded-full bg-gradient-to-br from-navy-500 to-navy-800 text-white flex items-center justify-center text-[11px] font-bold">{initials}</div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-navy-800 truncate">{user?.name}</div>
                <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
              </div>
            )}
            <button onClick={logout} title="Sign out" aria-label="Sign out" className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-30 bg-white border-b border-[#e3e8f2] pt-[env(safe-area-inset-top)]">
          <div className="h-14 px-4 sm:px-6 flex items-center gap-3">
            <div className="lg:hidden"><BrandMark /></div>
            <div className="lg:hidden text-[17px] font-bold tracking-tight text-navy-800 truncate">{title}</div>
            <div className="hidden lg:flex items-center gap-2 min-w-0 shrink-0 text-[13px]">
              <span className="text-slate-400">Superadmin</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
              <span className="font-semibold text-navy-800 truncate">{title}</span>
            </div>
            <div className="hidden lg:block w-px h-6 bg-[#e3e8f2] mx-1" />
            <form onSubmit={handleSearch} className="relative hidden md:block flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search company, code, contact or city..." aria-label="Search companies"
                className="w-full h-9 pl-10 pr-4 text-[13px] !bg-[#f3f5fa] border !border-[#e6eaf3] !rounded-lg focus:!bg-white focus:!border-[#2b4fd8]" />
            </form>
            <div className="flex-1" />
            <div className="hidden xl:flex flex-col items-end leading-tight mr-1">
              <span className="text-[11px] text-slate-400">{new Date().toLocaleDateString('en-IN', { weekday: 'long' })}</span>
              <span className="text-xs font-semibold text-navy-800">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </div>
            <div className="hidden sm:block">
              <InstallButton className="h-9 px-3 text-xs bg-navy-50 text-navy-800 hover:bg-navy-100 rounded-lg" />
            </div>
            <SuperadminTag />
          </div>
        </header>
        <OfflineBanner />
        {!user?.twoFactorEnabled && path !== '/platform/security' && (
          <div data-testid="two-step-banner" className="px-4 py-2 text-center text-[12.5px] font-medium border-b bg-amber-50 text-amber-900 border-amber-100">
            Two-step sign-in is off for your login. <NavLink to="/platform/security" className="font-semibold underline">Turn it on</NavLink>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-4 lg:pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8">
          <div key={location.pathname} className="page-enter">
            <Suspense fallback={<div className="flex justify-center py-24"><div className="w-7 h-7 rounded-full border-[3px] border-navy-800/15 border-t-navy-800 animate-spin" /></div>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {/* Phone and tablet tab bar */}
      <nav data-testid="platform-tab-bar" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#e3e8f2] pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 h-16 max-w-xl mx-auto">
          {tabs.map(({ to, label, icon: Icon, end, primary }) =>
            primary ? (
              <NavLink key={to} to={to} className="flex flex-col items-center justify-center">
                <span className="w-12 h-12 -mt-5 rounded-2xl bg-gradient-to-b from-navy-700 to-navy-800 text-white flex items-center justify-center shadow-lg shadow-navy-900/30 ring-4 ring-white">
                  <Icon className="w-6 h-6" strokeWidth={2.5} />
                </span>
                <span className="text-[10px] font-semibold text-navy-800 mt-0.5">{label}</span>
              </NavLink>
            ) : (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${isActive ? 'text-navy-800' : 'text-slate-500'}`}>
                {({ isActive }) => (
                  <>
                    <span className={`px-4 py-1 rounded-full transition-colors ${isActive ? 'bg-navy-50 text-teal-700' : ''}`}><Icon className="w-5 h-5" /></span>
                    {label}
                  </>
                )}
              </NavLink>
            )
          )}
          <button onClick={() => setMoreOpen(true)} data-testid="platform-more" className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold ${moreOpen ? 'text-navy-800' : 'text-slate-500'}`}>
            <span className="px-4 py-1 rounded-full"><Menu className="w-5 h-5" /></span>
            More
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-navy-950/40 backdrop-blur-[3px] sheet-fade" onClick={() => setMoreOpen(false)} />
          <div className="absolute bottom-0 inset-x-0 bg-canvas rounded-t-3xl shadow-2xl max-h-[85dvh] overflow-y-auto pt-2.5 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sheet-up">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3" />
            <div className="flex items-center gap-3 mb-4 px-1">
              <div className="w-11 h-11 rounded-full bg-gradient-to-br from-navy-500 to-navy-800 text-white flex items-center justify-center text-sm font-bold ring-2 ring-white shadow">{initials}</div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-navy-800 truncate">{user?.name}</div>
                <div className="text-xs text-slate-500 truncate">{user?.email}</div>
              </div>
              <button onClick={() => setMoreOpen(false)} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-500" aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-4">
              {navGroups.map((g) => (
                <div key={g.title}>
                  <div className="px-2 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.title}</div>
                  <div className="bg-white border border-[#e8ecf5] rounded-2xl divide-y divide-[#eef1f7] overflow-hidden">
                    {g.items.map(({ to, label, icon: Icon, end }) => (
                      <NavLink key={to} to={to} end={end} onClick={() => setMoreOpen(false)} className={({ isActive }) => `flex items-center gap-3 px-4 h-12 text-sm font-medium ${isActive ? 'text-navy-800 font-semibold bg-[#f0f4ff]' : 'text-slate-700 active:bg-navy-50'}`}>
                        <span className="w-8 h-8 rounded-lg bg-navy-50 text-navy-600 flex items-center justify-center"><Icon className="w-4 h-4" /></span>
                        <span className="flex-1">{label}</span>
                        <ChevronRight className="w-4 h-4 text-slate-300" />
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}
              <button onClick={logout} className="w-full flex items-center justify-center gap-2 h-12 rounded-2xl bg-rose-50 text-rose-700 text-sm font-semibold">
                <LogOut className="w-4 h-4" /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      <UpdatePrompt />
    </div>
  );
}
