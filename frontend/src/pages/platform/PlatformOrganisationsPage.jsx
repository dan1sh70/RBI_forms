import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, ImagePlus, Plus, Search, Share2, UserPlus, Users } from 'lucide-react';
import api from '../../api/client';
import Pagination, { usePaging } from '../../components/Pagination';
import { Field, Modal, btnGhost, btnPrimary, fmtInr, inputCls } from './ui';

const ROLE_LABEL = { agency_admin: 'Agency owner', staff: 'Staff', vendor: 'Vendor' };
const errMsg = (err, fallback) => err.response?.data?.message || fallback;

// Agencies inside each company. Only superadmins see and manage them.
export default function PlatformOrganisationsPage() {
  const [q, setQ] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [companies, setCompanies] = useState([]);
  const [items, setItems] = useState(null);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(null);
  const { page, setPage, pageSize, setPageSize } = usePaging('platformOrganisations', [q, tenantId]);
  const loadSeq = useRef(0);

  const load = () => {
    const seq = ++loadSeq.current;
    return api
      .get('/platform/organisations', { params: { q, tenantId, page, limit: pageSize } })
      .then((r) => {
        if (seq !== loadSeq.current) return;
        setItems(r.data.items);
        setTotal(r.data.total || 0);
      })
      .catch((err) => toast.error(errMsg(err, 'Could not load organisations')));
  };
  useEffect(() => { api.get('/platform/tenants').then((r) => setCompanies(r.data.items)).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(load, q ? 150 : 0);
    return () => clearTimeout(t);
  }, [q, tenantId, page, pageSize]);

  const share = async (org) => {
    const text = `HoldOnn login\nOrganisation: ${org.name} (${org.code})\nSign in at: ${window.location.origin}/login\nEmail: ${org.ownerEmail}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Login details copied');
    } catch {
      toast.error('Could not copy. Your browser blocked the clipboard.');
    }
  };

  const setLogo = (org, file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.put(`/platform/organisations/${org._id}`, { logoUrl: reader.result });
        toast.success('Logo updated');
        load();
      } catch (err) {
        toast.error(errMsg(err, 'Could not update the logo'));
      }
    };
    reader.readAsDataURL(file);
  };

  const action = 'inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Organisations &amp; Agencies</h1>
          <p className="text-sm text-slate-500">Agencies inside each company, their owners and employees. Only superadmins see this page.</p>
        </div>
        <Link to={`/platform/organisations/new${tenantId ? `?tenantId=${tenantId}` : ''}`} className={btnPrimary}>
          <Plus className="w-4 h-4" /> New organisation
        </Link>
      </div>

      <div className="bg-white rounded-2xl border overflow-hidden rise">
        <div className="p-3 sm:p-4 bg-[#f8f9fd] border-b border-[#eef1f7] flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 sm:max-w-xl">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code or owner" className="w-full h-10 pl-9 pr-3 text-sm border border-slate-200 rounded-xl" />
          </div>
          <select aria-label="Company" value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="h-10 px-3 text-sm border border-slate-200 rounded-xl bg-white sm:w-64">
            <option value="">All companies</option>
            {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="px-5 py-3">Organisation</th>
                <th className="px-3 py-3">Company</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3 text-right">Employees</th>
                <th className="px-3 py-3 text-right">Bills</th>
                <th className="px-3 py-3 text-right">Volume</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {items === null && [0, 1, 2].map((i) => <tr key={i}><td colSpan={7} className="px-5 py-4"><div className="skeleton h-5 w-full" /></td></tr>)}
              {items?.length === 0 && <tr><td colSpan={7}><div className="empty-state auto">{q || tenantId ? 'No organisations match.' : 'No organisations created yet.'}</div></td></tr>}
              {items?.map((org) => (
                <tr key={org._id} className="hover:bg-[#f6f8fe]" data-testid="organisation-row">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      {org.logoUrl ? <img src={org.logoUrl} alt="" className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white" /> : <Building2 className="w-5 h-5 text-teal-700 shrink-0" />}
                      <div>
                        <div className="font-semibold text-navy-800">{org.name}</div>
                        <div className="text-xs font-mono text-slate-500">{org.code}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    {org.company ? <Link to={`/platform/companies/${org.company._id}`} className="text-slate-700 hover:text-teal-700 hover:underline">{org.company.name}</Link> : '—'}
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="text-slate-700">{org.ownerName}</div>
                    <div className="text-xs text-slate-500">{org.ownerEmail}</div>
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{org.employeeCount}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums font-semibold text-navy-800">{org.invoiceCount}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{fmtInr(org.totalVolumeInr)}</td>
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end gap-3">
                      <button type="button" className={action} onClick={() => setOpen(org)}><Users className="w-3.5 h-3.5" /> Employees</button>
                      <button type="button" className={action} onClick={() => share(org)}><Share2 className="w-3.5 h-3.5" /> Share</button>
                      <label className={`${action} cursor-pointer`}>
                        <ImagePlus className="w-3.5 h-3.5" /> Logo
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { setLogo(org, e.target.files?.[0]); e.target.value = ''; }} />
                      </label>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={setPageSize} testId="organisations-pagination" />
      </div>

      {open && <EmployeesModal org={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

function EmployeesModal({ org, onClose, onChanged }) {
  const blank = { name: '', email: '', password: '', role: 'staff' };
  const [items, setItems] = useState(null);
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const load = () =>
    api.get(`/platform/organisations/${org._id}/employees`).then((r) => setItems(r.data.items)).catch((err) => toast.error(errMsg(err, 'Could not load employees')));
  useEffect(() => { load(); }, [org._id]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/platform/organisations/${org._id}/employees`, f);
      toast.success('Employee added');
      setF(blank);
      load();
      onChanged();
    } catch (err) {
      toast.error(errMsg(err, 'Could not add the employee'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`${org.name}: employees`} onClose={onClose}>
      <div className="divide-y divide-[#eef1f7]">
        {items === null && <div className="skeleton h-10 w-full" />}
        {items?.map((u) => (
          <div key={u._id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium text-navy-800">{u.name} <span className="text-xs font-normal text-slate-500">· {ROLE_LABEL[u.role] || u.role}{u.isActive ? '' : ' · inactive'}</span></div>
              <div className="text-xs text-slate-500 truncate">{u.email}</div>
            </div>
            <div className="text-right text-xs text-slate-500 shrink-0">
              <div><span className="font-semibold text-navy-800">{u.invoiceCount}</span> bills</div>
              <div>{fmtInr(u.totalVolumeInr)}</div>
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={add} className="pt-3 border-t border-[#eef1f7] space-y-3">
        <div className="text-sm font-semibold text-navy-800">Add employee</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Full name"><input required className={inputCls} value={f.name} onChange={set('name')} /></Field>
          <Field label="Email"><input required type="email" className={inputCls} value={f.email} onChange={set('email')} /></Field>
          <Field label="Temporary password" hint="At least 8 characters"><input required minLength={8} className={inputCls} value={f.password} onChange={set('password')} /></Field>
          <Field label="Role">
            <select className={inputCls} value={f.role} onChange={set('role')}>
              <option value="staff">Staff</option>
              <option value="vendor">Vendor</option>
            </select>
          </Field>
        </div>
        <div className="flex justify-end gap-2 pb-2">
          <button type="button" className={btnGhost} onClick={onClose}>Close</button>
          <button disabled={busy} className={btnPrimary}><UserPlus className="w-4 h-4" /> Add employee</button>
        </div>
      </form>
    </Modal>
  );
}
