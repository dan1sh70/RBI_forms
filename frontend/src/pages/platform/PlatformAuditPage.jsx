import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/client';
import { fmtDateTime, actionLabel, describeDetails } from './ui';

export default function PlatformAuditPage() {
  const [params, setParams] = useSearchParams();
  const tenantId = params.get('tenantId') || '';
  const scope = params.get('scope') || 'platform';
  const [tenants, setTenants] = useState([]);
  const [items, setItems] = useState(null);

  useEffect(() => { api.get('/platform/tenants').then((r) => setTenants(r.data.items)); }, []);
  useEffect(() => {
    setItems(null);
    api.get('/platform/audit-logs', { params: { tenantId, scope } }).then((r) => setItems(r.data.items));
  }, [tenantId, scope]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Audit log</h1>
        <p className="text-sm text-slate-500">Every change made in this portal, and each company's own activity.</p>
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        <select value={tenantId} onChange={(e) => setParams(e.target.value ? { tenantId: e.target.value } : { scope })} className="h-10 px-3 border border-slate-200 rounded-lg text-sm bg-white min-w-[240px]">
          <option value="">All companies</option>
          {tenants.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
        </select>
        {!tenantId && (
          <div className="segmented">
            <button className={`segmented-item ${scope === 'platform' ? 'is-active' : ''}`} onClick={() => setParams({ scope: 'platform' })}>Superadmin actions</button>
            <button className={`segmented-item ${scope === 'all' ? 'is-active' : ''}`} onClick={() => setParams({ scope: 'all' })}>Everything</button>
          </div>
        )}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left bg-[#f8f9fd] border-b border-[#eef1f7]">
              <th className="px-5 py-3">When</th>
              <th className="px-3 py-3">Who</th>
              <th className="px-3 py-3">What</th>
              <th className="px-3 py-3">Company</th>
              <th className="px-5 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef1f7]">
            {items === null && <tr><td colSpan={5} className="px-5 py-4"><div className="skeleton h-5" /></td></tr>}
            {items?.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">Nothing recorded yet.</td></tr>}
            {items?.map((l) => (
              <tr key={l._id} className="hover:bg-[#f6f8fe]">
                <td className="px-5 py-3 whitespace-nowrap text-slate-600 text-xs">{fmtDateTime(l.createdAt)}</td>
                <td className="px-3 py-3 text-navy-800">{l.userName}</td>
                <td className="px-3 py-3 font-medium text-navy-800">{actionLabel(l.action)}</td>
                <td className="px-3 py-3 text-slate-700">{l.companyName || '—'}</td>
                <td className="px-5 py-3 text-xs text-slate-500">{describeDetails(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
