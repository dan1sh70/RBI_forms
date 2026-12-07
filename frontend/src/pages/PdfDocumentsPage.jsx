import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileCheck2, Eye } from 'lucide-react';
import api from '../api/client';
import PdfPreviewModal from '../components/PdfPreviewModal';

export default function PdfDocumentsPage() {
  const [docs, setDocs] = useState([]);
  const [previewDoc, setPreviewDoc] = useState(null);

  useEffect(() => {
    api
      .get('/pdfs')
      .then((res) => setDocs(res.data.items || []))
      .catch(() => toast.error('Failed to load PDF documents'));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">PDF Documents</h1>
        <p className="text-xs text-slate-500">Private storage archive of generated 4-page A4 RBI compliance PDFs.</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
              <th className="pb-2.5">File Name</th>
              <th className="pb-2.5">Invoice No</th>
              <th className="pb-2.5">Customer</th>
              <th className="pb-2.5">Validation</th>
              <th className="pb-2.5">Generated</th>
              <th className="pb-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {docs.map((d) => (
              <tr key={d._id} className="hover:bg-slate-50/70">
                <td className="py-3 font-medium text-slate-900 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-teal-700" />
                  {d.fileName}
                </td>
                <td className="py-3 text-teal-700 font-medium">{d.invoiceNumber}</td>
                <td className="py-3 text-slate-700">{d.customerId?.fullName || '—'}</td>
                <td className="py-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      d.validationStatus === 'passed' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {d.validationStatus}
                  </span>
                </td>
                <td className="py-3 text-slate-500 text-xs">{new Date(d.createdAt).toLocaleString('en-IN')}</td>
                <td className="py-3 text-right">
                  <button
                    onClick={() => setPreviewDoc(d)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </button>
                </td>
              </tr>
            ))}
            {docs.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                  No PDFs generated yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {previewDoc && (
        <PdfPreviewModal
          documentId={previewDoc._id}
          fileName={previewDoc.fileName}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
