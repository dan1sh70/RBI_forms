import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, FileCheck2, Save, Send } from 'lucide-react';
import api from '../api/client';
import SignaturePad from '../components/SignaturePad';
import PdfPreviewModal from '../components/PdfPreviewModal';

export default function CreateBillPage() {
  const [panInput, setPanInput] = useState('');
  const [customer, setCustomer] = useState(null);
  const [currencies, setCurrencies] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [selectedTaxCodes, setSelectedTaxCodes] = useState([]);

  const [currencyCode, setCurrencyCode] = useState('USD');
  const [foreignAmount, setForeignAmount] = useState(1000);
  const [exchangeRate, setExchangeRate] = useState(86.45);
  const [transactionType, setTransactionType] = useState('Sale');
  const [countryToVisit, setCountryToVisit] = useState('USA');
  const [purposeOfVisit, setPurposeOfVisit] = useState('Leisure Travel');
  const [purposeCode, setPurposeCode] = useState('S0306');
  const [manualBillRef, setManualBillRef] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [descriptionOfService, setDescriptionOfService] = useState('Foreign Exchange Services');
  const [paidByName, setPaidByName] = useState('');
  const [paidByPan, setPaidByPan] = useState('');

  const [formA2, setFormA2] = useState({
    durationDays: '',
    airlineTicketNo: '',
    dateOfTravel: '',
    remitterName: '',
    relationship: 'Self',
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

  const [annexure, setAnnexure] = useState({
    currencyNotes: '',
    travelCard: '',
    hospitalNameAddress: '',
    othersSpecify: ''
  });

  const [femaPayment, setFemaPayment] = useState({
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

  const [customerSignature, setCustomerSignature] = useState('');
  const [authorisedSignatory, setAuthorisedSignatory] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [selectedForms, setSelectedForms] = useState(['page1', 'page2', 'page3', 'page4']);

  const formOptions = [
    { id: 'page1', label: 'Page 1 — Tax Invoice / Cash Memo' },
    { id: 'page2', label: 'Page 2 — Form A2' },
    { id: 'page3', label: 'Page 3 — Annexure (Purpose Codes)' },
    { id: 'page4', label: 'Page 4 — FEMA Declaration u/s 10(5)' }
  ];

  useEffect(() => {
    Promise.all([api.get('/currencies'), api.get('/taxes')]).then(([cRes, tRes]) => {
      const curr = cRes.data.items || [];
      setCurrencies(curr);
      if (curr.length > 0) {
        setCurrencyCode(curr[0].code);
        setExchangeRate(curr[0].exchangeRate);
      }
      const tx = (tRes.data.items || []).filter((t) => t.isActive);
      setTaxes(tx);
      setSelectedTaxCodes(tx.filter((t) => t.applicability === 'all').map((t) => t.code));
    });
  }, []);

  const handlePanLookup = async () => {
    const pan = panInput.trim().toUpperCase();
    if (!pan) return toast.error('Enter a PAN number');
    try {
      const { data } = await api.get(`/customers/pan/${pan}`);
      if (data.found) {
        setCustomer(data.customer);
        toast.success(`Loaded customer: ${data.customer.fullName}`);
      } else {
        setCustomer({
          fullName: '',
          panNumber: pan,
          mobile: '',
          email: '',
          residentialAddress: '',
          nationality: 'Indian',
          passportNumber: ''
        });
        toast('PAN not found. Fill in new customer details below.');
      }
    } catch {
      toast.error('PAN lookup failed');
    }
  };

  const handleCurrencyChange = (code) => {
    setCurrencyCode(code);
    const found = currencies.find((c) => c.code === code);
    if (found) setExchangeRate(found.exchangeRate);
  };

  const baseAmount = Number((Number(foreignAmount || 0) * Number(exchangeRate || 0)).toFixed(2));
  const taxTotal = taxes
    .filter((t) => selectedTaxCodes.includes(t.code))
    .reduce((sum, t) => sum + Number(((baseAmount * t.percentage) / 100).toFixed(2)), 0);
  const grandTotal = Math.round(baseAmount + taxTotal);

  const handleCreateAndGenerate = async (issueImmediately = true) => {
    if (!customer?.fullName || !customer?.panNumber || !customer?.mobile || !customer?.residentialAddress) {
      return toast.error('Please complete required customer details (Name, PAN, Mobile, Address)');
    }
    setSubmitting(true);
    try {
      let customerId = customer._id;
      if (!customerId) {
        const cRes = await api.post('/customers', customer);
        customerId = cRes.data.customer._id;
      } else {
        await api.put(`/customers/${customerId}`, customer);
      }

      const invRes = await api.post('/invoices', {
        customerId,
        currencyCode,
        foreignAmount: Number(foreignAmount),
        exchangeRate: Number(exchangeRate),
        transactionType,
        selectedTaxCodes,
        countryToVisit,
        purposeOfVisit,
        manualBillRef,
        placeOfSupply,
        descriptionOfService,
        paidByName: paidByName || customer.fullName,
        paidByPan: paidByPan || customer.panNumber,
        issueImmediately,
        formA2: {
          ...formA2,
          purposeCode,
          purposeDescription: purposeOfVisit
        },
        annexure: {
          currencyNotes: annexure.currencyNotes,
          travelCard: annexure.travelCard,
          hospitalNameAddress: annexure.hospitalNameAddress,
          purposeCheckboxes: {
            leisureTravel: purposeCode === 'S0306',
            higherStudies: purposeCode === 'S0305',
            medicalTreatment: purposeCode === 'S0304',
            filmShooting: purposeCode === 'S1101',
            others: Boolean(annexure.othersSpecify),
            othersSpecify: annexure.othersSpecify
          }
        },
        femaDeclaration: {
          paymentDetails: femaPayment
        },
        signatures: {
          customerSignature,
          authorisedSignatory
        }
      });

      const invoice = invRes.data.invoice;
      const pdfRes = await api.post(`/pdfs/generate/${invoice._id}`, { selectedForms });
      toast.success(issueImmediately ? `Issued ${invoice.invoiceNumber} & generated ${selectedForms.length}-page PDF` : 'Saved draft & generated preview PDF');
      setPreviewDoc(pdfRes.data.document);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create bill');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Create New Bill</h1>
        <p className="text-xs text-slate-500">PAN lookup, forex calculation, RBI Form A2 / FEMA declarations, and 4-page A4 PDF generation.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          {/* Step 1: PAN Lookup */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">1. Customer &amp; Internal PAN Lookup</h2>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={10}
                value={panInput}
                onChange={(e) => setPanInput(e.target.value.toUpperCase())}
                placeholder="Enter 10-char PAN (e.g. ABCDE1234F)"
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase"
              />
              <button
                type="button"
                onClick={handlePanLookup}
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800"
              >
                <Search className="w-4 h-4" />
                Lookup PAN
              </button>
            </div>

            {customer && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-sm">
                <input
                  placeholder="Full Name *"
                  value={customer.fullName || ''}
                  onChange={(e) => setCustomer({ ...customer, fullName: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  placeholder="Mobile *"
                  value={customer.mobile || ''}
                  onChange={(e) => setCustomer({ ...customer, mobile: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  placeholder="Email"
                  value={customer.email || ''}
                  onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  placeholder="Passport Number"
                  value={customer.passportNumber || ''}
                  onChange={(e) => setCustomer({ ...customer, passportNumber: e.target.value.toUpperCase() })}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono uppercase"
                />
                <input
                  placeholder="Residential Address *"
                  value={customer.residentialAddress || ''}
                  onChange={(e) => setCustomer({ ...customer, residentialAddress: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  placeholder="Passport Place of Issue"
                  value={customer.passportPlaceOfIssue || ''}
                  onChange={(e) => setCustomer({ ...customer, passportPlaceOfIssue: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  placeholder="Nationality"
                  value={customer.nationality || 'Indian'}
                  onChange={(e) => setCustomer({ ...customer, nationality: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Passport Issue Date</label>
                  <input
                    type="date"
                    value={customer.passportIssueDate ? customer.passportIssueDate.slice(0, 10) : ''}
                    onChange={(e) => setCustomer({ ...customer, passportIssueDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Passport Expiry Date</label>
                  <input
                    type="date"
                    value={customer.passportExpiryDate ? customer.passportExpiryDate.slice(0, 10) : ''}
                    onChange={(e) => setCustomer({ ...customer, passportExpiryDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Forex & RBI Details */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">2. Foreign Exchange &amp; Form A2 Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Transaction Type</label>
                <select
                  value={transactionType}
                  onChange={(e) => setTransactionType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="Sale">Sale</option>
                  <option value="Purchase">Purchase</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Currency</label>
                <select
                  value={currencyCode}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  {currencies.map((c) => (
                    <option key={c._id} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Foreign Amount</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={foreignAmount}
                  onChange={(e) => setForeignAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Exchange Rate (INR)</label>
                <input
                  type="number"
                  step="0.01"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Country of Visit</label>
                <input
                  value={countryToVisit}
                  onChange={(e) => setCountryToVisit(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">RBI Purpose Code</label>
                <select
                  value={purposeCode}
                  onChange={(e) => setPurposeCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                >
                  <option value="S0301">S0301 — Business Travel</option>
                  <option value="S0303">S0303 — Pilgrimage</option>
                  <option value="S0304">S0304 — Medical Treatment</option>
                  <option value="S0305">S0305 — Education</option>
                  <option value="S0306">S0306 — Other / Leisure Travel</option>
                  <option value="S1101">S1101 — Film Shooting</option>
                </select>
              </div>
            </div>
          </div>

          {/* Step 3: Form A2, Annexure & FEMA Details */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">3. Form A2, Annexure &amp; FEMA Payment Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <input placeholder="Manual Bill Ref" value={manualBillRef} onChange={(e) => setManualBillRef(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Place of Supply" value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Paid By Name" value={paidByName} onChange={(e) => setPaidByName(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Duration (Days)" value={formA2.durationDays} onChange={(e) => setFormA2({ ...formA2, durationDays: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Airline / Ticket No" value={formA2.airlineTicketNo} onChange={(e) => setFormA2({ ...formA2, airlineTicketNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Date of Travel" value={formA2.dateOfTravel} onChange={(e) => setFormA2({ ...formA2, dateOfTravel: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Beneficiary Name" value={formA2.beneficiaryName} onChange={(e) => setFormA2({ ...formA2, beneficiaryName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Beneficiary Bank Name" value={formA2.bankName} onChange={(e) => setFormA2({ ...formA2, bankName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Account / IBAN No" value={formA2.accountIbanNo} onChange={(e) => setFormA2({ ...formA2, accountIbanNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="SWIFT / Sort Code" value={formA2.swiftOrSort} onChange={(e) => setFormA2({ ...formA2, swiftOrSort: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Currency Notes (Page 3)" value={annexure.currencyNotes} onChange={(e) => setAnnexure({ ...annexure, currencyNotes: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Travel Card (Page 3)" value={annexure.travelCard} onChange={(e) => setAnnexure({ ...annexure, travelCard: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Cash Amount (FEMA)" value={femaPayment.cash} onChange={(e) => setFemaPayment({ ...femaPayment, cash: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Cheque / DD No" value={femaPayment.chequeDdNo} onChange={(e) => setFemaPayment({ ...femaPayment, chequeDdNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Bank Name & Branch" value={femaPayment.bankNameBranch} onChange={(e) => setFemaPayment({ ...femaPayment, bankNameBranch: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Credit/Debit Card No" value={femaPayment.cardNo} onChange={(e) => setFemaPayment({ ...femaPayment, cardNo: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Card Holder Name" value={femaPayment.cardHolderName} onChange={(e) => setFemaPayment({ ...femaPayment, cardHolderName: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input placeholder="Bank Transfer From A/C" value={femaPayment.bankTransferFrom} onChange={(e) => setFemaPayment({ ...femaPayment, bankTransferFrom: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg" />
            </div>
          </div>

          {/* Step 4: Signatures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SignaturePad label="Customer Signature" value={customerSignature} onChange={setCustomerSignature} />
            <SignaturePad label="Authorised Signatory" value={authorisedSignatory} onChange={setAuthorisedSignatory} />
          </div>
        </div>

        {/* Live Summary */}
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 sticky top-24">
            <h2 className="text-sm font-semibold text-slate-900">Live Bill Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Base Amount ({currencyCode} {foreignAmount})</span>
                <span className="font-medium text-slate-900">₹{baseAmount.toLocaleString('en-IN')}</span>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <div className="text-xs font-medium text-slate-500">Applicable Taxes</div>
                {taxes.map((t) => {
                  const checked = selectedTaxCodes.includes(t.code);
                  return (
                    <label key={t._id} className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedTaxCodes((prev) =>
                              e.target.checked ? [...prev, t.code] : prev.filter((c) => c !== t.code)
                            )
                          }
                        />
                        {t.name} ({t.percentage}%)
                      </span>
                      <span>₹{checked ? ((baseAmount * t.percentage) / 100).toFixed(2) : '0.00'}</span>
                    </label>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
                <span className="font-semibold text-slate-900">Total Invoice Value</span>
                <span className="text-xl font-bold text-[#0f766e]">₹{grandTotal.toLocaleString('en-IN')}</span>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-1.5">
                <div className="text-xs font-medium text-slate-500">Forms to Generate (Multi-select)</div>
                {formOptions.map((opt) => {
                  const checked = selectedForms.includes(opt.id);
                  return (
                    <label key={opt.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedForms((prev) =>
                            e.target.checked ? [...prev, opt.id] : prev.filter((id) => id !== opt.id)
                          )
                        }
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleCreateAndGenerate(true)}
                className="w-full py-2.5 bg-[#0f766e] hover:bg-[#0d645d] text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Processing...' : 'Issue Bill & Generate 4-Page PDF'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleCreateAndGenerate(false)}
                className="w-full py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium rounded-lg flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                Save as Draft &amp; Preview
              </button>
            </div>

            {previewDoc && (
              <button
                type="button"
                onClick={() => setPreviewDoc(previewDoc)}
                className="w-full py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5"
              >
                <FileCheck2 className="w-4 h-4" />
                Open 4-Page PDF Preview
              </button>
            )}
          </div>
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
