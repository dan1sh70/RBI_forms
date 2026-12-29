import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

// The same limits the server keeps, in % of the normal size.
const MIN = 50;
const MAX = 200;
const STEP = 10;
const PAGE_W = 595; // A4 width in points; the drawing below uses the bill's own measurements
const at = (points) => `${(points / PAGE_W) * 100}cqw`;

// The part of the logo picture inside its blank margin, as the bill prints it.
const inkArea = (img) => {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const whole = { w, h, x: 0, y: 0, inkW: w, inkH: h };
  try {
    const canvas = document.createElement('canvas');
    const s = Math.min(1, 400 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * s));
    canvas.height = Math.max(1, Math.round(h * s));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let [x1, y1, x2, y2] = [canvas.width, canvas.height, -1, -1];
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const i = (y * canvas.width + x) * 4;
        if (Math.min(data[i], data[i + 1], data[i + 2]) >= 243) continue;
        x1 = Math.min(x1, x); x2 = Math.max(x2, x);
        y1 = Math.min(y1, y); y2 = Math.max(y2, y);
      }
    }
    if (x2 < 0) return whole;
    return { w, h, x: x1 / s, y: y1 / s, inkW: (x2 - x1 + 1) / s, inkH: (y2 - y1 + 1) / s };
  } catch {
    return whole;
  }
};

export default function LogoSize({ company, setCompany, canEdit }) {
  const [shape, setShape] = useState(null); // the picture's own width and height
  const size = Number(company.logoSize) || 100;
  const set = (value) => setCompany((c) => ({ ...c, logoSize: Math.min(MAX, Math.max(MIN, value)) }));

  // Fits 112 x 82 points at 100%, blank margin cut off, as on the printed bill (backend billLayout.js).
  const k = shape ? Math.min(112 / shape.w, 82 / shape.h) * (size / 100) : 0;
  const w = shape ? shape.inkW * k : 0;
  const h = shape ? shape.inkH * k : 0;
  const top = Math.max(10, Math.min(24, 96 - h));
  const TEXT_H = 46; // the name and the lines under it
  const tallest = Math.max(h, TEXT_H);
  const headEnd = top + tallest + (tallest > h ? 9 : 6);
  const logoTop = top + (tallest - h) / 2;
  const textTop = top + (tallest - TEXT_H) / 2;
  // Centred on the page, or beside a logo too wide for that.
  const textLeft = 24 + w + 10;
  const nameW = (company.companyName || 'Company name').length * 9.5;
  const onPage = 2 * (297.6 - textLeft) >= Math.max(nameW, 160);
  const textW = onPage ? 2 * (297.6 - textLeft) : 571 - textLeft;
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
            onLoad={(e) => setShape(inkArea(e.currentTarget))}
            className="absolute max-w-none"
            style={{ left: at(24 - (shape?.x || 0) * k), top: at(logoTop - (shape?.y || 0) * k), width: at((shape?.w || 0) * k), height: at((shape?.h || 0) * k) }}
            data-testid="logo-size-preview"
          />
          <div className="absolute text-center font-bold text-slate-800 truncate" style={{ left: at(textLeft), width: at(textW), top: at(textTop), fontSize: at(14), lineHeight: 1.2 }}>
            {(company.companyName || 'Company name').toUpperCase()}
          </div>
          {[21, 31, 41].map((y) => (
            <div key={y} className="absolute rounded-sm bg-slate-200" style={{ left: at(textLeft + textW / 2 - 70), width: at(140), top: at(textTop + y), height: at(5) }} />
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
