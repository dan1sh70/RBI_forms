import toast from 'react-hot-toast';
import { readSmallImage } from '../utils/imageUpload';
import { Stamp, Upload, Trash2 } from 'lucide-react';

// Spots the stamp can go, drawn on a small A4 page (left/top in % of the page).
const SPOTS = [
  { id: 'top-right', label: 'Top right', left: 84, top: 6 },
  { id: 'signatory', label: 'Over "Authorised Signatory"', left: 84, top: 52 },
  { id: 'bottom-left', label: 'Bottom left', left: 16, top: 90 },
  { id: 'bottom-center', label: 'Bottom centre', left: 50, top: 90 },
  { id: 'bottom-right', label: 'Bottom right', left: 84, top: 90 }
];
const PAGES = [['first', 'Tax invoice only (page 1)'], ['all', 'Every page']];
const SIZE_OPTIONS = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']];
const SIZES = { small: 12, medium: 16, large: 20.8 }; // width on the small page, in %

function Select({ label, options, ...props }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      <select className="w-full h-10 px-3 border border-slate-200 rounded-lg" {...props}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  );
}

export default function StampSettings({ company, setCompany, canEdit }) {
  const position = company.stampPosition || 'signatory';
  const pages = company.stampPages || 'first';
  const size = company.stampSize || 'medium';
  const set = (patch) => setCompany((c) => ({ ...c, ...patch }));
  const spot = SPOTS.find((s) => s.id === position) || SPOTS[1];

  const onFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return toast.error('Stamp must be under 3 MB');
    // Same size the server keeps (500 x 500).
    readSmallImage(f, 500, 500)
      .then((stamp) => set({ stamp }))
      .catch((err) => toast.error(err.message));
  };

  return (
    <div className="sm:col-span-2 pb-4 border-b border-slate-100" data-testid="stamp-settings">
      <div className="flex items-center gap-2 mb-1">
        <Stamp className="w-4 h-4 text-saffron-600" />
        <div className="text-sm font-semibold text-slate-800">
          Company stamp <span className="font-normal text-slate-400">(optional)</span>
        </div>
      </div>
      <p className="text-xs text-slate-500 mb-4">Printed on the bill where you choose. Leave it empty and bills print without a stamp.</p>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Small drawing of page 1 */}
        <div className="shrink-0">
          <div
            className="relative w-[170px] aspect-[595/842] bg-white border border-slate-300 rounded-md shadow-sm overflow-hidden"
            aria-label="Where the stamp goes on the bill"
          >
            <div className="absolute left-[8%] top-[5%] w-[26%] h-[6%] rounded-sm bg-slate-200" />
            <div className="absolute left-[30%] top-[9%] w-[40%] h-[2.5%] rounded-sm bg-slate-300" />
            {[16, 20, 24, 28, 32, 36].map((t) => (
              <div key={t} className="absolute left-[8%] right-[8%] h-[1.4%] rounded-sm bg-slate-100" style={{ top: `${t}%` }} />
            ))}
            <div className="absolute left-[8%] right-[8%] top-[40%] h-[8%] border border-slate-200 rounded-sm" />
            <div className="absolute left-[6%] w-[24%] top-[56%] h-px bg-slate-400" />
            <div className="absolute right-[6%] w-[26%] top-[56%] h-px bg-slate-400" />
            <div className="absolute left-[8%] right-[8%] top-[64%] h-[10%] border border-slate-200 rounded-sm" />
            {SPOTS.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={!canEdit}
                title={s.label}
                aria-label={s.label}
                data-testid={`stamp-spot-${s.id}`}
                onClick={() => set({ stampPosition: s.id })}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 transition-colors ${
                  position !== s.id
                    ? 'bg-white/90 border-slate-300 hover:border-saffron-500'
                    : company.stamp
                      ? 'opacity-0'
                      : 'bg-saffron-500 border-saffron-600'
                }`}
                style={{ left: `${s.left}%`, top: `${s.top}%` }}
              />
            ))}
            {company.stamp && (
              <img
                src={company.stamp}
                alt=""
                className="absolute -translate-x-1/2 -translate-y-1/2 object-contain opacity-85 pointer-events-none rounded-full ring-2 ring-saffron-500 ring-offset-1"
                style={{ left: `${spot.left}%`, top: `${spot.top}%`, width: `${SIZES[size]}%` }}
              />
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-2 w-[170px] text-center">Page 1, tap a dot to move it</div>
        </div>

        <div className="flex-1 space-y-4 min-w-0">
          <div className="flex items-center gap-3">
            <div className="w-20 h-20 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden">
              {company.stamp ? (
                <img src={company.stamp} alt="Company stamp" className="max-w-full max-h-full object-contain" data-testid="stamp-preview" />
              ) : (
                <Stamp className="w-7 h-7 text-slate-300" />
              )}
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 h-9 px-3 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 text-xs font-semibold">
                  <Upload className="w-3.5 h-3.5" />
                  {company.stamp ? 'Change stamp' : 'Upload stamp'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" data-testid="stamp-input" onChange={onFile} />
                </label>
                {company.stamp && (
                  <button
                    type="button"
                    onClick={() => set({ stamp: '' })}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Position"
              options={SPOTS.map((s) => [s.id, s.label])}
              disabled={!canEdit}
              value={position}
              onChange={(e) => set({ stampPosition: e.target.value })}
              data-testid="stamp-position"
            />
            <Select label="Pages" options={PAGES} disabled={!canEdit} value={pages} onChange={(e) => set({ stampPages: e.target.value })} data-testid="stamp-pages" />
            <Select label="Size" options={SIZE_OPTIONS} disabled={!canEdit} value={size} onChange={(e) => set({ stampSize: e.target.value })} data-testid="stamp-size" />
          </div>

          <p className="text-[11px] text-slate-500">
            A round stamp scanned as a PNG with a transparent background looks best. With "Every page", the signatory spot sits where the
            official signs on the FEMA page and at the bottom right on the other pages. Click Save below to keep your changes.
          </p>
        </div>
      </div>
    </div>
  );
}
