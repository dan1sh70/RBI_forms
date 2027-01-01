// Small helpers that make the bill screens fast at the counter: Enter to move on, remembered
// defaults and one-step printing.

const focusable = 'input, select, textarea';
const skipTypes = new Set(['hidden', 'file', 'checkbox', 'radio', 'submit', 'button']);

const isUsable = (el) =>
  !el.disabled &&
  !el.readOnly &&
  el.tabIndex >= 0 &&
  !(el.tagName === 'INPUT' && skipTypes.has(el.type)) &&
  el.offsetParent !== null;

export function focusField(target) {
  if (!target) return false;
  target.focus();
  if (target.tagName === 'INPUT' && target.type !== 'date') target.select?.();
  return true;
}

// Put on a form section's onKeyDown. Enter in a text box or list moves to the next field, like Tab.
// A field can name where Enter goes with data-next="#some-id" (the fast path through a bill);
// when that field is hidden or missing, the next field in the page is used.
export function enterToAdvance(e) {
  if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented || e.nativeEvent?.isComposing) return;
  const el = e.target;
  if (!(el instanceof HTMLElement)) return;
  if (el.tagName !== 'INPUT' && el.tagName !== 'SELECT') return;
  if (el.tagName === 'INPUT' && skipTypes.has(el.type)) return;
  e.preventDefault();
  const named = el.dataset.next && document.querySelector(el.dataset.next);
  if (named && (named.tagName === 'BUTTON' ? !named.disabled : isUsable(named))) {
    focusField(named);
    return;
  }
  const all = [...e.currentTarget.querySelectorAll(focusable)].filter((x) => x === el || isUsable(x));
  focusField(all[all.indexOf(el) + 1]);
}

// Per-browser defaults (last currency, purpose, forms to print, how a party pays) so the
// counter does not pick them again on every bill.
export function loadDefaults(key) {
  try {
    return JSON.parse(localStorage.getItem(`holdonn.${key}`) || '{}') || {};
  } catch {
    return {};
  }
}
export function saveDefaults(key, patch) {
  try {
    localStorage.setItem(`holdonn.${key}`, JSON.stringify({ ...loadDefaults(key), ...patch }));
  } catch {
    /* private mode: nothing to remember */
  }
}

// Print a saved bill straight away: the PDF loads in a hidden frame and the print dialog opens,
// with no new tab and no preview to close.
// afterPrint runs once the dialog is done with (or right away where print() does not block),
// so the cursor can go back to the next bill.
export async function printPdf(documentId, afterPrint) {
  const res = await fetch(`/api/pdfs/${documentId}/file`, { credentials: 'include' });
  if (!res.ok) throw new Error('Could not load the PDF to print');
  const url = URL.createObjectURL(await res.blob());
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;';
  frame.src = url;
  document.body.appendChild(frame);
  await new Promise((resolve, reject) => {
    frame.onload = resolve;
    frame.onerror = reject;
    setTimeout(resolve, 4000);
  });
  frame.contentWindow?.focus();
  frame.contentWindow?.print();
  if (afterPrint) {
    // Only take the cursor back if nobody has started typing somewhere else meanwhile.
    const idle = () => !document.activeElement || document.activeElement === document.body || document.activeElement === frame;
    [300, 1500].forEach((ms) => setTimeout(() => idle() && afterPrint(), ms));
  }
  setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, 120000);
}

// A mobile number is exactly 10 digits, nothing else.
export const MOBILE_RE = /^[0-9]{10}$/;
// Keep only digits and stop at 10, so the field can never hold more. A pasted
// "+91 98765 43210" or "098765 43210" drops its prefix instead of losing digits.
export const onlyMobileDigits = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
};
// For customer fields: stops the browser from filling in a saved name, phone and city (often the staff
// member's own). Chrome ignores "off" on address fields, but offers no saved address for a value it doesn't know.
export const NO_AUTOFILL = { autoComplete: 'kyc-no-autofill' };
// Props for every mobile input: numeric keypad, 10 digits max, and the browser's
// own error message when fewer than 10 are entered.
export const MOBILE_INPUT_PROPS = {
  type: 'tel',
  inputMode: 'numeric',
  pattern: '[0-9]{10}',
  title: 'Enter a 10-digit mobile number',
  placeholder: '10-digit mobile',
};
export const PIN_RE = /^[1-9][0-9]{5}$/;
