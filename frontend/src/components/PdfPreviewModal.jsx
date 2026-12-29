import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as pdfjsLib from 'pdfjs-dist';
// Bundled with the app, so the preview works offline and doesn't wait on a CDN.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { X, ZoomIn, ZoomOut, Download, Printer, ChevronLeft, ChevronRight, Maximize2, Loader2, FileText } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// One page, drawn sharp on high-resolution screens. `width` is the on-screen width in CSS pixels.
function PdfPage({ pdfDoc, number, width, registerRef }) {
  const canvasRef = useRef(null);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    let task;
    let cancelled = false;
    pdfDoc.getPage(number).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      const dpr = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvasContext: canvas.getContext('2d'), viewport });
      task.promise.catch(() => {});
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdfDoc, number, width]);

  return (
    <div ref={registerRef} data-page={number} className="relative shrink-0" style={{ width }}>
      <canvas
        ref={canvasRef}
        data-testid={`pdf-page-${number}`}
        className="block bg-white rounded-sm shadow-[0_10px_40px_-10px_rgba(0,0,0,0.6)]"
        style={{ width, height: width * ratio }}
      />
      <div className="absolute -bottom-6 inset-x-0 text-center text-[11px] text-slate-400">Page {number}</div>
    </div>
  );
}

export default function PdfPreviewModal({ documentId, fileName, onClose }) {
  const scrollRef = useRef(null);
  const pageRefs = useRef({});
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(null); // null = fit to the window width
  const [areaWidth, setAreaWidth] = useState(800);
  const [error, setError] = useState('');

  const fileUrl = `/api/pdfs/${documentId}/file`;

  useEffect(() => {
    let active = true;
    let task;
    setPdfDoc(null);
    setError('');
    // Fetch the file ourselves first, so a server error (signed out, database down, file
    // missing) shows its real reason instead of a generic "could not open".
    (async () => {
      let res;
      try {
        res = await fetch(fileUrl, { credentials: 'include' });
      } catch {
        throw new Error('Could not reach the server. Check that the backend is running.');
      }
      if (!res.ok) {
        let message = '';
        try {
          message = (await res.json())?.message || '';
        } catch { /* not JSON */ }
        if (res.status === 401) message = 'Your session has ended. Sign in again to view this bill.';
        else if (/ECONNREFUSED|MongoServerSelectionError|buffering timed out/i.test(message)) {
          message = 'The server cannot reach its database right now. Restart the backend and try again.';
        }
        throw new Error(message || `The server could not send this PDF (error ${res.status}).`);
      }
      const data = new Uint8Array(await res.arrayBuffer());
      if (!active) return;
      task = pdfjsLib.getDocument({ data });
      const doc = await task.promise.catch((err) => {
        // Only blame the file when it really is the file; the viewer itself can also fail to start.
        if (err?.name === 'InvalidPDFException') throw new Error('This file is not a readable PDF. Try Download instead.');
        console.error('PDF viewer failed', err);
        throw new Error('The bill viewer could not start. Reload the app, or use Download.');
      });
      if (!active) return;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setCurrent(1);
    })().catch((err) => active && setError(err.message || 'Could not open this PDF. Try Download instead.'));
    return () => {
      active = false;
      task?.destroy();
    };
  }, [fileUrl]);

  // Track the space available so "fit" fills the window, up to a comfortable reading width.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAreaWidth(el.clientWidth));
    ro.observe(el);
    setAreaWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const fitWidth = Math.max(280, Math.min(areaWidth - 48, 980));
  const pageWidth = zoom ? Math.round(595 * zoom) : fitWidth;
  const percent = Math.round((pageWidth / 595) * 100);

  // Lock the page behind the viewer and close on Escape.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' || e.key === 'PageDown') goTo(current + 1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') goTo(current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  });

  // The page indicator follows scrolling.
  const onScroll = () => {
    const box = scrollRef.current;
    if (!box) return;
    const mid = box.scrollTop + box.clientHeight / 3;
    let page = 1;
    Object.entries(pageRefs.current).forEach(([n, el]) => {
      if (el && el.offsetTop <= mid) page = Math.max(page, Number(n));
    });
    setCurrent(page);
  };

  const goTo = useCallback(
    (n) => {
      const page = Math.min(Math.max(1, n), numPages || 1);
      pageRefs.current[page]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrent(page);
    },
    [numPages]
  );

  const zoomBy = (step) => setZoom(Math.min(2.5, Math.max(0.5, (pageWidth / 595) + step)));

  const handlePrint = () => {
    const win = window.open(fileUrl, '_blank');
    if (win) win.addEventListener('load', () => win.print());
  };

  const iconBtn = 'w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:hover:bg-transparent';

  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#0a1430]" role="dialog" aria-modal="true" aria-label="PDF preview" data-testid="pdf-viewer">
      {/* Toolbar */}
      <div className="shrink-0 bg-[#0a1430] border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="h-14 px-3 sm:px-4 flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-saffron-500/15 text-saffron-400 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-white truncate">{fileName || 'Bill preview'}</div>
            <div className="text-[11px] text-slate-400">{numPages ? `${numPages} pages · A4` : 'Opening…'}</div>
          </div>

          <div className="hidden sm:flex items-center gap-1 bg-white/5 rounded-xl px-1 py-1">
            <button onClick={() => goTo(current - 1)} disabled={current <= 1} className={iconBtn} aria-label="Previous page">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs text-slate-200 tabular-nums w-16 text-center" data-testid="pdf-page-indicator">
              {current} / {numPages || '–'}
            </span>
            <button onClick={() => goTo(current + 1)} disabled={current >= numPages} className={iconBtn} aria-label="Next page">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1 bg-white/5 rounded-xl px-1 py-1">
            <button onClick={() => zoomBy(-0.15)} className={iconBtn} aria-label="Zoom out">
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs text-slate-200 tabular-nums w-11 text-center">{percent}%</span>
            <button onClick={() => zoomBy(0.15)} className={iconBtn} aria-label="Zoom in">
              <ZoomIn className="w-4 h-4" />
            </button>
            <button onClick={() => setZoom(null)} className={`${iconBtn} ${zoom === null ? 'text-saffron-400' : ''}`} title="Fit to width" aria-label="Fit to width">
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>

          <a
            href={fileUrl}
            download={fileName || 'bill.pdf'}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-saffron-500 hover:bg-saffron-400 !text-navy-950 text-white text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Download</span>
          </a>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-saffron-500 hover:bg-saffron-400 text-slate-950 text-xs font-semibold"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">Print</span>
          </button>
          <button onClick={onClose} className={`${iconBtn} ml-1`} aria-label="Close preview" data-testid="pdf-close">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Pages */}
      <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-auto bg-[radial-gradient(ellipse_at_top,#13254f,#0a1430_60%)]">
        {error ? (
          <div className="h-full flex items-center justify-center text-sm text-rose-300 px-6 text-center">{error}</div>
        ) : !pdfDoc ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-300 text-sm">
            <Loader2 className="w-7 h-7 animate-spin text-saffron-400" />
            Opening the bill…
          </div>
        ) : (
          <div className="min-w-fit flex flex-col items-center gap-12 px-6 pt-8 pb-16">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
              <PdfPage key={n} pdfDoc={pdfDoc} number={n} width={pageWidth} registerRef={(el) => (pageRefs.current[n] = el)} />
            ))}
          </div>
        )}
      </div>

      {/* Phone page switcher */}
      {numPages > 1 && (
        <div className="sm:hidden shrink-0 flex items-center justify-center gap-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] bg-[#0a1430] border-t border-white/10">
          <button onClick={() => goTo(current - 1)} disabled={current <= 1} className={iconBtn} aria-label="Previous page">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-xs text-slate-200 tabular-nums">
            Page {current} of {numPages}
          </span>
          <button onClick={() => goTo(current + 1)} disabled={current >= numPages} className={iconBtn} aria-label="Next page">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}
