import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { LayoutTemplate, CheckCircle2, ExternalLink } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

const previewUrl = (kind, id) => `/api/bill-templates/${kind}/${id}/preview`;

// Advanced, Bill template: choose how the printed bill looks, with a live preview using the company's own header.
export default function BillTemplatePage() {
  const { can } = useAuth();
  const canChange = can('bills.template');
  const [data, setData] = useState(null);
  const [showing, setShowing] = useState({ kind: 'retail', id: 'classic' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/bill-templates')
      .then((r) => {
        setData(r.data);
        setShowing({ kind: 'retail', id: r.data.current.retail });
      })
      .catch(() => toast.error('Could not load bill templates'));
  }, []);

  const choose = async (id) => {
    setSaving(true);
    try {
      await api.put('/settings/company', { billTemplate: { retail: id } });
      setData((d) => ({ ...d, current: { ...d.current, retail: id } }));
      toast.success('Bill template changed. New and reprinted bills use it.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not change the template');
    } finally {
      setSaving(false);
    }
  };

  const card = (kind, t) => {
    const active = data.current[kind] === t.id;
    const open = showing.kind === kind && showing.id === t.id;
    return (
      <div key={`${kind}-${t.id}`} className={`rounded-xl border p-4 space-y-3 ${active ? 'border-teal-400 ring-2 ring-teal-100 bg-white' : 'border-slate-200 bg-white'}`} data-testid={`template-${kind}-${t.id}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-semibold text-slate-900">{t.name}</div>
            <p className="text-xs text-slate-500 mt-0.5">{t.description}</p>
          </div>
          {active && <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 shrink-0"><CheckCircle2 className="w-4 h-4" /> In use</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowing({ kind, id: t.id })}
            className={`h-8 px-3 rounded-lg text-xs font-semibold border ${open ? 'bg-navy-50 border-navy-200 text-navy-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
            {open ? 'Showing preview' : 'Preview'}
          </button>
          {canChange && !active && data.templates[kind].length > 1 && (
            <button type="button" disabled={saving} onClick={() => choose(t.id)}
              className="h-8 px-3 rounded-lg text-xs font-semibold bg-navy-800 hover:bg-navy-700 text-white disabled:opacity-50" data-testid={`use-${kind}-${t.id}`}>
              Use this template
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title inline-flex items-center gap-2"><LayoutTemplate className="w-6 h-6 text-teal-600" /> Bill Template</h1>
        <p className="text-sm text-slate-500 max-w-2xl">
          Choose how page 1 of the printed bill looks. The preview uses your company name, logo and stamp from Settings with a sample bill.
          Form A2, the Annexure and the FEMA declaration keep their fixed RBI layouts.
          {!canChange && ' Only an administrator can change the template.'}
        </p>
      </div>

      {data && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className="xl:col-span-2 space-y-5">
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Retail bills (Tax Invoice)</h2>
              {data.templates.retail.map((t) => card('retail', t))}
            </section>
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Bulk purchase / sale (Purchase & Sell Memo)</h2>
              {data.templates.corporate.map((t) => card('corporate', t))}
            </section>
          </div>
          <div className="xl:col-span-3 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#eef1f7] text-sm">
              <span className="font-medium text-slate-700">Preview: {data.templates[showing.kind].find((t) => t.id === showing.id)?.name} ({showing.kind})</span>
              <a href={previewUrl(showing.kind, showing.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
                Open <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <iframe key={`${showing.kind}-${showing.id}`} title="Bill template preview" src={previewUrl(showing.kind, showing.id)} className="w-full h-[78vh] bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
}
