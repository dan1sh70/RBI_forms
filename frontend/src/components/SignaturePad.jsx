import { useRef, useState } from 'react';
import { Eraser, Upload } from 'lucide-react';

export default function SignaturePad({ label, value, onChange }) {
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvasRef.current.width,
      y: ((clientY - rect.top) / rect.height) * canvasRef.current.height
    };
  };

  const startDraw = (e) => {
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
    setDrawing(true);
  };

  const draw = (e) => {
    if (!drawing) return;
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawing) return;
    setDrawing(false);
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clear = () => {
    const ctx = canvasRef.current.getContext('2d');
    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    onChange('');
  };

  const handleUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onChange(reader.result);
    reader.readAsDataURL(file);
  };

  return (
    <div className="border border-slate-200 rounded-xl p-3 bg-white">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-700">{label}</span>
        <div className="flex items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
            <Upload className="w-3.5 h-3.5" />
            Upload
            <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
          </label>
          <button type="button" onClick={clear} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600">
            <Eraser className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={320}
        height={90}
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
        className="w-full h-24 bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-crosshair touch-none"
      />
      {value && (
        <div className="mt-2 flex items-center gap-2">
          <img src={value} alt={label} className="h-8 border border-slate-200 rounded bg-white px-1" />
          <span className="text-[11px] text-emerald-600 font-medium">Signature captured</span>
        </div>
      )}
    </div>
  );
}
