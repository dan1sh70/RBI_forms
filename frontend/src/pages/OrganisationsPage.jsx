import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Share2, UserPlus, Users, FileText, Plus, X, ImagePlus } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function OrganisationsPage() {
  const { user } = useAuth();
  const [orgs, setOrgs] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);

  const [orgForm, setOrgForm] = useState({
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

  const [empForm, setEmpForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'staff'
  });

  const loadOrgs = async () => {
    try {
      const { data } = await api.get('/organisations');
      setOrgs(data.items || []);
      if (user?.role === 'agency_admin' && data.items?.length > 0 && !selectedOrg) {
        openEmployees(data.items[0]);
      }
    } catch {
      toast.error('Failed to load organisations');
    }
  };

  useEffect(() => {
    loadOrgs();
  }, []);

  const openEmployees = async (org) => {
    setSelectedOrg(org);
    try {
      const { data } = await api.get(`/organisations/${org._id}/employees`);
      setEmployees(data.items || []);
    } catch {
      toast.error('Failed to load employees');
    }
  };

  const handleCreateOrg = async (e) => {
    e.preventDefault();
    try {
      await api.post('/organisations', orgForm);
      toast.success('Organisation & Agency Owner created');
      setCreateOpen(false);
      setOrgForm({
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
      loadOrgs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create organisation');
    }
  };

  const handleAddEmployee = async (e) => {
    e.preventDefault();
    if (!selectedOrg) return;
    try {
      await api.post(`/organisations/${selectedOrg._id}/employees`, empForm);
      toast.success('Employee added to organisation');
      setEmpForm({ name: '', email: '', password: '', role: 'staff' });
      openEmployees(selectedOrg);
      loadOrgs();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add employee');
    }
  };

  const handleShare = (org) => {
    const shareText = `ForexFlow Agency Portal\nOrganisation: ${org.name} (${org.code})\nLogin URL: ${window.location.origin}/login\nOwner Email: ${org.ownerEmail}`;
    navigator.clipboard.writeText(shareText);
    toast.success('Organisation share details copied to clipboard');
  };

  const handleLogoUpload = (org, file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.put(`/organisations/${org._id}`, { logoUrl: reader.result });
        toast.success('Organisation logo updated');
        loadOrgs();
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to update logo');
      }
    };
    reader.readAsDataURL(file);
  };

  const formatInr = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Organisations &amp; Agencies</h1>
          <p className="text-xs text-slate-500">
            Create &amp; share agencies, manage agency employees, and track records created per agency.
          </p>
        </div>
        {user?.role === 'admin' && (
          <Link
            to="/organisations/new"
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0f766e] hover:bg-[#0d645d] text-white text-sm font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" />
            Create Organisation / Agency
          </Link>
        )}
      </div>

      {/* Organisations Table */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
              <th className="pb-2.5">Organisation</th>
              <th className="pb-2.5">Agency Owner</th>
              <th className="pb-2.5">Employees</th>
              <th className="pb-2.5">Invoices Created</th>
              <th className="pb-2.5">Total Volume</th>
              <th className="pb-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {orgs.map((org) => (
              <tr key={org._id} className="hover:bg-slate-50/70">
                <td className="py-3">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    {org.logoUrl ? (
                      <img src={org.logoUrl} alt={org.name} className="w-6 h-6 rounded object-cover border border-slate-200" />
                    ) : (
                      <Building2 className="w-4 h-4 text-teal-700" />
                    )}
                    {org.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">{org.code}</div>
                </td>
                <td className="py-3">
                  <div className="text-slate-800">{org.ownerName}</div>
                  <div className="text-xs text-slate-500">{org.ownerEmail}</div>
                </td>
                <td className="py-3 font-medium text-slate-800">{org.employeeCount || 0}</td>
                <td className="py-3 font-semibold text-teal-700">{org.invoiceCount || 0}</td>
                <td className="py-3 font-medium text-slate-900">{formatInr(org.totalVolumeInr)}</td>
                <td className="py-3 text-right space-x-3">
                  <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-teal-700">
                    <ImagePlus className="w-3.5 h-3.5" /> Set Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleLogoUpload(org, e.target.files?.[0])}
                    />
                  </label>
                  <button
                    onClick={() => handleShare(org)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-teal-700"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share
                  </button>
                  <button
                    onClick={() => openEmployees(org)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                  >
                    <Users className="w-3.5 h-3.5" /> Employees
                  </button>
                </td>
              </tr>
            ))}
            {orgs.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                  No organisations created yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Employees Panel */}
      {selectedOrg && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {selectedOrg.name} — Employees ({employees.length})
              </h2>
              <p className="text-xs text-slate-500">Agency owners &amp; super admins can add employees and track their invoices.</p>
            </div>
            <button onClick={() => setSelectedOrg(null)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleAddEmployee} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm">
            <input
              required
              placeholder="Employee Name"
              value={empForm.name}
              onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={empForm.email}
              onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={empForm.password}
              onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            />
            <select
              value={empForm.role}
              onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })}
              className="px-3 py-2 border border-slate-200 rounded-lg"
            >
              <option value="staff">Staff</option>
              <option value="vendor">Vendor</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0f766e] text-white rounded-lg font-medium"
            >
              <UserPlus className="w-4 h-4" /> Add Employee
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                  <th className="pb-2">Name</th>
                  <th className="pb-2">Email</th>
                  <th className="pb-2">Role</th>
                  <th className="pb-2">Invoices Created</th>
                  <th className="pb-2">Volume (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp._id}>
                    <td className="py-2.5 font-medium text-slate-900">{emp.name}</td>
                    <td className="py-2.5 text-slate-600">{emp.email}</td>
                    <td className="py-2.5 capitalize text-slate-700">{emp.role}</td>
                    <td className="py-2.5 font-semibold text-teal-700 flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" /> {emp.invoiceCount || 0}
                    </td>
                    <td className="py-2.5 font-medium text-slate-900">{formatInr(emp.totalVolumeInr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Organisation Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Create Organisation / Agency</h2>
              <button onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateOrg} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <input
                required
                placeholder="Organisation / Agency Name *"
                value={orgForm.name}
                onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                required
                placeholder="Agency Code (e.g. AG-MUM1) *"
                value={orgForm.code}
                onChange={(e) => setOrgForm({ ...orgForm, code: e.target.value.toUpperCase() })}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase"
              />
              <input
                required
                placeholder="Agency Owner Name *"
                value={orgForm.ownerName}
                onChange={(e) => setOrgForm({ ...orgForm, ownerName: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                required
                type="email"
                placeholder="Owner Login Email *"
                value={orgForm.ownerEmail}
                onChange={(e) => setOrgForm({ ...orgForm, ownerEmail: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                required
                type="password"
                placeholder="Owner Password *"
                value={orgForm.ownerPassword}
                onChange={(e) => setOrgForm({ ...orgForm, ownerPassword: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                placeholder="RBI License No"
                value={orgForm.rbiLicenseNo}
                onChange={(e) => setOrgForm({ ...orgForm, rbiLicenseNo: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 border border-slate-200 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0f766e] text-white rounded-lg font-medium">
                  Create &amp; Enable Agency
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
