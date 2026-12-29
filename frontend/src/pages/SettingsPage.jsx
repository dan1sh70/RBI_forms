import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import LogoSize from '../components/LogoSize';
import StampSettings from '../components/StampSettings';
import CurrencySettings from '../components/CurrencySettings';
import { refreshLicenceReminder } from '../components/LicenceReminder';
import { readSmallImage } from '../utils/imageUpload';

export default function SettingsPage() {
  const { user } = useAuth();
  const limits = user?.tenant?.limits;
  const [tab, setTab] = useState('company');
  const [company, setCompany] = useState({});
  const [currencies, setCurrencies] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [logs, setLogs] = useState([]);
  const [tcsRules, setTcsRules] = useState([]);
  const [branches, setBranches] = useState([]);
  const [newBranch, setNewBranch] = useState({ code: '', name: '', address: '', stateCode: '', counters: 'C1' });
  const [fyLocks, setFyLocks] = useState({ items: [], currentFinancialYear: '' });
  const [fyToLock, setFyToLock] = useState('');
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    api.get('/settings/company').then((r) => setCompany(r.data.settings || {}));
    api.get('/currencies').then((r) => setCurrencies(r.data.items || []));
    api.get('/taxes').then((r) => setTaxes(r.data.items || []));
    api.get('/tcs-rules').then((r) => setTcsRules(r.data.items || [])).catch(() => {});
    loadBranches();
    loadFy();
    if (user?.role === 'admin') {
      api.get('/audit-logs').then((r) => setLogs(r.data.items || [])).catch(() => {});
    }
  }, [user]);

  const loadBranches = () => api.get('/branches').then((r) => setBranches(r.data.items || [])).catch(() => {});
  const loadFy = () => api.get('/fy-locks').then((r) => setFyLocks(r.data)).catch(() => {});
  const addBranch = async (e) => {
    e.preventDefault();
    try {
      await api.post('/branches', newBranch);
      toast.success(`Branch ${newBranch.code} added`);
      setNewBranch({ code: '', name: '', address: '', stateCode: '', counters: 'C1' });
      loadBranches();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add branch');
    }
  };
  const saveBranch = async (b) => {
    try {
      await api.put(`/branches/${b._id}`, { name: b.name, address: b.address, stateCode: b.stateCode, counters: b.countersText ?? b.counters, isActive: b.isActive });
      toast.success(`Branch ${b.code} saved`);
      loadBranches();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    }
  };
  const editBranch = (id, patch) => setBranches((prev) => prev.map((b) => (b._id === id ? { ...b, ...patch } : b)));
  const lockYear = async () => {
    try {
      await api.post('/fy-locks', { financialYear: fyToLock });
      toast.success(`${fyToLock} locked`);
      setFyToLock('');
      loadFy();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not lock year');
    }
  };
  const [unlocking, setUnlocking] = useState(null);
  const [unlockReason, setUnlockReason] = useState('');
  const unlockYear = async () => {
    try {
      await api.delete(`/fy-locks/${unlocking}`, { data: { reason: unlockReason } });
      toast.success(`${unlocking} unlocked`);
      setUnlocking(null);
      setUnlockReason('');
      loadFy();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not unlock');
    }
  };

  const editTcs = (id, patch) => setTcsRules((prev) => prev.map((r) => (r._id === id ? { ...r, ...patch } : r)));
  const saveTcs = async (r) => {
    try {
      await api.put(`/tcs-rules/${r._id}`, { rate: Number(r.rate), threshold: Number(r.threshold), isActive: r.isActive });
      toast.success(`TCS rule saved: ${r.label}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    }
  };

  const saveCompany = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.put('/settings/company', company);
      setCompany(data.settings); // show exactly what was stored
      refreshLicenceReminder();
      toast.success('Company settings saved');
    } catch (err) {
      const tooBig = err.response?.status === 413;
      toast.error(tooBig ? 'Nothing was saved: the logo or stamp image is too large. Use a smaller image.' : err.response?.data?.message || 'Could not save. Check your connection and try again.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Settings &amp; Configuration</h1>
        <p className="text-xs text-slate-500">Company profile, foreign currency rates, tax rules, and audit logs.</p>
      </div>

      <div className="segmented">
        {['company', 'branches', 'currencies', 'limits', 'backdate', 'taxes', 'tcs', 'years', ...(user?.role === 'admin' ? ['audit'] : [])].map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`segmented-item capitalize ${tab === t ? 'is-active' : ''}`}
          >
            {{ audit: 'Audit Logs', tcs: 'TCS Rules', currencies: 'Currencies & Rates', limits: 'Limits & E-invoice', backdate: 'Back-dated bills', years: 'Financial Years' }[t] || t}
          </button>
        ))}
      </div>

      {tab === 'company' && (
        <form onSubmit={saveCompany} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pb-2 border-b border-slate-100">
            <div className="w-48 h-20 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden">
              {company.logo ? <img src={company.logo} alt="Company logo" className="max-w-full max-h-full object-contain" data-testid="logo-preview" /> : <span className="text-xs text-slate-400">No logo</span>}
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600">Company logo (printed top-left on every bill)</div>
              {user?.role === 'admin' && (
                <div className="flex gap-2">
                  <label className="px-3 py-1.5 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 text-xs font-medium">
                    Upload logo
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" data-testid="logo-input"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        if (f.size > 3 * 1024 * 1024) return toast.error('Logo must be under 3 MB');
                        // Same size the server keeps (600 x 240).
                        readSmallImage(f, 600, 240)
                          .then((logo) => setCompany((c) => ({ ...c, logo })))
                          .catch((err) => toast.error(err.message));
                      }} />
                  </label>
                  {company.logo && (
                    <button type="button" onClick={() => setCompany((c) => ({ ...c, logo: '' }))} className="px-3 py-1.5 text-xs text-rose-700 border border-rose-200 rounded-lg">Remove</button>
                  )}
                </div>
              )}
              <div className="text-[11px] text-slate-500">PNG with a transparent or white background works best. Click Save below to keep it.</div>
            </div>
            {company.logo && <LogoSize company={company} setCompany={setCompany} canEdit={user?.role === 'admin'} />}
          </div>
          <StampSettings company={company} setCompany={setCompany} canEdit={user?.role === 'admin'} />
          {[
            ['companyName', 'Company Name'],
            ['gstinNo', 'GSTIN No.'],
            ['sacCode', 'SAC Code'],
            ['stateCode', 'State Code'],
            ['panNo', 'Company PAN'],
            ['rbiLicenseNo', 'RBI License No.'],
            ['licenceCategory', 'Licence category (e.g. AD Cat-II)'],
            ['licenceRenewalDate', 'FFMC / AD licence renewal date', 'date'],
            ['rbiLocation', 'RBI Location (e.g. RBI Mumbai)'],
            ['cinNo', 'CIN'],
            ['gstRefNo', 'GST Ref No.'],
            ['contactNo', 'Contact No.'],
            ['emailId', 'Email ID'],
            ['ffmcOfficialName', 'FFMC Authorised Official']
          ].map(([key, label, type = 'text']) => (
            <div key={key}>
              <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
              <input
                type={type}
                aria-label={label}
                value={company[key] || ''}
                onChange={(e) => setCompany({ ...company, [key]: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              {key === 'licenceRenewalDate' && (
                <p className="mt-1 text-[11px] text-slate-500">Everyone in your company sees a reminder in the app from 3 months before this date.</p>
              )}
            </div>
          ))}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Registered Address</label>
            <input
              value={company.address || ''}
              onChange={(e) => setCompany({ ...company, address: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 pt-3 border-t border-slate-100" data-testid="fiu-settings">
            <h3 className="text-sm font-semibold text-slate-800">FIU-IND registration (FINnet 2.0)</h3>
            <p className="text-[11px] text-slate-500">For cash (CTR) and suspicious (STR) transaction reports under PMLA. Shown on those reports.</p>
          </div>
          {[
            ['reid', 'FIU Reporting Entity ID (FIU REID)'],
            ['principalOfficer', 'Principal Officer'],
            ['principalOfficerDesignation', 'Principal Officer designation'],
            ['principalOfficerEmail', 'Principal Officer email'],
            ['principalOfficerMobile', 'Principal Officer mobile'],
            ['designatedDirector', 'Designated Director']
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
              <input
                value={company.fiu?.[key] || ''}
                onChange={(e) => setCompany({ ...company, fiu: { ...(company.fiu || {}), [key]: e.target.value } })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          ))}
          {user?.role === 'admin' && (
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" className="px-4 py-2 bg-navy-800 text-white rounded-lg font-medium">
                Save Company Settings
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'branches' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 overflow-x-auto">
          <p className="text-xs text-slate-500">Bills, stock and reports are kept per branch. Counters are the desks inside a branch, e.g. C1, C2.</p>
          {isAdmin && limits && (
            <p className="text-sm text-slate-700" data-testid="branch-usage">
              <span className="font-semibold text-navy-800">{branches.filter((b) => b.isActive).length} of {limits.maxBranches}</span> branches in your subscription are in use. Add people to a branch under Users &amp; Roles.
            </p>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2">Code</th>
                <th className="pb-2">Name</th>
                <th className="pb-2">Address</th>
                <th className="pb-2">GST state</th>
                <th className="pb-2">Counters</th>
                <th className="pb-2">Active</th>
                {isAdmin && <th className="pb-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {branches.map((b) => (
                <tr key={b._id}>
                  <td className="py-2 font-semibold">{b.code}</td>
                  <td className="py-2"><input disabled={!isAdmin} value={b.name} onChange={(e) => editBranch(b._id, { name: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-40" /></td>
                  <td className="py-2"><input disabled={!isAdmin} value={b.address || ''} onChange={(e) => editBranch(b._id, { address: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-64" /></td>
                  <td className="py-2"><input disabled={!isAdmin} value={b.stateCode || ''} onChange={(e) => editBranch(b._id, { stateCode: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-16" /></td>
                  <td className="py-2"><input disabled={!isAdmin} value={b.countersText ?? (b.counters || []).join(', ')} onChange={(e) => editBranch(b._id, { countersText: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-28" /></td>
                  <td className="py-2"><input type="checkbox" disabled={!isAdmin} checked={b.isActive} onChange={(e) => editBranch(b._id, { isActive: e.target.checked })} /></td>
                  {isAdmin && (
                    <td className="py-2 text-right"><button onClick={() => saveBranch(b)} className="px-3 py-1 text-xs bg-navy-800 hover:bg-navy-700 text-white rounded-md">Save</button></td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {isAdmin && (
            <form onSubmit={addBranch} className="flex flex-wrap gap-2 text-sm pt-2 border-t border-slate-100">
              <input required placeholder="Code e.g. KOL-01" value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-36" />
              <input required placeholder="Name" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-44" />
              <input placeholder="Address" value={newBranch.address} onChange={(e) => setNewBranch({ ...newBranch, address: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-64" />
              <input placeholder="GST state" value={newBranch.stateCode} onChange={(e) => setNewBranch({ ...newBranch, stateCode: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-24" />
              <input placeholder="Counters" value={newBranch.counters} onChange={(e) => setNewBranch({ ...newBranch, counters: e.target.value.toUpperCase() })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-28" />
              <button className="px-4 py-2 bg-navy-800 text-white rounded-lg">Add branch</button>
            </form>
          )}
        </div>
      )}

      {tab === 'limits' && (
        <form onSubmit={saveCompany} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-sm max-w-3xl">
          <p className="text-xs text-slate-500">
            RBI Master Direction on money changing. A bill that breaks a limit can still be saved as a draft but cannot be issued.
          </p>
          {[
            ['saleCashLimitInr', 'Selling: customer may pay cash only below (INR, per journey)'],
            ['saleOnlineLimitUsd', 'Selling: most a customer may pay by card or bank transfer (USD equivalent, per bill; our own rule, 0 for no limit)'],
            ['purchaseCashLimitUsdResident', 'Buying from a resident: most cash we may pay (USD equivalent, per transaction)'],
            ['purchaseCashLimitUsdNonResident', 'Buying from a foreign visitor or NRI: most cash we may pay (USD equivalent)'],
            ['lrsLimitUsd', 'LRS: most a resident PAN may take per financial year (USD)']
          ].map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <label className="text-slate-700">{label}</label>
              <input type="number" disabled={!isAdmin} value={company[key] ?? ''} onChange={(e) => setCompany({ ...company, [key]: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-36" />
            </div>
          ))}
          <label className="flex items-center justify-between gap-4">
            <span className="text-slate-700">GST e-invoice: generate an IRN and QR code for B2B bills (customer has a GSTIN)</span>
            <input type="checkbox" disabled={!isAdmin} checked={company.eInvoiceEnabled !== false} onChange={(e) => setCompany({ ...company, eInvoiceEnabled: e.target.checked })} className="w-4 h-4" />
          </label>
          {isAdmin && <button className="px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white rounded-lg">Save limits</button>}
        </form>
      )}

      {tab === 'backdate' && (() => {
        const bd = { enabled: false, maxDaysBack: 0, numbering: 'continue', whoCan: 'all', ...(company.backdating || {}) };
        const setBd = (patch) => setCompany({ ...company, backdating: { ...bd, ...patch } });
        return (
          <form onSubmit={saveCompany} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-sm max-w-3xl" data-testid="backdate-settings">
            <p className="text-xs text-slate-500">
              Back-dated bills are late entries for deals that really happened on an earlier day, for example when the system was down
              or an entry was missed. A reason is required, and each one is marked as a late entry on
              the bill list and registers, with the real entry time and user kept in the audit log. Locked financial years and closed days
              stay locked.
            </p>
            <label className="flex items-center justify-between gap-4">
              <span className="text-slate-700 font-medium">Allow back-dated bills for this company</span>
              <input type="checkbox" disabled={!isAdmin} checked={Boolean(bd.enabled)} onChange={(e) => setBd({ enabled: e.target.checked })} className="w-4 h-4" data-testid="backdate-enabled" />
            </label>
            <div className="flex items-center justify-between gap-4">
              <label className="text-slate-700">Who can make them</label>
              <select disabled={!isAdmin} value={bd.whoCan} onChange={(e) => setBd({ whoCan: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-72" data-testid="backdate-who">
                <option value="all">All users (in their own branch)</option>
                <option value="admins">Administrators only</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-4">
              <label className="text-slate-700">How far back (days). 0 means back to the start of the current financial year.</label>
              <input type="number" min={0} max={366} disabled={!isAdmin} value={bd.maxDaysBack ?? 0}
                onChange={(e) => setBd({ maxDaysBack: Math.max(0, Math.min(366, Number(e.target.value) || 0)) })}
                className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-36" />
            </div>
            <div className="flex items-center justify-between gap-4">
              <label className="text-slate-700">Bill numbers for late entries</label>
              <select disabled={!isAdmin} value={bd.numbering} onChange={(e) => setBd({ numbering: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-72">
                <option value="continue">Next number in the year&apos;s series</option>
                <option value="separate">Separate late-entry series (INV/2026-27/L0001)</option>
              </select>
            </div>
            {isAdmin && <button className="px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white rounded-lg">Save</button>}
          </form>
        );
      })()}

      {tab === 'years' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-sm max-w-3xl">
          <p className="text-xs text-slate-500">
            Lock a financial year once its accounts and returns are filed. Nothing dated in a locked year can be issued, reversed or moved.
            The current year is {fyLocks.currentFinancialYear}.
          </p>
          {isAdmin && (
            <div className="flex gap-2">
              <input placeholder="Year to lock, e.g. 2025-26" value={fyToLock} onChange={(e) => setFyToLock(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 w-56" />
              <button onClick={lockYear} className="px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white rounded-lg">Lock year</button>
            </div>
          )}
          <table className="w-full">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2">Year</th>
                <th className="pb-2">Locked by</th>
                <th className="pb-2">Locked at</th>
                {isAdmin && <th className="pb-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {fyLocks.items.map((l) => (
                <tr key={l._id}>
                  <td className="py-2 font-semibold">{l.financialYear}</td>
                  <td className="py-2">{l.lockedBy?.name}</td>
                  <td className="py-2 text-xs text-slate-500">{new Date(l.lockedAt).toLocaleString('en-IN')}</td>
                  {isAdmin && (
                    <td className="py-2 text-right"><button onClick={() => setUnlocking(l.financialYear)} className="text-xs text-rose-700 hover:underline">Unlock</button></td>
                  )}
                </tr>
              ))}
              {fyLocks.items.length === 0 && (
                <tr><td colSpan={4}><div className="empty-state auto">No years locked.</div></td></tr>
              )}
            </tbody>
          </table>
          {unlocking && (
            <div className="flex gap-2 items-center bg-rose-50 rounded-lg p-3">
              <span className="text-xs text-rose-800">Unlock {unlocking}:</span>
              <input autoFocus placeholder="Reason (required)" value={unlockReason} onChange={(e) => setUnlockReason(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50 flex-1" />
              <button onClick={unlockYear} className="px-3 py-1.5 text-xs bg-rose-600 text-white rounded-md">Unlock</button>
              <button onClick={() => setUnlocking(null)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white">Cancel</button>
            </div>
          )}
        </div>
      )}

      {tab === 'currencies' && <CurrencySettings currencies={currencies} setCurrencies={setCurrencies} isAdmin={isAdmin} />}

      {tab === 'tcs' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto space-y-2">
          <p className="text-xs text-slate-500">
            TCS on forex sales to the public. Charged on the part of a customer's yearly total (same PAN, April to March) above the threshold.
            Defaults are the FY 2026-27 rates; check with your CA when the law changes.
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2.5">Purpose</th>
                <th className="pb-2.5">Rate %</th>
                <th className="pb-2.5">Threshold (INR per year)</th>
                <th className="pb-2.5">Active</th>
                {isAdmin && <th className="pb-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {tcsRules.map((r) => (
                <tr key={r._id}>
                  <td className="py-2 text-slate-800">{r.label}</td>
                  <td className="py-2">
                    <input type="number" step="0.01" disabled={!isAdmin} value={r.rate} onChange={(e) => editTcs(r._id, { rate: e.target.value })} className="w-24 px-2 py-1 border border-slate-200 rounded-md disabled:bg-slate-50 disabled:border-transparent" />
                  </td>
                  <td className="py-2">
                    <input type="number" disabled={!isAdmin} value={r.threshold} onChange={(e) => editTcs(r._id, { threshold: e.target.value })} className="w-32 px-2 py-1 border border-slate-200 rounded-md disabled:bg-slate-50 disabled:border-transparent" />
                  </td>
                  <td className="py-2">
                    <input type="checkbox" disabled={!isAdmin} checked={r.isActive} onChange={(e) => editTcs(r._id, { isActive: e.target.checked })} />
                  </td>
                  {isAdmin && (
                    <td className="py-2 text-right">
                      <button onClick={() => saveTcs(r)} className="px-3 py-1 text-xs bg-navy-800 hover:bg-navy-700 text-white rounded-md">Save</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'taxes' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
          <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-3">
            Bills now charge GST automatically: 18% (CGST 9% + SGST 9%, or IGST 18% across states) on the value of supply from
            CGST Rule 32(2)(b) plus any commission. The entries below are kept for reference and are not applied to new bills.
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2.5">Name</th>
                <th className="pb-2.5">Code</th>
                <th className="pb-2.5">Percentage</th>
                <th className="pb-2.5">Applicability</th>
                <th className="pb-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {taxes.map((t) => (
                <tr key={t._id}>
                  <td className="py-3 font-medium text-slate-900">{t.name}</td>
                  <td className="py-3 font-mono text-xs">{t.code}</td>
                  <td className="py-3">{t.percentage}%</td>
                  <td className="py-3 capitalize">{t.applicability}</td>
                  <td className="py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs ${t.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {t.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[#eef1f7]">
                <th className="pb-2.5">Time</th>
                <th className="pb-2.5">User</th>
                <th className="pb-2.5">Action</th>
                <th className="pb-2.5">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {logs.map((l) => (
                <tr key={l._id}>
                  <td className="py-2.5 text-xs text-slate-500">{new Date(l.createdAt).toLocaleString('en-IN')}</td>
                  <td className="py-2.5 text-slate-800">{l.userName}</td>
                  <td className="py-2.5 font-mono text-xs text-teal-700">{l.action}</td>
                  <td className="py-2.5 text-xs text-slate-600">{l.resourceType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
