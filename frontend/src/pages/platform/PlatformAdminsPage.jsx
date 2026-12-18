import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { Field, inputCls, btnPrimary, fmtDateTime } from './ui';

export default function PlatformAdminsPage() {
  const [items, setItems] = useState([]);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const load = () => api.get('/platform/superadmins').then((r) => setItems(r.data.items));
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/platform/superadmins', f);
      toast.success('Superadmin added');
      setF({ name: '', email: '', password: '' });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add superadmin');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="page-title">Superadmins</h1>
        <p className="text-sm text-slate-500">People on your team who can open this portal and manage every company.</p>
      </div>
      <div className="card divide-y divide-[#eef1f7]">
        {items.map((u) => (
          <div key={u._id} className="flex items-center gap-3 px-5 py-3">
            <div className="w-9 h-9 rounded-full bg-navy-800 text-white flex items-center justify-center text-xs font-bold">{u.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}</div>
            <div className="flex-1">
              <div className="font-medium text-navy-800">{u.name}</div>
              <div className="text-xs text-slate-500">{u.email}</div>
            </div>
            <div className="text-xs text-slate-500">Last sign-in {fmtDateTime(u.lastLoginAt)}</div>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="card p-5 space-y-3">
        <h2 className="text-[15px] font-semibold text-navy-800">Add a superadmin</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Full name"><input required className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input required type="email" className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Password" hint="At least 8 characters"><input required minLength={8} className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        </div>
        <button className={btnPrimary}>Add superadmin</button>
      </form>
    </div>
  );
}
