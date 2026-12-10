import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
// Bundled with the app, so the preview works offline and doesn't wait on a CDN.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { X, ZoomIn, ZoomOut, Download, Printer, ChevronLeft, ChevronRight } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export default function PdfPreviewModal({ documentId, fileName, onClose }) {
  const canvasRef = useRef(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(4);
  const [scale, setScale] = useState(1.15);
  const [loading, setLoading] = useState(true);

  const fileUrl = `/api/pdfs/${documentId}/file`;

  useEffect(() => {
    let active = true;
    setLoading(true);
    pdfjsLib
      .getDocument({ url: fileUrl, withCredentials: true })
      .promise.then((doc) => {
        if (!active) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNum(1);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fileUrl]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    pdfDoc.getPage(pageNum).then((page) => {
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      page.render({ canvasContext: context, viewport });
    });
  }, [pdfDoc, pageNum, scale]);

  const handlePrint = () => {
    const win = window.open(fileUrl, '_blank');
    if (win) win.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 flex flex-col">
      <div className="h-14 bg-slate-900 text-white px-4 flex items-center justify-between border-b border-slate-800">
        <div className="text-sm font-semibold truncate">{fileName || '4-Page RBI Document Preview'}</div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            disabled={pageNum <= 1}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs px-2">
            Page {pageNum} / {numPages}
          </span>
          <button
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            disabled={pageNum >= numPages}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="w-px h-5 bg-slate-700 mx-1" />
          <button onClick={() => setScale((s) => Math.max(0.6, s - 0.15))} className="p-1.5 rounded bg-slate-800 hover:bg-slate-700">
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs w-12 text-center">{Math.round(scale * 100)}%</span>
          <button onClick={() => setScale((s) => Math.min(2.2, s + 0.15))} className="p-1.5 rounded bg-slate-800 hover:bg-slate-700">
            <ZoomIn className="w-4 h-4" />
          </button>
          <div className="w-px h-5 bg-slate-700 mx-1" />
          <a
            href={fileUrl}
            download={fileName || 'invoice.pdf'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </a>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-xs font-medium"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-slate-800 ml-2">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6 flex justify-center">
        {loading ? (
          <div className="text-white text-sm self-center">Rendering 4-page A4 PDF...</div>
        ) : (
          <canvas ref={canvasRef} className="shadow-2xl bg-white" />
        )}
      </div>
    </div>
  );
}
