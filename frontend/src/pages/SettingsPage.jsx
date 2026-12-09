import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function SettingsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('company');
  const [company, setCompany] = useState({});
  const [currencies, setCurrencies] = useState([]);
  const [taxes, setTaxes] = useState([]);
  const [logs, setLogs] = useState([]);
  const [tcsRules, setTcsRules] = useState([]);
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    api.get('/settings/company').then((r) => setCompany(r.data.settings || {}));
    api.get('/currencies').then((r) => setCurrencies(r.data.items || []));
    api.get('/taxes').then((r) => setTaxes(r.data.items || []));
    api.get('/tcs-rules').then((r) => setTcsRules(r.data.items || [])).catch(() => {});
    if (user?.role === 'admin') {
      api.get('/audit-logs').then((r) => setLogs(r.data.items || [])).catch(() => {});
    }
  }, [user]);

  const editCurrency = (id, patch) => setCurrencies((prev) => prev.map((c) => (c._id === id ? { ...c, ...patch } : c)));
  const saveCurrency = async (c) => {
    try {
      const { data } = await api.put(`/currencies/${c._id}`, {
        exchangeRate: Number(c.exchangeRate),
        buyRate: Number(c.buyRate || 0),
        sellRate: Number(c.sellRate || 0),
        per: Number(c.per || 1),
        reorderLevel: Number(c.reorderLevel || 0)
      });
      editCurrency(c._id, data.currency);
      toast.success(`${c.code} rates saved`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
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
      await api.put('/settings/company', company);
      toast.success('Company settings saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Settings &amp; Configuration</h1>
        <p className="text-xs text-slate-500">Company profile, foreign currency rates, tax rules, and audit logs.</p>
      </div>

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {['company', 'currencies', 'taxes', 'tcs', ...(user?.role === 'admin' ? ['audit'] : [])].map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize ${
              tab === t ? 'bg-[#0f766e] text-white' : 'bg-white text-slate-600 border border-slate-200'
            }`}
          >
            {t === 'audit' ? 'Audit Logs' : t === 'tcs' ? 'TCS Rules' : t === 'currencies' ? 'Currencies & Rates' : t}
          </button>
        ))}
      </div>

      {tab === 'company' && (
        <form onSubmit={saveCompany} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          {[
            ['companyName', 'Company Name'],
            ['gstinNo', 'GSTIN No.'],
            ['sacCode', 'SAC Code'],
            ['stateCode', 'State Code'],
            ['panNo', 'Company PAN'],
            ['rbiLicenseNo', 'RBI License No.'],
            ['gstRefNo', 'GST Ref No.'],
            ['contactNo', 'Contact No.'],
            ['emailId', 'Email ID'],
            ['ffmcOfficialName', 'FFMC Authorised Official']
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
              <input
                value={company[key] || ''}
                onChange={(e) => setCompany({ ...company, [key]: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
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
          {user?.role === 'admin' && (
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" className="px-4 py-2 bg-[#0f766e] text-white rounded-lg font-medium">
                Save Company Settings
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'currencies' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto space-y-2">
          <p className="text-xs text-slate-500">
            Buy and sell rates fill in automatically on new bills. Stock is shown from the stock ledger; change it on the Currency Stock page.
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                <th className="pb-2.5">Code</th>
                <th className="pb-2.5">Name</th>
                <th className="pb-2.5">Reference rate</th>
                <th className="pb-2.5">We buy at</th>
                <th className="pb-2.5">We sell at</th>
                <th className="pb-2.5">Per</th>
                <th className="pb-2.5">Stock (all branches)</th>
                <th className="pb-2.5">Reorder level</th>
                <th className="pb-2.5">Rate date</th>
                {isAdmin && <th className="pb-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currencies.map((c) => (
                <tr key={c._id}>
                  <td className="py-2 font-semibold text-slate-900">{c.code}</td>
                  <td className="py-2 text-slate-700">{c.name}</td>
                  {['exchangeRate', 'buyRate', 'sellRate', 'per'].map((f) => (
                    <td key={f} className="py-2">
                      <input type="number" step="0.0001" disabled={!isAdmin} value={c[f] ?? ''} onChange={(e) => editCurrency(c._id, { [f]: e.target.value })} className="w-24 px-2 py-1 border border-slate-200 rounded-md disabled:bg-slate-50 disabled:border-transparent" />
                    </td>
                  ))}
                  <td className="py-2">{Number(c.stockBalance || 0).toLocaleString('en-IN')}</td>
                  <td className="py-2">
                    <input type="number" disabled={!isAdmin} value={c.reorderLevel ?? ''} onChange={(e) => editCurrency(c._id, { reorderLevel: e.target.value })} className="w-24 px-2 py-1 border border-slate-200 rounded-md disabled:bg-slate-50 disabled:border-transparent" />
                  </td>
                  <td className="py-2 text-xs text-slate-500">{c.rateDate ? new Date(c.rateDate).toLocaleString('en-IN') : ''}</td>
                  {isAdmin && (
                    <td className="py-2 text-right">
                      <button onClick={() => saveCurrency(c)} className="px-3 py-1 text-xs bg-slate-900 text-white rounded-md">Save</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'tcs' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto space-y-2">
          <p className="text-xs text-slate-500">
            TCS on forex sales to the public. Charged on the part of a customer's yearly total (same PAN, April to March) above the threshold.
            Defaults are the FY 2026-27 rates; check with your CA when the law changes.
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                <th className="pb-2.5">Purpose</th>
                <th className="pb-2.5">Rate %</th>
                <th className="pb-2.5">Threshold (INR per year)</th>
                <th className="pb-2.5">Active</th>
                {isAdmin && <th className="pb-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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
                      <button onClick={() => saveTcs(r)} className="px-3 py-1 text-xs bg-slate-900 text-white rounded-md">Save</button>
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
              <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                <th className="pb-2.5">Name</th>
                <th className="pb-2.5">Code</th>
                <th className="pb-2.5">Percentage</th>
                <th className="pb-2.5">Applicability</th>
                <th className="pb-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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
              <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
                <th className="pb-2.5">Time</th>
                <th className="pb-2.5">User</th>
                <th className="pb-2.5">Action</th>
                <th className="pb-2.5">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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
