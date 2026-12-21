import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

/** A blocking pop-up that says an ID document has expired. */
export default function ExpiredIdDialog({ messages, onClose }) {
  if (!messages?.length) return null;
  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="expired-id-title" data-testid="expired-id-dialog">
      <div className="bg-white rounded-xl border border-rose-200 shadow-xl w-full max-w-md p-5">
        <div className="flex items-start gap-3">
          <div className="shrink-0 w-9 h-9 rounded-full bg-rose-100 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-rose-700" />
          </div>
          <div className="space-y-2">
            <h2 id="expired-id-title" className="text-base font-semibold text-slate-900">ID document has expired</h2>
            {messages.map((m) => (
              <p key={m} className="text-sm text-slate-700">{m}</p>
            ))}
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <button type="button" autoFocus onClick={onClose} className="px-4 py-2 bg-navy-800 hover:bg-navy-700 text-white text-sm font-medium rounded-lg">
            OK, I'll fix it
          </button>
        </div>
      </div>
    </div>
  );
}

/** State for the pop-up: `show(messages)` opens it, `dialog` is the element to render. */
export function useExpiredIdDialog(onClosed) {
  const [messages, setMessages] = useState([]);
  const show = (m) => setMessages((Array.isArray(m) ? m : [m]).filter(Boolean));
  const dialog = <ExpiredIdDialog messages={messages} onClose={() => { setMessages([]); onClosed?.(); }} />;
  return { show, dialog };
}
