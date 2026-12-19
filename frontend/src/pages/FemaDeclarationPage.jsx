import { useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Send } from 'lucide-react';
import api from '../api/client';
import { MOBILE_INPUT_PROPS, onlyMobileDigits } from '../utils/billSpeed';
import SignaturePad from '../components/SignaturePad';
import PdfPreviewModal from '../components/PdfPreviewModal';

export default function FemaDeclarationPage() {
  const [panInput, setPanInput] = useState('');
  const [customer, setCustomer] = useState(null);
  const [paymentDetails, setPaymentDetails] = useState({
    cash: '',
    remitterPan: '',
    chequeDdNo: '',
    bankNameBranch: '',
    dated: '',
    drawnOn: '',
    cardNo: '',
    cardHolderName: '',
    bankTransferFrom: ''
  });
  const [ffmcOfficialNameDesignation, setFfmcOfficialNameDesignation] = useState('');
  const [ffmcPlace, setFfmcPlace] = useState('MUMBAI');
  const [customerSignature, setCustomerSignature] = useState('');
  const [ffmcOfficialSignature, setFfmcOfficialSignature] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  const handlePanLookup = async () => {
    const pan = panInput.trim().toUpperCase();
    if (!pan) return toast.error('Enter PAN');
    try {
      const { data } = await api.get(`/customers/pan/${pan}`);
      if (data.found) {
        setCustomer(data.customer);
        setPaymentDetails((p) => ({ ...p, remitterPan: data.customer.panNumber }));
        toast.success(`Loaded ${data.customer.fullName}`);
      } else {
        setCustomer({ fullName: '', panNumber: pan, mobile: '', residentialAddress: '' });
        setPaymentDetails((p) => ({ ...p, remitterPan: pan }));
        toast('New customer — fill details below');
      }
    } catch {
      toast.error('PAN lookup failed');
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!customer?.fullName || !customer?.panNumber || !customer?.mobile || !customer?.residentialAddress) {
      return toast.error('Complete customer Name, PAN, Mobile, and Address');
    }
    setSubmitting(true);
    try {
      let customerId = customer._id;
      if (!customerId) {
        const cRes = await api.post('/customers', customer);
        customerId = cRes.data.customer._id;
      }
      const invRes = await api.post('/invoices', {
        customerId,
        currencyCode: 'USD',
        foreignAmount: 1000,
        exchangeRate: 86.45,
        issueImmediately: true,
        femaDeclaration: {
          paymentDetails,
          ffmcOfficialNameDesignation,
          ffmcPlace
        },
        signatures: {
          customerSignature,
          ffmcOfficialSignature
        }
      });
      const pdfRes = await api.post(`/pdfs/generate/${invRes.data.invoice._id}`, { selectedForms: ['page4'] });
      toast.success('Generated FEMA Declaration PDF (Page 4)');
      setPreviewDoc(pdfRes.data.document);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate FEMA Declaration');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleGenerate} className="max-w-4xl space-y-5">
      <div>
        <h1 className="page-title">Page 4 — FEMA Declaration u/s 10(5)</h1>
        <p className="text-xs text-slate-500">Fill only FEMA payment details, FFMC certificate, and signatures.</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex gap-2">
          <input value={panInput} onChange={(e) => setPanInput(e.target.value.toUpperCase())} maxLength={10} placeholder="Enter PAN (e.g. ABCDE1234F)" className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase" />
          <button type="button" onClick={handlePanLookup} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm rounded-lg">
            <Search className="w-4 h-4" /> Lookup PAN
          </button>
        </div>
        {customer && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm pt-2">
            <input required placeholder="Customer Name *" value={customer.fullName || ''} onChange={(e) => setCustomer({ ...customer, fullName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
            <input required {...MOBILE_INPUT_PROPS} placeholder="Mobile * (10 digits)" value={customer.mobile || ''} onChange={(e) => setCustomer({ ...customer, mobile: onlyMobileDigits(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input required placeholder="Address *" value={customer.residentialAddress || ''} onChange={(e) => setCustomer({ ...customer, residentialAddress: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <input placeholder="a) Cash" value={paymentDetails.cash} onChange={(e) => setPaymentDetails({ ...paymentDetails, cash: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="PAN No (Remitter)" value={paymentDetails.remitterPan} onChange={(e) => setPaymentDetails({ ...paymentDetails, remitterPan: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
        <input placeholder="b) Cheque / DD No" value={paymentDetails.chequeDdNo} onChange={(e) => setPaymentDetails({ ...paymentDetails, chequeDdNo: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Bank Name & Branch" value={paymentDetails.bankNameBranch} onChange={(e) => setPaymentDetails({ ...paymentDetails, bankNameBranch: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Dated" value={paymentDetails.dated} onChange={(e) => setPaymentDetails({ ...paymentDetails, dated: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <input placeholder="Drawn On" value={paymentDetails.drawnOn} onChange={(e) => setPaymentDetails({ ...paymentDetails, drawnOn: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="c) Credit/Debit Card No" value={paymentDetails.cardNo} onChange={(e) => setPaymentDetails({ ...paymentDetails, cardNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <input placeholder="Name of Card Holder" value={paymentDetails.cardHolderName} onChange={(e) => setPaymentDetails({ ...paymentDetails, cardHolderName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="d) Bank Transfer From A/C" value={paymentDetails.bankTransferFrom} onChange={(e) => setPaymentDetails({ ...paymentDetails, bankTransferFrom: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="FFMC Official Name & Designation" value={ffmcOfficialNameDesignation} onChange={(e) => setFfmcOfficialNameDesignation(e.target.value.toUpperCase())} className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="FFMC Place" value={ffmcPlace} onChange={(e) => setFfmcPlace(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SignaturePad label="Customer Signature" value={customerSignature} onChange={setCustomerSignature} />
        <SignaturePad label="FFMC Official Signature" value={ffmcOfficialSignature} onChange={setFfmcOfficialSignature} />
      </div>

      <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f766e] text-white text-sm font-medium rounded-lg disabled:opacity-60">
        <Send className="w-4 h-4" /> {submitting ? 'Generating...' : 'Generate FEMA Declaration PDF (Page 4)'}
      </button>

      {previewDoc && <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />}
    </form>
  );
}
