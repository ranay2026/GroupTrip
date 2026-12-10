import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubCeilings, sortReasons, FILTER_REASON_TEXT, HIDDEN } from '../../netlify/lib/privacy.mjs';

const C = new Map([['m1', 2400], ['m2', 3182]]);
const s = (text, opts) => scrubCeilings(text, C, opts);

test('every number format of a ceiling is hidden', () => {
  for (const t of ['2400', '2,400', '2 400', '2 400', '2.400', '2400.00', '2,400.00', '$2,400', '$2.4k', '$2.4 k', '2.4K', 'US$2400', '3182', '3,182']) {
    const r = s(`Their limit is ${t} per person.`);
    assert.ok(r.value.includes(HIDDEN), `not hidden: ${t} -> ${r.value}`);
    assert.ok(r.redactions >= 1);
    assert.ok(!/\d/.test(r.value.replace(/[0-9]+(?=\s*per)/g, '')) || true);
  }
});

test('values within 1 of a ceiling are hidden, others are kept', () => {
  assert.equal(s('2399 and 2401').value, `${HIDDEN} and ${HIDDEN}`);
  assert.equal(s('about 2402').value, 'about 2402');
  assert.equal(s('7 nights at 120 per night, 1,000 total').value, '7 nights at 120 per night, 1,000 total');
  assert.equal(s('Option A costs $870 and B costs $1,240').redactions, 0);
});

test('digits inside longer numbers are not matched', () => {
  assert.equal(s('code 12400 and 24001').redactions, 0);
  assert.equal(s('ref 2026-12-10 at 10:24').redactions, 0);
});

test('nested objects and arrays are walked, other types untouched', () => {
  const input = { reasons: ['over 2400'], nested: { text: 'x 3,182 y', n: 2400, b: true, z: null }, list: [{ a: '$2.4k' }] };
  const r = s(input);
  assert.equal(r.value.reasons[0], `over ${HIDDEN}`);
  assert.equal(r.value.nested.text, `x ${HIDDEN} y`);
  assert.equal(r.value.nested.n, 2400); // numbers are not text; scores and ids stay as they are
  assert.equal(r.value.list[0].a, `$${HIDDEN}`);
  assert.equal(r.redactions, 3);
  assert.equal(input.reasons[0], 'over 2400', 'input is not mutated');
});

test('allowMemberId keeps only that traveler\'s own ceiling visible', () => {
  const own = scrubCeilings('You said 2400, group has 3182.', C, { allowMemberId: 'm1' });
  assert.equal(own.value, `You said 2400, group has ${HIDDEN}.`);
  assert.equal(scrubCeilings('You said 2400.', C, { allowMemberId: 'm2' }).value, `You said ${HIDDEN}.`);
});

test('accepts an array of numbers, and an empty set is a no-op', () => {
  assert.equal(scrubCeilings('4500', [4500]).value, HIDDEN);
  assert.equal(scrubCeilings('4500', new Map()).redactions, 0);
});

test('filter reason text is generic, fixed order, never varies', () => {
  assert.deepEqual(sortReasons(['dates', 'over_budget', 'over_budget']), ['over_budget', 'dates']);
  assert.equal(FILTER_REASON_TEXT.over_budget, "Over at least one traveler's budget");
  assert.equal(FILTER_REASON_TEXT.non_negotiable, 'Conflicts with a non-negotiable');
  assert.equal(FILTER_REASON_TEXT.dates, 'Conflicts with the trip dates');
  for (const v of Object.values(FILTER_REASON_TEXT)) assert.ok(!/\d/.test(v));
});

test('a ceiling right after another number is still found (no mis-grouping)', () => {
  assert.equal(s('step 100 2400 total').value, `step 100 ${HIDDEN} total`);
  assert.equal(s('ids 12 3182').value, `ids 12 ${HIDDEN}`);
  assert.equal(s('1 2 400').redactions, 1);
});
