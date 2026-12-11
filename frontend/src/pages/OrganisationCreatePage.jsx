import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Building2 } from 'lucide-react';
import api from '../api/client';

export default function OrganisationCreatePage() {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    rbiLicenseNo: '',
    gstinNo: '',
    contactNo: '',
    address: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/organisations', form);
      toast.success('Organisation & Agency Owner created');
      navigate('/organisations');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create organisation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <Link to="/organisations" className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Create Organisation / Agency</h1>
          <p className="text-xs text-slate-500">Register a new agency and its Agency Owner login account.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Organisation / Agency Name *</label>
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Agency Code *</label>
          <input
            required
            placeholder="AG-MUM1"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Agency Owner Name *</label>
          <input
            required
            value={form.ownerName}
            onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Owner Login Email *</label>
          <input
            required
            type="email"
            value={form.ownerEmail}
            onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Owner Password *</label>
          <input
            required
            type="password"
            value={form.ownerPassword}
            onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">RBI License No</label>
          <input
            value={form.rbiLicenseNo}
            onChange={(e) => setForm({ ...form, rbiLicenseNo: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN No</label>
          <input
            value={form.gstinNo}
            onChange={(e) => setForm({ ...form, gstinNo: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Contact No</label>
          <input
            value={form.contactNo}
            onChange={(e) => setForm({ ...form, contactNo: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
          <input
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </div>

        <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Link to="/organisations" className="px-4 py-2 border border-slate-200 rounded-lg text-slate-700">
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0f766e] text-white rounded-lg font-medium disabled:opacity-60"
          >
            <Building2 className="w-4 h-4" />
            {submitting ? 'Creating...' : 'Create Organisation'}
          </button>
        </div>
      </form>
    </div>
  );
}
