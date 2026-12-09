import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FileText, Printer, CheckCircle2, Undo2, XCircle, Send, QrCode } from 'lucide-react';
import api from '../api/client';
import PdfPreviewModal from '../components/PdfPreviewModal';
import { useAuth } from '../context/AuthContext';

export default function BillsPage() {
  const { user, can } = useAuth();
  const [branchFilter, setBranchFilter] = useState('');
  const [searchParams] = useSearchParams();
  const [invoices, setInvoices] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [createdBy, setCreatedBy] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [reversing, setReversing] = useState(null); // invoice being reversed
  const [reverseReason, setReverseReason] = useState('');
  const [sending, setSending] = useState(null); // invoice being sent to the customer
  const [sendForm, setSendForm] = useState({ channel: 'email', to: '' });
  const [sendBusy, setSendBusy] = useState(false);
  const [integrations, setIntegrations] = useState(null);

  const openSend = (inv) => {
    setSending(inv);
    setSendForm({ channel: 'email', to: inv.customerSnapshot?.email || '' });
    if (!integrations) api.get('/integrations/status').then((r) => setIntegrations(r.data)).catch(() => {});
  };
  const pickChannel = (channel) =>
    setSendForm({ channel, to: channel === 'email' ? sending.customerSnapshot?.email || '' : sending.customerSnapshot?.mobile || '' });
  const handleSend = async () => {
    setSendBusy(true);
    try {
      await api.post(`/invoices/${sending._id}/send`, sendForm);
      toast.success(`${sending.invoiceNumber} sent by ${sendForm.channel === 'email' ? 'email' : 'WhatsApp'} to ${sendForm.to}`);
      setSending(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Sending failed', { duration: 8000 });
    } finally {
      setSendBusy(false);
    }
  };
  const handleEinvoice = async (inv) => {
    try {
      const { data } = await api.post(`/invoices/${inv._id}/einvoice`);
      if (data.einvoice?.status === 'generated') toast.success(`IRN generated for ${inv.invoiceNumber}`);
      else toast.error(data.einvoice?.error || 'E-invoice failed');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'E-invoice failed');
    }
  };

  const load = async () => {
    try {
      const { data } = await api.get('/invoices', { params: { q, status, createdBy, branchCode: branchFilter, limit: 50 } });
      setInvoices(data.items || []);
    } catch {
      toast.error('Failed to load invoices');
    }
  };

  useEffect(() => {
    load();
  }, [status, createdBy, branchFilter]);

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

  const handleReverse = async () => {
    if (reverseReason.trim().length < 3) return toast.error('Give a reason for the reversal');
    try {
      await api.post(`/invoices/${reversing._id}/reverse`, { reason: reverseReason.trim() });
      toast.success(`${reversing.invoiceNumber} reversed and stock restored`);
      setReversing(null);
      setReverseReason('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reversal failed');
    }
  };

  const handleCancelDraft = async (id) => {
    try {
      await api.post(`/invoices/${id}/cancel`);
      toast.success('Draft cancelled');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Cancel failed');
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
            <option value="reversed">Reversed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          {can('reports.consolidated') && (
            <input
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value.toUpperCase())}
              placeholder="All branches"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-36"
            />
          )}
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
                <th className="pb-2.5">Type</th>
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
                  <td className="py-3 text-xs text-slate-700">
                    <div className="font-medium">{inv.transactionType === 'Purchase' ? 'Buy' : 'Sell'}</div>
                    <div className="text-[11px] text-slate-400">{inv.branchCode}</div>
                  </td>
                  <td className="py-3 text-slate-700">
                    {(inv.items?.length ? inv.items : [{ currency: inv.currencyCode, peAmount: inv.foreignAmount }]).map((it, i) => (
                      <div key={i} className="text-xs">
                        {it.currency} {it.peAmount}
                        {it.instrument && it.instrument !== 'CN' && <span className="text-slate-400"> ({it.instrument})</span>}
                      </div>
                    ))}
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
                        {
                          issued: 'bg-emerald-50 text-emerald-700',
                          draft: 'bg-amber-50 text-amber-700',
                          reversed: 'bg-rose-50 text-rose-700',
                          cancelled: 'bg-slate-100 text-slate-500'
                        }[inv.status] || 'bg-slate-100 text-slate-600'
                      }`}
                      title={inv.reversal?.reason ? `Reversed: ${inv.reversal.reason}` : ''}
                    >
                      {inv.status}
                    </span>
                    {inv.einvoice?.status && inv.einvoice.status !== 'not_applicable' && (
                      <div
                        className={`mt-1 inline-flex items-center gap-1 text-[11px] ${
                          inv.einvoice.status === 'generated' ? 'text-emerald-700' : inv.einvoice.status === 'failed' || inv.einvoice.status === 'cancel_window_passed' ? 'text-rose-700' : 'text-slate-500'
                        }`}
                        title={inv.einvoice.irn ? `IRN ${inv.einvoice.irn}${inv.einvoice.error ? `\n${inv.einvoice.error}` : ''}` : inv.einvoice.error}
                      >
                        <QrCode className="w-3 h-3" />
                        {{ generated: `IRN${inv.einvoice.mode === 'sandbox' ? ' (sandbox)' : ''}`, failed: 'IRN failed', cancelled: 'IRN cancelled', cancel_window_passed: 'Credit note needed', pending: 'IRN pending' }[inv.einvoice.status]}
                      </div>
                    )}
                    {inv.deliveries?.length > 0 && (
                      <div className="text-[11px] text-slate-500" title={inv.deliveries.map((d) => `${new Date(d.at).toLocaleString('en-IN')} ${d.channel} → ${d.to}: ${d.status}${d.error ? ` (${d.error})` : ''}`).join('\n')}>
                        Sent {inv.deliveries.filter((d) => d.status === 'sent').length}×
                      </div>
                    )}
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
                    {inv.status === 'draft' && (
                      <button
                        onClick={() => handleCancelDraft(inv._id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:underline"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                    {inv.status === 'issued' && can('invoice.reverse', inv.branchCode) && (
                      <button
                        onClick={() => setReversing(inv)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline"
                      >
                        <Undo2 className="w-3.5 h-3.5" /> Reverse
                      </button>
                    )}
                    {inv.status === 'issued' && inv.customerSnapshot?.gstinUin && inv.einvoice?.status !== 'generated' && (
                      <button onClick={() => handleEinvoice(inv)} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline">
                        <QrCode className="w-3.5 h-3.5" /> {inv.einvoice?.status === 'failed' ? 'Retry IRN' : 'Get IRN'}
                      </button>
                    )}
                    {inv.status === 'issued' && (
                      <button onClick={() => openSend(inv)} className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline">
                        <Send className="w-3.5 h-3.5" /> Send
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
                  <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                    <FileText className="w-6 h-6 mx-auto mb-1 opacity-50" />
                    No invoices found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {sending && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Send {sending.invoiceNumber} to {sending.customerSnapshot?.fullName}</h2>
            <div className="flex gap-2">
              {[['email', 'Email'], ['whatsapp', 'WhatsApp']].map(([k, label]) => (
                <button key={k} type="button" onClick={() => pickChannel(k)}
                  className={`flex-1 px-3 py-1.5 text-sm rounded-lg border ${sendForm.channel === k ? 'border-teal-600 bg-teal-50 text-teal-800 font-medium' : 'border-slate-200 text-slate-600'}`}>
                  {label}
                </button>
              ))}
            </div>
            <input
              value={sendForm.to}
              onChange={(e) => setSendForm((f) => ({ ...f, to: e.target.value }))}
              placeholder={sendForm.channel === 'email' ? 'customer@example.com' : 'Mobile with country code, e.g. +91 98765 43210'}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            {integrations && !integrations[sendForm.channel]?.configured && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                {sendForm.channel === 'email' ? 'Email' : 'WhatsApp'} is not set up on the server yet. Your administrator needs to add:{' '}
                <span className="font-mono">{integrations[sendForm.channel].missing.join(', ')}</span>
              </p>
            )}
            <p className="text-[11px] text-slate-500">The 4-page PDF is generated fresh and attached. Every send is logged on the bill.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSending(null)} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg">Close</button>
              <button onClick={handleSend} disabled={sendBusy || !sendForm.to.trim()} className="px-3 py-1.5 text-sm bg-[#0f766e] text-white rounded-lg disabled:opacity-60">
                {sendBusy ? 'Sending…' : 'Send bill'}
              </button>
            </div>
          </div>
        </div>
      )}

      {reversing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 w-full max-w-md space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Reverse {reversing.invoiceNumber}</h2>
            <p className="text-xs text-slate-500">
              The bill keeps its number and is marked reversed. Its currency goes back into (or out of) stock through
              contra entries, so the audit trail stays complete.
            </p>
            <input
              autoFocus
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleReverse()}
              placeholder="Reason (required)"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => { setReversing(null); setReverseReason(''); }} className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg">
                Keep bill
              </button>
              <button onClick={handleReverse} className="px-3 py-1.5 text-sm bg-rose-600 text-white rounded-lg">
                Reverse bill
              </button>
            </div>
          </div>
        </div>
      )}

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
