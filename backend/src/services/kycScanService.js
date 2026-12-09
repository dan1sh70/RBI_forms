import path from 'path';
import { createRequire } from 'module';
import sharp from 'sharp';

/**
 * Read a PAN card or the photo page of a passport and pull out the KYC fields.
 * OCR runs on the server with tesseract.js and the bundled English model, so no image leaves the
 * machine and no internet is needed. The staff member always checks the fields before saving.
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
const toDigits = (s) => s.replace(/O|Q|D/g, '0').replace(/I|L/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6');

const mrzDate = (yymmdd, { future = false } = {}) => {
  if (!/^\d{6}$/.test(yymmdd)) return '';
  const yy = Number(yymmdd.slice(0, 2));
  const nowYy = new Date().getFullYear() % 100;
  // Birth dates are in the past; expiry dates are usually in the next 10 years.
  const century = future ? (yy < nowYy - 50 ? 2100 : 2000) : yy > nowYy ? 1900 : 2000;
  return `${century + yy}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
};

const cleanLine = (l) => l.toUpperCase().replace(/[«‹]/g, '<').replace(/\s+/g, '').replace(/[^A-Z0-9<]/g, '');

export const parseMrz = (text) => {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter((l) => l.length >= 30);
  const i1 = lines.findIndex((l) => /^P[A-Z<][A-Z<]{3}/.test(l) && l.includes('<<'));
  if (i1 < 0 || !lines[i1 + 1]) return null;
  const l1 = lines[i1].padEnd(44, '<').slice(0, 44);
  const l2 = lines[i1 + 1].padEnd(44, '<').slice(0, 44);

  const issuingCountry = l1.slice(2, 5).replace(/</g, '');
  const [surname = '', given = ''] = l1.slice(5).split('<<');
  // A long run of fillers ends the name; OCR noise after it is dropped.
  const name = (s) => s.split(/<{3,}/)[0].replace(/<+/g, ' ').trim();

  // OCR mixes up 2/Z, 0/O, 1/I, 5/S, 8/B. Pick the reading of the number that matches its check digit.
  let numberField = l2.slice(0, 9);
  if (mrzCheckDigit(numberField) !== toDigits(l2[9])) {
    const SWAP = { 2: 'Z', Z: '2', 0: 'O', O: '0', 1: 'I', I: '1', 5: 'S', S: '5', 8: 'B', B: '8' };
    const pos = [...numberField].map((c, i) => (SWAP[c] ? i : -1)).filter((i) => i >= 0).slice(0, 8);
    const candidates = [];
    for (let mask = 1; mask < 1 << pos.length; mask++) {
      const chars = [...numberField];
      pos.forEach((p, k) => {
        if (mask & (1 << k)) chars[p] = SWAP[chars[p]];
      });
      const cand = chars.join('');
      if (mrzCheckDigit(cand) === toDigits(l2[9])) candidates.push(cand);
    }
    // Indian passports are one letter then seven digits; prefer readings shaped like that.
    numberField = candidates.find((c) => /^[A-Z]\d{7}/.test(c)) || candidates[0] || numberField;
  }
  const passportNumber = numberField.replace(/</g, '');
  const dob = toDigits(l2.slice(13, 19));
  const expiry = toDigits(l2.slice(21, 27));
  const checks = {
    passportNumber: mrzCheckDigit(numberField) === toDigits(l2[9]),
    dateOfBirth: mrzCheckDigit(dob) === toDigits(l2[19]),
    expiryDate: mrzCheckDigit(expiry) === toDigits(l2[27])
  };
  const nationalityCode = l2.slice(10, 13).replace(/</g, '');
  return {
    documentType: 'passport',
    issuingCountry,
    surname: name(surname),
    givenNames: name(given),
    fullName: `${name(given)} ${name(surname)}`.trim(),
    passportNumber,
    nationalityCode,
    nationality: nationalityCode === 'IND' ? 'Indian' : nationalityCode,
    dateOfBirth: mrzDate(dob),
    gender: { M: 'Male', F: 'Female' }[l2[20]] || '',
    passportExpiryDate: mrzDate(expiry, { future: true }),
    checks,
    valid: Object.values(checks).every(Boolean)
  };
};

// ---------- PAN card ----------
export const PAN_RE = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/;
// PAN 4th letter is the holder type: P person, C company, H HUF, F firm, A AOP, T trust, ...
const PAN_HOLDER = { P: 'Individual', C: 'Company', H: 'HUF', F: 'Firm', A: 'AOP', T: 'Trust', B: 'BOI', L: 'Local authority', J: 'Artificial juridical person', G: 'Government' };

const looksLikeName = (l) => /^[A-Z][A-Z .']{2,}$/.test(l) && !/INCOME|TAX|DEPARTMENT|GOVT|INDIA|PERMANENT|ACCOUNT|NUMBER|CARD|SIGNATURE|NAME|FATHER|BIRTH/.test(l);

export const parsePan = (text) => {
  const raw = String(text || '').toUpperCase();
  // Fix common OCR slips inside a PAN-shaped token: letters in the digit block, digits in letter blocks.
  let panNumber = raw.match(PAN_RE)?.[1] || '';
  if (!panNumber) {
    const tok = raw.replace(/\s+/g, ' ').match(/\b([A-Z0-9]{5})([A-Z0-9]{4})([A-Z0-9])\b/g) || [];
    for (const t of tok) {
      const fixed = t.slice(0, 5).replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B') + toDigits(t.slice(5, 9)) + t[9].replace(/0/g, 'O');
      if (PAN_RE.test(fixed)) {
        panNumber = fixed;
        break;
      }
    }
  }
  if (!panNumber) return null;

  const lines = raw.split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const after = (re) => {
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) return '';
    return lines.slice(i + 1).find(looksLikeName) || '';
  };
  // New cards label the fields; old cards list name then father's name under the header.
  let fullName = after(/^NAME\b|\/ ?NAME$/);
  let fatherName = after(/FATHER/);
  if (!fullName) {
    const names = lines.filter(looksLikeName);
    [fullName = '', fatherName = fatherName || ''] = names;
  }
  const dobMatch = raw.match(/\b(\d{2})[/-](\d{2})[/-](\d{4})\b/);
  return {
    documentType: 'pan',
    panNumber,
    holderType: PAN_HOLDER[panNumber[3]] || '',
    fullName: fullName.replace(/\./g, '').trim(),
    fatherName: fatherName.replace(/\./g, '').trim(),
    dateOfBirth: dobMatch ? `${dobMatch[3]}-${dobMatch[2]}-${dobMatch[1]}` : ''
  };
};

// ---------- OCR ----------
const require = createRequire(import.meta.url);
let workerPromise = null;
const getWorker = async () => {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const langDir = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0');
      return createWorker('eng', 1, { langPath: langDir, gzip: true, cachePath: path.resolve(process.cwd(), 'storage', 'ocr-cache') });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
};

// Pass 1: the photo as taken (only straightened and shrunk). Pass 2, if nothing was found:
// enlarged and contrast-stretched, which helps small or dim phone photos.
const PASSES = [
  (b) => sharp(b).rotate().resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true }).greyscale().png().toBuffer(),
  (b) => sharp(b).rotate().resize({ width: 2400, height: 2400, fit: 'inside' }).greyscale().normalise().sharpen().png().toBuffer()
];

const parse = (text, docType) => {
  const passport = docType !== 'pan' ? parseMrz(text) : null;
  const pan = docType !== 'passport' ? parsePan(text) : null;
  return passport || pan;
};

export const scanDocument = async (buffer, docType = 'auto') => {
  const worker = await getWorker();
  let best = null;
  for (const prepare of PASSES) {
    const { data } = await worker.recognize(await prepare(buffer));
    const text = data.text || '';
    const result = parse(text, docType);
    const attempt = { found: Boolean(result), documentType: result?.documentType || null, fields: result, confidence: Math.round(data.confidence || 0), text };
    // Stop at a clean read: a PAN, or a passport whose check digits all match.
    if (result && (result.documentType === 'pan' || result.valid)) return attempt;
    if (!best || (result && !best.found)) best = attempt;
  }
  return best;
};
