// GST state codes, as used in the first two digits of a GSTIN.
export const GST_STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
  '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland',
  14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha',
  22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra & Nagar Haveli and Daman & Diu', 27: 'Maharashtra',
  29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman & Nicobar Islands',
  36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh', 97: 'Other Territory'
};

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const BY_NAME = Object.fromEntries(Object.entries(GST_STATES).map(([code, name]) => [norm(name), code]));

/** '27', '7', 'West Bengal', 'WEST BENGAL (19)' or '19 WEST BENGAL' -> the two-digit code; '' when it is no Indian state. */
export const toStateCode = (value) => {
  const digits = (String(value ?? '').match(/\b\d{1,2}\b/) || [])[0];
  if (digits && GST_STATES[digits.padStart(2, '0')]) return digits.padStart(2, '0');
  return BY_NAME[norm(value)] || '';
};

/** The state a GSTIN is registered in, or '' if it is not a GSTIN. */
export const stateOfGstin = (gstin) => {
  const g = String(gstin || '').trim().toUpperCase();
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}$/.test(g) && GST_STATES[g.slice(0, 2)] ? g.slice(0, 2) : '';
};

/** 'Maharashtra (27)', the way place of supply is printed. */
export const stateLabel = (code) => (GST_STATES[code] ? `${GST_STATES[code]} (${code})` : '');

/** Where the supply is made from: the branch that writes the bill, else the company. A GSTIN outranks a typed code. */
export const supplierStateCode = (company, branch) =>
  stateOfGstin(branch?.gstinNo) || toStateCode(branch?.stateCode) || stateOfGstin(company?.gstinNo) || toStateCode(company?.stateCode);

/**
 * IGST Act s.12(12): the place of supply is the customer's location on our records, and our own
 * location when it is not on record. So an unknown state is never IGST.
 */
export const isInterState = ({ placeOfSupply, buyer, company, branch }) => {
  const seller = supplierStateCode(company, branch);
  const place = toStateCode(placeOfSupply) || toStateCode(buyer?.stateCode) || stateOfGstin(buyer?.gstinUin) || toStateCode(buyer?.state);
  return Boolean(seller && place && seller !== place);
};
