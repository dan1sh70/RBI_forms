import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/client';

export default function FormSubmissionsPage() {
  const [submissions, setSubmissions] = useState([]);

  useEffect(() => {
    api
      .get('/forms/submissions')
      .then((res) => setSubmissions(res.data.items || []))
      .catch(() => toast.error('Failed to load submissions'));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Form Submissions</h1>
        <p className="text-xs text-slate-500">Submitted dynamic compliance forms linked to customers and invoices.</p>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
              <th className="pb-2.5">Form</th>
              <th className="pb-2.5">Customer</th>
              <th className="pb-2.5">Submitted By</th>
              <th className="pb-2.5">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {submissions.map((s) => (
              <tr key={s._id}>
                <td className="py-3 font-medium text-slate-900">{s.formTemplateId?.name || 'Form'}</td>
                <td className="py-3 text-slate-700">{s.customerId?.fullName || '—'}</td>
                <td className="py-3 text-slate-600">{s.submittedBy?.name || '—'}</td>
                <td className="py-3 text-slate-500 text-xs">{new Date(s.createdAt).toLocaleString('en-IN')}</td>
              </tr>
            ))}
            {submissions.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-400 text-xs">
                  No form submissions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
