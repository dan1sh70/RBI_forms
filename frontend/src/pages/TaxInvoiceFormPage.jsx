import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Send } from 'lucide-react';
import api from '../api/client';
import { MOBILE_INPUT_PROPS, onlyMobileDigits } from '../utils/billSpeed';
import CurrencyOptions from '../components/CurrencyOptions';
import SignaturePad from '../components/SignaturePad';
import PdfPreviewModal from '../components/PdfPreviewModal';

const INDIAN_STATES = [
  'ANDHRA PRADESH (37)', 'DELHI (07)', 'GOA (30)', 'GUJARAT (24)', 'HARYANA (06)',
  'KARNATAKA (29)', 'KERALA (32)', 'MAHARASHTRA (27)', 'PUNJAB (03)', 'RAJASTHAN (08)',
  'TAMIL NADU (33)', 'TELANGANA (36)', 'UTTAR PRADESH (09)', 'WEST BENGAL (19)'
];

export default function TaxInvoiceFormPage() {
  const [panInput, setPanInput] = useState('');
  const [customer, setCustomer] = useState(null);
  const [currencies, setCurrencies] = useState([]);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [foreignAmount, setForeignAmount] = useState(1000);
  const [exchangeRate, setExchangeRate] = useState(86.45);
  const [transactionType, setTransactionType] = useState('Sale');
  const [placeOfSupply, setPlaceOfSupply] = useState('MAHARASHTRA (27)');
  const [manualBillRef, setManualBillRef] = useState('');
  const [countryToVisit, setCountryToVisit] = useState('USA');
  const [purposeOfVisit, setPurposeOfVisit] = useState('LEISURE TRAVEL');
  const [paidByName, setPaidByName] = useState('');
  const [paidByPan, setPaidByPan] = useState('');
  const [customerSignature, setCustomerSignature] = useState('');
  const [authorisedSignatory, setAuthorisedSignatory] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  useEffect(() => {
    api.get('/currencies').then((r) => {
      const items = (r.data.items || []).filter((c) => c.isActive !== false);
      setCurrencies(items);
      const start = items.find((c) => c.code === 'USD') || items[0];
      if (start) {
        setCurrencyCode(start.code);
        setExchangeRate(start.exchangeRate);
      }
    });
  }, []);

  const handlePanLookup = async () => {
    const pan = panInput.trim().toUpperCase();
    if (!pan) return toast.error('Enter PAN');
    try {
      const { data } = await api.get(`/customers/pan/${pan}`);
      if (data.found) {
        setCustomer(data.customer);
        toast.success(`Loaded ${data.customer.fullName}`);
      } else {
        setCustomer({ fullName: '', panNumber: pan, mobile: '', email: '', residentialAddress: '', passportNumber: '', nationality: 'INDIAN' });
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
        currencyCode,
        foreignAmount: Number(foreignAmount),
        exchangeRate: Number(exchangeRate),
        transactionType,
        placeOfSupply,
        manualBillRef,
        countryToVisit,
        purposeOfVisit,
        paidByName: paidByName || customer.fullName,
        paidByPan: paidByPan || customer.panNumber,
        issueImmediately: true,
        signatures: { customerSignature, authorisedSignatory }
      });
      const pdfRes = await api.post(`/pdfs/generate/${invRes.data.invoice._id}`, { selectedForms: ['page1'] });
      toast.success(`Generated Tax Invoice ${invRes.data.invoice.invoiceNumber}`);
      setPreviewDoc(pdfRes.data.document);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate Tax Invoice');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleGenerate} className="max-w-4xl space-y-5">
      <div>
        <h1 className="page-title">Page 1 — Tax Invoice / Cash Memo</h1>
        <p className="text-xs text-slate-500">Generate only Page 1 (Tax Invoice &amp; TCS Annexure) without extra form fields.</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex gap-2">
          <input value={panInput} onChange={(e) => setPanInput(e.target.value.toUpperCase())} maxLength={10} placeholder="Enter PAN (e.g. ABCDE1234F)" className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase" />
          <button type="button" onClick={handlePanLookup} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm rounded-lg">
            <Search className="w-4 h-4" /> Lookup PAN
          </button>
        </div>
        {customer && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2">
            <input required placeholder="PAX / Customer Name *" value={customer.fullName || ''} onChange={(e) => setCustomer({ ...customer, fullName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
            <input required {...MOBILE_INPUT_PROPS} placeholder="Mobile * (10 digits)" value={customer.mobile || ''} onChange={(e) => setCustomer({ ...customer, mobile: onlyMobileDigits(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input placeholder="Passport No" value={customer.passportNumber || ''} onChange={(e) => setCustomer({ ...customer, passportNumber: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
            <input required placeholder="Address *" value={customer.residentialAddress || ''} onChange={(e) => setCustomer({ ...customer, residentialAddress: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <select value={transactionType} onChange={(e) => setTransactionType(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
          <option value="Sale">Sale</option>
          <option value="Purchase">Purchase</option>
        </select>
        <select value={currencyCode} onChange={(e) => { setCurrencyCode(e.target.value); const c = currencies.find((x) => x.code === e.target.value); if (c) setExchangeRate(c.exchangeRate); }} className="px-3 py-2 border border-slate-200 rounded-lg">
          <CurrencyOptions currencies={currencies} withName />
        </select>
        <input type="number" step="0.01" placeholder="Foreign Amount" value={foreignAmount} onChange={(e) => setForeignAmount(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <input type="number" step="0.01" placeholder="Exchange Rate" value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <select value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg uppercase">
          {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input placeholder="Manual Bill Ref" value={manualBillRef} onChange={(e) => setManualBillRef(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Country to Visit" value={countryToVisit} onChange={(e) => setCountryToVisit(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Purpose of Visit" value={purposeOfVisit} onChange={(e) => setPurposeOfVisit(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Paid By Name" value={paidByName} onChange={(e) => setPaidByName(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Paid By PAN" maxLength={10} value={paidByPan} onChange={(e) => setPaidByPan(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <SignaturePad label="Customer Signature" value={customerSignature} onChange={setCustomerSignature} />
        <SignaturePad label="Authorised Signatory" value={authorisedSignatory} onChange={setAuthorisedSignatory} />
      </div>

      <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f766e] text-white text-sm font-medium rounded-lg disabled:opacity-60">
        <Send className="w-4 h-4" /> {submitting ? 'Generating...' : 'Generate Tax Invoice PDF (Page 1)'}
      </button>

      {previewDoc && <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />}
    </form>
  );
}
