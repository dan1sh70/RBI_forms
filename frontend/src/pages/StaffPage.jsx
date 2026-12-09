import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { UserPlus } from 'lucide-react';
import api from '../api/client';

export default function StaffPage() {
  const [staff, setStaff] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'vendor', branchCode: 'MUM-01' });

  const load = () => {
    api
      .get('/staff')
      .then((res) => setStaff(res.data.items || []))
      .catch(() => toast.error('Admin access required'));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/staff', form);
      toast.success('Staff member created');
      setForm({ name: '', email: '', password: '', role: 'staff', branchCode: 'MUM-01' });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create staff');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Admin &amp; Vendor Management</h1>
        <p className="text-xs text-slate-500">Manage vendors, branch operators, and administrator accounts.</p>
      </div>

      <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm">
        <input
          required
          placeholder="Full Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="px-3 py-2 border border-slate-200 rounded-lg"
        />
        <input
          required
          type="email"
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="px-3 py-2 border border-slate-200 rounded-lg"
        />
        <input
          required
          type="password"
          placeholder="Password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className="px-3 py-2 border border-slate-200 rounded-lg"
        />
        <select
          value={form.role}
          onChange={(e) => setForm({ ...form, role: e.target.value })}
          className="px-3 py-2 border border-slate-200 rounded-lg"
        >
          <option value="vendor">Vendor</option>
          <option value="staff">Staff</option>
          <option value="admin">Admin</option>
        </select>
        <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0f766e] text-white rounded-lg font-medium">
          <UserPlus className="w-4 h-4" /> Add User
        </button>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
              <th className="pb-2.5">Name</th>
              <th className="pb-2.5">Email</th>
              <th className="pb-2.5">Role</th>
              <th className="pb-2.5">Branch</th>
              <th className="pb-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {staff.map((u) => (
              <tr key={u._id}>
                <td className="py-3 font-medium text-slate-900">{u.name}</td>
                <td className="py-3 text-slate-600">{u.email}</td>
                <td className="py-3 capitalize text-slate-700">{u.role}</td>
                <td className="py-3 text-slate-600">{u.branchCode}</td>
                <td className="py-3">
                  <button
                    onClick={async () => {
                      await api.put(`/staff/${u._id}`, { isActive: !u.isActive, role: u.role });
                      toast.success('Updated user status');
                      load();
                    }}
                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}
                  >
                    {u.isActive ? 'Active' : 'Inactive'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
