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
  FilePlus2,
  PanelLeftClose,
  PanelLeftOpen,
  History,
  KeyRound,
  LayoutTemplate,
  ChevronDown,
  Wallet,
  ReceiptText
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { InstallButton, OfflineBanner, UpdatePrompt } from '../pwa/PwaUi';
import { SubscriptionBanner } from './AccessPaused';
import LicenceReminder from './LicenceReminder';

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
    title: 'Bulk Purchase / Sale',
    items: [
      { to: '/corporate/bills/new', label: 'New Bulk Bill', icon: FilePlus2 },
      { to: '/corporate/bills', label: 'Bulk Bills', icon: Briefcase },
      { to: '/corporate/parties', label: 'Banks & Parties', icon: Building2 }
    ]
  },
  {
    title: 'Money',
    items: [
      { to: '/stock', label: 'Currency Stock', icon: Coins },
      { to: '/cash-book', label: 'Cash Book', icon: Wallet, permission: 'cash.entry' },
      { to: '/expenses', label: 'Expenses', icon: ReceiptText, permission: 'cash.entry' },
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
    // Folded away by default: tools used now and then.
    title: 'Advanced',
    collapsible: true,
    items: [
      { to: '/bills/backdated', label: 'Back-dated Bills', icon: History, permission: 'invoice.backdate' },
      { to: '/advanced/bill-template', label: 'Bill Template', icon: LayoutTemplate }
    ]
  },
  {
    title: 'Admin',
    items: [
      { to: '/staff', label: 'Users & Roles', icon: UserCog, permission: 'users.manage' },
      { to: '/settings', label: 'Settings', icon: Settings }
    ]
  }
];

const titles = {
  '/': 'Overview',
  '/bills/new': 'New bill',
  '/corporate/bills/new': 'New bulk bill',
  '/corporate/bills': 'Bulk Bills',
  '/corporate/parties': 'Banks & Parties',
  '/forms/tax-invoice': 'Tax Invoice (Page 1)',
  '/forms/form-a2': 'Form A2 (Page 2)',
  '/forms/annexure': 'Annexure (Page 3)',
  '/forms/fema-declaration': 'FEMA Declaration (Page 4)',
  '/bills': 'All Bills',
  '/customers': 'Customers',
  '/stock': 'Currency Stock',
  '/cash-book': 'Cash Book',
  '/expenses': 'Expenses',
  '/payments': 'Payments',
  '/reports': 'RBI Reports',
  '/forms': 'Form Management',
  '/submissions': 'Form Submissions',
  '/pdfs': 'PDF Documents',
  '/staff': 'Users & Roles',
  '/settings': 'Settings',
  '/bills/backdated': 'Back-dated Bills',
  '/bills/backdated/new': 'Back-dated bill',
  '/corporate/bills/backdated/new': 'Back-dated bulk bill',
  '/advanced/bill-template': 'Bill Template'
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
  return <img src="/favicon.svg" alt="" className={`${box} shadow-md shadow-navy-900/20 ring-1 ring-navy-900/5`} />;
}

export default function Layout() {
  const { user, logout, switchBranch, can } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [branches, setBranches] = useState([]);
  const [search, setSearch] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Desktop sidebar can fold to an icon rail; the choice is kept on this device.
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('holdonn.sidebar') === 'collapsed'; } catch { return false; }
  });
  const toggleSidebar = () =>
    setCollapsed((c) => {
      try { localStorage.setItem('holdonn.sidebar', c ? 'expanded' : 'collapsed'); } catch { /* private mode */ }
      return !c;
    });

  // Ctrl/Cmd + \ folds or unfolds the sidebar.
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

  // Collapsible groups (Advanced) remember whether they are open, and open by themselves on one of their pages.
  const [openGroups, setOpenGroups] = useState(() => {
    try { return JSON.parse(localStorage.getItem('navOpenGroups') || '{}'); } catch { return {}; }
  });
  const groupOpen = (g) => !g.collapsible || openGroups[g.title] || g.items.some((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`));
  const toggleGroup = (title) => () => {
    const g = navGroups.find((x) => x.title === title);
    const next = { ...openGroups, [title]: !groupOpen(g) };
    setOpenGroups(next);
    localStorage.setItem('navOpenGroups', JSON.stringify(next));
  };
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || can(i.permission)) }))
    .filter((g) => g.items.length);
  const title = titleFor(location.pathname);
  const onBillScreen = location.pathname === '/bills/new';
  const initials = (user?.name || 'U').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  const branchSelect = myBranches.length > 0 && (
    <label className="flex items-center gap-2 h-9 pl-2 pr-2.5 bg-white border border-[#e1e6f2] rounded-lg text-xs font-semibold text-navy-800 shadow-sm shadow-navy-900/5 hover:border-navy-200 transition-colors" title="Switch branch / counter">
      <span className="w-5 h-5 rounded-full bg-navy-50 text-navy-600 flex items-center justify-center">
        <Building2 className="w-3 h-3 shrink-0" />
      </span>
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
        className="w-full h-9 pl-10 pr-4 text-[13px] !bg-[#f3f5fa] !border-[#e6eaf3] !rounded-lg focus:!bg-white focus:!border-[#2b4fd8]"
      />
    </form>
  );

  return (
    <div className="min-h-dvh flex bg-canvas">
      {/* Desktop sidebar: solid white, folds to an icon rail */}
      <aside
        data-testid="sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col bg-white border-r border-[#e3e8f2] transition-[width] duration-200 ease-out ${collapsed ? 'w-[72px]' : 'w-64'}`}
      >
        <div className={`flex items-center h-14 border-b border-[#eef1f7] ${collapsed ? 'justify-center px-0' : 'gap-3 px-4'}`}>
          <BrandMark size="sm" />
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <div className="text-navy-800 font-bold text-[15px] leading-tight tracking-tight">HoldOnn</div>
              <div className="text-[10.5px] text-slate-500 truncate">Forex billing &amp; RBI documents</div>
            </div>
          )}
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              data-testid="sidebar-toggle"
              title="Collapse sidebar (Ctrl+\)"
              aria-label="Collapse sidebar"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-navy-800 hover:bg-navy-50"
            >
              <PanelLeftClose className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>

        <div className={collapsed ? 'px-3 pt-3 pb-2' : 'px-3 pt-3 pb-3'}>
          <NavLink
            to="/bills/new"
            data-testid="sidebar-new-bill"
            title={collapsed ? 'New bill (F2)' : undefined}
            className={`group flex items-center justify-center gap-2 h-10 rounded-lg bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold transition-colors ${collapsed ? 'w-12 mx-auto' : ''}`}
          >
            <span className="w-5 h-5 rounded-md bg-saffron-500 text-navy-950 flex items-center justify-center transition-transform group-hover:rotate-90">
              <Plus className="w-3.5 h-3.5" strokeWidth={3} />
            </span>
            {!collapsed && (
              <>
                New bill
                <kbd className="ml-1 text-[10px] font-medium text-white/70 bg-white/10 rounded px-1.5 py-0.5">F2</kbd>
              </>
            )}
          </NavLink>
        </div>

        <nav className={`flex-1 pb-3 overflow-y-auto overflow-x-hidden ${collapsed ? 'px-3 space-y-2' : 'px-3 space-y-4'}`}>
          {groups.map((g, gi) => (
            <div key={g.title}>
              {collapsed ? (
                gi > 0 && <div className="mx-2 mb-2 border-t border-[#eef1f7]" />
              ) : (
                g.collapsible ? (
                  <button type="button" onClick={toggleGroup(g.title)} aria-expanded={groupOpen(g)} data-testid={`nav-group-${g.title.toLowerCase()}`}
                    className="w-full flex items-center justify-between px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 hover:text-navy-700">
                    {g.title}
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${groupOpen(g) ? 'rotate-180' : ''}`} />
                  </button>
                ) : (
                  <div className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{g.title}</div>
                )
              )}
              {(collapsed || groupOpen(g)) && (
              <div className="space-y-px">
                {g.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      title={collapsed ? item.label : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      end={item.to === '/' || item.to === '/bills' || item.to === '/corporate/bills'}
                      className={({ isActive }) =>
                        `group relative flex items-center h-9 rounded-lg text-[13px] transition-colors ${
                          collapsed ? 'justify-center w-12 mx-auto' : 'gap-3 px-2.5'
                        } ${
                          isActive
                            ? 'bg-[#e9efff] text-navy-800 font-semibold'
                            : 'text-slate-600 font-medium hover:bg-[#f2f5fb] hover:text-navy-800'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && <span className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r bg-saffron-500" />}
                          <Icon className={`w-[17px] h-[17px] shrink-0 transition-colors ${isActive ? 'text-teal-700' : 'text-slate-400 group-hover:text-navy-600'}`} />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
              )}
            </div>
          ))}
        </nav>

        <div className="p-2.5 border-t border-[#eef1f7] space-y-1.5">
          {collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              data-testid="sidebar-toggle"
              title="Expand sidebar (Ctrl+\)"
              aria-label="Expand sidebar"
              className="w-12 h-9 mx-auto rounded-lg flex items-center justify-center text-slate-400 hover:text-navy-800 hover:bg-navy-50"
            >
              <PanelLeftOpen className="w-[18px] h-[18px]" />
            </button>
          )}
          <div className={`flex items-center rounded-lg ${collapsed ? 'flex-col gap-1.5 py-1' : 'gap-3 p-1.5 bg-[#f5f7fc] border border-[#eaeef6]'}`}>
            <div
              title={collapsed ? `${user?.name} · ${user?.roleLabel || user?.role}` : undefined}
              className="w-8 h-8 shrink-0 rounded-full bg-gradient-to-br from-navy-500 to-navy-800 text-white flex items-center justify-center text-[11px] font-bold"
            >
              {initials}
            </div>
            {!collapsed && (
              <NavLink to="/security" title="My security: password and devices" className="flex-1 min-w-0 hover:underline">
                <div className="text-[13px] font-semibold text-navy-800 truncate">{user?.name}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {user?.roleLabel || user?.role} · {user?.branchCode}
                </div>
              </NavLink>
            )}
            {collapsed && (
              <NavLink to="/security" title="My security" aria-label="My security" className="p-2 rounded-lg text-slate-400 hover:text-navy-800 hover:bg-navy-50"><KeyRound className="w-4 h-4" /></NavLink>
            )}
            <button onClick={logout} title="Sign out" aria-label="Sign out" className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'}`}>
        {/* App bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-[#e3e8f2] pt-[env(safe-area-inset-top)]">
          <div className="h-14 px-4 sm:px-6 lg:px-6 flex items-center gap-3">
            <div className="flex items-center gap-2.5 lg:hidden">
              <BrandMark size="sm" />
            </div>
            <div data-testid="app-title" className="lg:hidden text-[17px] font-bold tracking-tight text-navy-800 truncate">
              {title}
            </div>
            <div className="hidden lg:flex items-center gap-2 min-w-0 shrink-0 text-[13px]">
              <span className="text-slate-400">HoldOnn</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
              <span className="font-semibold text-navy-800 truncate">{title}</span>
            </div>
            <div className="hidden lg:block w-px h-6 bg-[#e3e8f2] mx-1" />
            <div className="hidden md:flex flex-1 max-w-md">{searchForm(false)}</div>
            <div className="hidden xl:block flex-1" />
            <div className="hidden xl:flex flex-col items-end leading-tight mr-1">
              <span className="text-[11px] text-slate-400">{new Date().toLocaleDateString('en-IN', { weekday: 'long' })}</span>
              <span className="text-xs font-semibold text-navy-800">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </div>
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
                <InstallButton className="h-9 px-3 text-xs bg-navy-50 text-navy-800 hover:bg-navy-100 rounded-lg" />
              </div>
              <div className="hidden sm:block">{branchSelect}</div>
              <button
                onClick={() => setMoreOpen(true)}
                className="lg:hidden w-9 h-9 rounded-full bg-gradient-to-br from-navy-500 to-navy-800 text-white flex items-center justify-center text-xs font-bold ring-2 ring-white shadow-sm"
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
        <SubscriptionBanner />
        <LicenceReminder />
        <OfflineBanner />

        <main
          className={`flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-6 pt-4 lg:pt-6 ${
            onBillScreen ? 'pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-8' : 'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8'
          }`}
        >
          <div key={location.pathname} className="page-enter">
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-24">
                  <div className="w-7 h-7 rounded-full border-[3px] border-navy-800/15 border-t-navy-800 animate-spin" />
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
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#e3e8f2] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 h-16 max-w-xl mx-auto">
            {tabs.map((t) => {
              const Icon = t.icon;
              if (t.primary) {
                return (
                  <NavLink key={t.to} to={t.to} className="flex flex-col items-center justify-center" data-testid="tab-new-bill">
                    <span className="w-12 h-12 -mt-5 rounded-2xl bg-gradient-to-b from-navy-700 to-navy-800 text-white flex items-center justify-center shadow-lg shadow-navy-900/30 ring-4 ring-white">
                      <Icon className="w-6 h-6" strokeWidth={2.5} />
                    </span>
                    <span className="text-[10px] font-semibold text-navy-800 mt-0.5">{t.label}</span>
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
                      isActive ? 'text-navy-800' : 'text-slate-500'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`px-4 py-1 rounded-full transition-colors ${isActive ? 'bg-navy-50 text-teal-700' : ''}`}>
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
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold ${moreOpen ? 'text-navy-800' : 'text-slate-500'}`}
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
          <div className="absolute inset-0 bg-navy-950/40 backdrop-blur-[3px] sheet-fade" onClick={() => setMoreOpen(false)} />
          <div className="absolute bottom-0 inset-x-0 bg-canvas rounded-t-3xl shadow-2xl max-h-[85dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sheet-up">
            <div className="sticky top-0 z-10 bg-canvas/95 backdrop-blur pt-2.5 pb-3 px-5 rounded-t-3xl">
              <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3" />
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-navy-500 to-navy-800 text-white flex items-center justify-center text-sm font-bold ring-2 ring-white shadow">
                  {initials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-navy-800 truncate">{user?.name}</div>
                  <div className="text-xs text-slate-500 truncate">{user?.roleLabel || user?.role} · {user?.email}</div>
                </div>
                <button onClick={() => setMoreOpen(false)} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-500" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-3 sm:hidden">
                {branchSelect}
                <InstallButton className="h-9 px-3 text-xs bg-navy-50 text-navy-800 rounded-full" />
              </div>
            </div>
            <div className="px-4 space-y-4">
              {groups.map((g) => (
                <div key={g.title}>
                  <div className="px-2 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.title}</div>
                  <div className="bg-white border border-[#e8ecf5] rounded-2xl divide-y divide-[#eef1f7] overflow-hidden shadow-sm shadow-navy-900/5">
                    {g.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === '/' || item.to === '/bills' || item.to === '/corporate/bills'}
                          className={({ isActive }) =>
                            `flex items-center gap-3 px-4 h-12 text-sm font-medium ${isActive ? 'text-navy-800 font-semibold bg-[#f0f4ff]' : 'text-slate-700 active:bg-navy-50'}`
                          }
                        >
                          <span className="w-8 h-8 rounded-lg bg-navy-50 text-navy-600 flex items-center justify-center">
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
              <NavLink to="/security" className="w-full flex items-center justify-center gap-2 h-12 rounded-2xl bg-white border border-[#e8ecf5] text-navy-800 text-sm font-semibold">
                <KeyRound className="w-4 h-4" />
                My security
              </NavLink>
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
