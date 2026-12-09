import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FilePlus2,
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
  Calendar,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const navItems = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/bills/new', label: 'Create New Bill', icon: FilePlus2 },
  { to: '/bills', label: 'All Bills', icon: FileText },
  { to: '/stock', label: 'Currency Stock', icon: Coins },
  { to: '/reports', label: 'RBI Reports', icon: BarChart3 },
  { to: '/forms', label: 'Form Management', icon: ClipboardList },
  { to: '/submissions', label: 'Form Submissions', icon: Inbox },
  { to: '/pdfs', label: 'PDF Documents', icon: FileCheck2 },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/staff', label: 'Users & Roles', icon: UserCog, permission: 'users.manage' },
  { to: '/settings', label: 'Settings', icon: Settings }
];

export default function Layout() {
  const { user, logout, switchBranch, can } = useAuth();
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    if (user) api.get('/branches').then((r) => setBranches((r.data.items || []).filter((b) => b.isActive))).catch(() => {});
  }, [user?.id]);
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
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);

  const todayStr = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const handleSearch = (e) => {
    e.preventDefault();
    if (search.trim()) {
      navigate(`/bills?q=${encodeURIComponent(search.trim())}`);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#f4f7f8]">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0f172a] text-slate-300 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 font-bold text-lg">
              F
            </div>
            <div>
              <div className="text-white font-semibold text-base leading-tight">ForexFlow</div>
              <div className="text-[11px] text-slate-400">Forex Billing &amp; Operations</div>
            </div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems
            .filter((item) => !item.permission || can(item.permission))
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#0f766e] text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-800/80">
          <button
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="w-5 h-5" />
            </button>
            <form onSubmit={handleSearch} className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice, customer, PAN or passport..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            {myBranches.length > 0 && (
              <label className="flex items-center gap-1.5 px-2 py-1 bg-teal-50 border border-teal-200 rounded-lg text-xs font-semibold text-teal-800" title="Switch branch / counter">
                <Building2 className="w-3.5 h-3.5" />
                <select
                  value={`${user?.branchCode}|${user?.counterCode}`}
                  onChange={(e) => onSwitch(e.target.value)}
                  className="bg-transparent focus:outline-none cursor-pointer"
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
            )}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>{todayStr}</span>
            </div>
            <div className="flex items-center gap-2 pl-2">
              <div className="w-8 h-8 rounded-full bg-[#0f766e] text-white flex items-center justify-center text-sm font-semibold">
                {user?.name?.[0]?.toUpperCase() || 'U'}
              </div>
              <div className="hidden md:block text-left">
                <div className="text-xs font-semibold text-slate-800 leading-none">{user?.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{user?.roleLabel || user?.role}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
