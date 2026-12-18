import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft } from 'lucide-react';
import api from '../../api/client';
import { Field, inputCls, btnPrimary, btnGhost } from './ui';

export default function PlatformNewOrganisationPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [companies, setCompanies] = useState([]);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    tenantId: params.get('tenantId') || '', name: '', code: '', ownerName: '', ownerEmail: '', ownerPassword: '',
    rbiLicenseNo: '', gstinNo: '', contactNo: '', address: ''
  });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    api.get('/platform/tenants').then((r) => setCompanies(r.data.items)).catch(() => toast.error('Could not load companies'));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.post('/platform/organisations', f);
      toast.success(`${data.organisation.name} is ready. ${data.organisation.ownerEmail} can sign in now.`);
      navigate('/platform/organisations');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create the organisation');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-5">
      <div>
        <Link to="/platform/organisations" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-navy-800 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Organisations
        </Link>
        <h1 className="page-title">New organisation</h1>
        <p className="text-sm text-slate-500">Adds an agency inside a company, with a login for its owner.</p>
      </div>

      <section className="card p-5 space-y-4">
        <h2 className="step-title"><span className="step-num">1</span> Organisation</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Company" className="sm:col-span-2">
            <select required className={inputCls} value={f.tenantId} onChange={set('tenantId')}>
              <option value="">Choose a company</option>
              {companies.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.code})</option>)}
            </select>
          </Field>
          <Field label="Organisation / agency name"><input required className={inputCls} value={f.name} onChange={set('name')} /></Field>
          <Field label="Agency code"><input required placeholder="AG-MUM1" className={`${inputCls} font-mono uppercase`} value={f.code} onChange={set('code')} /></Field>
          <Field label="RBI licence no. (optional)"><input className={inputCls} value={f.rbiLicenseNo} onChange={set('rbiLicenseNo')} /></Field>
          <Field label="GSTIN (optional)"><input className={`${inputCls} uppercase`} value={f.gstinNo} onChange={set('gstinNo')} /></Field>
          <Field label="Phone"><input className={inputCls} value={f.contactNo} onChange={set('contactNo')} /></Field>
          <Field label="Address"><input className={inputCls} value={f.address} onChange={set('address')} /></Field>
        </div>
      </section>

      <section className="card p-5 space-y-4">
        <h2 className="step-title"><span className="step-num">2</span> Owner login</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Full name"><input required className={inputCls} value={f.ownerName} onChange={set('ownerName')} /></Field>
          <Field label="Email"><input required type="email" className={inputCls} value={f.ownerEmail} onChange={set('ownerEmail')} /></Field>
          <Field label="Temporary password" hint="At least 8 characters"><input required minLength={8} className={inputCls} value={f.ownerPassword} onChange={set('ownerPassword')} /></Field>
        </div>
      </section>

      <div className="flex gap-2">
        <button disabled={saving} className={btnPrimary}>{saving ? 'Creating…' : 'Create organisation'}</button>
        <Link to="/platform/organisations" className={btnGhost}>Cancel</Link>
      </div>
    </form>
  );
}
