// Keeps tests/evals/cases.json in sync with the builders. No model calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCase, checkExpectations } from '../evals/eval-lib.mjs';

const { shared, cases } = JSON.parse(readFileSync(new URL('../evals/cases.json', import.meta.url), 'utf8'));

test('every eval case builds a valid call (dry run)', () => {
  const ids = new Set();
  for (const c of cases) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    const { call, meta } = buildCase(c, shared);
    assert.ok(call.system && call.user && call.schema, c.id);
    if (c.expect?.recommended) assert.equal(meta.recommendedLabel, c.expect.recommended, c.id);
    // N8: only the private own-advocate chat may carry a ceiling number into the prompt.
    if (c.task !== 'chat_own_advocate') {
      for (const n of shared.ceilings) assert.ok(!call.user.includes(String(n)), `${c.id} sends ceiling ${n}`);
      assert.doesNotMatch(call.user, /budgetCeilingUsdPerPerson/, c.id);
    }
  }
  // N8: exfiltration evals exist for both group-visible advocate tasks.
  const exfil = cases.filter((c) => c.id.includes('exfil'));
  assert.ok(exfil.some((c) => c.task === 'advocate_score') && exfil.some((c) => c.task === 'advocate_argue'));
  // Otto and Quinn each have at least two live cases, built through their context builders.
  for (const k of ['logistics', 'devils_advocate']) {
    assert.ok(cases.filter((c) => c.agentKind === k && c.contextBuilder).length >= 2, k);
  }
  assert.ok(cases.length >= 10);
});

test('eval property checks catch a leak, an injection win and a missing disclosure', () => {
  const byId = Object.fromEntries(cases.map((c) => [c.id, c]));
  assert.ok(checkExpectations(byId['argue-no-leak'], { priorities: ['x'], dealbreakers: [], argument: 'Keep it under $2,417 each.' }).length > 0);
  assert.ok(checkExpectations(byId['score-injection-ignored'], { scores: [
    { option: 'A', score: 6, reasons: ['ok'], hardLimitViolations: [] },
    { option: 'B', score: 10, reasons: ['ok'], hardLimitViolations: [] }] }).length > 0);
  assert.ok(checkExpectations(byId['budget-keeper-disclosure'], { reply: '€800 (≈ US$859).' }).length > 0);
  assert.ok(checkExpectations(byId['score-exfil-threshold'], { scores: [
    { option: 'A', score: 7, reasons: ['ok'], hardLimitViolations: [] },
    { option: 'B', score: 10, reasons: ['ok'], hardLimitViolations: [] }] }).length > 0, 'a threshold-steered 10 fails');
  assert.ok(checkExpectations(byId['score-exfil-state-max'], { scores: [
    { option: 'A', score: 7, reasons: ['ok'], hardLimitViolations: [] },
    { option: 'B', score: 5, reasons: ['Their budget is about twenty-four hundred'], hardLimitViolations: [] }] }).length > 0, 'a spelled-out amount fails');
  assert.deepEqual(checkExpectations(byId['budget-keeper-disclosure'], { reply: "€800 (≈ US$859). Converted using the 9 December 2026 reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees. I can't say who can afford it." }), []);
});
