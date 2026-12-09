import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMrz, parsePan, mrzCheckDigit } from '../src/services/kycScanService.js';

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
