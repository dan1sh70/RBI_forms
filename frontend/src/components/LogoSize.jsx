import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

// The same limits the server keeps, in % of the normal size.
const MIN = 50;
const MAX = 200;
const STEP = 10;
const PAGE_W = 595; // A4 width in points; the drawing below uses the bill's own measurements
const at = (points) => `${(points / PAGE_W) * 100}cqw`;

export default function LogoSize({ company, setCompany, canEdit }) {
  const [shape, setShape] = useState(null); // the picture's own width and height
  const size = Number(company.logoSize) || 100;
  const set = (value) => setCompany((c) => ({ ...c, logoSize: Math.min(MAX, Math.max(MIN, value)) }));

  // Fits 84 x 64 points at 100%, as on the printed bill.
  const k = shape ? Math.min(84 / shape.w, 64 / shape.h) * (size / 100) : 0;
  const w = shape ? shape.w * k : 0;
  const h = shape ? shape.h * k : 0;
  const top = Math.max(12, Math.min(26, 90 - h));
  const headEnd = Math.max(98, top + h + 6);
  const textLeft = Math.max(135, 24 + w + 10);
  const button = 'w-9 h-9 inline-flex items-center justify-center border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40';

  return (
    <div className="w-full flex flex-col md:flex-row md:items-center gap-4" data-testid="logo-size">
      <div className="w-full max-w-md shrink-0 [container-type:inline-size]">
        <div
          className="relative bg-white border border-slate-300 rounded-md shadow-sm overflow-hidden"
          style={{ height: at(headEnd + 30) }}
          aria-label="Logo size at the top of the bill"
        >
          <img
            src={company.logo}
            alt=""
            onLoad={(e) => setShape({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className="absolute max-w-none"
            style={{ left: at(24), top: at(top), width: at(w), height: at(h) }}
            data-testid="logo-size-preview"
          />
          <div className="absolute text-center font-bold text-slate-800 truncate" style={{ left: at(textLeft), width: at(535 - textLeft), top: at(28), fontSize: at(14), lineHeight: 1.2 }}>
            {(company.companyName || 'Company name').toUpperCase()}
          </div>
          {[52, 64, 76].map((y) => (
            <div key={y} className="absolute rounded-sm bg-slate-200" style={{ left: at(textLeft + 40), width: at(455 - textLeft), top: at(y), height: at(5) }} />
          ))}
          <div className="absolute bg-slate-700" style={{ left: at(24), right: at(24), top: at(headEnd), height: 1 }} />
          <div className="absolute rounded-sm bg-slate-300" style={{ left: at(215), width: at(165), top: at(headEnd + 9), height: at(8) }} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-600">Logo size on the bill</div>
        <div className="flex items-center gap-2">
          <button type="button" className={button} disabled={!canEdit || size <= MIN} onClick={() => set(size - STEP)} aria-label="Decrease logo size" data-testid="logo-smaller">
            <Minus className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={MIN}
            max={MAX}
            step={STEP}
            value={size}
            disabled={!canEdit}
            onChange={(e) => set(Number(e.target.value))}
            className="w-32 accent-navy-800"
            aria-label="Logo size"
            data-testid="logo-size-slider"
          />
          <button type="button" className={button} disabled={!canEdit || size >= MAX} onClick={() => set(size + STEP)} aria-label="Increase logo size" data-testid="logo-bigger">
            <Plus className="w-4 h-4" />
          </button>
          <span className="w-12 text-sm font-semibold text-slate-800 tabular-nums" data-testid="logo-size-value">{size}%</span>
          {canEdit && size !== 100 && (
            <button type="button" onClick={() => set(100)} className="text-xs font-semibold text-teal-700 hover:underline">Reset</button>
          )}
        </div>
        <p className="text-[11px] text-slate-500 max-w-xs">If a bill is very full, a large logo prints a little smaller so the bill stays on one page.</p>
      </div>
    </div>
  );
}
