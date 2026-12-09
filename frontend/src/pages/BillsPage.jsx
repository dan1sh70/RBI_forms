import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FileText, Printer, CheckCircle2 } from 'lucide-react';
import api from '../api/client';
import PdfPreviewModal from '../components/PdfPreviewModal';
import { useAuth } from '../context/AuthContext';

export default function BillsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [invoices, setInvoices] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [createdBy, setCreatedBy] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null);

  const load = async () => {
    try {
      const { data } = await api.get('/invoices', { params: { q, status, createdBy, limit: 50 } });
      setInvoices(data.items || []);
    } catch {
      toast.error('Failed to load invoices');
    }
  };

  useEffect(() => {
    load();
  }, [status, createdBy]);

  useEffect(() => {
    if (user?.role === 'admin') {
      api.get('/staff').then((r) => setVendors(r.data.items || [])).catch(() => {});
    }
  }, [user]);

  const handleIssue = async (id) => {
    try {
      await api.post(`/invoices/${id}/issue`);
      toast.success('Invoice issued with sequential FY number');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Issue failed');
    }
  };

  const handleGeneratePdf = async (id) => {
    try {
      const { data } = await api.post(`/pdfs/generate/${id}`);
      setPreviewDoc(data.document);
      load();
    } catch {
      toast.error('PDF generation failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">All Bills &amp; Invoices</h1>
          <p className="text-xs text-slate-500">Search, filter, issue drafts, and generate 4-page A4 PDFs.</p>
        </div>
        <Link to="/bills/new" className="px-4 py-2 bg-[#0f766e] text-white text-sm font-medium rounded-lg">
          + New Bill
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap gap-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search invoice no, customer, PAN..."
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-64"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
          >
            <option value="">All Statuses</option>
            <option value="issued">Issued</option>
            <option value="draft">Draft</option>
          </select>
          {user?.role === 'admin' && (
            <select
              value={createdBy}
              onChange={(e) => setCreatedBy(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            >
              <option value="">All Vendors / Staff</option>
              {vendors.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.name} ({v.role})
                </option>
              ))}
            </select>
          )}
          <button onClick={load} className="px-4 py-2 bg-slate-900 text-white text-sm rounded-lg">
            Filter
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                <th className="pb-2.5">Invoice No</th>
                <th className="pb-2.5">Date</th>
                <th className="pb-2.5">Customer</th>
                <th className="pb-2.5">FX Amount</th>
                <th className="pb-2.5">Total (INR)</th>
                <th className="pb-2.5">Created By</th>
                <th className="pb-2.5">Status</th>
                <th className="pb-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv._id} className="hover:bg-slate-50/70">
                  <td className="py-3 font-medium text-teal-700">{inv.invoiceNumber || 'DRAFT'}</td>
                  <td className="py-3 text-slate-600">{new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</td>
                  <td className="py-3 text-slate-900">
                    <div>{inv.customerSnapshot?.fullName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{inv.customerSnapshot?.panNumber}</div>
                  </td>
                  <td className="py-3 text-slate-700">
                    {inv.currencyCode} {inv.foreignAmount}
                  </td>
                  <td className="py-3 font-semibold text-slate-900">₹{inv.totalInvoiceValue?.toLocaleString('en-IN')}</td>
                  <td className="py-3 text-xs text-slate-700">
                    <div className="font-medium">{inv.createdBy?.name || '—'}</div>
                    <div className="text-[11px] text-slate-400 capitalize">
                      {inv.createdBy?.role || ''} {inv.createdBy?.branchCode ? `• ${inv.createdBy.branchCode}` : ''}
                    </div>
                  </td>
                  <td className="py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        inv.status === 'issued' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td className="py-3 text-right space-x-2">
                    {inv.status === 'draft' && (
                      <button
                        onClick={() => handleIssue(inv._id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Issue
                      </button>
                    )}
                    <button
                      onClick={() => handleGeneratePdf(inv._id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                    >
                      <Printer className="w-3.5 h-3.5" /> 4-Page PDF
                    </button>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                    <FileText className="w-6 h-6 mx-auto mb-1 opacity-50" />
                    No invoices found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {previewDoc && (
        <PdfPreviewModal
          documentId={previewDoc._id}
          fileName={previewDoc.fileName}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
