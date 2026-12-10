import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Download, RefreshCw, WifiOff, X, Share } from 'lucide-react';
import { canPromptInstall, isIos, isStandalone, promptInstall, subscribeInstall } from './installPrompt';

export function useInstall() {
  const available = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const standalone = typeof window !== 'undefined' && isStandalone();
  // Safari never fires the install event, so offer the "Add to Home Screen" steps there instead.
  const manual = !available && !standalone && isIos();
  return { available, manual, standalone, install: promptInstall };
}

export function InstallButton({ className = '', compact = false }) {
  const { available, manual, install } = useInstall();
  const [showHelp, setShowHelp] = useState(false);
  if (!available && !manual) return null;
  return (
    <>
      <button
        type="button"
        data-testid="install-app"
        onClick={() => (available ? install() : setShowHelp(true))}
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-colors ${className}`}
        title="Install HoldOnn as an app"
      >
        <Download className="w-4 h-4" />
        {!compact && <span>Install app</span>}
      </button>
      {showHelp && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-end sm:items-center justify-center p-4" onClick={() => setShowHelp(false)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl space-y-3 text-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Install HoldOnn</h2>
              <button onClick={() => setShowHelp(false)} className="p-1 text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <ol className="list-decimal pl-5 space-y-1.5 text-slate-600">
              <li>Tap the <Share className="inline w-4 h-4 -mt-0.5" /> Share button in Safari.</li>
              <li>Choose <b>Add to Home Screen</b>.</li>
              <li>Tap <b>Add</b>. HoldOnn opens full screen from your home screen.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}

// Shows a small card when a new version has been deployed, so the counter staff never run stale code.
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for a new version every hour while the app stays open all day at the counter.
      if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    }
  });
  if (!needRefresh) return null;
  return (
    <div role="status" className="fixed z-[70] left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 w-[calc(100%-2rem)] max-w-sm bg-slate-900 text-white rounded-2xl shadow-2xl p-4 flex items-center gap-3">
      <RefreshCw className="w-5 h-5 text-teal-300 shrink-0" />
      <div className="flex-1 text-sm">A new version of HoldOnn is ready.</div>
      <button onClick={() => updateServiceWorker(true)} className="px-3 py-1.5 rounded-lg bg-teal-500 text-slate-900 text-sm font-semibold">Update</button>
      <button onClick={() => setNeedRefresh(false)} className="p-1 text-slate-400" aria-label="Later"><X className="w-4 h-4" /></button>
    </div>
  );
}

export function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (online) return null;
  return (
    <div data-testid="offline-banner" className="bg-amber-500 text-amber-950 text-xs font-semibold px-4 py-2 flex items-center justify-center gap-2">
      <WifiOff className="w-4 h-4" />
      You are offline. Bills and payments can't be saved until the connection is back.
    </div>
  );
}
