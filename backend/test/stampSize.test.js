import test from 'node:test';
import assert from 'node:assert/strict';
import { stampBox } from '../src/services/billLayout.js';

const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual}, expected ${expected}`);

test('the stamp prints 20% smaller in every spot', () => {
  for (const wanted of [64, 84, 108]) {
    for (const position of ['signatory', 'bottom-right', 'bottom-center', 'bottom-left', 'top-right']) {
      near(stampBox(position, 'page2', wanted).size, wanted * 0.8, `${position} ${wanted}`);
    }
    near(stampBox('signatory', 'page1', wanted, { signatoryTop: 500 }).size, wanted * 0.8, `page 1 signatory ${wanted}`);
  }
});

test('the stamp is also 20% smaller where space limits it', () => {
  // Beside the e-invoice QR code the limit was 64 points.
  near(stampBox('top-right', 'page1', 84, { qrLeft: 525 }).size, 51.2, 'beside the QR code');
  // On a full page 1 the lower limit was 40 points.
  near(stampBox('bottom-left', 'page1', 84, { contentBottom: 800 }).size, 32, 'full page');
});
