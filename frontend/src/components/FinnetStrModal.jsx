import { useState } from 'react';
import toast from 'react-hot-toast';
import { Download, X } from 'lucide-react';
import { downloadFinnet } from '../utils/finnetDownload';

const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm';

/**
 * The Principal Officer's STR form: which bills, and the grounds of suspicion. Builds the FIU-IND
 * FINnet 2.0 bulk upload zip (KYC + GT1 + GS1) to upload on FINGate. Nothing is sent to FIU from here.
 */
export default function FinnetStrModal({ billNumbers, branchCode, onClose }) {
  const [form, setForm] = useState({
    bills: billNumbers.join('\n'),
    reportRefNo: '',
    fundSource: '',
    fundDestination: '',
    narration: '',
    suspicionDueTo: '',
    sourceOfAlert: '',
    redFlagIndicator: '',
    otherRedFlag: '',
    offenceType: '',
    otherOffence: ''
  });
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState([]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { bills, reportRefNo, ...gos } = form;
      const w = await downloadFinnet('post', '/reports/finnet/str', {
        data: { billNumbers: bills.split(/[\s,]+/).filter(Boolean), reportRefNo, gos },
        params: { branchCode }
      });
      setWarnings(w);
      toast.success('STR file downloaded. Upload it on FINGate under Bulk Data Upload.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const field = (k, label, hint, extra = {}) => (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
      <input value={form[k]} onChange={set(k)} className={inputCls} {...extra} />
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={submit} className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto" data-testid="finnet-str">
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Prepare an STR for FIU-IND (FINnet 2.0)</h2>
            <p className="mt-1 text-xs text-slate-500">
              File within 7 working days of deciding the deal is suspicious. Never tell the customer. This only makes the upload file:
              you submit it on FINGate yourself.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-slate-500 hover:text-slate-800"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Bills in this STR (one bill number per line)</label>
            <textarea required rows={3} value={form.bills} onChange={set('bills')} className={`${inputCls} font-mono`} />
            <p className="mt-1 text-[11px] text-slate-500">Everyone on these bills goes in as a person of the report, with their KYC.</p>
          </div>
          {field('reportRefNo', 'Your report reference (optional)', 'Letters and digits, up to 20. Left blank, one is made from today\'s date and time.', { maxLength: 20 })}
          <div />
          {field('fundSource', 'Source of funds *', 'Where the customer\'s money came from, as far as you know.', { required: true, maxLength: 1000 })}
          {field('fundDestination', 'Destination of funds *', 'Where the money or currency went.', { required: true, maxLength: 1000 })}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Grounds of suspicion: narration *</label>
            <textarea required rows={6} maxLength={20000} value={form.narration} onChange={set('narration')} className={inputCls}
              placeholder="What happened, why it is unusual for this customer, what you checked, and why you concluded it is suspicious." />
            <p className="mt-1 text-[11px] text-slate-500 text-right">{form.narration.length.toLocaleString('en-IN')} / 20,000</p>
          </div>

          <div className="sm:col-span-2 pt-1 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-700">FIU's tags</p>
            <p className="text-[11px] text-slate-500">
              Copy these from the metadata files on FINGate, under Learning and Resources. Any you leave blank can be picked on the portal after
              uploading.
            </p>
          </div>
          {field('suspicionDueTo', 'Suspicion due to (entry ID)', 'From the Suspicious Category file.')}
          {field('sourceOfAlert', 'Source of alert (exact text)', 'From the Source of Alert file, word for word.')}
          {field('redFlagIndicator', 'Red flag indicator (entry ID)', 'From the Red Flag Indicator file.')}
          {field('otherRedFlag', 'Other red flag', 'Only if the indicator is "Other".', { maxLength: 50 })}
          {field('offenceType', 'Type of suspicion (entry ID)', 'From the Type of Offence file.')}
          {field('otherOffence', 'Other offence', 'Only if the type is "Other".', { maxLength: 50 })}
        </div>

        {warnings.length > 0 && (
          <div className="mx-5 mb-4 rounded-lg bg-amber-50 ring-1 ring-amber-200 p-3 text-xs text-amber-900 space-y-1" data-testid="finnet-warnings">
            <p className="font-semibold">Check these before you upload</p>
            <ul className="list-disc pl-4 space-y-0.5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        )}

        <div className="px-5 pb-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-2 text-sm border border-slate-200 rounded-lg">Close</button>
          <button disabled={busy} className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-navy-800 text-white rounded-lg disabled:opacity-60">
            <Download className="w-4 h-4" /> {busy ? 'Preparing…' : 'Download STR file'}
          </button>
        </div>
      </form>
    </div>
  );
}
