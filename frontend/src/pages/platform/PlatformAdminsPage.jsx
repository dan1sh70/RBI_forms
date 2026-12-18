import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { Field, Modal, inputCls, btnPrimary, btnGhost, btnDanger, fmtDateTime } from './ui';

const small = '!h-8 !px-3 !rounded-lg !text-xs';

export default function PlatformAdminsPage() {
  const { user: me } = useAuth();
  const [items, setItems] = useState([]);
  const [modal, setModal] = useState(null); // { type, u }
  const [password, setPassword] = useState('');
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

  const save = async (body, done) => {
    try {
      await api.put(`/platform/superadmins/${modal.u._id}`, body);
      toast.success(done);
      setModal(null);
      setPassword('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
    }
  };
  const open = (type, u) => { setPassword(''); setModal({ type, u }); };
  const close = () => setModal(null);

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="page-title">Superadmins</h1>
        <p className="text-sm text-slate-500">People on your team who can open this portal and manage every company.</p>
      </div>
      <div className="card divide-y divide-[#eef1f7]">
        {items.map((u) => (
          <div key={u._id} data-testid="superadmin-row" className={`flex flex-wrap items-center gap-3 px-5 py-3 ${u.isActive ? '' : 'bg-slate-50'}`}>
            <div className="w-9 h-9 rounded-full bg-navy-800 text-white flex items-center justify-center text-xs font-bold">{u.name.split(' ').map((p) => p[0]).join('').slice(0, 2)}</div>
            <div className="flex-1 min-w-[180px]">
              <div className="font-medium text-navy-800">{u.name}{u._id === me.id && <span className="text-slate-500 font-normal"> (you)</span>}</div>
              <div className="text-xs text-slate-500 break-all">{u.email}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {[
                  u.isActive ? null : 'Deactivated',
                  u.twoFactorEnabled ? 'Two-step on' : 'Two-step off',
                  u.mustChangePassword ? 'temporary password' : null,
                  new Date(u.lockedUntil) > new Date() ? 'locked after wrong attempts' : null,
                  `last sign-in ${fmtDateTime(u.lastLoginAt)}`
                ].filter(Boolean).join(' · ')}
              </div>
            </div>
            {u._id !== me.id && (
              <div className="flex flex-wrap gap-2">
                <button className={`${btnGhost} ${small}`} onClick={() => open('password', u)}>Reset password</button>
                {u.twoFactorEnabled && <button className={`${btnGhost} ${small}`} onClick={() => open('twoStep', u)}>Turn off two-step</button>}
                <button className={`${u.isActive ? btnDanger : btnGhost} ${small}`} onClick={() => open('active', u)}>{u.isActive ? 'Deactivate' : 'Activate'}</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="card p-5 space-y-3">
        <h2 className="text-[15px] font-semibold text-navy-800">Add a superadmin</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Full name"><input required className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input required type="email" className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Temporary password" hint="At least 10 characters"><input required minLength={10} className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        </div>
        <button className={btnPrimary}>Add superadmin</button>
      </form>

      {modal?.type === 'password' && (
        <Modal title={`Reset password for ${modal.u.name}`} onClose={close} footer={<><button className={btnGhost} onClick={close}>Cancel</button><button className={btnPrimary} disabled={password.length < 10} onClick={() => save({ password }, 'Password reset')}>Set password</button></>}>
          <p className="text-sm text-slate-600">They are signed out everywhere and choose their own password when they next sign in.</p>
          <Field label="Temporary password" hint="At least 10 characters"><input autoFocus className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        </Modal>
      )}
      {modal?.type === 'twoStep' && (
        <Modal title={`Turn off two-step sign-in for ${modal.u.name}?`} onClose={close} footer={<><button className={btnGhost} onClick={close}>Cancel</button><button className={btnDanger} onClick={() => save({ resetTwoFactor: true }, 'Two-step sign-in turned off')}>Turn off</button></>}>
          <p className="text-sm text-slate-600">Do this only if they lost their phone and recovery codes. Their password alone will then sign them in until they set it up again.</p>
        </Modal>
      )}
      {modal?.type === 'active' && (
        <Modal title={`${modal.u.isActive ? 'Deactivate' : 'Activate'} ${modal.u.name}?`} onClose={close} footer={<><button className={btnGhost} onClick={close}>Cancel</button><button className={modal.u.isActive ? btnDanger : btnPrimary} onClick={() => save({ isActive: !modal.u.isActive }, modal.u.isActive ? 'Superadmin deactivated' : 'Superadmin activated')}>{modal.u.isActive ? 'Deactivate' : 'Activate'}</button></>}>
          <p className="text-sm text-slate-600">{modal.u.isActive ? 'They are signed out at once and cannot open this portal. You can activate them again later.' : 'They can sign in to this portal again.'}</p>
        </Modal>
      )}
    </div>
  );
}
