// GST state codes. Also used to fill the state from a GSTIN.
export const GST_STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
  '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland',
  14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha',
  22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra & Nagar Haveli and Daman & Diu', 27: 'Maharashtra',
  29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman & Nicobar Islands',
  36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh',
  97: 'Other Territory'
};

const STATES = Object.entries(GST_STATES)
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));
const BY_CODE = [...STATES].sort((a, b) => a.code.localeCompare(b.code));

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');

/**
 * State picker. onChange gets { state, stateCode }, so the GST code follows the state.
 * With `foreign` it stays a text box, as the list only covers India, and reports { state } alone.
 * A saved value that isn't on the list is kept as its own option, never dropped.
 */
export default function StateSelect({ value, onChange, foreign = false, className = '', ...rest }) {
  const current = value || '';
  if (foreign) {
    return <input {...rest} value={current} onChange={(e) => onChange({ state: e.target.value })} className={className} />;
  }
  const known = STATES.find((s) => norm(s.name) === norm(current));
  const pick = (name) => onChange({ state: name, stateCode: STATES.find((s) => s.name === name)?.code || '' });
  return (
    <select {...rest} value={known ? known.name : current} onChange={(e) => pick(e.target.value)} className={className}>
      <option value="">Select state</option>
      {current && !known && <option value={current}>{current}</option>}
      {STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
    </select>
  );
}

/**
 * GST state code picker ("19 - West Bengal"), the other half of StateSelect: picking a code sets the state too.
 * With `foreign` it is a text box that reports { stateCode } alone. Unlisted saved codes are kept.
 */
export function StateCodeSelect({ value, onChange, foreign = false, className = '', ...rest }) {
  const current = String(value || '').trim();
  if (foreign) {
    return <input {...rest} value={value || ''} onChange={(e) => onChange({ stateCode: e.target.value })} className={className} />;
  }
  const known = current && BY_CODE.find((s) => s.code === current.padStart(2, '0'));
  const pick = (code) => {
    const s = BY_CODE.find((x) => x.code === code);
    if (s) onChange({ stateCode: s.code, state: s.name });
    else onChange(code ? { stateCode: code } : { stateCode: '', state: '' });
  };
  return (
    <select {...rest} value={known ? known.code : current} onChange={(e) => pick(e.target.value)} className={className}>
      <option value="">Select</option>
      {current && !known && <option value={current}>{current}</option>}
      {BY_CODE.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
    </select>
  );
}
