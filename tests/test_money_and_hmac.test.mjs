// Unit checks for the money helpers and the Paymob field order.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const apiMoney = require('../api/billing/money.js');

import { strings as billingStrings } from '../web/modules/billing/i18n.js';
import { strings as parentStrings } from '../web/modules/parent/i18n.js';

import * as webMoney from '../web/modules/billing/money.js';
const { egpToPiasters, formatPiasters, piastersToEgpInput } = webMoney;
const paymobAdapter = require('../api/billing/adapters/paymob.js');
const canonicalString = paymobAdapter.canonicalString;

test('EGP text becomes integer piasters with string arithmetic', () => {
  assert.equal(egpToPiasters('350'), 35000);
  assert.equal(egpToPiasters('350.5'), 35050);
  assert.equal(egpToPiasters('350.50'), 35050);
  assert.equal(egpToPiasters('0.07'), 7);
  assert.equal(egpToPiasters(' 12.34 '), 1234);
  // never a float, never a silent rounding
  assert.equal(egpToPiasters('350.555'), null);
  assert.equal(egpToPiasters('350,50'), null);
  assert.equal(egpToPiasters('350.00 EGP'), null);
  assert.equal(egpToPiasters('-5'), null);
  assert.equal(egpToPiasters('abc'), null);
  assert.equal(egpToPiasters(''), null);
  assert.equal(egpToPiasters(350.5), null);
  assert.equal(egpToPiasters('1.2.3'), null);
});

test('piasters format without float division', () => {
  assert.equal(formatPiasters(35000), '350.00');
  assert.equal(formatPiasters(35050), '350.50');
  assert.equal(formatPiasters(7), '0.07');
  assert.equal(formatPiasters(0), '0.00');
  assert.equal(formatPiasters(-150), '-1.50');
  assert.equal(formatPiasters(35000, 'EGP'), '350.00 EGP');
  assert.throws(() => formatPiasters(350.5), TypeError);
});

test('every piaster value round-trips through the form input', () => {
  for (const p of [0, 1, 99, 100, 101, 35000, 27900, 39900, 999999]) {
    assert.equal(egpToPiasters(piastersToEgpInput(p)), p, `round trip ${p}`);
  }
});

test('the signed string follows Paymob\'s documented order', () => {
  // the worked example from Paymob's HMAC page for the Transaction Processed callback
  const obj = {
    amount_cents: 100000,
    created_at: '2024-06-13T11:33:44.592345',
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    id: 1920364654097558,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: 217503754302852 },
    pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    success: true,
  };
  const documented =
    '1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558' +
    'truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue';
  assert.equal(canonicalString({ type: 'TRANSACTION', obj }), documented);
});

test('a missing value concatenates as empty, as the docs show for integration_id and owner', () => {
  const obj = { amount_cents: 1, success: false, order: {}, source_data: {} };
  assert.equal(canonicalString({ obj }), '1false');
});

test('the server and the screen parse EGP text the same way', () => {
  for (const v of ['350', '350.5', '350.50', '0.07', '350.555', 'abc', '350.00 EGP']) {
    assert.equal(apiMoney.egpStringToPiasters(v), egpToPiasters(v), v);
  }
  assert.equal(apiMoney.formatPiasters(35050, 'EGP'), formatPiasters(35050, 'EGP'));
});

test('both locales carry the same keys', () => {
  for (const set of [billingStrings, parentStrings]) {
    const en = Object.keys(set.en).sort();
    const ar = Object.keys(set.ar).sort();
    assert.deepEqual(ar, en);
    for (const key of en) {
      if (typeof set.en[key] === 'string') assert.equal(typeof set.ar[key], 'string', key);
    }
  }
});

test('the billing screen knows every money error the API can return', () => {
  for (const code of ['payment_exceeds_invoice', 'invoice_settled', 'invoice_academy_mismatch',
    'live_payments_disabled', 'forbidden', 'unauthorized', 'not_found', 'invalid_request', 'default']) {
    assert.ok(billingStrings.en.errors[code], code);
    assert.ok(billingStrings.ar.errors[code], code);
  }
});
