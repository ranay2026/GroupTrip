import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../netlify/lib/agents/scoring.mjs';
import { makeTravelerHandles } from '../../netlify/lib/agents/context.mjs';

const opts = [
  { optionId: 'oA', label: 'A', title: 'Harbor guesthouse' },
  { optionId: 'oB', label: 'B', title: 'Hilltop villa' },
  { optionId: 'oC', label: 'C', title: 'Old town apartment' },
];
// rows({ m1: [A,B,C], ... })
const rows = (spec) => Object.entries(spec).map(([memberId, s]) => ({
  memberId, scores: Object.fromEntries(s.map((v, i) => [opts[i].optionId, v])),
}));

test('totals sum every member; a clear winner is not a close call', () => {
  const r = S.computeDecision({ options: opts, scoreRows: rows({ m1: [9, 5, 2], m2: [8, 6, 3], m3: [7, 4, 9] }) });
  assert.deepEqual(r.totals, { oA: 24, oB: 15, oC: 14 });
  assert.equal(r.closeCall, false);
  assert.equal(r.recommendedOptionId, 'oA');
  assert.deepEqual(r.compromiserIds, ['m3']);
});

test('close call boundary: exactly 95% of top is close, just under is not', () => {
  // A = 20, B = 19 -> 19 >= 0.95*20 = 19 -> close.
  const close = S.closeOptions(opts.slice(0, 2), { oA: 20, oB: 19 });
  assert.equal(close.closeCall, true);
  // A = 40, B = 37 -> 37 < 38 -> not close.
  const notClose = S.closeOptions(opts.slice(0, 2), { oA: 40, oB: 37 });
  assert.equal(notClose.closeCall, false);
  assert.deepEqual(notClose.close.map((o) => o.optionId), ['oA']);
});

test('close call favors the option preferred by whoever has compromised most (AC-DB-27)', () => {
  // A total 20, B total 19 -> close. m2 has the highest tally and prefers B.
  const scoreRows = rows({ m1: [10, 5, 0], m2: [4, 9, 0], m3: [6, 5, 0] });
  const noTally = S.computeDecision({ options: opts.slice(0, 2), scoreRows });
  assert.equal(noTally.closeCall, true);
  assert.equal(noTally.recommendedOptionId, 'oA', 'with no tally, the higher total wins');
  const r = S.computeDecision({ options: opts.slice(0, 2), scoreRows, tally: { m1: 0, m2: 3, m3: 1 } });
  assert.equal(r.recommendedOptionId, 'oB');
  assert.deepEqual(r.favoredMemberIds, ['m2']);
  assert.deepEqual(r.compromiserIds, ['m1', 'm3']);
});

test('the tally does not override a clear winner', () => {
  const scoreRows = rows({ m1: [10, 2, 0], m2: [3, 9, 0], m3: [9, 3, 0] });
  const r = S.computeDecision({ options: opts.slice(0, 2), scoreRows, tally: { m2: 5 } });
  assert.equal(r.closeCall, false);
  assert.equal(r.recommendedOptionId, 'oA');
  assert.deepEqual(r.compromiserIds, ['m2']);
});

test('ties among top compromisers: summed score of all of them, then higher total, then earlier label', () => {
  // m1 and m2 both have tally 2. Their sums: A = 5+9 = 14, B = 9+5 = 14 (tie). Totals: A 20, B 19 -> A.
  const t1 = S.computeDecision({ options: opts.slice(0, 2), scoreRows: rows({ m1: [5, 9, 0], m2: [9, 5, 0], m3: [6, 5, 0] }), tally: { m1: 2, m2: 2 } });
  assert.equal(t1.recommendedOptionId, 'oA');
  assert.deepEqual(t1.favoredMemberIds, ['m1', 'm2']);
  // Everything equal -> earlier label, regardless of input order.
  const reversed = [...opts.slice(0, 2)].reverse();
  const t2 = S.computeDecision({ options: reversed, scoreRows: rows({ m1: [7, 7, 0], m2: [7, 7, 0] }) });
  assert.equal(t2.recommendedOptionId, 'oA');
  assert.deepEqual(t2.compromiserIds, []);
});

test('all zero scores: every option is close, earliest label wins, nobody gave way', () => {
  const r = S.computeDecision({ options: opts, scoreRows: rows({ m1: [0, 0, 0], m2: [0, 0, 0] }) });
  assert.equal(r.closeCall, true);
  assert.equal(r.recommendedOptionId, 'oA');
  assert.deepEqual(r.compromiserIds, []);
});

test('a single remaining option: recommended, no close call, no compromisers', () => {
  const r = S.computeDecision({ options: [opts[1]], scoreRows: rows({ m1: [3], m2: [8] }).map((x) => ({ ...x, scores: { oB: x.scores.oA } })) });
  assert.equal(r.recommendedOptionId, 'oB');
  assert.equal(r.closeCall, false);
  assert.deepEqual(r.compromiserIds, []);
});

test('gaveWay lists, per option, who scores it below their own best', () => {
  const r = S.computeDecision({ options: opts, scoreRows: rows({ m1: [9, 5, 9], m2: [2, 6, 3] }) });
  assert.deepEqual(r.gaveWay, { oA: ['m2'], oB: ['m1'], oC: ['m2'] });
});

test('missing scores are an error, not a silent zero', () => {
  assert.throws(() => S.computeDecision({ options: opts, scoreRows: [{ memberId: 'm1', scores: { oA: 5, oB: 5 } }] }), /missing score/);
  assert.throws(() => S.computeDecision({ options: [], scoreRows: [] }));
});

test('compromise tally counts rows per member across decisions (AC-DB-28)', () => {
  assert.deepEqual(S.tallyCompromises([{ member_id: 'm1' }, { memberId: 'm1' }, { member_id: 'm2' }]), { m1: 2, m2: 1 });
});

test('filter reasons merge in a fixed order and never depend on who flagged (AC-DB-22)', () => {
  assert.deepEqual(S.mergeFilterReasons([], ['dates', 'budget']), ['over_budget', 'dates']);
  assert.deepEqual(S.mergeFilterReasons(['over_budget'], ['budget', 'non_negotiable']), ['over_budget', 'non_negotiable']);
  assert.deepEqual(S.mergeFilterReasons(['over_budget'], []), S.mergeFilterReasons([], ['budget']));
  assert.throws(() => S.mergeFilterReasons([], ['price']));
});

test('advocate output splits into public scores and private flags', () => {
  const { output, flags } = S.splitAdvocateScores(
    { scores: [
      { option: 'B', score: 3, reasons: ['Far from town'], hardLimitViolations: ['non_negotiable', 'budget'] },
      { option: 'A', score: 8, reasons: ['Sea view'], hardLimitViolations: [] },
    ] },
    { memberId: 'm1', round: 1, optionIdByLabel: { A: 'oA', B: 'oB' } },
  );
  assert.deepEqual(output, { memberId: 'm1', round: 1, scores: [
    { optionId: 'oA', score: 8, reasons: ['Sea view'] },
    { optionId: 'oB', score: 3, reasons: ['Far from town'] },
  ] });
  assert.doesNotMatch(JSON.stringify(output), /budget|non_negotiable|hardLimit/);
  assert.deepEqual(flags, [{ optionId: 'oB', codes: ['budget', 'non_negotiable'] }]);
  const back = S.scoreRowsFromOutputs([output]);
  assert.deepEqual(back[0].scores, { oA: 8, oB: 3 });
});

test('facilitator_table output matches the §7.4 saved shape and maps handles back', () => {
  const travelers = [{ memberId: 'm1', displayName: 'Test Traveler A' }, { memberId: 'm2', displayName: 'Test Traveler B' }];
  const scoreRows = rows({ m2: [4, 9, 0], m1: [10, 5, 0] }).map((r) => ({ ...r, reasons: { oA: ['a'], oB: ['b'] } }));
  const two = opts.slice(0, 2);
  const computed = S.computeDecision({ options: two, scoreRows, tally: { m2: 2 } });
  const handles = makeTravelerHandles(travelers.map((t) => t.memberId));
  const out = S.buildFacilitatorTableOutput({
    round: 1, options: two, travelers, scoreRows, computed, handles,
    filtered: [{ optionId: 'oC', label: 'C', title: 'Old town apartment', reasons: ['over_budget'] }],
    modelOutput: { recommendationText: 'B, favoring Test Traveler B. The group decides.', compromises: [{ traveler: 'T1', onWhat: 'Gave up the sea view' }] },
  });
  assert.deepEqual(Object.keys(out), ['round', 'label', 'columns', 'rows', 'totals', 'gaveWay', 'filtered', 'recommendedOptionId', 'closeCall', 'recommendationText', 'compromises']);
  assert.equal(out.label, 'Recommendation. Humans decide.');
  assert.equal(out.recommendedOptionId, 'oB');
  assert.equal(out.closeCall, true);
  assert.deepEqual(out.rows.map((r) => r.memberId), ['m1', 'm2'], 'rows follow traveler order');
  assert.deepEqual(out.compromises, [{ memberId: 'm1', displayName: 'Test Traveler A', onWhat: 'Gave up the sea view' }]);
  assert.deepEqual(out.filtered[0].reasons, ['over_budget']);
});

test('no-fit output uses the exact message and no table', () => {
  const out = S.buildNoFitOutput(2, [{ optionId: 'oA', label: 'A', title: 't', reasons: ['over_budget'] }]);
  assert.deepEqual(Object.keys(out), ['round', 'noFit', 'message', 'filtered']);
  assert.equal(out.message, "No option fits everyone's limits. Add new options to try again.");
});
