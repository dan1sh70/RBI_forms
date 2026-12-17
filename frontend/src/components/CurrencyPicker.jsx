import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';

// A currency box you can type in: "us", "dollar" or "usd" all find USD. Currencies with rates
// set stay at the top, as in CurrencyOptions. Enter picks the highlighted one and then moves on
// to the field named by data-next (the bill's enterToAdvance handler does that part).
const hasRate = (c) => Number(c.exchangeRate) > 0 || Number(c.buyRate) > 0 || Number(c.sellRate) > 0;

function rank(c, q) {
  if (!q) return 0;
  const code = c.code.toLowerCase();
  const name = (c.name || '').toLowerCase();
  if (code === q) return 0;
  if (code.startsWith(q)) return 1;
  if (name.startsWith(q)) return 2;
  if (name.split(/[\s-]+/).some((w) => w.startsWith(q))) return 3;
  if (code.includes(q) || name.includes(q)) return 4;
  return -1;
}

export default function CurrencyPicker({ currencies, value, onChange, id, className = '', ...rest }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scored = currencies
      .map((c, i) => ({ c, i, r: rank(c, q), rated: hasRate(c) }))
      .filter((x) => x.r >= 0);
    scored.sort((a, b) => (q ? a.r - b.r : 0) || Number(b.rated) - Number(a.rated) || a.i - b.i);
    return scored;
  }, [currencies, query]);

  const place = () => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 260), window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const vh = window.visualViewport?.height || window.innerHeight;
    const below = vh - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 200 && above > below;
    setPos({ left, width, top: up ? undefined : r.bottom + 4, bottom: up ? window.innerHeight - r.top + 4 : undefined, maxHeight: Math.max(160, Math.min(320, up ? above : below)) });
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    const onMove = () => place();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    window.visualViewport?.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
      window.visualViewport?.removeEventListener('resize', onMove);
    };
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const openList = () => {
    setQuery('');
    // Highlight the current currency so Enter keeps it.
    const order = [...currencies.filter(hasRate), ...currencies.filter((c) => !hasRate(c))];
    setActive(Math.max(0, order.findIndex((c) => c.code === value)));
    setOpen(true);
  };

  const pick = (code) => {
    if (code && code !== value) onChange(code);
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (e) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      openList();
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      // Pick, and let the event carry on to enterToAdvance so the cursor moves to the amount.
      pick(items[active]?.c.code);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
    } else if (e.key === 'Tab') {
      if (query) pick(items[active]?.c.code);
      else setOpen(false);
    }
  };

  const selected = currencies.find((c) => c.code === value);
  const firstOther = query ? -1 : items.findIndex((x) => !x.rated);
  const showGroups = !query && firstOther > 0;

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="characters"
        spellCheck={false}
        title={selected?.name}
        value={open ? query : value || ''}
        placeholder={open ? value || 'Search' : 'Search'}
        onFocus={openList}
        onClick={() => !open && openList()}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          if (!open) setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className={`${className} !pl-7 uppercase placeholder:normal-case`}
        {...rest}
      />
      {open && pos && createPortal(
        <ul
          ref={listRef}
          role="listbox"
          className="fixed z-[70] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl text-sm"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {items.length === 0 && <li className="px-3 py-2 text-slate-400">No currency matches “{query}”</li>}
          {items.map((x, idx) => (
            <li key={x.c._id || x.c.code}>
              {showGroups && idx === 0 && <div className="px-3 pt-1.5 pb-1 text-[11px] font-medium text-slate-400">Rates set</div>}
              {showGroups && idx === firstOther && <div className="mt-1 border-t border-slate-100 px-3 pt-2 pb-1 text-[11px] font-medium text-slate-400">Other currencies (enter rate)</div>}
              <button
                type="button"
                tabIndex={-1}
                data-idx={idx}
                data-code={x.c.code}
                role="option"
                aria-selected={x.c.code === value}
                onClick={() => {
                  pick(x.c.code);
                  const next = inputRef.current?.dataset.next && document.querySelector(inputRef.current.dataset.next);
                  (next || inputRef.current)?.focus();
                }}
                onMouseEnter={() => setActive(idx)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left ${idx === active ? 'bg-slate-100' : ''}`}
              >
                <span className={`w-10 font-semibold ${x.c.code === value ? 'text-teal-700' : 'text-slate-900'}`}>{x.c.code}</span>
                <span className="truncate text-slate-500">{x.c.name}</span>
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
