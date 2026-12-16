import { Suspense, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Plus,
  FileText,
  ClipboardList,
  Inbox,
  FileCheck2,
  CreditCard,
  UserCog,
  Settings,
  Search,
  Coins,
  Building2,
  BarChart3,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Briefcase,
  FilePlus2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { InstallButton, OfflineBanner, UpdatePrompt } from '../pwa/PwaUi';

const navGroups = [
  {
    title: 'Billing',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      { to: '/bills', label: 'All Bills', icon: FileText },
      { to: '/customers', label: 'Customers', icon: Users }
    ]
  },
  {
    title: 'Corporate',
    items: [
      { to: '/corporate/bills/new', label: 'New Corporate Bill', icon: FilePlus2 },
      { to: '/corporate/bills', label: 'Corporate Bills', icon: Briefcase },
      { to: '/corporate/parties', label: 'Corporate Parties', icon: Building2 }
    ]
  },
  {
    title: 'Money',
    items: [
      { to: '/stock', label: 'Currency Stock', icon: Coins },
      { to: '/payments', label: 'Payments', icon: CreditCard },
      { to: '/reports', label: 'RBI Reports', icon: BarChart3 }
    ]
  },
  {
    title: 'Documents',
    items: [
      { to: '/forms', label: 'Form Management', icon: ClipboardList },
      { to: '/forms/tax-invoice', label: '1. Tax Invoice', icon: FileText },
      { to: '/forms/form-a2', label: '2. Form A2', icon: FileText },
      { to: '/forms/annexure', label: '3. Annexure', icon: FileText },
      { to: '/forms/fema-declaration', label: '4. FEMA Declaration', icon: FileText },
      { to: '/submissions', label: 'Form Submissions', icon: Inbox },
      { to: '/pdfs', label: 'PDF Documents', icon: FileCheck2 }
    ]
  },
  {
    title: 'Admin',
    items: [
      { to: '/staff', label: 'Users & Roles', icon: UserCog, permission: 'users.manage' },
      { to: '/organisations', label: 'Organisations', icon: Building2 },
      { to: '/settings', label: 'Settings', icon: Settings }
    ]
  }
];

const titles = {
  '/': 'Overview',
  '/bills/new': 'New bill',
  '/corporate/bills/new': 'New corporate bill',
  '/corporate/bills': 'Corporate Bills',
  '/corporate/parties': 'Corporate Parties',
  '/forms/tax-invoice': 'Tax Invoice (Page 1)',
  '/forms/form-a2': 'Form A2 (Page 2)',
  '/forms/annexure': 'Annexure (Page 3)',
  '/forms/fema-declaration': 'FEMA Declaration (Page 4)',
  '/bills': 'All Bills',
  '/customers': 'Customers',
  '/stock': 'Currency Stock',
  '/payments': 'Payments',
  '/reports': 'RBI Reports',
  '/forms': 'Form Management',
  '/submissions': 'Form Submissions',
  '/pdfs': 'PDF Documents',
  '/staff': 'Users & Roles',
  '/organisations': 'Organisations & Agencies',
  '/settings': 'Settings'
};
const titleFor = (path) => titles[path] || (path.startsWith('/bills/') ? 'Bill' : 'HoldOnn');

// Phone and tablet tab bar: the four screens used all day, with New bill in the middle.
const tabs = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/bills', label: 'Bills', icon: FileText },
  { to: '/bills/new', label: 'New bill', icon: Plus, primary: true },
  { to: '/stock', label: 'Stock', icon: Coins }
];

function BrandMark({ size = 'md' }) {
  const box = size === 'sm' ? 'w-8 h-8 rounded-[10px]' : 'w-10 h-10 rounded-xl';
  return <img src="/favicon.svg" alt="" className={`${box} shadow-sm shadow-black/30`} />;
}

export default function Layout() {
  const { user, logout, switchBranch, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [branches, setBranches] = useState([]);
  const [search, setSearch] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (user) api.get('/branches').then((r) => setBranches((r.data.items || []).filter((b) => b.isActive))).catch(() => {});
  }, [user?.id]);

  // F2 opens a new bill from any screen (the bill screen handles F2 itself).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'F2' && location.pathname !== '/bills/new') {
        e.preventDefault();
        navigate('/bills/new');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [location.pathname, navigate]);

  useEffect(() => {
    setMoreOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  // Branches this user may work at: all for admins, otherwise their current one plus the allowed list.
  const myBranches = branches.filter(
    (b) => can('branches.manage') || b.code === user?.branchCode || (user?.allowedBranches || []).includes(b.code)
  );
  const onSwitch = async (value) => {
    const [branchCode, counterCode] = value.split('|');
    try {
      await switchBranch(branchCode, counterCode);
      toast.success(`Now working at ${branchCode}, counter ${counterCode}`);
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not switch branch');
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (search.trim()) navigate(`/bills?q=${encodeURIComponent(search.trim())}`);
  };

  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || can(i.permission)) }))
    .filter((g) => g.items.length);
  const title = titleFor(location.pathname);
  const onBillScreen = location.pathname === '/bills/new';
  const initials = (user?.name || 'U').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  const branchSelect = myBranches.length > 0 && (
    <label className="flex items-center gap-1.5 h-9 px-2.5 bg-teal-50 border border-teal-200/80 rounded-lg text-xs font-semibold text-teal-800" title="Switch branch / counter">
      <Building2 className="w-3.5 h-3.5 shrink-0" />
      <select
        value={`${user?.branchCode}|${user?.counterCode}`}
        onChange={(e) => onSwitch(e.target.value)}
        className="bg-transparent focus:outline-none cursor-pointer !border-0 !shadow-none !p-0 !h-auto"
        data-testid="branch-switch"
      >
        {myBranches.flatMap((b) =>
          (b.counters?.length ? b.counters : ['C1']).map((c) => (
            <option key={`${b.code}|${c}`} value={`${b.code}|${c}`}>
              {b.code} · {c}
            </option>
          ))
        )}
        {!myBranches.some((b) => b.code === user?.branchCode) && (
          <option value={`${user?.branchCode}|${user?.counterCode}`}>{user?.branchCode} · {user?.counterCode}</option>
        )}
      </select>
    </label>
  );

  const searchForm = (autoFocus) => (
    <form onSubmit={handleSearch} className="relative flex-1">
      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={search}
        autoFocus={autoFocus}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search invoice, customer, PAN or passport..."
        className="w-full h-10 pl-10 pr-4 text-sm bg-slate-100/80 border border-transparent rounded-xl focus:bg-white"
      />
    </form>
  );

  return (
    <div className="min-h-dvh flex bg-[#f4f7f8]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-64 flex-col bg-[#0a1430] text-slate-300 border-r border-white/5">
        <div className="flex items-center gap-3 px-5 h-16">
          <BrandMark />
          <div>
            <div className="text-white font-semibold text-[15px] leading-tight tracking-tight">HoldOnn</div>
            <div className="text-[11px] text-slate-400">Forex Billing &amp; Operations</div>
          </div>
        </div>

        <div className="px-4 pt-2 pb-3">
          <NavLink
            to="/bills/new"
            data-testid="sidebar-new-bill"
            className="flex items-center justify-center gap-2 h-11 rounded-xl bg-saffron-500 hover:bg-saffron-400 text-slate-950 text-sm font-semibold shadow-lg shadow-saffron-900/30 transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            New bill
            <kbd className="ml-1 text-[10px] font-medium text-saffron-900/80 bg-saffron-900/10 rounded px-1.5 py-0.5">F2</kbd>
          </NavLink>
        </div>

        <nav className="flex-1 px-3 pb-4 overflow-y-auto space-y-5">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">{g.title}</div>
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/' || item.to === '/bills' || item.to === '/corporate/bills'}
                      className={({ isActive }) =>
                        `group relative flex items-center gap-3 px-3 h-10 rounded-lg text-[13px] font-medium transition-colors ${
                          isActive ? 'bg-white/[0.08] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-saffron-500" />}
                          <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-saffron-400' : ''}`} />
                          <span>{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/5">
          <div className="flex items-center gap-3 p-2 rounded-xl">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-400 to-teal-700 text-white flex items-center justify-center text-xs font-bold">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold text-white truncate">{user?.name}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {user?.roleLabel || user?.role} · {user?.branchCode}
              </div>
            </div>
            <button onClick={logout} title="Sign out" className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* App bar */}
        <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-b border-slate-200/80 pt-[env(safe-area-inset-top)]">
          <div className="h-14 lg:h-16 px-4 sm:px-6 lg:px-8 flex items-center gap-3">
            <div className="flex items-center gap-2.5 lg:hidden">
              <BrandMark size="sm" />
            </div>
            <div data-testid="app-title" className="lg:hidden text-[17px] font-semibold tracking-tight text-slate-900 truncate">
              {title}
            </div>
            <div className="hidden md:flex flex-1 max-w-xl">{searchForm(false)}</div>
            <div className="flex-1 md:hidden" />
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSearchOpen(true)}
                className="md:hidden w-9 h-9 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Search"
              >
                <Search className="w-5 h-5" />
              </button>
              <div className="hidden sm:block">
                <InstallButton className="h-9 px-3 text-xs bg-slate-900 text-white hover:bg-slate-800" />
              </div>
              <div className="hidden sm:block">{branchSelect}</div>
              <button
                onClick={() => setMoreOpen(true)}
                className="lg:hidden w-9 h-9 rounded-full bg-gradient-to-br from-teal-400 to-teal-700 text-white flex items-center justify-center text-xs font-bold"
                aria-label="Account"
              >
                {initials}
              </button>
            </div>
          </div>
          {searchOpen && (
            <div className="md:hidden px-4 pb-3 flex items-center gap-2">
              {searchForm(true)}
              <button onClick={() => setSearchOpen(false)} className="text-sm font-medium text-teal-700 px-1">Cancel</button>
            </div>
          )}
        </header>
        <OfflineBanner />

        <main
          className={`flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-8 ${
            onBillScreen ? 'pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-8' : 'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8'
          }`}
        >
          <div key={location.pathname} className="page-enter">
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-24">
                  <div className="w-7 h-7 rounded-full border-[3px] border-teal-600/20 border-t-teal-600 animate-spin" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {/* Phone and tablet tab bar (hidden on the bill screen, which has its own action bar) */}
      {!onBillScreen && (
        <nav
          data-testid="tab-bar"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/90 backdrop-blur-xl border-t border-slate-200/80 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 h-16 max-w-xl mx-auto">
            {tabs.map((t) => {
              const Icon = t.icon;
              if (t.primary) {
                return (
                  <NavLink key={t.to} to={t.to} className="flex flex-col items-center justify-center" data-testid="tab-new-bill">
                    <span className="w-12 h-12 -mt-5 rounded-2xl bg-saffron-500 text-slate-950 flex items-center justify-center shadow-lg shadow-saffron-700/30 ring-4 ring-[#f4f7f8]">
                      <Icon className="w-6 h-6" strokeWidth={2.5} />
                    </span>
                    <span className="text-[10px] font-semibold text-saffron-700 mt-0.5">{t.label}</span>
                  </NavLink>
                );
              }
              return (
                <NavLink
                  key={t.to}
                  to={t.to}
                  end
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                      isActive ? 'text-[#1d4ed8]' : 'text-slate-500'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`px-4 py-1 rounded-full transition-colors ${isActive ? 'bg-teal-50' : ''}`}>
                        <Icon className="w-5 h-5" />
                      </span>
                      {t.label}
                    </>
                  )}
                </NavLink>
              );
            })}
            <button
              onClick={() => setMoreOpen(true)}
              data-testid="tab-more"
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold ${moreOpen ? 'text-[#1d4ed8]' : 'text-slate-500'}`}
            >
              <span className="px-4 py-1 rounded-full">
                <Menu className="w-5 h-5" />
              </span>
              More
            </button>
          </div>
        </nav>
      )}

      {/* "More" sheet for phones and tablets */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50" data-testid="more-sheet">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] sheet-fade" onClick={() => setMoreOpen(false)} />
          <div className="absolute bottom-0 inset-x-0 bg-white rounded-t-3xl shadow-2xl max-h-[85dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sheet-up">
            <div className="sticky top-0 bg-white pt-2.5 pb-3 px-5 rounded-t-3xl">
              <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3" />
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-teal-400 to-teal-700 text-white flex items-center justify-center text-sm font-bold">
                  {initials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{user?.name}</div>
                  <div className="text-xs text-slate-500 truncate">{user?.roleLabel || user?.role} · {user?.email}</div>
                </div>
                <button onClick={() => setMoreOpen(false)} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-500" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-3 sm:hidden">
                {branchSelect}
                <InstallButton className="h-9 px-3 text-xs bg-slate-900 text-white" />
              </div>
            </div>
            <div className="px-4 space-y-4">
              {groups.map((g) => (
                <div key={g.title}>
                  <div className="px-2 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.title}</div>
                  <div className="bg-slate-50 rounded-2xl divide-y divide-slate-200/70 overflow-hidden">
                    {g.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === '/' || item.to === '/bills' || item.to === '/corporate/bills'}
                          className={({ isActive }) =>
                            `flex items-center gap-3 px-4 h-12 text-sm font-medium ${isActive ? 'text-[#1d4ed8] bg-teal-50' : 'text-slate-700 active:bg-slate-100'}`
                          }
                        >
                          <span className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center">
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="flex-1">{item.label}</span>
                          <ChevronRight className="w-4 h-4 text-slate-300" />
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 h-12 rounded-2xl bg-rose-50 text-rose-700 text-sm font-semibold"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      <UpdatePrompt />
    </div>
  );
}
