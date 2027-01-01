import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Save } from 'lucide-react';
import api from '../api/client';
import { useExpiredIdDialog } from '../components/ExpiredIdDialog';
import { todayYmd, pastExpiryMessage } from '../utils/idExpiry';
import { MOBILE_INPUT_PROPS, NO_AUTOFILL, onlyMobileDigits } from '../utils/billSpeed';

const emptyCustomer = {
  fullName: '',
  panNumber: '',
  email: '',
  mobile: '',
  nationality: 'Indian',
  residentialAddress: '',
  residentialStatus: 'Resident Indian',
  passportNumber: '',
  passportIssueDate: '',
  passportExpiryDate: '',
  passportPlaceOfIssue: '',
  stateCode: '',
  gstinUin: '',
  kycVerified: false
};

export default function CustomerFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyCustomer);
  const expiredPopup = useExpiredIdDialog();
  // A passport expiry date already past cannot be picked: show the pop-up and clear the field.
  const pickPassportExpiry = (value) => {
    const msg = pastExpiryMessage(value, 'Passport');
    if (msg) expiredPopup.show(msg);
    setForm((f) => ({ ...f, passportExpiryDate: msg ? '' : value }));
  };
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isEdit) {
      api
        .get(`/customers/${id}`)
        .then(({ data }) => {
          const c = data.customer;
          setForm({
            ...emptyCustomer,
            ...c,
            passportIssueDate: c.passportIssueDate ? c.passportIssueDate.slice(0, 10) : '',
            passportExpiryDate: c.passportExpiryDate ? c.passportExpiryDate.slice(0, 10) : ''
          });
        })
        .catch(() => toast.error('Failed to load customer'));
    }
  }, [id, isEdit]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`/customers/${id}`, form);
        toast.success('Customer updated');
      } else {
        await api.post('/customers', form);
        toast.success('Customer registered');
      }
      navigate('/customers');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <Link to="/customers" className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="page-title">{isEdit ? 'Edit Customer' : 'Register Customer'}</h1>
          <p className="text-xs text-slate-500">Customer KYC, PAN, and passport details.</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
          <input required {...NO_AUTOFILL} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">PAN Number *</label>
          <input required maxLength={10} value={form.panNumber} onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Mobile (optional)</label>
          <input {...MOBILE_INPUT_PROPS} {...NO_AUTOFILL} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: onlyMobileDigits(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
          <input type="email" {...NO_AUTOFILL} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">Residential Address *</label>
          <input required {...NO_AUTOFILL} value={form.residentialAddress} onChange={(e) => setForm({ ...form, residentialAddress: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Nationality</label>
          <input value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Passport Number</label>
          <input value={form.passportNumber} onChange={(e) => setForm({ ...form, passportNumber: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Passport Issue Date</label>
          <input type="date" value={form.passportIssueDate} max={todayYmd()} onChange={(e) => setForm({ ...form, passportIssueDate: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Passport Expiry Date</label>
          <input type="date" value={form.passportExpiryDate} min={todayYmd()} onChange={(e) => pickPassportExpiry(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Place of Issue</label>
          <input value={form.passportPlaceOfIssue} onChange={(e) => setForm({ ...form, passportPlaceOfIssue: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
        </div>
        <div className="flex items-center gap-2 pt-5">
          <input type="checkbox" id="kycVerified" checked={form.kycVerified} onChange={(e) => setForm({ ...form, kycVerified: e.target.checked })} />
          <label htmlFor="kycVerified" className="text-xs font-medium text-slate-700">KYC Verified</label>
        </div>

        <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Link to="/customers" className="px-4 py-2 border border-slate-200 rounded-lg text-slate-700">Cancel</Link>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 bg-navy-800 text-white rounded-lg font-medium disabled:opacity-60">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Customer'}
          </button>
        </div>
      </form>
      {expiredPopup.dialog}
    </div>
  );
}
