import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMrz, parsePan, parseBackPage, combinePassport, combinePan, combineBackPage, pinFitsState, mrzCheckDigit } from '../src/services/kycScanService.js';

test('MRZ check digit follows ICAO 9303 (7-3-1 weights)', () => {
  assert.equal(mrzCheckDigit('L898902C3'), '6'); // ICAO specimen passport number
  assert.equal(mrzCheckDigit('740812'), '2');
  assert.equal(mrzCheckDigit('120415'), '9');
});

test('parses an Indian passport MRZ, tolerating OCR noise', () => {
  const no = 'Z1234567<';
  const l2 = `${no}${mrzCheckDigit(no)}IND870105${mrzCheckDigit('870105')}M360304${mrzCheckDigit('360304')}<<<<<<<<<<<<<<02`;
  const text = `REPUBLIC OF INDIA\nP<INDKHAN<<ASARUDDIN<<<<<<<<<<<<<<<<<<<<<<<<\n${l2.replace('<<<<0', '<<<0?')}\n`;
  const r = parseMrz(text);
  assert.equal(r.passportNumber, 'Z1234567');
  assert.equal(r.fullName, 'ASARUDDIN KHAN');
  assert.equal(r.nationality, 'Indian');
  assert.equal(r.dateOfBirth, '1987-01-05');
  assert.equal(r.passportExpiryDate, '2036-03-04');
  assert.equal(r.gender, 'Male');
  assert.equal(r.valid, true);
});

test('flags a passport MRZ whose check digit is wrong', () => {
  const bad = (Number(mrzCheckDigit('K7634764<')) + 1) % 10;
  const r = parseMrz(`P<INDDOE<<JOHN<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\nK7634764<${bad}IND8701059M3603049<<<<<<<<<<<<<<02`);
  assert.equal(r.checks.passportNumber, false);
  assert.equal(r.valid, false);
});

test('fixes a passport number misread by OCR using its check digit', () => {
  const no = 'Z1234567<';
  const l2 = `2${no.slice(1)}${mrzCheckDigit(no)}IND8701059M3603049<<<<<<<<<<<<<<02`;
  const r = parseMrz(`P<INDKHAN<<ASARUDDIN<<<<<<<<<<<<<<c<<ccccccn\n${l2}`);
  assert.equal(r.passportNumber, 'Z1234567');
  assert.equal(r.checks.passportNumber, true);
  assert.equal(r.givenNames, 'ASARUDDIN');
});

test('parses a new-style PAN card', () => {
  const r = parsePan("INCOME TAX DEPARTMENT GOVT. OF INDIA\nPermanent Account Number Card\nCRDPK9923Q\n\nName\n\nASARUDDIN KHAN\n\nFather's Name\n\nABDUL KHAN\n\nDate of Birth\n\n05/01/1987\n");
  assert.deepEqual(
    { pan: r.panNumber, name: r.fullName, father: r.fatherName, dob: r.dateOfBirth, type: r.holderType },
    { pan: 'CRDPK9923Q', name: 'ASARUDDIN KHAN', father: 'ABDUL KHAN', dob: '1987-01-05', type: 'Individual' }
  );
});

test('parses an old-style PAN card and fixes an OCR slip in the number', () => {
  const r = parsePan('INCOME TAX DEPARTMENT  GOVT OF INDIA\nRAHUL SHARMA\nMOHAN SHARMA\n12/08/1990\nPermanent Account Number\nABCPS12O4K\nSignature');
  assert.equal(r.panNumber, 'ABCPS1204K');
  assert.equal(r.fullName, 'RAHUL SHARMA');
  assert.equal(r.fatherName, 'MOHAN SHARMA');
  assert.equal(r.dateOfBirth, '1990-08-12');
});

test('returns null when no document is found', () => {
  assert.equal(parseMrz('hello world'), null);
  assert.equal(parsePan('hello world'), null);
});

// Two code lines for an invented person, with correct check digits.
const mrz = ({ no = 'Z1234567<', country = 'IND', dob = '870105', exp = '360304' } = {}) => {
  const a = no + mrzCheckDigit(no);
  const b = dob + mrzCheckDigit(dob);
  const c = exp + mrzCheckDigit(exp);
  const rest = `${'<'.repeat(14)}0`;
  return `${`P<${country}KHAN<<ASARUDDIN`.padEnd(44, '<')}\n${a}${country}${b}M${c}${rest}${mrzCheckDigit(a + b + c + rest)}`;
};
const PRINTED = 'Passport No.\nZ1234567\nSurname\nKHAN\nGiven Name(s)\nASARUDDIN\n05/01/1987\n04/03/2036';

test('a passport is trusted when check digits match and a second source agrees', () => {
  const r = parseMrz(mrz());
  assert.equal(r.composite, true);
  const { fields, doubtful } = combinePassport([r, r], PRINTED);
  assert.deepEqual(doubtful, []);
  assert.equal(fields.valid, true);
  assert.equal(fields.fullName, 'ASARUDDIN KHAN');
});

test('a passport value whose check digit fails is reported as doubtful', () => {
  const bad = parseMrz(mrz().replace('IND870105', 'IND870106'));
  const { doubtful } = combinePassport([bad, bad, bad], PRINTED);
  assert.ok(doubtful.includes('dateOfBirth'));
  assert.ok(!doubtful.includes('passportNumber'));
});

test('a name that is not printed on the page is doubtful, however often it was read', () => {
  const r = parseMrz(mrz().replace('ASARUDDIN', 'ASARUDOIN'));
  assert.ok(combinePassport([r, r, r, r], PRINTED).doubtful.includes('fullName'));
});

test('fillers misread as letters are dropped from a name when the page confirms the rest', () => {
  const r = parseMrz(mrz().replace('ASARUDDIN<', 'ASARUDDINK'));
  const { fields, doubtful } = combinePassport([r, r], PRINTED);
  assert.equal(fields.fullName, 'ASARUDDIN KHAN');
  assert.ok(!doubtful.includes('fullName'));
});

test('the code lines themselves do not count as the printed page', () => {
  const r = parseMrz(mrz());
  assert.ok(combinePassport([r, r], mrz()).doubtful.includes('fullName'));
});

test('6 and G share a check digit: a foreign number needs the printed number too', () => {
  const r = parseMrz(mrz({ no: 'AB6123456', country: 'GBR' }));
  assert.ok(combinePassport([r, r, r], PRINTED).doubtful.includes('passportNumber'));
  assert.ok(!combinePassport([r, r, r], `${PRINTED}\nAB6123456`).doubtful.includes('passportNumber'));
});

test('a PAN is trusted only when the readings agree', () => {
  const card = parsePan('Name\nASARUDDIN KHAN\nCRDPK9923Q\n05/01/1987');
  assert.deepEqual(combinePan([card, card, card]).doubtful.filter((k) => k !== 'fatherName'), []);
  assert.ok(combinePan([card, card], ['CRDPK9923Q', 'CRDPK9923Q', 'CRDPK9928Q']).doubtful.includes('panNumber'));
});

test('a PAN whose fifth letter does not fit the name is doubtful', () => {
  const card = { ...parsePan('Name\nASARUDDIN KHAN\nCRDPK9923Q'), panNumber: 'CRDPX9923Q' };
  assert.ok(combinePan([card, card, card, card]).doubtful.includes('panNumber'));
});

test('a doubled zero in a PAN is put right', () => {
  assert.equal(parsePan('RLBPKO0726U').panNumber, 'RLBPK0726U');
});

test('A, K and U share a check digit: the first letter needs a second source', () => {
  const r = parseMrz(mrz({ no: 'U1231007<' }));
  const slip = parseMrz(mrz({ no: 'U1231007<' }).replace('U1231007', 'A1231007'));
  assert.equal(slip.checks.passportNumber, true);
  const page = PRINTED.replace('Z1234567', '');
  assert.ok(combinePassport([slip, slip, slip].map((x) => ({ ...x, reader: 'page' })), page).doubtful.includes('passportNumber'));
  assert.ok(!combinePassport([{ ...r, reader: 'page' }, { ...r, reader: 'code' }], page).doubtful.includes('passportNumber'));
});

test('an Indian number that is not one letter and seven digits is doubtful', () => {
  const r = parseMrz(mrz({ no: 'YZ529097<' }));
  assert.ok(combinePassport([r, r], `${PRINTED}\nYZ529097`).doubtful.includes('passportNumber'));
});

const BACK = `Name of Father / Legal Guardian
ABDUL KHAN
Name of Mother
SALMA KHAN
Name of Spouse
Address
FLAT NO 12, SAI KRUPA APARTMENTS,M G ROAD
ANDHERI EAST,MUMBAI
PIN:400069,MAHARASHTRA,INDIA
Old Passport No. with Date and Place of Issue
H1234567 12/03/2014 PUNE
File No.
BO1234567890123`;

test('reads the address from the passport back page', () => {
  const r = parseBackPage(BACK);
  const { fields, doubtful } = combineBackPage([r, r]);
  assert.deepEqual(doubtful, []);
  assert.deepEqual(fields, {
    documentType: 'passportBack', buildingFlat: 'FLAT NO 12', streetName: 'SAI KRUPA APARTMENTS, M G ROAD', location: 'ANDHERI EAST',
    city: 'MUMBAI', state: 'Maharashtra', pinCode: '400069', country: 'India'
  });
  assert.equal('stateCode' in fields, false);
});

test('a PIN code that does not belong to the state makes both doubtful', () => {
  assert.equal(pinFitsState('400069', 'Maharashtra'), true);
  assert.equal(pinFitsState('400069', 'Kerala'), false);
  const r = parseBackPage(BACK.replace('400069', '700069'));
  const { doubtful } = combineBackPage([r, r, r]);
  assert.ok(doubtful.includes('pinCode') && doubtful.includes('state'));
});

test('address readings that disagree are doubtful, a missed comma is not a disagreement', () => {
  const a = parseBackPage(BACK);
  const other = parseBackPage(BACK.replace('FLAT NO 12', 'FLAT NO 72'));
  assert.ok(combineBackPage([a, other]).doubtful.includes('buildingFlat'));
  const noComma = parseBackPage(BACK.replace('APARTMENTS,M G', 'APARTMENTS M G'));
  assert.deepEqual(combineBackPage([noComma, a]).doubtful, []);
  assert.equal(combineBackPage([noComma, a]).fields.streetName, 'SAI KRUPA APARTMENTS, M G ROAD');
});

test('an older state name and a small slip in the state are understood', () => {
  assert.equal(parseBackPage(BACK.replace('400069,MAHARASHTRA', '751001,ORISSA')).state, 'Odisha');
  assert.equal(parseBackPage(BACK.replace('MAHARASHTRA', 'MAHARASHTPA')).state, 'Maharashtra');
  assert.equal(parseBackPage('no address here'), null);
});
