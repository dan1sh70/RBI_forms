import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Send } from 'lucide-react';
import api from '../api/client';
import { MOBILE_INPUT_PROPS, onlyMobileDigits } from '../utils/billSpeed';
import CurrencyOptions from '../components/CurrencyOptions';
import SignaturePad from '../components/SignaturePad';
import PdfPreviewModal from '../components/PdfPreviewModal';

const AIRWAYS_LIST = [
  'AIR INDIA', 'INDIGO', 'EMIRATES', 'QATAR AIRWAYS', 'ETIHAD AIRWAYS',
  'LUFTHANSA', 'BRITISH AIRWAYS', 'SINGAPORE AIRLINES', 'AIR ARABIA', 'OTHER'
];

export default function FormA2Page() {
  const [panInput, setPanInput] = useState('');
  const [customer, setCustomer] = useState(null);
  const [currencies, setCurrencies] = useState([]);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [foreignAmount, setForeignAmount] = useState(1000);
  const [exchangeRate, setExchangeRate] = useState(86.45);
  const [countryToVisit, setCountryToVisit] = useState('USA');
  const [purposeCode, setPurposeCode] = useState('');
  const [formA2, setFormA2] = useState({
    durationDays: '',
    airways: '',
    airlineTicketNo: '',
    pnrNo: '',
    dateOfTravel: '',
    remitterName: '',
    relationship: 'SELF',
    beneficiaryName: '',
    beneficiaryAddress: '',
    bankName: '',
    bankAddress: '',
    accountIbanNo: '',
    swiftOrSort: '',
    transitCode: '',
    bsbCode: '',
    underLrs: 'Yes'
  });
  const [customerSignature, setCustomerSignature] = useState('');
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
    if (!customer?.fullName || !customer?.panNumber || !customer?.residentialAddress) {
      return toast.error('Complete customer Name, PAN and Address');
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
        countryToVisit,
        issueImmediately: true,
        formA2: { ...formA2, purposeCode },
        signatures: { customerSignature }
      });
      const pdfRes = await api.post(`/pdfs/generate/${invRes.data.invoice._id}`, { selectedForms: ['page2'] });
      toast.success('Generated Form A2 PDF (Page 2)');
      setPreviewDoc(pdfRes.data.document);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate Form A2');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleGenerate} className="max-w-4xl space-y-5">
      <div>
        <h1 className="page-title">Page 2 — Form A2</h1>
        <p className="text-xs text-slate-500">Application cum Declaration — fill only Form A2 applicant &amp; remittance details.</p>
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
            <input required placeholder="Applicant Name *" value={customer.fullName || ''} onChange={(e) => setCustomer({ ...customer, fullName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
            <input {...MOBILE_INPUT_PROPS} placeholder="Mobile (optional, 10 digits)" value={customer.mobile || ''} onChange={(e) => setCustomer({ ...customer, mobile: onlyMobileDigits(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input placeholder="Passport No" value={customer.passportNumber || ''} onChange={(e) => setCustomer({ ...customer, passportNumber: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
            <input required placeholder="Address *" value={customer.residentialAddress || ''} onChange={(e) => setCustomer({ ...customer, residentialAddress: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <select value={currencyCode} onChange={(e) => { setCurrencyCode(e.target.value); const c = currencies.find((x) => x.code === e.target.value); if (c) setExchangeRate(c.exchangeRate); }} className="px-3 py-2 border border-slate-200 rounded-lg">
          <CurrencyOptions currencies={currencies} />
        </select>
        <input type="number" step="0.01" placeholder="Foreign Amount" value={foreignAmount} onChange={(e) => setForeignAmount(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <input placeholder="Country of Visit" value={countryToVisit} onChange={(e) => setCountryToVisit(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Duration (Days)" value={formA2.durationDays} onChange={(e) => setFormA2({ ...formA2, durationDays: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <select value={formA2.airways} onChange={(e) => setFormA2({ ...formA2, airways: e.target.value, airlineTicketNo: e.target.value ? `${e.target.value} - ` : '' })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase">
          <option value="">Select Airways</option>
          {AIRWAYS_LIST.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <input placeholder="Airline / Ticket No" value={formA2.airlineTicketNo} onChange={(e) => setFormA2({ ...formA2, airlineTicketNo: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="PNR No" aria-label="PNR No" maxLength={10} value={formA2.pnrNo} onChange={(e) => setFormA2({ ...formA2, pnrNo: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase" />
        <input placeholder="Date of Travel" value={formA2.dateOfTravel} onChange={(e) => setFormA2({ ...formA2, dateOfTravel: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
        <input placeholder="Remitter Name" value={formA2.remitterName} onChange={(e) => setFormA2({ ...formA2, remitterName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Relationship (e.g. SELF)" value={formA2.relationship} onChange={(e) => setFormA2({ ...formA2, relationship: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Beneficiary Name" value={formA2.beneficiaryName} onChange={(e) => setFormA2({ ...formA2, beneficiaryName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Beneficiary Address" value={formA2.beneficiaryAddress} onChange={(e) => setFormA2({ ...formA2, beneficiaryAddress: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Beneficiary Bank" value={formA2.bankName} onChange={(e) => setFormA2({ ...formA2, bankName: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Beneficiary Bank Address" value={formA2.bankAddress} onChange={(e) => setFormA2({ ...formA2, bankAddress: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Account / IBAN No" value={formA2.accountIbanNo} onChange={(e) => setFormA2({ ...formA2, accountIbanNo: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="SWIFT / Sort Code" value={formA2.swiftOrSort} onChange={(e) => setFormA2({ ...formA2, swiftOrSort: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="Transit Code" value={formA2.transitCode} onChange={(e) => setFormA2({ ...formA2, transitCode: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <input placeholder="BSB Code" value={formA2.bsbCode} onChange={(e) => setFormA2({ ...formA2, bsbCode: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        <select value={formA2.underLrs} onChange={(e) => setFormA2({ ...formA2, underLrs: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg">
          <option value="Yes">Under LRS: Yes</option>
          <option value="No">Under LRS: No</option>
        </select>
        <select required value={purposeCode} onChange={(e) => setPurposeCode(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg">
          <option value="">Select purpose *</option>
          <option value="S0301">S0301 — Business Travel</option>
          <option value="S0303">S0303 — Pilgrimage</option>
          <option value="S0304">S0304 — Medical Treatment</option>
          <option value="S0305">S0305 — Education</option>
          <option value="S0306">S0306 — Other / Leisure Travel</option>
        </select>
      </div>

      <div className="max-w-md">
        <SignaturePad label="Customer Signature" value={customerSignature} onChange={setCustomerSignature} />
      </div>

      <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f766e] text-white text-sm font-medium rounded-lg disabled:opacity-60">
        <Send className="w-4 h-4" /> {submitting ? 'Generating...' : 'Generate Form A2 PDF (Page 2)'}
      </button>

      {previewDoc && <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />}
    </form>
  );
}
