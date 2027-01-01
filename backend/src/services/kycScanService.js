import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { GST_STATES } from '../utils/gstState.js';

/**
 * Read a PAN card or the photo page of a passport and pull out the KYC fields.
 * OCR runs on the server with tesseract.js and the bundled English model, so no image leaves the
 * machine and no internet is needed. Each document is read several times from differently cleaned
 * pictures; a value the readings do not confirm is reported as doubtful, never passed off as read.
 */

// ---------- Passport machine readable zone (ICAO 9303, TD3: 2 lines of 44) ----------
const WEIGHTS = [7, 3, 1];
const charValue = (c) => {
  if (c === '<') return 0;
  if (/\d/.test(c)) return Number(c);
  if (/[A-Z]/.test(c)) return c.charCodeAt(0) - 55;
  return 0;
};
export const mrzCheckDigit = (s) => String([...s].reduce((sum, c, i) => sum + charValue(c) * WEIGHTS[i % 3], 0) % 10);

// OCR often reads digits as letters in number-only fields.
const toDigits = (s) => s.replace(/O|Q|D/g, '0').replace(/I|L/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6').replace(/A/g, '4');

const mrzDate = (yymmdd, { future = false } = {}) => {
  if (!/^\d{6}$/.test(yymmdd)) return '';
  const yy = Number(yymmdd.slice(0, 2));
  const nowYy = new Date().getFullYear() % 100;
  // Birth dates are in the past; expiry dates are usually in the next 10 years.
  const century = future ? (yy < nowYy - 50 ? 2100 : 2000) : yy > nowYy ? 1900 : 2000;
  return `${century + yy}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
};

const cleanLine = (l) => l.toUpperCase().replace(/[«‹]/g, '<').replace(/\s+/g, '').replace(/[^A-Z0-9<]/g, '');

const toLetters = (s) => s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/2/g, 'Z').replace(/5/g, 'S').replace(/6/g, 'G').replace(/8/g, 'B');

const realDate = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
};

// Letters a misread first character may stand for. The check digit picks between them.
const FIRST_LETTER = { 0: 'ODQ', 1: 'IL', 2: 'Z', 4: 'A', 5: 'S', 6: 'G', 7: 'ZT', 8: 'B' };

/**
 * Readings of the 9-character passport number that agree with its check digit.
 * An Indian number is one letter and seven digits, so each place says whether a letter or a digit
 * belongs there. Other countries mix both freely, so only the usual look-alikes are tried.
 */
const numberReadings = (raw, check, indian) => {
  const ok = (n) => mrzCheckDigit(n) === check;
  if (indian) {
    const rest = `${toDigits(raw.slice(1, 8))}<`;
    if (/^\d{7}<$/.test(rest)) {
      const found = [...(FIRST_LETTER[raw[0]] || raw[0])].map((c) => c + rest).filter((n) => /^[A-Z]/.test(n) && ok(n));
      if (found.length) return found;
    }
  }
  if (ok(raw)) return [raw];
  const SWAP = { 2: 'Z', Z: '2', 0: 'O', O: '0', 1: 'I', I: '1', 5: 'S', S: '5', 8: 'B', B: '8' };
  const pos = [...raw].map((c, i) => (SWAP[c] ? i : -1)).filter((i) => i >= 0).slice(0, 8);
  const found = [];
  for (let mask = 1; mask < 1 << pos.length; mask++) {
    const chars = [...raw];
    pos.forEach((p, k) => {
      if (mask & (1 << k)) chars[p] = SWAP[chars[p]];
    });
    if (ok(chars.join(''))) found.push(chars.join(''));
  }
  return found;
};

const NUMBER_LINE = /^[A-Z0-9<]{9}[0-9OQDILZSBGA][A-Z0-9<]{3}[0-9OQDILZSBGA]{7}[A-Z<][0-9OQDILZSBGA]{7}/;
const datesFit = (l) => mrzCheckDigit(toDigits(l.slice(13, 19))) === toDigits(l[19]) && mrzCheckDigit(toDigits(l.slice(21, 27))) === toDigits(l[27]);
// Specks at the edge can add characters in front, so the start of the line is looked for.
const numberLine = (l) => {
  const starts = [0, 1, 2, 3].map((n) => l.slice(n)).filter((t) => NUMBER_LINE.test(t));
  return starts.find(datesFit) || starts[0] || '';
};

/** One reading of the two code lines. `checks` says which check digits match. */
export const parseMrz = (text) => {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter((l) => l.length >= 28);
  const i1 = lines.findIndex((l) => /^P[A-Z<][A-Z0-9<]{3}/.test(l) && l.includes('<<') && !numberLine(l));
  const l2 = lines.slice(i1 + 1).map(numberLine).find(Boolean)?.slice(0, 44);
  if (!l2) return null;
  const l1 = i1 < 0 ? '' : lines[i1].slice(0, 44);

  // The last characters of the name line are fillers; a long run of fillers ends the name.
  const [surname = '', given = ''] = toLetters(l1.slice(5)).split('<<');
  const name = (s) => s.split(/<{3,}/)[0].replace(/<+/g, ' ').trim();

  // The country is printed on both lines; for IND a single misread letter is put right.
  const country = (c) => (/^(IN.|I.D|.ND)$/.test(c) && !['IDN', 'AND'].includes(c) ? 'IND' : c.replace(/</g, ''));
  const issuingCountry = country(toLetters(l1.slice(2, 5)));
  const nationalityCode = issuingCountry === 'IND' ? country(toLetters(l2.slice(10, 13))) : toLetters(l2.slice(10, 13)).replace(/</g, '');
  const check = toDigits(l2[9]);
  const numbers = numberReadings(l2.slice(0, 9), check, nationalityCode === 'IND');
  const numberField = numbers[0] || l2.slice(0, 9);
  const dob = toDigits(l2.slice(13, 19));
  const expiry = toDigits(l2.slice(21, 27));
  const dateOfBirth = mrzDate(dob);
  const passportExpiryDate = mrzDate(expiry, { future: true });
  const checks = {
    // More than one possible reading is a guess, not a match.
    passportNumber: numbers.length === 1,
    dateOfBirth: mrzCheckDigit(dob) === toDigits(l2[19]) && realDate(dateOfBirth),
    passportExpiryDate: mrzCheckDigit(expiry) === toDigits(l2[27]) && realDate(passportExpiryDate)
  };
  // The final digit covers the number, both dates and the personal number together.
  const composite =
    l2.length === 44 &&
    mrzCheckDigit(numberField + check + dob + toDigits(l2[19]) + expiry + toDigits(l2[27]) + l2.slice(28, 43)) === toDigits(l2[43]);
  return {
    documentType: 'passport',
    issuingCountry,
    surname: name(surname),
    givenNames: name(given),
    fullName: `${name(given)} ${name(surname)}`.trim(),
    passportNumber: numberField.replace(/</g, ''),
    nationalityCode,
    nationality: nationalityCode === 'IND' ? 'Indian' : nationalityCode,
    dateOfBirth,
    gender: { M: 'Male', F: 'Female' }[l2[20]] || '',
    passportExpiryDate,
    checks,
    composite,
    valid: Object.values(checks).every(Boolean)
  };
};

// Most common value, how many readings gave it, and how many gave the runner-up.
const tally = (values) => {
  const n = new Map();
  values.filter(Boolean).forEach((v) => n.set(v, (n.get(v) || 0) + 1));
  const [first = ['', 0], second = ['', 0]] = [...n].sort((x, y) => y[1] - x[1]);
  return { value: first[0], votes: first[1], rival: second[1] };
};

/**
 * Combine several readings of one passport. A value is trusted only when its check digit matches and
 * a second source agrees (another reading, the final check digit, or the printed part of the page).
 * Everything else is listed in `doubtful`, for the staff member to compare with the passport.
 */
export const combinePassport = (readings, pageText = '') => {
  if (!readings.length) return null;
  // Only the printed part counts as a second source, so the code lines themselves are left out.
  const page = String(pageText).toUpperCase().split('\n').filter((l) => !/[<«]/.test(l) && !numberLine(cleanLine(l))).join('\n');
  const printedDate = (iso) => new RegExp(iso.split('-').reverse().join('\\D?')).test(page);
  const fields = { documentType: 'passport' };
  const doubtful = [];
  const settle = (key, printed) => {
    const good = readings.filter((r) => r.checks[key]);
    const t = tally(good.map((r) => r[key]));
    const value = t.value || tally(readings.map((r) => r[key])).value;
    const seen = Boolean(value) && printed(value);
    const backed = t.votes >= 2 || seen || good.some((r) => r[key] === value && r.composite);
    // An impossible date is no help to the person checking it.
    fields[key] = key === 'passportNumber' || realDate(value) ? value : '';
    if (!t.value || !backed || (t.rival && t.votes < t.rival * 3 && !seen)) doubtful.push(key);
    return seen;
  };
  const numberSeen = settle('passportNumber', (v) => v.length >= 6 && page.replace(/ /g, '').includes(v));
  settle('dateOfBirth', printedDate);
  settle('passportExpiryDate', printedDate);

  for (const key of ['issuingCountry', 'nationalityCode', 'gender']) {
    const t = tally(readings.map((r) => r[key]));
    fields[key] = t.value;
    if (t.votes < 2 || t.rival * 3 > t.votes) doubtful.push(key);
  }
  fields.nationality = fields.nationalityCode === 'IND' ? 'Indian' : fields.nationalityCode;
  if (doubtful.includes('nationalityCode')) doubtful.push('nationality');
  // The check digit cannot tell some characters apart (A, K and U; 6 and G; 1 and L), and one reader
  // makes the same slip every time. So the number must also be seen in the printed part of the page,
  // or be read alike by both readers. Only the Indian layout settles 6/G and 1/L.
  const number = fields.passportNumber;
  const indian = [fields.nationalityCode, fields.issuingCountry].includes('IND');
  const readers = new Set(readings.filter((r) => r.checks.passportNumber && r.passportNumber === number).map((r) => r.reader));
  const confirmed = numberSeen || (readers.size > 1 && (indian || !/[6G1L]/.test(number)));
  if ((!confirmed || (indian && !/^[A-Z]\d{7}$/.test(number))) && !doubtful.includes('passportNumber')) doubtful.push('passportNumber');

  // Names have no check digit: the surname and the given names must each be printed on the page just
  // as read (a filler misread as a stray letter then fails), or all readings must agree.
  const spaced = ` ${page.replace(/[^A-Z]+/g, ' ')} `;
  const isPrinted = (n) => spaced.includes(` ${n} `);
  // Fillers next to a name are often misread as C, K, E, S or L. Drop such a tail only when what is
  // left is what the page shows.
  const confirm = (n) => [n, n.replace(/ ?[CKESL ]+$/, ''), n.replace(/^[CKESL]/, '')].find((v) => v.length > 1 && isPrinted(v)) || '';
  const names = readings.filter((r) => r.fullName);
  const printed = names
    .map((r) => ({ surname: confirm(r.surname), givenNames: confirm(r.givenNames), whole: [r.surname, r.givenNames].every((n) => !n || confirm(n)) }))
    .filter((r) => r.whole)
    .map((r) => ({ ...r, fullName: `${r.givenNames} ${r.surname}`.trim() }));
  const pool = printed.length ? printed : names;
  const best = tally(pool.map((r) => r.fullName));
  const source = pool.find((r) => r.fullName === best.value);
  Object.assign(fields, { fullName: best.value, surname: source?.surname || '', givenNames: source?.givenNames || '' });
  if (!printed.length || best.rival * 3 > best.votes) doubtful.push('fullName');

  const trusted = ['passportNumber', 'dateOfBirth', 'passportExpiryDate', 'fullName'];
  return { fields: { ...fields, valid: trusted.every((k) => !doubtful.includes(k)) }, doubtful };
};

// ---------- PAN card ----------
// PAN 4th letter is the holder type: P person, C company, H HUF, F firm, A AOP, T trust, ...
const PAN_HOLDER = { P: 'Individual', C: 'Company', H: 'HUF', F: 'Firm', A: 'AOP', T: 'Trust', B: 'BOI', L: 'Local authority', J: 'Artificial juridical person', G: 'Government' };
export const PAN_RE = /^[A-Z]{3}[ABCFGHJLPT][A-Z][0-9]{4}[A-Z]$/;

const looksLikeName = (l) => /^[A-Z][A-Z .']{2,}$/.test(l) && !/INCOME|TAX|DEPARTMENT|GOVT|INDIA|PERMANENT|ACCOUNT|NUMBER|CARD|SIGNATURE|\bNAME\b|FATHER|BIRTH/.test(l);

// Each place in a PAN is known to be a letter or a digit, so look-alikes can be put right by place.
export const findPan = (text) => {
  const raw = String(text || '').toUpperCase();
  const fix = (t) => toLetters(t.slice(0, 5)) + toDigits(t.slice(5, 9)) + toLetters(t[9]);
  // The reader sometimes gives one zero as "O0".
  const tokens = (raw.match(/\b[A-Z0-9]{10,11}\b/g) || []).map((t) => (t.length === 11 ? t.replace(/O0|0O/, '0') : t)).filter((t) => t.length === 10);
  // A real token needs digits in the middle: this keeps ordinary ten-letter words out.
  return tokens.find((t) => PAN_RE.test(t)) || tokens.filter((t) => (t.slice(5, 9).match(/\d/g) || []).length >= 2).map(fix).find((t) => PAN_RE.test(t)) || '';
};

/** One reading of a PAN card. Takes plain text, or lines with their place on the card ({ text, x, y, h }). */
export const parsePan = (input) => {
  const placed = Array.isArray(input);
  const lines = (placed ? input : String(input || '').split(/\r?\n/).map((text) => ({ text })))
    .map((l) => ({ ...l, text: l.text.toUpperCase().trim().replace(/\s+/g, ' ') }))
    .filter((l) => l.text);
  const raw = lines.map((l) => l.text).join('\n');
  const panNumber = findPan(raw);
  if (!panNumber && !placed) return null;

  // On the card a value sits under its label and starts at the same left edge.
  const aligned = (a, b) => !placed || Math.abs(a.x - b.x) < Math.max(a.h, b.h) * 2.5;
  const under = (label) => {
    if (!label) return '';
    const rest = lines.slice(lines.indexOf(label) + 1).filter((l) => aligned(l, label));
    return (placed ? rest.slice(0, 2) : rest).find((l) => looksLikeName(l.text))?.text || '';
  };
  const dateRe = /\b(\d{2})[/-](\d{2})[/-](\d{4})\b/;
  const fatherLabel = lines.find((l) => /FATHER/.test(l.text));
  let fullName = under(lines.find((l) => /\bNAME\b/.test(l.text) && !/FATHER/.test(l.text)));
  let fatherName = under(fatherLabel);
  if (!fullName && !fatherLabel) {
    // Old cards have no labels: name, father's name, then the date of birth.
    const dateAt = lines.findIndex((l) => dateRe.test(l.text));
    const above = (dateAt < 0 ? (placed ? [] : lines) : lines.slice(0, dateAt)).filter((l) => looksLikeName(l.text) && (dateAt < 0 || aligned(l, lines[dateAt])));
    if (above.length === 2 || !placed) [fullName = '', fatherName = ''] = above.map((l) => l.text);
  }
  const d = raw.match(dateRe);
  const dateOfBirth = d ? `${d[3]}-${d[2]}-${d[1]}` : '';
  const tidy = (s) => s.replace(/\./g, '').trim();
  return {
    documentType: 'pan',
    panNumber,
    holderType: PAN_HOLDER[panNumber[3]] || '',
    fullName: tidy(fullName),
    fatherName: tidy(fatherName),
    dateOfBirth: realDate(dateOfBirth) ? dateOfBirth : ''
  };
};

/**
 * Combine several readings of one PAN card. A PAN has no public check digit, so the number is trusted
 * only when the readings agree. For a person its fifth letter is also the first letter of the surname.
 */
export const combinePan = (readings, numbers = readings.map((r) => r.panNumber)) => {
  const n = tally(numbers);
  if (!n.value) return null;
  const fields = { documentType: 'pan', panNumber: n.value, holderType: PAN_HOLDER[n.value[3]] || '' };
  const doubtful = [];
  for (const key of ['fullName', 'fatherName', 'dateOfBirth']) {
    const t = tally(readings.map((r) => r[key]));
    fields[key] = t.value;
    if (t.votes < 2 || t.rival * 2 > t.votes) doubtful.push(key);
  }
  const initialFits = n.value[3] !== 'P' || !fields.fullName || fields.fullName.split(' ').some((w) => w[0] === n.value[4]);
  if (n.votes < 3 || n.rival * 4 > n.votes || !initialFits) doubtful.push('panNumber');
  return { fields, doubtful };
};

// ---------- Passport back page (address) ----------
const plain = (t) => t.toUpperCase().replace(/&/g, 'AND').replace(/[^A-Z]/g, '');
const STATES = [
  ...Object.entries(GST_STATES).filter(([code]) => code !== '97').map(([, name]) => [plain(name), name]),
  // Older passports carry older names.
  ['ORISSA', 'Odisha'], ['PONDICHERRY', 'Puducherry'], ['UTTARANCHAL', 'Uttarakhand'], ['NEWDELHI', 'Delhi'], ['NCTOFDELHI', 'Delhi'],
  ['DADRAANDNAGARHAVELI', 'Dadra & Nagar Haveli and Daman & Diu'], ['DAMANANDDIU', 'Dadra & Nagar Haveli and Daman & Diu'], ['ANDAMANANDNICOBAR', 'Andaman & Nicobar Islands']
];
const nearly = (a, b, most) => {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= most;
};
const findState = (text) => {
  const t = plain(text).replace(/INDIA$/, '');
  if (t.length < 3) return '';
  const exact = STATES.find(([key]) => t === key);
  if (exact) return exact[1];
  const close = new Set(STATES.filter(([key]) => key.length >= 6 && nearly(t, key, key.length > 9 ? 2 : 1)).map(([, name]) => name));
  return close.size === 1 ? [...close][0] : '';
};

// The first two digits of a PIN code belong to a postal circle, so the PIN and the state check each other.
const PIN_STATES = [
  [11, 11, 'Delhi'], [12, 13, 'Haryana'], [14, 16, 'Punjab|Chandigarh'], [17, 17, 'Himachal Pradesh'], [18, 19, 'Jammu & Kashmir|Ladakh'],
  [20, 28, 'Uttar Pradesh|Uttarakhand'], [30, 34, 'Rajasthan'], [36, 39, 'Gujarat|Dadra & Nagar Haveli and Daman & Diu'], [40, 44, 'Maharashtra|Goa'],
  [45, 49, 'Madhya Pradesh|Chhattisgarh'], [50, 53, 'Telangana|Andhra Pradesh|Puducherry'], [56, 59, 'Karnataka'], [60, 66, 'Tamil Nadu|Puducherry'],
  [67, 69, 'Kerala|Lakshadweep|Puducherry'], [70, 74, 'West Bengal|Sikkim|Andaman & Nicobar Islands'], [75, 77, 'Odisha'], [78, 78, 'Assam'],
  [79, 79, 'Arunachal Pradesh|Nagaland|Manipur|Mizoram|Tripura|Meghalaya|Assam'], [80, 85, 'Bihar|Jharkhand']
];
export const pinFitsState = (pin, state) => PIN_STATES.some(([from, to, names]) => +pin.slice(0, 2) >= from && +pin.slice(0, 2) <= to && names.split('|').includes(state));

const BACK_LABEL = /FATHER|GUARDIAN|MOTHER|SPOUSE|OLD PASS|FILE N|PLACE OF ISSUE/;
const PIN_RE = /\bP[I1L]N\b\s*(?:CODE)?\s*[:;.,-]*\s*([0-9OQDILZSBGA]{6})\b/;

/**
 * One reading of the address on the last page of an Indian passport, printed as up to three lines that
 * end in "PIN:400069,MAHARASHTRA,INDIA". Lines may carry their place ({ text, x, y, h }, y = foot of the line).
 */
export const parseBackPage = (input) => {
  const lines = (Array.isArray(input) ? input : String(input || '').split(/\r?\n/).map((text) => ({ text })))
    .map((l) => ({ ...l, text: l.text.toUpperCase().replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text);
  const pinAt = lines.findIndex((l) => PIN_RE.test(l.text));
  if (pinAt < 0) return null;
  const m = lines[pinAt].text.match(PIN_RE);
  const pinCode = toDigits(m[1]);
  const after = lines[pinAt].text.slice(m.index + m[0].length).split(',').map((t) => t.trim()).filter(Boolean);
  const state = after.map(findState).find(Boolean) || '';

  // Walk up from the PIN line to the "Address" label. Photocopies can lose that small label, so a
  // wide gap or the next label up also ends the address.
  const body = [];
  let low = lines[pinAt];
  let pitch = 0; // from one address line to the next
  for (const l of lines.slice(0, pinAt).reverse()) {
    if (l.x !== undefined) {
      if (Math.abs(l.x - lines[pinAt].x) > lines[pinAt].h * 2.5) continue; // the barcode or specks
      const gap = low.y - l.y;
      if (gap > (pitch ? pitch * 1.6 : low.h * 4)) break;
      pitch = pitch || gap;
    }
    if (/\bA[DO]+RE?[S5]+/.test(l.text) || BACK_LABEL.test(l.text)) break;
    body.unshift(l.text);
    low = l;
  }
  const before = lines[pinAt].text.slice(0, m.index).replace(/^[^A-Z0-9]+/, '');
  if (before.length > 2) body.push(before);
  const tidy = (t) => t.replace(/[|!]/g, 'I').replace(/([A-Z]{3}|\d)\. ?(?=[A-Z])/g, '$1,').split(',').map((x) => x.replace(/^[^A-Z0-9#]+|[^A-Z0-9)]+$/g, '')).filter(Boolean).join(', ');
  return { pinCode: /^[1-9]\d{5}$/.test(pinCode) ? pinCode : '', state, lines: body.length <= 4 ? body.map(tidy) : [] };
};

/** Looks like the back page: at least two of its printed labels. */
const isBackPage = (text) => new Set(String(text).toUpperCase().match(/FATHER|GUARDIAN|MOTHER|SPOUSE|ADDRESS|OLD PASSPORT|FILE NO/g) || []).size >= 2;

/**
 * Combine several readings of the back page. The PIN and the state must be read alike more than once and
 * fit each other; the rest of the address has nothing to check it against, so the readings must agree.
 */
export const combineBackPage = (readings) => {
  const pin = tally(readings.map((r) => r.pinCode));
  const state = tally(readings.map((r) => r.state));
  if (!pin.value) return null;
  // Line by line: a slip in one line of a reading does not spoil its other lines. Commas are easily
  // missed, so they do not count as a difference and the reading that kept most of them is used.
  const counts = readings.map((r) => r.lines.length);
  const size = Math.max(0, ...counts.filter((n, i) => counts.indexOf(n) !== i));
  const rows = readings.filter((r) => r.lines.length === size).map((r) => r.lines);
  const commas = (t) => t.split(',').length;
  const address = Array.from({ length: size }, (_, i) => {
    const t = tally(rows.map((r) => r[i].replace(/[^A-Z0-9]/g, '')));
    const same = rows.map((r) => r[i]).filter((l) => l.replace(/[^A-Z0-9]/g, '') === t.value);
    return { ...t, value: t.value ? same.sort((x, y) => commas(y) - commas(x))[0] : '' };
  });
  const agreed = (t) => t.votes >= 2 && t.rival * 2 <= t.votes;
  const doubtful = [];
  const fits = Boolean(pin.value && state.value) && pinFitsState(pin.value, state.value);
  if (!fits || !agreed(pin)) doubtful.push('pinCode');
  if (!fits || !agreed(state)) doubtful.push('state');

  // The town comes last. What is left fills the form's own boxes in the order it is printed.
  const readable = address.length > 0 && address.every((l) => l.value);
  const parts = readable ? address.flatMap((l) => l.value.split(', ')) : [];
  // A lone digit or letter beside a word is often a misread comma or speck.
  const stray = parts.some((t) => /^\d [A-Z]{3}|[A-Z]{3} [A-Z0-9]$/.test(t));
  const city = parts.length > 1 ? parts.pop() : '';
  const location = parts.length > 2 ? parts.pop() : '';
  const [buildingFlat = '', ...street] = parts;
  const fields = { documentType: 'passportBack', buildingFlat, streetName: street.join(', '), location, city, state: state.value, pinCode: pin.value, country: fits ? 'India' : '' };
  if (!readable) doubtful.push('buildingFlat', 'city');
  else {
    if (stray || !address.every(agreed)) doubtful.push(...['buildingFlat', 'streetName', 'location'].filter((k) => fields[k]));
    if (!city || stray || !agreed(address[address.length - 1])) doubtful.push('city');
  }
  return { fields, doubtful };
};

// ---------- OCR ----------
const require = createRequire(import.meta.url);
const workers = {};
// Starts a reader once and keeps it; a failed start is tried again on the next scan.
const once = (name, start) => {
  workers[name] ||= start().catch((err) => {
    delete workers[name];
    throw err;
  });
  return workers[name];
};
const getWorker = () =>
  once('eng', async () => {
    const { createWorker } = await import('tesseract.js');
    const langDir = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0');
    return createWorker('eng', 1, { langPath: langDir, gzip: true, cachePath: path.resolve(process.cwd(), 'storage', 'ocr-cache') });
  });
// Trained only on the lettering of passport code lines (OCR-B). From DoubangoTelecom/tesseractMRZ,
// BSD 3-Clause: see assets/ocr/LICENSE-mrz.txt.
const getMrzWorker = () =>
  once('mrz', async () => {
    const { createWorker } = await import('tesseract.js');
    return createWorker('mrz', 1, { langPath: fileURLToPath(new URL('../../assets/ocr', import.meta.url)), gzip: false, cacheMethod: 'none' });
  });

// Every scan changes the reader's settings, so scans take turns.
let queue = Promise.resolve();
const inTurn = (job) => {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
};

const toPng = ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 1 } }).png().toBuffer();

/**
 * Even out the light: each point is compared with the average around it, so shadows, tinted card
 * backgrounds and grey photocopies all become dark print on white. `hard` gives pure black and white.
 */
const flatten = ({ data, width, height }, { hard = false } = {}) => {
  const r = Math.max(12, Math.round(Math.max(width, height) / 60));
  const w1 = width + 1;
  const sum = new Float64Array(w1 * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[y * width + x];
      sum[(y + 1) * w1 + x + 1] = sum[y * w1 + x + 1] + row;
    }
  }
  const out = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width, x + r + 1);
      const mean = (sum[y1 * w1 + x1] - sum[y0 * w1 + x1] - sum[y1 * w1 + x0] + sum[y0 * w1 + x0]) / ((y1 - y0) * (x1 - x0));
      const ratio = data[y * width + x] / Math.max(mean, 1);
      out[y * width + x] = hard ? (ratio < 0.8 ? 0 : 255) : Math.max(0, Math.min(255, Math.round((ratio - 0.35) * 392)));
    }
  }
  return { data: out, width, height };
};

const rawOf = async (pipeline) => {
  const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};
const fromRaw = ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 1 } });
const turn = (img, angle) => rawOf(fromRaw(img).rotate(angle, { background: '#ffffff' }).extractChannel(0));

const PAGE = { tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' };
const SPARSE = { tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' };
const BLOCK = { tessedit_pageseg_mode: '6', tessedit_char_whitelist: '' };
const MRZ_BLOCK = { tessedit_pageseg_mode: '6', tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<' };
const PAN_LINE = { tessedit_pageseg_mode: '7', tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' };

const read = async (worker, img, mode) => {
  await worker.setParameters(mode);
  const { data } = await worker.recognize(await toPng(img));
  return data;
};

// The slope of the printed lines, in degrees. Long lines count for more.
const slope = (data) => {
  const all = (data.lines || [])
    .filter((l) => l.confidence > 40 && l.baseline.x1 - l.baseline.x0 > 150)
    .map((l) => ({ a: (Math.atan2(l.baseline.y1 - l.baseline.y0, l.baseline.x1 - l.baseline.x0) * 180) / Math.PI, w: l.baseline.x1 - l.baseline.x0 }))
    .sort((p, q) => p.a - q.a);
  const half = all.reduce((t, l) => t + l.w, 0) / 2;
  let seen = 0;
  for (const l of all) {
    seen += l.w;
    if (seen >= half) return l.a;
  }
  return 0;
};

// Words close together on one line belong together; a wide gap means a photo, a QR code or another column.
const placedLines = (data) => {
  const out = [];
  for (const line of data.lines || []) {
    let part = null;
    for (const w of line.words) {
      const h = w.bbox.y1 - w.bbox.y0;
      if (w.confidence < 40) {
        // A word lost from the middle or end of a name must not leave a shorter name behind.
        if (part && /[A-Za-z]{3}/.test(w.text) && w.bbox.x0 - part.x1 < part.h * 1.5) part.text += ' ?';
        continue;
      }
      if (part && w.bbox.x0 - part.x1 < Math.max(h, part.h) * 1.5) {
        part.text += ` ${w.text}`;
        part.x1 = w.bbox.x1;
      } else {
        part = { text: w.text, x: w.bbox.x0, x1: w.bbox.x1, y: w.bbox.y0, h };
        out.push(part);
      }
    }
  }
  return out.sort((a, b) => a.y - b.y);
};

const crop = (img, box, height) => {
  const left = Math.max(0, Math.round(box.x0));
  const top = Math.max(0, Math.round(box.y0));
  const width = Math.min(img.width, Math.round(box.x1)) - left;
  const h = Math.min(img.height, Math.round(box.y1)) - top;
  const scale = Math.min(height / h, 3200 / width);
  return rawOf(
    fromRaw(img)
      .extract({ left, top, width, height: h })
      .resize({ width: Math.max(1, Math.round(width * scale)), kernel: 'cubic' })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#ffffff' })
      .extractChannel(0)
  );
};

// The two code lines: long, unbroken, and full of fillers or digits.
const mrzBox = (data) => {
  const hits = (data.lines || []).filter((l) => {
    const t = cleanLine(l.text);
    return t.length >= 28 && (/<{2,}/.test(t) || (t.match(/\d/g) || []).length >= 12);
  });
  if (!hits.length) return null;
  // Letter height comes from the width (44 letters a line): the reported height can span other print.
  const h = Math.max(...hits.map((l) => (l.bbox.x1 - l.bbox.x0) / cleanLine(l.text).length)) * 1.5;
  const base = hits.flatMap((l) => [l.baseline.y0, l.baseline.y1]);
  const more = hits.length > 1 ? 0 : h * 2.6; // only one line found: leave room for the other
  return {
    x0: Math.min(...hits.map((l) => l.bbox.x0)) - h * 5,
    x1: Math.max(...hits.map((l) => l.bbox.x1)) + h * 5,
    y0: Math.min(...base) - h * 1.7 - more,
    y1: Math.max(...base) + h * 0.7 + more
  };
};

// A doubled or missed letter is common at page size, so the place is accepted on a near match and
// the number itself is read again from an enlarged cut-out.
const nearPan = (t) => /^[A-Z0-9]{9,12}$/.test(t) && /^[A-Z]{3}/.test(t) && (t.match(/\d/g) || []).length >= 3;
const panBox = (data) => {
  const w = (data.words || []).find((x) => nearPan(x.text.toUpperCase().replace(/[^A-Z0-9]/g, '')));
  if (!w) return null;
  const h = w.bbox.y1 - w.bbox.y0;
  return { x0: w.bbox.x0 - h * 0.5, x1: w.bbox.x1 + h * 0.5, y0: w.bbox.y0 - h * 0.35, y1: w.bbox.y1 + h * 0.35 };
};

// The pictures to read: grey with the grain smoothed, grey as taken, the blue channel (print stands out from blue and green card
// backgrounds), and pure black and white with specks removed.
const loadPages = async (buffer) => {
  const upright = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).resize({ width: 2200, height: 2200, fit: 'inside' }).toColourspace('srgb').png().toBuffer();
  // A slight blur first: evening out the light would otherwise make the grain of a dim photo stronger.
  const grey = await rawOf(sharp(upright).greyscale().blur(0.8).extractChannel(0));
  const blue = await rawOf(sharp(upright).extractChannel(2).blur(0.8));
  const clean = await rawOf(fromRaw(grey).median(3).extractChannel(0));
  const sharpGrey = await rawOf(sharp(upright).greyscale().extractChannel(0));
  return [flatten(grey), flatten(sharpGrey), flatten(blue), flatten(clean, { hard: true }), clean];
};

// Words printed on every passport or PAN card, or a code line: proof that the picture is the right way up.
const wayUp = (data) =>
  (String(data.text).toUpperCase().match(/INDIA|REPUBLIC|PASSPORT|INCOME|DEPARTMENT|GOVT|PERMANENT|ACCOUNT|NUMBER|SURNAME|GIVEN|NAME|NATIONALITY|BIRTH|EXPIRY|FATHER|MOTHER|SPOUSE|ADDRESS/g) || []).length +
  (parseMrz(data.text) ? 3 : 0);

const straighten = async (worker, pages) => {
  let first = await read(worker, pages[0], PAGE);
  if (wayUp(first) < 2) {
    // Look again without assuming a page layout, then try the photo sideways and upside down.
    let best = { angle: 0, n: wayUp(first), data: first };
    for (const angle of [0, 90, 270, 180]) {
      const data = await read(worker, angle ? await turn(pages[1], angle) : pages[1], SPARSE);
      if (wayUp(data) > best.n) best = { angle, n: wayUp(data), data };
      if (best.n >= 3) break;
    }
    first = best.data;
    if (best.angle) pages = await Promise.all(pages.map((p) => turn(p, best.angle)));
  }
  const angle = slope(first);
  if (Math.abs(angle) > 0.3) {
    pages = await Promise.all(pages.map((p) => turn(p, -angle)));
    first = await read(worker, pages[0], PAGE);
  }
  return { pages, first };
};

const scanPassport = async (worker, pages, first) => {
  const texts = [first.text];
  const readings = [];
  const add = (text, reader) => {
    const r = parseMrz(text);
    if (r) readings.push({ ...r, reader });
    return r;
  };
  add(first.text, 'page');
  const codeReader = await getMrzWorker();
  let box = mrzBox(first);
  let result = null;
  for (let i = 0; i < pages.length; i++) {
    if (i > 0 && i < 4) {
      const data = await read(worker, pages[i], PAGE);
      texts.push(data.text);
      add(data.text, 'page');
      box = box || mrzBox(data);
    }
    // Without a sighting, try the lower half, where the code lines are printed.
    const area = box || { x0: 0, x1: pages[i].width, y0: pages[i].height / 2, y1: pages[i].height };
    for (const height of box ? [170, 240] : [1100]) {
      const data = await read(codeReader, await crop(pages[i], area, height), MRZ_BLOCK);
      const r = add(data.text, 'code');
      if (!box && r) break;
    }
    result = combinePassport(readings, texts.join('\n'));
    if (result && readings.length >= 3 && !result.doubtful.length) break;
  }
  return { result, texts };
};

const scanPan = async (worker, pages, first) => {
  const texts = [first.text];
  const readings = [];
  const numbers = [];
  const add = (data) => {
    const r = parsePan(placedLines(data));
    readings.push(r);
    if (r.panNumber) numbers.push(r.panNumber);
  };
  add(first);
  let box = panBox(first);
  let result = null;
  for (let i = 0; i < pages.length; i++) {
    if (i > 0) {
      const data = await read(worker, pages[i], i === 4 ? SPARSE : PAGE);
      texts.push(data.text);
      add(data);
      box = box || panBox(data);
    }
    if (box) {
      const data = await read(worker, await crop(pages[i], box, 90), PAN_LINE);
      const n = findPan(data.text.replace(/[^A-Za-z0-9]/g, ''));
      if (n) numbers.push(n);
    }
    result = combinePan(readings, numbers);
    if (result && numbers.length >= 4 && !result.doubtful.length) break;
  }
  return { result, texts };
};

// Lines of the back page. Every word is kept, sure or not: the readings are compared with each other
// later. Marks in front of a line come from the barcode beside it.
const backLines = (data) =>
  (data.lines || []).flatMap((line) => {
    const words = line.words.filter((w, i, all) => /[A-Za-z0-9]/.test(w.text) || all.slice(0, i).some((v) => /[A-Za-z0-9]/.test(v.text)));
    if (!words.length) return [];
    const heights = words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
    return [{ text: words.map((w) => w.text).join(' '), x: words[0].bbox.x0, y: line.baseline.y0, h: heights[heights.length >> 1] }];
  });

// From the "Address" label to just under the PIN line, across the page.
const addressBox = (data, img) => {
  const lines = data.lines || [];
  const pin = lines.find((l) => PIN_RE.test(l.text.toUpperCase()));
  if (!pin) return null;
  const { x, h } = backLines({ lines: [pin] })[0];
  const label = lines.filter((l) => /ADDRESS/i.test(l.text) && l.bbox.y0 < pin.bbox.y0).pop();
  return { x0: x - h * 0.7, x1: img.width, y0: label ? label.bbox.y0 - h * 0.5 : pin.baseline.y0 - h * 9, y1: Math.max(pin.baseline.y0, pin.baseline.y1) + h * 0.6, h };
};

const scanPassportBack = async (worker, pages, first) => {
  const texts = [first.text];
  const readings = [];
  const add = (data) => {
    const r = parseBackPage(backLines(data));
    if (r) readings.push(r);
  };
  add(first);
  let box = addressBox(first, pages[0]);
  let result = null;
  for (let i = 0; i < pages.length; i++) {
    if (i > 0 && !box) {
      const data = await read(worker, pages[i], PAGE);
      texts.push(data.text);
      add(data);
      box = addressBox(data, pages[i]);
    }
    if (box) add(await read(worker, await crop(pages[i], box, ((box.y1 - box.y0) / box.h) * 42), BLOCK));
    result = combineBackPage(readings);
    if (result && readings.length >= 3 && !result.doubtful.length) break;
  }
  return { result, texts };
};

const SCANS = { passport: scanPassport, passportBack: scanPassportBack, pan: scanPan };
export const SCAN_TYPES = Object.keys(SCANS);

/**
 * Read a passport photo page, a passport back page or a PAN card. `fields` holds the best reading of each value and `doubtful` lists
 * the ones that could not be confirmed: those must be checked by a person before they are used.
 */
export const scanDocument = (buffer, docType = 'auto') =>
  inTurn(async () => {
    const worker = await getWorker();
    const { pages, first } = await straighten(worker, await loadPages(buffer));
    let texts = [];
    for (const type of docType === 'auto' ? ['passport', 'pan'] : [docType]) {
      const scan = await SCANS[type](worker, pages, first);
      texts = scan.texts;
      if (scan.result) return { found: true, documentType: type, ...scan.result };
    }
    // Nothing found: was the other document put in front of the camera?
    const all = texts.join('\n');
    const looksLike = { passport: () => parseMrz(all), pan: () => findPan(all), passportBack: () => isBackPage(all) };
    const other = docType === 'auto' ? null : SCAN_TYPES.find((t) => t !== docType && looksLike[t]()) || null;
    return { found: false, documentType: null, fields: null, doubtful: [], otherDocument: other };
  });
