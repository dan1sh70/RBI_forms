import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, Building2, Landmark, Edit3, X, FilePlus2, Plus } from 'lucide-react';
import Pagination, { usePaging } from '../components/Pagination';
import api from '../api/client';

export const PARTY_TYPES = [
  { id: 'FFMC', label: 'FFMC (Full Fledged Money Changer)', short: 'FFMC' },
  { id: 'AD_CAT_I', label: 'Bank (Authorised Dealer Cat-I)', short: 'Bank' },
  { id: 'AD_CAT_II', label: 'Authorised Dealer Cat-II', short: 'AD Cat-II' },
  { id: 'RMC', label: 'RMC', short: 'RMC' },
  { id: 'FRANCHISEE', label: 'Franchisee', short: 'Franchisee' },
  { id: 'FOREIGN_CORRESPONDENT', label: 'Foreign Correspondent', short: 'Foreign corr.' },
  { id: 'CORPORATE', label: 'Individual / Corporate', short: 'Indiv./Corp.' }
];

// Transaction types on the bulk bill (same keys as BULK_TYPES on the server), and who each one is with.
export const BULK_TYPES = [
  { id: 'buy_public', label: 'Buy from Individual/Corporates', transactionType: 'Purchase', partyTypes: ['CORPORATE'] },
  { id: 'buy_ffmc', label: 'Buy from FFMCs/ADs', transactionType: 'Purchase', partyTypes: ['FFMC', 'AD_CAT_I', 'AD_CAT_II'] },
  { id: 'buy_rmc', label: 'Buy from RMCs', transactionType: 'Purchase', partyTypes: ['RMC'] },
  { id: 'buy_franchisee', label: 'Buy from Franchisee', transactionType: 'Purchase', partyTypes: ['FRANCHISEE'] },
  { id: 'sale_public', label: 'Sale to Individual/Corporate', transactionType: 'Sale', partyTypes: ['CORPORATE'] },
  { id: 'sale_ffmc', label: 'Sale to FFMCs/ADs', transactionType: 'Sale', partyTypes: ['FFMC', 'AD_CAT_I', 'AD_CAT_II'] },
  { id: 'buy_foreign', label: 'Buy From Foreign Correspondent', transactionType: 'Purchase', partyTypes: ['FOREIGN_CORRESPONDENT'] }
];
export const bulkTypeOf = (id) => BULK_TYPES.find((t) => t.id === id) || BULK_TYPES[5];
// The bulk type an older bill falls under, from its direction and party type.
export const bulkTypeFor = (transactionType, partyType) =>
  BULK_TYPES.find((t) => t.transactionType === transactionType && t.partyTypes.includes(partyType))?.id || '';
export const isBankType = (id) => id === 'AD_CAT_I';
const COMPANY_TYPES = PARTY_TYPES.filter((t) => !isBankType(t.id));
export const partyTypeShort = (id) => PARTY_TYPES.find((t) => t.id === id)?.short || id;

// GST state codes, used to fill the state from the GSTIN.
export const GST_STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
  '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland',
  14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha',
  22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra & Nagar Haveli and Daman & Diu', 27: 'Maharashtra',
  29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman & Nicobar Islands',
  36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh'
};

const emptyParty = {
  partyCode: '',
  partyName: '',
  partyType: 'FFMC',
  panNumber: '',
  gstinUin: '',
  stateCode: '',
  state: '',
  address: '',
  city: '',
  pinCode: '',
  contactPerson: '',
  contactNo: '',
  email: '',
  rbiLicenseNo: '',
  bankName: '',
  bankAccountNo: '',
  ifsc: '',
  branchName: '',
  swiftCode: '',
  adCode: '',
  remarks: '',
  isActive: true
};

const Field = ({ label, children, className = '' }) => (
  <div className={className}>
    <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
    {children}
  </div>
);
const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg';

/** Add or edit a corporate party. Used on the party master and from the corporate bill screen. */
export function PartyFormModal({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({ ...emptyParty, ...(initial || {}) });
  const [saving, setSaving] = useState(false);
  const editing = Boolean(initial?._id);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const bank = isBankType(form.partyType);

  // A GSTIN carries the state code (first 2) and the PAN (next 10).
  const onGstin = (v) => {
    const g = v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
    const patch = { gstinUin: g };
    if (g.length >= 2 && /^\d{2}/.test(g)) {
      const code = g.slice(0, 2);
      patch.stateCode = code;
      if (GST_STATES[code] || GST_STATES[Number(code)]) patch.state = GST_STATES[code] || GST_STATES[Number(code)];
    }
    if (g.length >= 12 && !form.panNumber) patch.panNumber = g.slice(2, 12);
    set(patch);
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = editing ? await api.put(`/corporate-parties/${initial._id}`, form) : await api.post('/corporate-parties', form);
      toast.success(editing ? 'Party updated' : `Party ${data.party.partyCode} added`);
      onSaved?.(data.party);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6" data-testid="party-form">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">{editing ? `Edit ${initial.partyCode}` : bank ? 'Add bank' : 'Add company'}</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={save} className="space-y-4 text-sm">
          {/* Bulk trades are with banks (AD Cat-I) or with similar companies (FFMC, AD Cat-II, RMC, franchisee) */}
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50" role="tablist" aria-label="Party kind">
            {[['company', 'Company', Building2], ['bank', 'Bank', Landmark]].map(([k, label, Icon]) => {
              const on = (k === 'bank') === bank;
              return (
                <button key={k} type="button" role="tab" aria-selected={on} data-testid={`party-kind-${k}`}
                  onClick={() => set({ partyType: k === 'bank' ? 'AD_CAT_I' : bank ? 'FFMC' : form.partyType })}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-sm font-medium ${on ? 'bg-white shadow-sm text-navy-800' : 'text-slate-500 hover:text-slate-800'}`}>
                  <Icon className="w-4 h-4" /> {label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={bank ? 'Bank name *' : 'Company name *'} className="sm:col-span-2">
              <input required value={form.partyName} onChange={(e) => set({ partyName: e.target.value.toUpperCase() })} className={`${inputCls} uppercase`} placeholder={bank ? 'e.g. HDFC BANK LTD' : 'e.g. RAMESWAR FOREX & TRAVELS PVT LTD'} />
            </Field>
            <Field label="Party code">
              <input disabled={editing} value={form.partyCode} onChange={(e) => set({ partyCode: e.target.value.toUpperCase() })} className={`${inputCls} font-mono uppercase disabled:bg-slate-50`} placeholder="Auto (P0001)" />
            </Field>
            {bank ? (
              <>
                <Field label="Branch *">
                  <input required value={form.branchName} onChange={(e) => set({ branchName: e.target.value.toUpperCase() })} className={`${inputCls} uppercase`} placeholder="e.g. FORT, MUMBAI" />
                </Field>
                <Field label="IFSC *">
                  <input required maxLength={11} pattern="[A-Z]{4}0[A-Z0-9]{6}" title="11 characters, e.g. HDFC0000060" value={form.ifsc} onChange={(e) => set({ ifsc: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '') })} className={`${inputCls} font-mono uppercase`} placeholder="HDFC0000060" />
                </Field>
                <Field label="SWIFT / BIC">
                  <input maxLength={11} value={form.swiftCode} onChange={(e) => set({ swiftCode: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '') })} className={`${inputCls} font-mono uppercase`} placeholder="HDFCINBB" />
                </Field>
                <Field label="AD code">
                  <input value={form.adCode} onChange={(e) => set({ adCode: e.target.value.toUpperCase() })} className={`${inputCls} font-mono uppercase`} placeholder="RBI AD code of the branch" />
                </Field>
              </>
            ) : (
              <Field label="Company type *">
                <select value={form.partyType} onChange={(e) => set({ partyType: e.target.value })} className={inputCls}>
                  {COMPANY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </Field>
            )}
            <Field label="GSTIN / UIN">
              <input value={form.gstinUin} onChange={(e) => onGstin(e.target.value)} className={`${inputCls} font-mono uppercase`} placeholder="19AAKCR0064L1ZI" />
            </Field>
            <Field label="PAN">
              <input maxLength={10} value={form.panNumber} onChange={(e) => set({ panNumber: e.target.value.toUpperCase() })} className={`${inputCls} font-mono uppercase`} placeholder="ABCDE1234F" />
            </Field>
            <Field label={bank ? 'AD licence no.' : 'RBI licence no.'}>
              <input value={form.rbiLicenseNo} onChange={(e) => set({ rbiLicenseNo: e.target.value.toUpperCase() })} className={`${inputCls} uppercase`} />
            </Field>
          </div>

          <div className="text-xs font-medium text-slate-500">Address</div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label="Address *" className="sm:col-span-4">
              <input required value={form.address} onChange={(e) => set({ address: e.target.value })} className={inputCls} placeholder="Building, floor, street" />
            </Field>
            <Field label="City"><input value={form.city} onChange={(e) => set({ city: e.target.value })} className={inputCls} /></Field>
            <Field label="State"><input value={form.state} onChange={(e) => set({ state: e.target.value })} className={inputCls} /></Field>
            <Field label="GST state code"><input value={form.stateCode} onChange={(e) => set({ stateCode: e.target.value })} className={inputCls} placeholder="e.g. 19" /></Field>
            <Field label="PIN code"><input value={form.pinCode} onChange={(e) => set({ pinCode: e.target.value })} className={inputCls} /></Field>
          </div>

          <div className="text-xs font-medium text-slate-500">{bank ? 'Contact and our account with this bank' : 'Contact and bank'}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={bank ? 'Relationship manager' : 'Contact person'}><input value={form.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} className={inputCls} /></Field>
            <Field label="Contact no."><input value={form.contactNo} onChange={(e) => set({ contactNo: e.target.value })} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} className={inputCls} /></Field>
            {bank ? (
              <Field label="Our account no. with this bank"><input value={form.bankAccountNo} onChange={(e) => set({ bankAccountNo: e.target.value })} className={`${inputCls} font-mono`} /></Field>
            ) : (
              <>
                <Field label="Their bank name"><input value={form.bankName} onChange={(e) => set({ bankName: e.target.value })} className={inputCls} /></Field>
                <Field label="Account no."><input value={form.bankAccountNo} onChange={(e) => set({ bankAccountNo: e.target.value })} className={inputCls} /></Field>
                <Field label="IFSC"><input value={form.ifsc} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} className={`${inputCls} uppercase`} /></Field>
              </>
            )}
            <Field label="Remarks" className="sm:col-span-2"><input value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} className={inputCls} /></Field>
            <label className="flex items-center gap-2 text-xs text-slate-700 self-end pb-2">
              <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Active
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white font-medium rounded-lg disabled:opacity-60">
              {saving ? 'Saving…' : editing ? 'Save changes' : bank ? 'Add bank' : 'Add company'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CorporatePartiesPage() {
  const [parties, setParties] = useState([]);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // {} for new, party for edit
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const { page, setPage, pageSize, setPageSize } = usePaging('parties', [q]);
  const loadSeq = useRef(0);

  const load = async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const { data } = await api.get('/corporate-parties', { params: { q, page, limit: pageSize } });
      if (seq !== loadSeq.current) return;
      if (!data.items?.length && data.total && page > 1) return setPage(Math.ceil(data.total / pageSize));
      setParties(data.items || []);
      setTotal(data.total || 0);
    } catch {
      if (seq === loadSeq.current) toast.error('Could not load parties');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, page, pageSize]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Banks &amp; Parties</h1>
          <p className="text-xs text-slate-500">Banks and companies (FFMCs, RMCs, franchisees) you buy currency from or sell it to in bulk.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setEditing({ partyType: 'AD_CAT_I' })}
            className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg"
          >
            <Landmark className="w-4 h-4" /> Add bank
          </button>
          <button
            type="button"
            onClick={() => setEditing({})}
            className="inline-flex items-center gap-2 px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" /> Add company
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="relative max-w-md mb-4">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, code, PAN, GSTIN or city..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2.5">Party</th>
                <th className="pb-2.5">Type</th>
                <th className="pb-2.5">GSTIN / PAN</th>
                <th className="pb-2.5">State</th>
                <th className="pb-2.5">Contact</th>
                <th className="pb-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {!loading && parties.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-state">
                      <div className="empty-icon"><Building2 className="w-5 h-5" /></div>
                      <div className="empty-title">{q ? 'No banks or parties match' : 'No banks or parties yet'}</div>
                      <div>{q ? 'Try another search.' : 'Add the FFMCs and banks you deal with to bill them.'}</div>
                    </div>
                  </td>
                </tr>
              )}
              {parties.map((p) => (
                <tr key={p._id} className={`hover:bg-[#f6f8fe] ${p.isActive ? '' : 'opacity-60'}`}>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-900">{p.partyName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{p.partyCode}{p.isActive ? '' : ' · inactive'}</div>
                  </td>
                  <td className="py-3 pr-3">
                    {isBankType(p.partyType) ? (
                      <>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800"><Landmark className="w-3 h-3" /> Bank</span>
                        {(p.branchName || p.ifsc) && <div className="text-[11px] text-slate-500 mt-0.5">{[p.branchName, p.ifsc].filter(Boolean).join(' · ')}</div>}
                      </>
                    ) : (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">{partyTypeShort(p.partyType)}</span>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-slate-700">
                    <div>{p.gstinUin || '—'}</div>
                    <div className="text-slate-500">{p.panNumber}</div>
                  </td>
                  <td className="py-3 pr-3 text-slate-600 text-xs">{[p.stateCode, p.state].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="py-3 pr-3 text-slate-600 text-xs">
                    <div>{p.contactPerson || p.contactNo || '—'}</div>
                    {p.contactPerson && <div className="text-slate-400">{p.contactNo}</div>}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <Link to={`/corporate/bills/new?party=${p._id}`} className="text-[#1d4ed8] hover:underline text-xs font-medium inline-flex items-center gap-1 mr-3">
                      <FilePlus2 className="w-3.5 h-3.5" /> Bill
                    </Link>
                    <button type="button" onClick={() => setEditing(p)} className="text-teal-700 hover:underline text-xs font-medium inline-flex items-center gap-1">
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </td>
                </tr>
              ))}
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
          testId="parties-pagination"
        />
      </div>

      {editing && (
        <PartyFormModal
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
