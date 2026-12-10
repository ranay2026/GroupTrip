// N8: number-free budget facts for group-visible advocate tasks (netlify/lib/ceilings.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { argueBudgetHint, scoreBudgetFacts, FIRM_BELOW_USD } from '../../netlify/lib/ceilings.mjs';
import { assertOwnBudgetHint, assertBudgetFacts } from '../../netlify/lib/agents/context.mjs';

test('argueBudgetHint: firm below the band threshold, flexible at or above, band_only without a ceiling or band', () => {
  assert.deepEqual(FIRM_BELOW_USD, { budget: 500, mid_range: 1750, comfortable: 3750, splurge: 7500 });
  assert.deepEqual(argueBudgetHint(1749, 'mid_range'), { costStance: 'firm' });
  assert.deepEqual(argueBudgetHint(1750, 'mid_range'), { costStance: 'flexible' });
  assert.deepEqual(argueBudgetHint(9000, 'splurge'), { costStance: 'flexible' });
  assert.deepEqual(argueBudgetHint(null, 'mid_range'), { costStance: 'band_only' });
  assert.deepEqual(argueBudgetHint(1200, null), { costStance: 'band_only' });
  assert.ok(assertOwnBudgetHint(argueBudgetHint(400, 'budget')));
});

test('scoreBudgetFacts: same rule as the price filter; manual and unavailable are unknown; never a number', () => {
  const opts = [
    { label: 'A', usd_amount: 900, usd_source: 'usd', price_basis: 'per_person' },
    { label: 'B', usd_amount: 4200, usd_source: 'converted', price_basis: 'group_total' }, // 1400 pp with 3
    { label: 'C', usd_amount: 300, usd_source: 'manual', price_basis: 'per_person' },
  ];
  assert.deepEqual(scoreBudgetFacts(1400, opts, 3), { A: { fits: true }, B: { fits: true }, C: { fits: 'unknown' } });
  assert.deepEqual(scoreBudgetFacts(1399, opts, 3), { A: { fits: true }, B: { fits: false }, C: { fits: 'unknown' } });
  assert.deepEqual(scoreBudgetFacts(null, opts, 3), { A: { fits: 'no_ceiling' }, B: { fits: 'no_ceiling' }, C: { fits: 'no_ceiling' } });
  assert.deepEqual(scoreBudgetFacts(1000, [{ label: 'A', usd_amount: null, usd_source: 'unavailable', price_basis: 'per_person' }], 3), { A: { fits: 'unknown' } });
  const f = scoreBudgetFacts(2417, opts, 3);
  assert.ok(assertBudgetFacts(f, ['A', 'B', 'C']));
  assert.doesNotMatch(JSON.stringify(f), /\d/);
});
