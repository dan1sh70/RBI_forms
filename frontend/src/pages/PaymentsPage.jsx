import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/client';

export default function PaymentsPage() {
  const [payments, setPayments] = useState([]);

  useEffect(() => {
    api
      .get('/payments')
      .then((res) => setPayments(res.data.items || []))
      .catch(() => toast.error('Failed to load payments'));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Payments</h1>
        <p className="text-xs text-slate-500">Track Cash, Cheque/DD, Bank Transfer, Card, and UPI receipts.</p>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-slate-500 border-b border-slate-100">
              <th className="pb-2.5">Invoice</th>
              <th className="pb-2.5">Customer</th>
              <th className="pb-2.5">Mode</th>
              <th className="pb-2.5">Amount</th>
              <th className="pb-2.5">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.map((p) => (
              <tr key={p._id}>
                <td className="py-3 font-medium text-teal-700">{p.invoiceId?.invoiceNumber || '—'}</td>
                <td className="py-3 text-slate-800">{p.customerId?.fullName || '—'}</td>
                <td className="py-3 text-slate-600">{p.paymentMode}</td>
                <td className="py-3 font-semibold text-slate-900">₹{p.amount?.toLocaleString('en-IN')}</td>
                <td className="py-3 text-slate-500 text-xs">{new Date(p.paymentDate).toLocaleDateString('en-IN')}</td>
              </tr>
            ))}
            {payments.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                  No payment records yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
