import { useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Send } from 'lucide-react';
import api from '../api/client';
import { MOBILE_INPUT_PROPS, onlyMobileDigits } from '../utils/billSpeed';
import PdfPreviewModal from '../components/PdfPreviewModal';

export default function AnnexureFormPage() {
  const [panInput, setPanInput] = useState('');
  const [customer, setCustomer] = useState(null);
  const [currencyNotes, setCurrencyNotes] = useState('');
  const [travelCard, setTravelCard] = useState('');
  const [hospitalNameAddress, setHospitalNameAddress] = useState('');
  const [othersSpecify, setOthersSpecify] = useState('');
  const [checks, setChecks] = useState({
    leisureTravel: true,
    higherStudies: false,
    employment: false,
    emigration: false,
    medicalTreatment: false,
    filmShooting: false,
    crewWages: false,
    others: false
  });
  const [submitting, setSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  const handlePanLookup = async () => {
    const pan = panInput.trim().toUpperCase();
    if (!pan) return toast.error('Enter PAN');
    try {
      const { data } = await api.get(`/customers/pan/${pan}`);
      if (data.found) {
        setCustomer(data.customer);
        toast.success(`Loaded ${data.customer.fullName}`);
      } else {
        setCustomer({ fullName: '', panNumber: pan, mobile: '', residentialAddress: '' });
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
        annexure: {
          currencyNotes,
          travelCard,
          hospitalNameAddress,
          purposeCheckboxes: { ...checks, othersSpecify }
        }
      });
      const pdfRes = await api.post(`/pdfs/generate/${invRes.data.invoice._id}`, { selectedForms: ['page3'] });
      toast.success('Generated Annexure PDF (Page 3)');
      setPreviewDoc(pdfRes.data.document);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate Annexure');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleGenerate} className="max-w-4xl space-y-5">
      <div>
        <h1 className="page-title">Page 3 — Annexure (Purpose Codes)</h1>
        <p className="text-xs text-slate-500">Select purpose of travel checkboxes, currency notes, and travel card details.</p>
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

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input placeholder="a) Currency Notes (Specify currency & Amount)" value={currencyNotes} onChange={(e) => setCurrencyNotes(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
          <input placeholder="b) Travel Card (Specify currency & Amount)" value={travelCard} onChange={(e) => setTravelCard(e.target.value.toUpperCase())} className="px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
          {[
            ['leisureTravel', 'Leisure Travel'],
            ['higherStudies', 'Higher Studies'],
            ['employment', 'Employment*'],
            ['emigration', 'Emigration*'],
            ['medicalTreatment', 'Medical Treatment'],
            ['filmShooting', 'Film Shooting'],
            ['crewWages', 'Crew Wages'],
            ['others', 'Others']
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={checks[key]} onChange={(e) => setChecks({ ...checks, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>

        {checks.others && (
          <input placeholder="Specify Other Purpose" value={othersSpecify} onChange={(e) => setOthersSpecify(e.target.value.toUpperCase())} className="w-full px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        )}
        {checks.medicalTreatment && (
          <input placeholder="Hospital Name & Address (for Medical Treatment)" value={hospitalNameAddress} onChange={(e) => setHospitalNameAddress(e.target.value.toUpperCase())} className="w-full px-3 py-2 border border-slate-200 rounded-lg uppercase" />
        )}
      </div>

      <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f766e] text-white text-sm font-medium rounded-lg disabled:opacity-60">
        <Send className="w-4 h-4" /> {submitting ? 'Generating...' : 'Generate Annexure PDF (Page 3)'}
      </button>

      {previewDoc && <PdfPreviewModal documentId={previewDoc._id} fileName={previewDoc.fileName} onClose={() => setPreviewDoc(null)} />}
    </form>
  );
}
