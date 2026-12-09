import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { UserPlus } from 'lucide-react';
import api from '../api/client';

const ROLES = [
  { id: 'staff', label: 'Counter Staff', help: 'Creates and issues bills, transfers stock and closes the day at their branch.' },
  { id: 'manager', label: 'Branch Manager', help: 'Everything staff can do, plus reversing bills, issuing for high-risk customers and reopening days at their branch.' },
  { id: 'vendor', label: 'Vendor / Agent', help: 'Creates and issues bills only.' },
  { id: 'admin', label: 'Administrator', help: 'Full access to every branch, rates, users, year locks and consolidated reports.' }
];
const roleLabel = (r) => ROLES.find((x) => x.id === r)?.label || r;
const inputCls = 'px-3 py-2 border border-slate-200 rounded-lg';
const emptyForm = (branch = '') => ({ name: '', email: '', password: '', role: 'staff', branchCode: branch, allowedBranches: '' });

export default function StaffPage() {
  const [staff, setStaff] = useState([]);
  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState(emptyForm());
  const [editing, setEditing] = useState(null);

  const load = () => {
    api.get('/staff').then((res) => setStaff(res.data.items || [])).catch(() => toast.error('Admin access required'));
  };

  useEffect(() => {
    load();
    api.get('/branches').then((r) => {
      const items = r.data.items || [];
      setBranches(items);
      if (items[0]) setForm((f) => ({ ...f, branchCode: f.branchCode || items[0].code }));
    });
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/staff', form);
      toast.success('User created');
      setForm(emptyForm(branches[0]?.code));
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create user');
    }
  };

  const saveEdit = async () => {
    try {
      await api.put(`/staff/${editing._id}`, {
        role: editing.role,
        branchCode: editing.branchCode,
        allowedBranches: editing.allowedBranches
      });
      toast.success('User updated');
      setEditing(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    }
  };

  const branchSelect = (value, onChange) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      {branches.map((b) => (
        <option key={b._id} value={b.code}>{b.code} {b.name !== b.code ? `· ${b.name}` : ''}</option>
      ))}
    </select>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Users, Roles &amp; Branch Access</h1>
        <p className="text-xs text-slate-500">Each user works at one branch at a time and can switch to the other branches you allow.</p>
      </div>

      <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input required placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
          <input required type="password" placeholder="Password (6+ characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputCls} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls}>
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
          {branchSelect(form.branchCode, (v) => setForm({ ...form, branchCode: v }))}
          <input placeholder="Other branches allowed (e.g. KOL-01, DEL-01)" value={form.allowedBranches} onChange={(e) => setForm({ ...form, allowedBranches: e.target.value.toUpperCase() })} className={inputCls} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{ROLES.find((r) => r.id === form.role)?.help}</p>
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0f766e] text-white rounded-lg font-medium shrink-0">
            <UserPlus className="w-4 h-4" /> Add user
          </button>
        </div>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
              <th className="pb-2.5">Name</th>
              <th className="pb-2.5">Email</th>
              <th className="pb-2.5">Role</th>
              <th className="pb-2.5">Working at</th>
              <th className="pb-2.5">Can switch to</th>
              <th className="pb-2.5">Status</th>
              <th className="pb-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {staff.map((u) =>
              editing?._id === u._id ? (
                <tr key={u._id} className="bg-slate-50">
                  <td className="py-2 font-medium text-slate-900">{u.name}</td>
                  <td className="py-2 text-slate-600">{u.email}</td>
                  <td className="py-2">
                    <select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value })} className={inputCls}>
                      {ROLES.map((r) => (
                        <option key={r.id} value={r.id}>{r.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2">{branchSelect(editing.branchCode, (v) => setEditing({ ...editing, branchCode: v }))}</td>
                  <td className="py-2">
                    <input value={editing.allowedBranches} onChange={(e) => setEditing({ ...editing, allowedBranches: e.target.value.toUpperCase() })} className={`${inputCls} w-40`} />
                  </td>
                  <td />
                  <td className="py-2 text-right space-x-2 whitespace-nowrap">
                    <button onClick={saveEdit} className="px-3 py-1 text-xs bg-slate-900 text-white rounded-md">Save</button>
                    <button onClick={() => setEditing(null)} className="px-3 py-1 text-xs border border-slate-200 rounded-md">Cancel</button>
                  </td>
                </tr>
              ) : (
                <tr key={u._id}>
                  <td className="py-3 font-medium text-slate-900">{u.name}</td>
                  <td className="py-3 text-slate-600">{u.email}</td>
                  <td className="py-3 text-slate-700">{roleLabel(u.role)}</td>
                  <td className="py-3 text-slate-600">
                    {u.branchCode} <span className="text-[11px] text-slate-400">{u.counterCode}</span>
                  </td>
                  <td className="py-3 text-xs text-slate-500">{u.role === 'admin' ? 'All branches' : (u.allowedBranches || []).join(', ') || '-'}</td>
                  <td className="py-3">
                    <button
                      onClick={async () => {
                        try {
                          await api.put(`/staff/${u._id}`, { isActive: !u.isActive });
                          toast.success('Updated user status');
                          load();
                        } catch (err) {
                          toast.error(err.response?.data?.message || 'Update failed');
                        }
                      }}
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => setEditing({ _id: u._id, role: u.role, branchCode: u.branchCode, allowedBranches: (u.allowedBranches || []).join(', ') })}
                      className="text-xs text-teal-700 hover:underline"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
