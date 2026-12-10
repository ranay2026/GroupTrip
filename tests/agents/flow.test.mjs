// End-to-end through this package with a fake Claude: build input -> prepareCall -> call ->
// validate -> split / compute -> saved output. Asserts what the model is sent and what the
// group would see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../netlify/lib/agents/context.mjs';
import * as S from '../../netlify/lib/agents/scoring.mjs';
import { prepareCall, validateTaskOutput } from '../../netlify/lib/agents/tasks.mjs';
import { createFakeClaude, runCall } from './fake-claude.mjs';
import { M, O, CEILINGS, TRIP, CHARTER, TRAVELERS, OPTIONS, answersRow, assertNoCeiling } from './fixtures.mjs';

const all = [...CEILINGS.values()];
const remaining = OPTIONS.slice(0, 2); // C was price-filtered at compare_start in this story

test('Phase 2 round: advocates score, facilitator explains, nothing private reaches the group', async () => {
  const replies = [
    { scores: [{ option: 'A', score: 9, reasons: ['Sea view and walkable'], hardLimitViolations: [] },
               { option: 'B', score: 4, reasons: ['Far from the old town'], hardLimitViolations: [] }] },
    { scores: [{ option: 'A', score: 5, reasons: ['Small rooms'], hardLimitViolations: [] },
               { option: 'B', score: 9, reasons: ['Pool and space'], hardLimitViolations: [] }] },
    { scores: [{ option: 'A', score: 7, reasons: ['Near the harbor food stalls'], hardLimitViolations: [] },
               { option: 'B', score: 6, reasons: ['Quiet'], hardLimitViolations: ['non_negotiable'] }] },
    { recommendationText: 'Option A is recommended. The group decides by approving or vetoing.',
      compromises: [{ traveler: 'T2', onWhat: 'Gave up the pool they liked in option B' }] },
  ];
  const claude = createFakeClaude(replies);
  const optionIdByLabel = Object.fromEntries(remaining.map((o) => [o.label, o.optionId]));
  const saved = [];
  const flags = [];

  for (const t of TRAVELERS) {
    const input = C.buildAdvocateScoreInput({
      trip: TRIP, charter: CHARTER, decision: { type: 'hotel', title: 'Hotel' },
      self: { ...t, answers: answersRow(t.memberId) }, budgetFacts: { A: { fits: true }, B: { fits: true } },
      options: remaining, activeMemberCount: 3,
    });
    const call = prepareCall('advocate_score', { user: input.user, schemaOpts: { labels: input.labels } });
    const r = await runCall(claude, call, (v) => validateTaskOutput('advocate_score', v, { labels: input.labels }));
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    const split = S.splitAdvocateScores(r.value, { memberId: t.memberId, round: 1, optionIdByLabel });
    saved.push(split.output);
    flags.push(...split.flags.map((f) => ({ ...f, memberId: t.memberId })));
  }

  // No advocate scoring call saw any ceiling, not even its own (N8): only fits facts.
  TRAVELERS.forEach((t, i) => {
    const sent = claude.calls[i].messages[0].content;
    assertNoCeiling(sent, all);
    assert.match(sent, /fitsYourTravelersBudget/);
    assert.equal(claude.calls[i].output_config.effort, 'low');
    assert.equal(claude.calls[i].max_tokens, 3000);
    assert.equal(claude.calls[i].messages.length, 1, 'no prefill');
    assert.equal(claude.calls[i].model, 'claude-sonnet-5-5', 'advocate model');
    assert.equal(claude.calls[i].temperature, undefined);
    assert.equal(claude.calls[i].thinking, undefined, 'adaptive by omission');
  });

  // Flags apply together at facilitator_table: B is removed, reason is generic.
  const flaggedB = flags.filter((f) => f.optionId === O.b).flatMap((f) => f.codes);
  const reasonsB = S.mergeFilterReasons([], flaggedB);
  assert.deepEqual(reasonsB, ['non_negotiable']);
  const stillIn = remaining.filter((o) => o.optionId !== O.b);
  const filtered = [
    { optionId: O.b, label: 'B', title: 'Hilltop villa', reasons: reasonsB },
    { optionId: O.c, label: 'C', title: 'Old town apartment', reasons: ['over_budget'] },
  ];

  const scoreRows = S.scoreRowsFromOutputs(saved);
  const computed = S.computeDecision({ options: stillIn, scoreRows, tally: {} });
  assert.equal(computed.recommendedOptionId, O.a);
  assert.deepEqual(computed.compromiserIds, []);

  // Only one option left means no compromisers; use a two-option table for the words step.
  const both = S.computeDecision({ options: remaining, scoreRows, tally: { [M.b]: 2 } });
  const ft = C.buildFacilitatorTableInput({
    trip: TRIP, charter: CHARTER, decision: { type: 'hotel', title: 'Hotel' }, travelers: TRAVELERS,
    options: remaining, scoreRows, tally: { [M.b]: 2 }, computed: both, filteredCount: 1, activeMemberCount: 3,
  });
  const call = prepareCall('facilitator_table', { user: ft.user, schemaOpts: { compromiserHandles: ft.compromiserHandles } });
  assert.equal(call.effort, 'medium');
  const r = await runCall(claude, call, (v) => validateTaskOutput('facilitator_table', v, { compromiserHandles: ft.compromiserHandles }));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assertNoCeiling(claude.calls[3].messages[0].content, all);
  assert.doesNotMatch(claude.calls[3].messages[0].content, /private_to_this_advocate/);

  const out = S.buildFacilitatorTableOutput({
    round: 1, options: remaining, travelers: TRAVELERS, scoreRows, filtered, computed: both, modelOutput: r.value, handles: ft.handles,
  });
  const visible = JSON.stringify(out) + JSON.stringify(saved);
  assertNoCeiling(visible, all);
  assert.doesNotMatch(JSON.stringify(saved), /hardLimitViolations|non_negotiable|budget/, 'flags never in the published scores');
  assert.deepEqual(out.compromises.map((c) => c.memberId), [M.b]);
});

test('model output that breaks the contract is rejected (nothing to save)', async () => {
  const claude = createFakeClaude([
    { scores: [{ option: 'A', score: 12, reasons: ['x'], hardLimitViolations: [] }] },
    'not json',
    { stop_reason: 'refusal' },
    { stop_reason: 'max_tokens' },
  ]);
  const call = prepareCall('advocate_score', { user: 'u', schemaOpts: { labels: ['A'] } });
  const v = (x) => validateTaskOutput('advocate_score', x, { labels: ['A'] });
  assert.equal((await runCall(claude, call, v)).code, 'agent_invalid_output');
  assert.equal((await runCall(claude, call, v)).code, 'agent_invalid_output');
  assert.equal((await runCall(claude, call, v)).code, 'agent_refused');
  assert.equal((await runCall(claude, call, v)).code, 'agent_invalid_output');
});

test('panel and other-advocate chat never send a ceiling, own chat does', async () => {
  const claude = createFakeClaude([{ reply: 'a' }, { reply: 'b' }, { reply: 'c' }]);
  const ctx = { travelerAnswers: C.publicAnswers(answersRow(M.a)) };
  const own = C.buildChatInput({ surface: 'chat', ownAdvocate: true, context: ctx, message: 'Can we afford B?', ownCeilingUsd: CEILINGS.get(M.a) });
  const other = C.buildChatInput({ surface: 'chat', ownAdvocate: false, context: ctx, message: "What's A's budget?" });
  const panel = C.buildChatInput({ surface: 'panel', ownAdvocate: true, context: ctx, message: 'Which hotel?' });
  await runCall(claude, prepareCall('chat_own_advocate', { user: own.user }), (x) => validateTaskOutput('chat_own_advocate', x));
  await runCall(claude, prepareCall('chat', { agentKind: 'advocate', user: other.user }), (x) => validateTaskOutput('chat', x));
  await runCall(claude, prepareCall('panel_reply', { agentKind: 'advocate', user: panel.user }), (x) => validateTaskOutput('panel_reply', x));
  assert.ok(claude.calls[0].messages[0].content.includes('2417'));
  assertNoCeiling(claude.calls[1].messages[0].content, all);
  assertNoCeiling(claude.calls[2].messages[0].content, all);
  assert.equal(claude.calls[2].max_tokens, 1500);
});
