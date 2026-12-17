import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const PAGE_SIZE_PRESETS = [10, 50];
export const MAX_PAGE_SIZE = 500;
const clampSize = (n) => Math.min(Math.max(parseInt(n, 10) || 0, 1), MAX_PAGE_SIZE);

/** Rows per page for one list, remembered in this browser. */
export function usePageSize(listKey, fallback = 10) {
  const storageKey = `holdonn.pageSize.${listKey}`;
  const [size, setSize] = useState(() => {
    try {
      const v = parseInt(localStorage.getItem(storageKey), 10);
      return v >= 1 && v <= MAX_PAGE_SIZE ? v : fallback;
    } catch {
      return fallback;
    }
  });
  const update = (n) => {
    const v = clampSize(n);
    setSize(v);
    try {
      localStorage.setItem(storageKey, String(v));
    } catch {
      /* private mode: keep it for this visit only */
    }
  };
  return [size, update];
}

// Objects (a freshly loaded report) count as changed when they are a new object, without comparing their contents.
const objIds = new WeakMap();
let nextObjId = 0;
const keyOf = (v) => {
  if (!v || typeof v !== 'object') return v;
  if (!objIds.has(v)) objIds.set(v, `#${(nextObjId += 1)}`);
  return objIds.get(v);
};

/**
 * Page state for a list: page number plus remembered page size.
 * The page goes back to 1 whenever a value in resetOn changes (filters, search, tabs) or the size changes.
 */
export function usePaging(listKey, resetOn = [], fallback = 10) {
  const [pageSize, setPageSizeRaw] = usePageSize(listKey, fallback);
  // The page is tied to the filters it was picked under, so a filter change reads as page 1 in the same render.
  const resetKey = JSON.stringify([...resetOn.map(keyOf), pageSize]);
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const page = state.key === resetKey ? state.page : 1;
  const setPage = (n) => setState({ key: resetKey, page: typeof n === 'function' ? n(page) : n });
  const setPageSize = (n) => setPageSizeRaw(n);
  return { page, setPage, pageSize, setPageSize };
}

/** Slices a list that is already fully loaded (report tables and the like). */
export function useClientPage(items, listKey, resetOn = [], fallback = 10) {
  const paging = usePaging(listKey, resetOn, fallback);
  const total = items?.length || 0;
  const pages = Math.max(1, Math.ceil(total / paging.pageSize));
  const page = Math.min(paging.page, pages);
  const rows = useMemo(() => (items || []).slice((page - 1) * paging.pageSize, page * paging.pageSize), [items, page, paging.pageSize]);
  return { ...paging, page, rows, total, offset: (page - 1) * paging.pageSize };
}

// 1 … 4 5 6 … 20
const pageList = (page, pages) => {
  const want = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => want.add(n));
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((n) => want.add(n));
  const nums = [...want].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1] > 1) out.push(n - nums[i - 1] === 2 ? n - 1 : `gap${n}`);
    out.push(n);
  });
  return out;
};

/**
 * "Showing 11–20 of 134", rows per page (10, 50 or a custom number) and page buttons.
 * Renders nothing when the list is empty.
 */
export default function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, loading = false, className = '', testId = 'pagination' }) {
  const isPreset = PAGE_SIZE_PRESETS.includes(pageSize);
  const [customOpen, setCustomOpen] = useState(!isPreset);
  const [draft, setDraft] = useState(String(pageSize));
  useEffect(() => {
    setDraft(String(pageSize));
    if (!PAGE_SIZE_PRESETS.includes(pageSize)) setCustomOpen(true);
  }, [pageSize]);

  if (!total) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const applyCustom = () => {
    const v = clampSize(draft);
    if (!parseInt(draft, 10)) return setDraft(String(pageSize));
    setDraft(String(v));
    if (v !== pageSize) onPageSizeChange(v);
  };
  const pickSize = (value) => {
    if (value === 'custom') {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    onPageSizeChange(Number(value));
  };
  const go = (n) => !loading && n >= 1 && n <= pages && n !== page && onPageChange(n);
  const navBtn = 'inline-flex items-center justify-center h-8 min-w-8 px-2 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-[#eef1f7] bg-[#fafbfe] text-xs text-slate-500 ${className}`} data-testid={testId}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums" data-testid={`${testId}-range`}>
          Showing <b className="text-slate-700">{from}–{to}</b> of <b className="text-slate-700">{total.toLocaleString('en-IN')}</b>
        </span>
        <label className="inline-flex items-center gap-1.5">
          <span>Rows</span>
          <select
            value={customOpen ? 'custom' : String(pageSize)}
            onChange={(e) => pickSize(e.target.value)}
            className="h-8 pl-2 pr-7 text-xs border border-slate-200 rounded-lg bg-white"
            aria-label="Rows per page"
            data-testid={`${testId}-size`}
          >
            {PAGE_SIZE_PRESETS.map((n) => <option key={n} value={n}>{n}</option>)}
            <option value="custom">Custom…</option>
          </select>
        </label>
        {customOpen && (
          <input
            type="number"
            min={1}
            max={MAX_PAGE_SIZE}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={applyCustom}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), applyCustom())}
            className="h-8 w-20 px-2 text-xs border border-slate-200 rounded-lg bg-white tabular-nums"
            aria-label={`Custom rows per page, 1 to ${MAX_PAGE_SIZE}`}
            title={`Type a number from 1 to ${MAX_PAGE_SIZE}, then press Enter`}
            data-testid={`${testId}-custom`}
          />
        )}
      </div>
      {pages > 1 && (
        <nav className="flex items-center gap-1" aria-label="Pages">
          <button type="button" onClick={() => go(page - 1)} disabled={page <= 1 || loading} className={`${navBtn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`} aria-label="Previous page" data-testid={`${testId}-prev`}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          {pageList(page, pages).map((n) =>
            typeof n === 'string' ? (
              <span key={n} className="px-1 text-slate-400">…</span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => go(n)}
                aria-current={n === page ? 'page' : undefined}
                className={`${navBtn} ${n === page ? 'bg-navy-800 border-navy-800 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                data-testid={`${testId}-page-${n}`}
              >
                {n}
              </button>
            )
          )}
          <button type="button" onClick={() => go(page + 1)} disabled={page >= pages || loading} className={`${navBtn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`} aria-label="Next page" data-testid={`${testId}-next`}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </nav>
      )}
    </div>
  );
}
