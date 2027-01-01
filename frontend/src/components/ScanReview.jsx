import { AlertTriangle, X } from 'lucide-react';

const LABELS = {
  panNumber: 'PAN',
  fullName: 'Full name',
  dateOfBirth: 'Date of birth',
  nationality: 'Nationality',
  passportNumber: 'Passport no.',
  passportExpiryDate: 'Passport expiry date',
  buildingFlat: 'Building / flat',
  streetName: 'Street',
  location: 'Locality',
  city: 'City',
  state: 'State',
  pinCode: 'PIN code',
  country: 'Country'
};
const show = (v) => (/^\d{4}-\d{2}-\d{2}/.test(v || '') ? String(v).slice(0, 10).split('-').reverse().join('/') : v);

/**
 * What a scan could not settle: values it is not sure of, and values that differ from the form.
 * Nothing listed here has been put in the form; the staff member decides.
 */
export default function ScanReview({ review, onUse, onUseAll, onSkip, onRescan }) {
  if (!review?.items.length) return null;
  const doc = { pan: 'PAN card', passport: 'passport', passportBack: 'passport back page' }[review.docType];
  const usable = review.items.filter((i) => i.value || i.clear);
  return (
    <div role="alert" data-testid="scan-review" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0" /> Check these with the {doc}. They are not filled in yet.</p>
        <span className="flex items-center gap-3">
          {/* An address is checked as a whole, not box by box. */}
          {review.docType === 'passportBack' && usable.length > 1 && (
            <button type="button" onClick={() => onUseAll(usable)} data-testid="scan-review-use-all" className="text-xs font-semibold underline">All correct, use them</button>
          )}
          <button type="button" onClick={onRescan} className="text-xs font-semibold underline">Scan again</button>
        </span>
      </div>
      <ul className="space-y-2">
        {review.items.map((i) => (
          <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid={`scan-review-${i.key}`}>
            <span className="w-36 text-xs text-amber-800">{LABELS[i.key]}</span>
            {i.value ? <span className="font-mono font-medium">{show(i.value)}</span> : <span>{i.clear ? 'Not in the scanned address' : 'Could not read. Please type it.'}</span>}
            {i.current && <span className="text-xs text-amber-800">The form has {show(i.current)}</span>}
            <span className="ml-auto flex items-center gap-2">
              {(i.value || i.clear) && (
                <button type="button" onClick={() => onUse(i)} className="px-3 h-8 rounded-lg bg-navy-800 text-white text-xs font-semibold hover:bg-navy-700">{i.clear ? 'Clear it' : 'It is correct, use it'}</button>
              )}
              <button type="button" onClick={() => onSkip(i)} aria-label={`Dismiss ${LABELS[i.key]}`} className="p-1.5 rounded-lg hover:bg-amber-100"><X className="w-4 h-4" /></button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
