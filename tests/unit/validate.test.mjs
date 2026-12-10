import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validDisplayName, validTripName, validCeiling, validAmount, validCurrency, validVetoReason, validEmail, validAnswers,
  validPlace, validUuid, validIsoDate } from '../../public/js/lib/validate.js';

test('display and trip names are trimmed and bounded', () => {
  assert.deepEqual(validDisplayName('  Test Traveler A '), { ok: true, value: 'Test Traveler A' });
  assert.equal(validDisplayName('').ok, false);
  assert.equal(validDisplayName('   ').ok, false);
  assert.equal(validDisplayName('x'.repeat(41)).ok, false);
  assert.equal(validDisplayName('x'.repeat(40)).ok, true);
  assert.equal(validDisplayName('bad\nname').ok, false);
  assert.equal(validDisplayName(42).ok, false);
  assert.equal(validTripName('x'.repeat(81)).ok, false);
});

test('ceiling: whole dollars 1..1,000,000, empty means none', () => {
  assert.deepEqual(validCeiling(''), { ok: true, value: null });
  assert.deepEqual(validCeiling(null), { ok: true, value: null });
  assert.deepEqual(validCeiling('2500'), { ok: true, value: 2500 });
  assert.equal(validCeiling(0).ok, false);
  assert.equal(validCeiling(-5).ok, false);
  assert.equal(validCeiling(12.5).ok, false);
  assert.equal(validCeiling('12.5').ok, false);
  assert.equal(validCeiling(1000001).ok, false);
  assert.equal(validCeiling(1000000).ok, true);
});

test('amount: positive, at most 2 decimals (AC-FX-5)', () => {
  assert.deepEqual(validAmount(800), { ok: true, value: 800 });
  assert.deepEqual(validAmount('19.99'), { ok: true, value: 19.99 });
  assert.equal(validAmount(0).ok, false);
  assert.equal(validAmount(-1).ok, false);
  assert.equal(validAmount('abc').ok, false);
  assert.equal(validAmount('-3').ok, false);
  assert.equal(validAmount(1.005).ok, false);
  assert.equal(validAmount('1.234').ok, false);
  assert.equal(validAmount(NaN).ok, false);
  assert.equal(validAmount(Infinity).ok, false);
  assert.equal(validAmount(null).ok, false);
});

test('currency is a 3-letter code, uppercased', () => {
  assert.deepEqual(validCurrency('eur'), { ok: true, value: 'EUR' });
  assert.equal(validCurrency('EU').ok, false);
  assert.equal(validCurrency('EURO').ok, false);
  assert.equal(validCurrency('E1R').ok, false);
});

test('veto reason 10 to 300 characters', () => {
  assert.equal(validVetoReason('too short').ok, false);
  assert.equal(validVetoReason('long enough reason').ok, true);
  assert.equal(validVetoReason('x'.repeat(301)).ok, false);
});

test('email, uuid, iso date, place', () => {
  assert.equal(validEmail('test@example.com').ok, true);
  assert.equal(validEmail('nope').ok, false);
  assert.equal(validEmail('a@b').ok, false);
  assert.equal(validUuid('00000000-0000-4000-8000-000000000001').ok, true);
  assert.equal(validUuid("1'; drop table trips;--").ok, false);
  assert.equal(validIsoDate('2027-02-29').ok, false);
  assert.equal(validIsoDate('2028-02-29').ok, true);
  assert.equal(validPlace({ name: 'Lisbon', country: 'Portugal', latitude: 38.7, longitude: -9.1, timezone: 'Europe/Lisbon' }).ok, true);
  assert.equal(validPlace({ name: 'Lisbon', country: 'Portugal', latitude: 138.7, longitude: -9.1, timezone: 'Europe/Lisbon' }).ok, false);
  assert.equal(validPlace({ name: 'Lisbon', country: 'Portugal', latitude: '38', longitude: -9.1, timezone: 'x' }).ok, false);
});

const good = { trip_shape: 'one_base', window_start_month: 6, window_end_month: 8, length_min_days: 7, length_max_days: 10,
  budget_band: 'mid_range', vibes: ['relaxed'], vibe_note: null, non_negotiables: ['None'] };

test('answers: valid row passes, wrapped window allowed', () => {
  assert.deepEqual(validAnswers(good), { ok: true, errors: {} });
  assert.equal(validAnswers({ ...good, window_start_month: 11, window_end_month: 2 }).ok, true);
  assert.equal(validAnswers({ tripShape: 'one_base', windowStartMonth: 6, windowEndMonth: 8, lengthMinDays: 7, lengthMaxDays: 10,
    budgetBand: 'budget', vibes: [], nonNegotiables: ['x'] }).ok, true);
});

test('answers: every range and enum is enforced', () => {
  const bad = (patch, field) => { const r = validAnswers({ ...good, ...patch }); assert.equal(r.ok, false); assert.ok(field in r.errors, field); };
  bad({ trip_shape: 'tour' }, 'trip_shape');
  bad({ window_start_month: 0 }, 'window_start_month');
  bad({ window_end_month: 13 }, 'window_end_month');
  bad({ length_min_days: 0 }, 'length_min_days');
  bad({ length_max_days: 61 }, 'length_max_days');
  bad({ length_min_days: 12 }, 'length_min_days');
  bad({ budget_band: 'rich' }, 'budget_band');
  bad({ vibes: ['party'] }, 'vibes');
  bad({ vibe_note: 'x'.repeat(201) }, 'vibe_note');
  bad({ non_negotiables: [] }, 'non_negotiables');
  bad({ non_negotiables: Array(11).fill('x') }, 'non_negotiables');
  bad({ non_negotiables: ['x'.repeat(201)] }, 'non_negotiables');
  assert.equal(validAnswers(null).ok, false);
});
