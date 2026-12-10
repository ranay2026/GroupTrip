import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toUsd, roundUsd, disclosureFor, DISCLOSURE_TEMPLATE, freezeUsd, describePrice, formatPrice, perPersonUsd } from '../../public/js/lib/money.js';

const EXACT = 'Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.';

test('the disclosure template is exactly the sentence in the brief', () => {
  assert.equal(DISCLOSURE_TEMPLATE, EXACT);
  assert.equal(disclosureFor('2026-12-09', 'en-GB'), EXACT.replace('[date]', '9 December 2026'));
  assert.equal(disclosureFor('2026-12-09', 'en-US'), EXACT.replace('[date]', 'December 9, 2026'));
});

test('the weekend rate date is shown as stored, never shifted by time zone', () => {
  for (const tz of ['Pacific/Auckland', 'America/Los_Angeles']) {
    process.env.TZ = tz;
    assert.match(disclosureFor('2026-12-05', 'en-GB'), /^Converted using the 5 December 2026 reference rate/);
  }
  assert.equal(disclosureFor('not-a-date'), null);
});

test('conversion is amount / rate and keeps full precision', () => {
  assert.equal(toUsd(800, 0.92), 800 / 0.92);
  assert.equal(toUsd(100, 0), null);
  assert.equal(toUsd(100, -1), null);
  assert.equal(toUsd('x', 1), null);
});

test('display rounding: whole dollars above 100, else 2 decimals; unrounded value is untouched', () => {
  assert.equal(roundUsd(869.565), 870);
  assert.equal(roundUsd(100.4), 100);
  assert.equal(roundUsd(100), 100);
  assert.equal(roundUsd(99.456), 99.46);
  assert.equal(roundUsd(100.6), 101);
  const raw = toUsd(800, 0.92);
  assert.notEqual(raw, roundUsd(raw));
});

test('freezeUsd: usd, converted, manual, unavailable', () => {
  const fx = { rateDate: '2026-12-09', rates: { EUR: 0.92 } };
  assert.deepEqual(freezeUsd({ priceAmount: 50, priceCurrency: 'USD' }, fx), { usdAmount: 50, usdSource: 'usd', fxRate: null, rateDate: null });
  const c = freezeUsd({ priceAmount: 800, priceCurrency: 'EUR' }, fx);
  assert.equal(c.usdSource, 'converted'); assert.equal(c.fxRate, 0.92); assert.equal(c.rateDate, '2026-12-09'); assert.equal(c.usdAmount, 800 / 0.92);
  assert.deepEqual(freezeUsd({ priceAmount: 5000000, priceCurrency: 'VND', manualUsd: 200 }, fx), { usdAmount: 200, usdSource: 'manual', fxRate: null, rateDate: null });
  assert.equal(freezeUsd({ priceAmount: 5000000, priceCurrency: 'VND' }, fx).usdSource, 'unavailable');
  assert.equal(freezeUsd({ priceAmount: 800, priceCurrency: 'EUR' }, null).usdSource, 'unavailable');
  // snake_case rows work too
  assert.equal(freezeUsd({ price_amount: '800', price_currency: 'EUR' }, fx).usdSource, 'converted');
});

test('describePrice matches the Budget Keeper contract and only converted prices carry the disclosure', () => {
  const fx = { rateDate: '2026-12-09', rates: { EUR: 0.9195 } };
  const d = describePrice({ priceAmount: 800, priceCurrency: 'EUR' }, fx, 'en-GB');
  assert.deepEqual(Object.keys(d).sort(), ['amountOriginal', 'amountUsd', 'currency', 'disclosure', 'rateDate', 'usdSource']);
  assert.equal(d.disclosure, EXACT.replace('[date]', '9 December 2026'));
  assert.equal(d.rateDate, '2026-12-09');
  const usd = describePrice({ priceAmount: 100, priceCurrency: 'USD' }, fx);
  assert.equal(usd.disclosure, null); assert.equal(usd.rateDate, null);
  const manual = describePrice({ priceAmount: 5, priceCurrency: 'VND', manualUsd: 20 }, fx);
  assert.equal(manual.disclosure, null); assert.equal(manual.usdSource, 'manual');
  // frozen values win over live rates
  const frozen = describePrice({ priceAmount: 800, priceCurrency: 'EUR', usdAmount: 900, usdSource: 'converted', rateDate: '2026-12-01' }, fx, 'en-GB');
  assert.equal(frozen.amountUsd, 900); assert.match(frozen.disclosure, /1 December 2026/);
});

test('formatPrice shows both currencies, original first', () => {
  const fx = { rateDate: '2026-12-09', rates: { EUR: 0.9195 } };
  assert.equal(formatPrice(describePrice({ priceAmount: 800, priceCurrency: 'EUR' }, fx)), '€800 (≈ US$870)');
  assert.equal(formatPrice(describePrice({ priceAmount: 60, priceCurrency: 'EUR' }, fx)), '€60 (≈ US$65.25)');
  assert.equal(formatPrice(describePrice({ priceAmount: 870, priceCurrency: 'USD' }, fx)), 'US$870');
  assert.match(formatPrice(describePrice({ priceAmount: 5, priceCurrency: 'VND' }, fx)), /USD conversion unavailable for this currency/);
});

test('perPersonUsd splits group totals', () => {
  assert.equal(perPersonUsd(900, 'group_total', 3), 300);
  assert.equal(perPersonUsd(900, 'per_person', 3), 900);
  assert.equal(perPersonUsd(null, 'per_person', 3), null);
});
