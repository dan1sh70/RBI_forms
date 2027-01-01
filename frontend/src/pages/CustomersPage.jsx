import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, UserPlus, Edit3, CheckCircle2, X } from 'lucide-react';
import Pagination, { usePaging } from '../components/Pagination';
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

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyCustomer);
  const expiredPopup = useExpiredIdDialog();
  // A passport expiry date already past cannot be picked: show the pop-up and clear the field.
  const pickPassportExpiry = (value) => {
    const msg = pastExpiryMessage(value, 'Passport');
    if (msg) expiredPopup.show(msg);
    setForm((f) => ({ ...f, passportExpiryDate: msg ? '' : value }));
  };
  const [saving, setSaving] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const { page, setPage, pageSize, setPageSize } = usePaging('customers', [q]);
  const loadSeq = useRef(0);

  const load = async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const { data } = await api.get('/customers', { params: { q, page, limit: pageSize } });
      if (seq !== loadSeq.current) return;
      if (!data.items?.length && data.total && page > 1) return setPage(Math.ceil(data.total / pageSize));
      setCustomers(data.items || []);
      setTotal(data.total || 0);
    } catch {
      if (seq === loadSeq.current) toast.error('Failed to load customers');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, page, pageSize]);

  const openNew = () => {
    setEditingId(null);
    setForm(emptyCustomer);
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditingId(c._id);
    setForm({
      ...emptyCustomer,
      ...c,
      passportIssueDate: c.passportIssueDate ? c.passportIssueDate.slice(0, 10) : '',
      passportExpiryDate: c.passportExpiryDate ? c.passportExpiryDate.slice(0, 10) : ''
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/customers/${editingId}`, form);
        toast.success('Customer updated');
      } else {
        await api.post('/customers', form);
        toast.success('Customer registered');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Customers</h1>
          <p className="text-xs text-slate-500">Manage KYC, PAN, and passport records for forex transactions.</p>
        </div>
        <Link
          to="/customers/new"
          className="inline-flex items-center gap-2 px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm font-medium rounded-lg"
        >
          <UserPlus className="w-4 h-4" />
          Register Customer
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex gap-2 mb-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, PAN, passport or mobile..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2.5">Full Name</th>
                <th className="pb-2.5">PAN</th>
                <th className="pb-2.5">Passport</th>
                <th className="pb-2.5">Mobile</th>
                <th className="pb-2.5">KYC</th>
                <th className="pb-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={6}><div className="empty-state auto">{loading ? 'Loading…' : 'No customers found.'}</div></td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c._id} className="hover:bg-[#f6f8fe]">
                    <td className="py-3 font-medium text-slate-900">{c.fullName}</td>
                    <td className="py-3 font-mono text-xs text-slate-700">{c.panNumber}</td>
                    <td className="py-3 font-mono text-xs text-slate-600">{c.passportNumber || '—'}</td>
                    <td className="py-3 text-slate-600">{c.mobile || '—'}</td>
                    <td className="py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                          c.kycVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {c.kycVerified && <CheckCircle2 className="w-3 h-3" />}
                        {c.kycVerified ? 'Verified' : 'Pending'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <Link to={`/customers/${c._id}/edit`} className="text-teal-700 hover:underline text-xs font-medium inline-flex items-center gap-1">
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          loading={loading}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          className="-mx-4 -mb-4 mt-4 rounded-b-xl"
          testId="customers-pagination"
        />
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">{editingId ? 'Edit Customer' : 'Register Customer'}</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  {...NO_AUTOFILL} value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PAN Number *</label>
                <input
                  required
                  maxLength={10}
                  value={form.panNumber}
                  onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })}
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile (optional)</label>
                <input
                  {...MOBILE_INPUT_PROPS}
                  {...NO_AUTOFILL} value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: onlyMobileDigits(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  {...NO_AUTOFILL} value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Residential Address *</label>
                <input
                  required
                  {...NO_AUTOFILL} value={form.residentialAddress}
                  onChange={(e) => setForm({ ...form, residentialAddress: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nationality</label>
                <input
                  value={form.nationality}
                  onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Passport Number</label>
                <input
                  value={form.passportNumber}
                  onChange={(e) => setForm({ ...form, passportNumber: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Passport Issue Date</label>
                <input
                  type="date"
                  value={form.passportIssueDate}
                  max={todayYmd()} onChange={(e) => setForm({ ...form, passportIssueDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Passport Expiry Date</label>
                <input
                  type="date"
                  value={form.passportExpiryDate}
                  min={todayYmd()} onChange={(e) => pickPassportExpiry(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Place of Issue</label>
                <input
                  value={form.passportPlaceOfIssue}
                  onChange={(e) => setForm({ ...form, passportPlaceOfIssue: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  id="kycVerified"
                  checked={form.kycVerified}
                  onChange={(e) => setForm({ ...form, kycVerified: e.target.checked })}
                />
                <label htmlFor="kycVerified" className="text-xs font-medium text-slate-700">
                  KYC Verified
                </label>
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-200 rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm bg-navy-800 text-white rounded-lg font-medium disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {expiredPopup.dialog}
    </div>
  );
}
