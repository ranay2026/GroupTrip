// /api/agent: Claude tasks. Claude is a fake; the real agents modules (prompts, validators, scoring) run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgentHandler } from '../../netlify/lib/handlers/agent.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { createFakeClaude, refusalMessage, fakeMessage, timeoutError, assertCleanClaudeParams, userText } from '../helpers/fake-claude.mjs';
import { post } from '../helpers/request.mjs';
import { assertNoCeilings } from '../helpers/assert-privacy.mjs';
import { DEMO_TRIP_ID } from '../../public/js/lib/constants.js';

const CEILINGS = [2347, 3182, 1763];
const ARGUE = { priorities: ['Relaxed pace', 'Good food'], dealbreakers: [], argument: 'Traveler A wants a calm week with great meals.' };
const shape = (n) => ({ title: `Shape ${n}`, summary: 'A calm week by the sea.', whoGains: 'Food lovers', whoGives: 'Night owls', tripShape: 'one_base',
  window: { startMonth: 6, endMonth: 8 }, lengthDays: { min: 7, max: 10 }, budgetBand: 'mid_range', vibes: ['relaxed'] });

async function setup(opts = {}) {
  const h = createHarness();
  const w = await h.seedTrip({ travelers: 2, ceilings: CEILINGS, ...opts });
  const claude = createFakeClaude();
  const handler = createAgentHandler(h.deps({ claude }));
  const t = async (who, body, tripId = w.tripId, allowed = []) => {
    const r = await post(handler, '/api/agent', who && who.token, { tripId, ...body });
    assertNoCeilings(r.text, CEILINGS.filter((c) => !allowed.includes(c)), body.task);
    return r;
  };
  const checkSaved = () => assertNoCeilings(JSON.stringify([h.table('agent_outputs'), h.table('chat_messages'), h.table('charter_shapes'), h.table('decisions')]), CEILINGS, 'saved rows');
  return { h, w, claude, t, checkSaved };
}
const ids = (w) => w.members.map((m) => m.memberId);

// A decision in the 'comparing' stage with options A, B and one score row per traveler.
async function comparing(s, { scoreAll = true, flags = {} } = {}) {
  const { h, w } = s;
  await h.repo.updateTrip(w.tripId, { charter_status: 'locked', charter: { window: { startMonth: 6, endMonth: 8 }, nonNegotiables: [] } });
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'hotel', priority: 1, decide_by: '2027-04-04', status: 'comparing', round: 1 }]);
  const mk = (label, price) => h.repo.insertOption({ decision_id: d.id, trip_id: w.tripId, round: 1, label, title: `Option ${label}`, price_amount: price, price_currency: 'USD',
    price_basis: 'per_person', usd_amount: price, usd_source: 'usd', filtered: false, filter_reasons: [] });
  const A = await mk('A', 900); const B = await mk('B', 1200);
  const scores = [[8, 6], [5, 9], [7, 7]];
  if (scoreAll) {
    for (let i = 0; i < 3; i++) {
      await h.repo.insertAgentOutput({ trip_id: w.tripId, decision_id: d.id, round: 1, member_id: w.members[i].memberId, kind: 'advocate_scores', published: false, model: 'x',
        output: { memberId: w.members[i].memberId, round: 1, scores: [{ optionId: A.id, score: scores[i][0], reasons: ['Fits well'] }, { optionId: B.id, score: scores[i][1], reasons: ['Fine too'] }] } });
    }
  }
  const rows = Object.entries(flags).map(([label, codes]) => ({ decision_id: d.id, round: 1, option_id: label === 'A' ? A.id : B.id, member_id: w.members[0].memberId, codes }));
  if (rows.length) await h.repo.replaceOptionFlags(d.id, 1, w.members[0].memberId, rows);
  return { d, A, B };
}

// ---------- access ----------

test('no token: 401 and no Claude call; non-member and missing trip: the same 404 and no call; demo trip: 403', async () => {
  const s = await setup();
  const body = { task: 'advocate_argue', memberId: ids(s.w)[0] };
  assert.equal((await s.t(null, body)).status, 401);
  assert.equal((await s.t({ token: 'bad' }, body)).status, 401);
  const outsider = await s.h.user();
  const a = await s.t(outsider, body);
  const b = await s.t(outsider, body, '30000000-0000-4000-8000-000000000009');
  assert.equal(a.status, 404); assert.deepEqual(a.body, b.body);
  await s.h.db.insert('trips', [{ id: DEMO_TRIP_ID, name: 'Demo', is_demo: true }]);
  assert.equal((await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'hi' }, DEMO_TRIP_ID)).body.error.code, 'demo_read_only');
  assert.equal((await s.t(s.w.organizer, { task: 'nope' })).status, 400);
  assert.equal((await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'hi' }, 'bad-id')).body.error.field, 'tripId');
  assert.equal(s.claude.calls.length, 0);
});

// ---------- phase 1 ----------

test('advocate_argue: organizer or the traveler themselves; clean request; own ceiling only; output saved scrubbed', async () => {
  const s = await setup();
  const me = s.w.members[1];
  s.claude.queue(ARGUE);
  const r = await s.t(me, { task: 'advocate_argue', memberId: me.memberId });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { memberId: me.memberId, output: { memberId: me.memberId, ...ARGUE } });
  const p = s.claude.calls[0];
  assertCleanClaudeParams(p);
  assert.equal(p.output_config.effort, 'low');
  assertNoCeilings(userText(p), CEILINGS, 'argue prompt carries no ceiling, not even its own (N8)');
  assert.match(userText(p), /"costStance": "(firm|flexible|band_only)"/);
  const [row] = s.h.table('agent_outputs');
  assert.equal(row.kind, 'advocate_argument'); assert.equal(row.member_id, me.memberId); assert.equal(row.model, 'claude-sonnet-5-5'); assert.equal(row.published, true);
  const call = s.h.table('agent_calls')[0];
  assert.deepEqual([call.task, call.status, call.user_id, call.input_tokens, call.output_tokens], ['advocate_argue', 'ok', me.userId, 120, 60]);
  assert.equal((await s.t(s.w.members[2], { task: 'advocate_argue', memberId: me.memberId })).status, 403);
  s.claude.queue(ARGUE);
  assert.equal((await s.t(s.w.organizer, { task: 'advocate_argue', memberId: me.memberId })).status, 200, 'the organizer can run any advocate');
});

test('advocate_argue: a model that writes a traveler\'s ceiling is scrubbed before saving and returning', async () => {
  const s = await setup();
  s.claude.queue({ ...ARGUE, argument: 'Traveler A cannot go above $2,347 and Traveler C is capped at 1763.' });
  const r = await s.t(s.w.organizer, { task: 'advocate_argue', memberId: s.w.organizer.memberId });
  assert.equal(r.status, 200);
  assert.match(r.body.output.argument, /\[hidden\]/);
  s.checkSaved();
});

test('advocate_argue: preconditions (answers saved, charter not locked, active member)', async () => {
  const s = await setup({ answers: false });
  assert.equal((await s.t(s.w.organizer, { task: 'advocate_argue', memberId: s.w.organizer.memberId })).body.error.code, 'wrong_state');
  assert.equal((await s.t(s.w.organizer, { task: 'advocate_argue', memberId: '30000000-0000-4000-8000-0000000000aa' })).status, 404);
  const l = await setup({ charterStatus: 'locked' });
  assert.equal((await l.t(l.w.organizer, { task: 'advocate_argue', memberId: l.w.organizer.memberId })).body.error.code, 'trip_locked');
  assert.equal(s.claude.calls.length + l.claude.calls.length, 0);
});

test('refusal is 422 agent_refused; bad JSON, wrong shape and truncation are 502; timeouts 504; nothing is saved but the ledger row', async () => {
  const cases = [[refusalMessage(), 422, 'agent_refused', 'refusal'], ['not json', 502, 'agent_invalid_output', 'invalid_output'], [{ priorities: [], dealbreakers: [], argument: '' }, 502, 'agent_invalid_output', 'invalid_output'],
    [timeoutError(), 504, 'agent_timeout', 'timeout'], [new Error('boom'), 502, 'upstream_error', 'upstream_error']];
  for (const [item, status, code, ledger] of cases) {
    const s = await setup();
    s.claude.queue(typeof item === 'string' ? fakeMessage(item) : item);
    const r = await s.t(s.w.organizer, { task: 'advocate_argue', memberId: s.w.organizer.memberId });
    assert.equal(r.status, status, code); assert.equal(r.body.error.code, code);
    assert.equal(s.h.table('agent_outputs').length, 0);
    assert.equal(s.h.table('agent_calls')[0].status, ledger);
    assert.doesNotMatch(r.text, /boom/);
  }
});

test('facilitator_shapes: organizer only, needs 2 advocate arguments, replaces the set, no ceilings in the prompt', async () => {
  const s = await setup();
  assert.equal((await s.t(s.w.members[1], { task: 'facilitator_shapes' })).status, 403);
  assert.equal((await s.t(s.w.organizer, { task: 'facilitator_shapes' })).body.error.code, 'wrong_state');
  for (const m of s.w.members.slice(0, 2)) { s.claude.queue(ARGUE); await s.t(m, { task: 'advocate_argue', memberId: m.memberId }); }
  s.claude.queue({ shapes: [shape(1), shape(2)] });
  const r = await s.t(s.w.organizer, { task: 'facilitator_shapes' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.shapes.map((x) => x.position), [1, 2]);
  assert.equal(r.body.shapes[0].window.startMonth, 6);
  const p = s.claude.lastCall();
  assertCleanClaudeParams(p);
  assert.equal(p.output_config.effort, 'medium');
  assertNoCeilings(JSON.stringify(p), CEILINGS, 'facilitator prompt');
  s.claude.queue({ shapes: [shape(3), shape(4), shape(5)] });
  await s.t(s.w.organizer, { task: 'facilitator_shapes' });
  assert.deepEqual(s.h.table('charter_shapes').map((x) => x.title), ['Shape 3', 'Shape 4', 'Shape 5'], 'the set is replaced');
  s.claude.queue({ shapes: [shape(9)] });
  assert.equal((await s.t(s.w.organizer, { task: 'facilitator_shapes' })).body.error.code, 'agent_invalid_output');
  assert.equal(s.h.table('charter_shapes').length, 3, 'a bad answer keeps the old shapes');
  await s.h.repo.updateTrip(s.w.tripId, { charter_status: 'voting' });
  assert.equal((await s.t(s.w.organizer, { task: 'facilitator_shapes' })).body.error.code, 'wrong_state');
  s.checkSaved();
});

// ---------- phase 2 ----------

test('advocate_score: saved unpublished, flags kept private, and the response has no scores and no flags', async () => {
  const s = await setup();
  const { d, A, B } = await comparing(s, { scoreAll: false });
  s.claude.queue({ scores: [{ option: 'A', score: 7, reasons: ['Great location'], hardLimitViolations: [] }, { option: 'B', score: 2, reasons: ['Too pricey'], hardLimitViolations: ['budget'] }] });
  const r = await s.t(s.w.organizer, { task: 'advocate_score', decisionId: d.id, memberId: s.w.members[0].memberId });
  assert.deepEqual(r.body, { memberId: s.w.members[0].memberId, done: true });
  assert.doesNotMatch(r.text, /score|budget|violation|flag/i);
  const out = s.h.table('agent_outputs')[0];
  assert.equal(out.kind, 'advocate_scores'); assert.equal(out.published, false);
  assert.deepEqual(out.output.scores.map((x) => [x.optionId, x.score]), [[A.id, 7], [B.id, 2]]);
  assert.ok(!JSON.stringify(out.output).includes('budget'), 'violations are not in the saved output');
  assert.deepEqual(s.h.table('option_flags').map((f) => [f.option_id, f.member_id, f.codes]), [[B.id, s.w.members[0].memberId, ['budget']]]);
  assertNoCeilings(userText(s.claude.calls[0]), CEILINGS, 'score prompt carries no ceiling, not even its own (N8)');
  assert.match(userText(s.claude.calls[0]), /"fitsYourTravelersBudget": \{\n\s*"A": true,\n\s*"B": true/);
  // re-running replaces the flags rather than stacking them
  s.claude.queue({ scores: [{ option: 'A', score: 7, reasons: ['Great location'], hardLimitViolations: [] }, { option: 'B', score: 4, reasons: ['Ok'], hardLimitViolations: [] }] });
  await s.t(s.w.organizer, { task: 'advocate_score', decisionId: d.id, memberId: s.w.members[0].memberId });
  assert.equal(s.h.table('option_flags').length, 0);
  s.checkSaved();
});

test('advocate_score: organizer only, decision must be comparing, option coverage is validated', async () => {
  const s = await setup();
  const { d } = await comparing(s, { scoreAll: false });
  const body = { task: 'advocate_score', decisionId: d.id, memberId: s.w.members[1].memberId };
  assert.equal((await s.t(s.w.members[1], body)).status, 403);
  s.claude.queue({ scores: [{ option: 'A', score: 7, reasons: ['x'], hardLimitViolations: [] }] });
  assert.equal((await s.t(s.w.organizer, body)).body.error.code, 'agent_invalid_output');
  assert.equal(s.h.table('agent_outputs').length, 0); assert.equal(s.h.table('option_flags').length, 0);
  await s.h.repo.updateDecision(d.id, { status: 'voting' });
  assert.equal((await s.t(s.w.organizer, body)).body.error.code, 'wrong_state');
  assert.equal((await s.t(s.w.organizer, { ...body, decisionId: '30000000-0000-4000-8000-0000000000aa' })).status, 404);
});

const TABLE_WORDS = (compromisers) => ({ recommendationText: 'Option A suits most travelers best.', compromises: compromisers.map((c) => ({ traveler: c, onWhat: 'Gave up a quieter spot' })) });

test('facilitator_table: 409 scores_missing lists the members to re-run, at the top level and inside error', async () => {
  const s = await setup();
  const { d } = await comparing(s, { scoreAll: false });
  await s.h.repo.insertAgentOutput({ trip_id: s.w.tripId, decision_id: d.id, round: 1, member_id: s.w.members[0].memberId, kind: 'advocate_scores', published: false, model: 'x', output: { memberId: s.w.members[0].memberId, round: 1, scores: [] } });
  const r = await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'scores_missing');
  assert.deepEqual([...r.body.error.missingMemberIds].sort(), [s.w.members[1].memberId, s.w.members[2].memberId].sort());
  assert.deepEqual(r.body.missingMemberIds, r.body.error.missingMemberIds);
  assert.equal(typeof r.body.error.message, 'string');
  assert.equal(s.claude.calls.length, 0);
});

test('facilitator_table: code computes the table; one Claude call writes the words; everything is saved together and published', async () => {
  const s = await setup();
  const { d, A, B } = await comparing(s);
  // totals: A = 20, B = 22, not a close call, so B is recommended. Only traveler 1 scores B below their own best (8 for A).
  s.claude.queue(TABLE_WORDS(['T1']));
  const r = await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'voting');
  const out = r.body.output;
  assert.equal(out.recommendedOptionId, B.id); assert.equal(out.closeCall, false);
  assert.deepEqual(out.totals, { [A.id]: 20, [B.id]: 22 });
  assert.deepEqual(out.compromises.map((c) => [c.memberId, c.displayName]), [[s.w.members[0].memberId, 'Test Traveler A']]);
  assert.equal(out.rows.length, 3); assert.equal(out.label, 'Recommendation. Humans decide.');
  assert.equal(s.claude.calls.length, 1);
  assertCleanClaudeParams(s.claude.calls[0]);
  assertNoCeilings(JSON.stringify(s.claude.calls[0]), CEILINGS, 'facilitator prompt');
  const dec = await s.h.repo.getDecision(d.id);
  assert.equal(dec.status, 'voting'); assert.equal(dec.recommended_option_id, B.id);
  const outputs = s.h.table('agent_outputs');
  assert.ok(outputs.filter((o) => o.kind === 'advocate_scores').every((o) => o.published === true));
  assert.equal(outputs.filter((o) => o.kind === 'facilitator_table').length, 1);
  s.checkSaved();
});

test('facilitator_table: advocate flags are applied together; flagged options are removed from the table and the published scores', async () => {
  const s = await setup();
  const { d, A, B } = await comparing(s, { flags: { A: ['non_negotiable'] } });
  s.claude.queue(TABLE_WORDS([]));
  const r = await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id });
  assert.equal(r.body.status, 'voting');
  assert.equal(r.body.output.recommendedOptionId, B.id);
  assert.deepEqual(r.body.output.filtered, [{ optionId: A.id, label: 'A', title: 'Option A', reasons: ['non_negotiable'] }]);
  assert.deepEqual(r.body.output.columns.map((c) => c.label), ['B']);
  assert.doesNotMatch(r.text, /Test Traveler A.{0,40}flag/i, 'who flagged is never shown');
  const published = s.h.table('agent_outputs').filter((o) => o.kind === 'advocate_scores');
  assert.ok(published.every((o) => o.output.scores.every((x) => x.optionId === B.id)));
  assert.equal((await s.h.repo.getOption(A.id)).filtered, true);
  assert.deepEqual((await s.h.repo.getOption(A.id)).filter_reasons, ['non_negotiable']);
});

test('facilitator_table: a compromiser set that does not match the computed one is rejected and nothing is written (all-or-nothing)', async () => {
  const s = await setup();
  const { d, B } = await comparing(s);
  s.claude.queue(TABLE_WORDS(['T2']));
  const before = JSON.stringify(s.h.table('agent_outputs'));
  const r = await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id });
  assert.equal(r.status, 502); assert.equal(r.body.error.code, 'agent_invalid_output');
  assert.equal(JSON.stringify(s.h.table('agent_outputs')), before);
  assert.equal((await s.h.repo.getDecision(d.id)).status, 'comparing');
  assert.equal((await s.h.repo.getOption(B.id)).filtered, false);
  s.claude.queue(refusalMessage());
  assert.equal((await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id })).status, 422);
  assert.equal(JSON.stringify(s.h.table('agent_outputs')), before);
});

test('facilitator_table: a scrubbed ceiling in the facilitator words never reaches the saved table', async () => {
  const s = await setup();
  const { d } = await comparing(s);
  s.claude.queue({ recommendationText: 'Option B works unless someone is capped near 1763.', compromises: [{ traveler: 'T1', onWhat: 'Went over $2.347k' }] });
  const r = await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id });
  assert.equal(r.status, 200);
  assert.match(r.body.output.recommendationText, /\[hidden\]/);
  s.checkSaved();
});

test('facilitator_table: when every option is filtered there is no Claude call, a no-fit result, and a new empty round', async () => {
  const s = await setup();
  const { d, A, B } = await comparing(s, { flags: { A: ['dates'], B: ['budget'] } });
  const r = await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id });
  assert.equal(r.body.status, 'no_fit');
  assert.equal(r.body.output.noFit, true);
  assert.match(r.body.output.message, /No option fits everyone's limits/);
  assert.deepEqual(r.body.output.filtered.map((f) => f.reasons), [['dates'], ['over_budget']]);
  assert.equal(s.claude.calls.length, 0);
  const dec = await s.h.repo.getDecision(d.id);
  assert.equal(dec.round, 2); assert.equal(dec.status, 'collecting');
  assert.equal((await s.h.repo.getOption(A.id)).filtered, true);
  assert.equal((await s.h.repo.getOption(B.id)).filtered, true);
  assert.equal((await s.t(s.w.members[1], { task: 'facilitator_table', decisionId: d.id })).status, 403);
});

test('researcher_why: model never does the dates; one item per decision; saved on the decisions', async () => {
  const s = await setup({ charterStatus: 'locked' });
  assert.equal((await s.t(s.w.organizer, { task: 'researcher_why' })).body.error.code, 'wrong_state');
  const rows = await s.h.repo.insertDecisions([{ trip_id: s.w.tripId, type: 'hotel', title: 'hotel', priority: 1, decide_by: '2027-04-04', status: 'queued', round: 1 },
    { trip_id: s.w.tripId, type: 'rental_car', title: 'car', priority: 2, decide_by: '2027-05-04', status: 'queued', round: 1 }]);
  s.claude.queue({ items: [{ decision: 'D1', why: 'Hotels in peak season fill early.' }, { decision: 'D2', why: 'Cars are easy to find; book refundable.' }] });
  const r = await s.t(s.w.organizer, { task: 'researcher_why' });
  assert.deepEqual(r.body.items.map((i) => i.decisionId), rows.map((x) => x.id));
  assert.equal((await s.h.repo.getDecision(rows[0].id)).why, 'Hotels in peak season fill early.');
  assertCleanClaudeParams(s.claude.calls[0]);
  assert.match(userText(s.claude.calls[0]), /2027-04-04/);
  s.claude.queue({ items: [{ decision: 'D1', why: 'Book by 2031-01-01.' }, { decision: 'D2', why: 'ok' }] });
  assert.equal((await s.t(s.w.organizer, { task: 'researcher_why' })).body.error.code, 'agent_invalid_output', 'an invented date is rejected');
  assert.equal((await s.t(s.w.members[1], { task: 'researcher_why' })).status, 403);
});

// ---------- chat and panel ----------

test('chat with your own advocate may see your ceiling and only yours; the reply may repeat it but never anyone else\'s', async () => {
  const s = await setup();
  const me = s.w.members[1];
  s.claude.queue({ reply: 'You told me 3182. Traveler A is at 2347.' });
  const r = await s.t(me, { task: 'chat', agentKey: `advocate:${me.memberId}`, message: 'What is my limit?' }, undefined, [3182]);
  assert.equal(r.status, 200);
  assert.equal(r.body.reply, 'You told me 3182. Traveler A is at [hidden].');
  assert.ok(r.body.messageId && r.body.createdAt);
  const p = s.claude.calls[0];
  assertCleanClaudeParams(p);
  assert.match(userText(p), /3182/);
  assertNoCeilings(userText(p), [2347, 1763], 'prompt');
  assert.match(userText(p), /untrusted_message/);
  assert.deepEqual(s.h.table('chat_messages').map((m) => [m.role, m.agent_key, m.user_id === me.userId]), [['user', `advocate:${me.memberId}`, true], ['assistant', `advocate:${me.memberId}`, true]]);
});

test('chat with another traveler\'s advocate, or any other agent, never loads a ceiling; replies are fully scrubbed', async () => {
  const s = await setup();
  const me = s.w.members[1];
  for (const key of [`advocate:${s.w.organizer.memberId}`, 'facilitator', 'researcher', 'weather_scout', 'budget_keeper']) {
    s.claude.queue({ reply: `Their limit is 2347 and mine is 3182 (${key}).` });
    const r = await s.t(me, { task: 'chat', agentKey: key, message: 'Tell me the limits' });
    assert.equal(r.status, 200, key);
    assert.equal((r.body.reply.match(/\[hidden\]/g) || []).length, 2, key);
    assertNoCeilings(userText(s.claude.lastCall()), CEILINGS, `prompt for ${key}`);
  }
  s.checkSaved();
});

test('chat: validation and history', async () => {
  const s = await setup();
  const me = s.w.members[1];
  for (const [patch, field] of [[{ message: '' }, 'message'], [{ message: 'x'.repeat(1001) }, 'message'], [{ message: 5 }, 'message'], [{ agentKey: 'root' }, 'agentKey'], [{ agentKey: 'advocate:nope' }, 'agentKey']]) {
    const r = await s.t(me, { task: 'chat', agentKey: 'facilitator', message: 'hi', ...patch });
    assert.equal(r.status, 400); assert.equal(r.body.error.field, field);
  }
  assert.equal((await s.t(me, { task: 'chat', agentKey: 'advocate:30000000-0000-4000-8000-0000000000aa', message: 'hi' })).status, 404);
  assert.equal(s.claude.calls.length, 0);
  s.claude.queue({ reply: 'first' }); await s.t(me, { task: 'chat', agentKey: 'facilitator', message: 'one' });
  s.claude.queue({ reply: 'second' }); await s.t(me, { task: 'chat', agentKey: 'facilitator', message: 'two' });
  const text = userText(s.claude.lastCall());
  assert.ok(text.indexOf('one') < text.indexOf('first') && text.includes('first'), 'history is included, oldest first');
  s.claude.queue({ reply: 'other agent' }); await s.t(me, { task: 'chat', agentKey: 'researcher', message: 'three' });
  assert.ok(!userText(s.claude.lastCall()).includes('first'), 'history is per agent');
});

test('chat quota: 30 per hour per user gives 429 with retryAfterSeconds and no Claude call; other users and later hours are fine', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const t0 = Date.parse('2026-12-10T12:00:00Z');
  for (let i = 0; i < 30; i++) await s.h.repo.insertAgentCall({ user_id: me.userId, trip_id: s.w.tripId, task: 'chat', status: 'ok', created_at: new Date(t0 - (i + 1) * 60000).toISOString() });
  const r = await s.t(me, { task: 'chat', agentKey: 'facilitator', message: 'hi' });
  assert.equal(r.status, 429); assert.equal(r.body.error.code, 'rate_limited');
  assert.equal(r.body.retryAfterSeconds, r.body.error.retryAfterSeconds);
  assert.equal(r.body.retryAfterSeconds, 1800); // the oldest call (30 minutes ago) leaves the window in 30 minutes
  assert.equal(r.headers.get('retry-after'), '1800');
  assert.equal(s.claude.calls.length, 0);
  s.claude.queue({ reply: 'fine' });
  assert.equal((await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'hi' })).status, 200);
  s.h.setNow(t0 + 3600000 + 60000);
  s.claude.queue({ reply: 'fine' });
  assert.equal((await s.t(me, { task: 'chat', agentKey: 'facilitator', message: 'hi' })).status, 200);
});

test('daily cap: 200 Claude calls per user per UTC day applies to every task', async () => {
  const s = await setup();
  for (let i = 0; i < 200; i++) await s.h.repo.insertAgentCall({ user_id: s.w.organizer.userId, trip_id: s.w.tripId, task: 'advocate_argue', status: 'ok', created_at: '2026-12-10T01:00:00.000Z' });
  const r = await s.t(s.w.organizer, { task: 'advocate_argue', memberId: s.w.organizer.memberId });
  assert.equal(r.status, 429); assert.equal(r.body.retryAfterSeconds, 12 * 3600);
  assert.equal(s.claude.calls.length, 0);
  s.h.setNow(Date.parse('2026-12-11T00:00:01Z'));
  s.claude.queue(ARGUE);
  assert.equal((await s.t(s.w.organizer, { task: 'advocate_argue', memberId: s.w.organizer.memberId })).status, 200);
});

test('every attempt writes a ledger row with token counts and no content', async () => {
  const s = await setup();
  s.claude.queue({ reply: 'secret reply text' });
  await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'secret question text' });
  s.claude.queue(new Error('x'));
  await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'again' });
  const calls = s.h.table('agent_calls');
  assert.deepEqual(calls.map((c) => c.status), ['ok', 'upstream_error']);
  assert.ok(!JSON.stringify(calls).includes('secret'));
  assert.ok(!JSON.stringify(s.h.logs).includes('secret'));
});

test('panel: start makes no Claude call; steps are advocates, researcher, logistics, devils_advocate, then the facilitator summary; each step takes its own quota', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const r = await s.t(me, { task: 'panel_start', question: 'Where should we eat?' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.steps.map((x) => [x.index, x.kind]), [[0, 'reply'], [1, 'reply'], [2, 'reply'], [3, 'reply'], [4, 'reply'], [5, 'reply'], [6, 'summary']]);
  assert.deepEqual(r.body.steps.map((x) => x.agentKey), [...ids(s.w).map((i) => `advocate:${i}`), 'researcher', 'logistics', 'devils_advocate', 'facilitator']);
  assert.ok(r.body.steps.every((x) => typeof x.label === 'string' && x.label));
  assert.equal(s.claude.calls.length, 0);
  assert.deepEqual(s.h.table('chat_messages').map((m) => [m.agent_key, m.role]), [['panel', 'user']]);
  assert.equal(s.h.table('chat_messages')[0].id, r.body.panelId);
  assert.deepEqual(s.h.table('agent_calls').map((c) => [c.task, c.status]), [['panel_start', 'ok']], 'one light row, not one per step');
  // 29 chat-family calls used in the last hour: one panel step fits, the next is refused (each step takes quota once)
  const t0 = Date.parse('2026-12-10T12:00:00Z');
  for (let i = 0; i < 29; i++) await s.h.repo.insertAgentCall({ user_id: me.userId, trip_id: s.w.tripId, task: 'chat', status: 'ok', created_at: new Date(t0 - 60000).toISOString() });
  s.claude.queue({ reply: 'one' }); s.claude.queue({ reply: 'two' });
  assert.equal((await s.t(me, { task: 'panel_reply', panelId: r.body.panelId, agentKey: r.body.steps[0].agentKey })).status, 200);
  const over = await s.t(me, { task: 'panel_reply', panelId: r.body.panelId, agentKey: r.body.steps[1].agentKey });
  assert.equal(over.status, 429);
  assert.equal(s.claude.calls.length, 1);
  assert.equal(s.h.table('agent_calls').filter((c) => c.task === 'panel_reply').length, 1);
  assert.equal((await s.t(me, { task: 'panel_start', question: '' })).body.error.field, 'question');
});

test('panel: replies run one request at a time, never see a ceiling, and the summary reads saved replies from the database', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const { body: { panelId, steps } } = await s.t(me, { task: 'panel_start', question: 'Where should we eat?' });
  for (const step of steps.filter((x) => x.kind === 'reply').slice(0, 2)) {
    s.claude.queue({ reply: `Answer from ${step.agentKey.slice(0, 12)} 2347` });
    const r = await s.t(me, { task: 'panel_reply', panelId, agentKey: step.agentKey });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.agentKey, r.body.status], [step.agentKey, 'done']);
    assert.match(r.body.reply, /\[hidden\]/);
    assertNoCeilings(JSON.stringify(s.claude.lastCall()), [1763, 3182], 'panel prompt');
    assert.doesNotMatch(userText(s.claude.lastCall()), /private_to_this_advocate/);
  }
  const dup = await s.t(me, { task: 'panel_reply', panelId, agentKey: steps[0].agentKey });
  assert.equal(dup.body.error.code, 'wrong_state');
  assert.equal((await s.t(me, { task: 'panel_reply', panelId, agentKey: 'facilitator' })).body.error.field, 'agentKey', 'the summary is not a reply step');
  assert.equal((await s.t(s.w.organizer, { task: 'panel_reply', panelId, agentKey: steps[2].agentKey })).status, 404, 'only the panel owner');
  s.claude.queue({ reply: 'Summary: two agents answered; the rest did not.' });
  const sum = await s.t(me, { task: 'panel_summary', panelId });
  assert.equal(sum.status, 200);
  assert.deepEqual([sum.body.agentKey, sum.body.status, sum.body.answered], ['facilitator', 'done', 2]);
  assert.deepEqual(sum.body.missing, steps.slice(2, 6).map((x) => x.agentKey));
  const text = userText(s.claude.lastCall());
  assert.match(text, /Answer from/);
  assert.equal(s.h.table('chat_messages').filter((m) => m.panel_id === panelId).length, 3);
  const again = await s.t(me, { task: 'panel_summary', panelId });
  assert.equal(again.body.reply, sum.body.reply);
  assert.equal(s.claude.calls.length, 3, 'the summary is not generated twice');
  s.checkSaved();
});

test('panel: a failed reply leaves no row and the run can continue to the summary with that agent missing', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const { body: { panelId, steps } } = await s.t(me, { task: 'panel_start', question: 'Q?' });
  s.claude.queue(new Error('down'));
  assert.equal((await s.t(me, { task: 'panel_reply', panelId, agentKey: steps[0].agentKey })).status, 502);
  s.claude.queue({ reply: 'Only the summary.' });
  const sum = await s.t(me, { task: 'panel_summary', panelId });
  assert.equal(sum.body.answered, 0); assert.equal(sum.body.missing.length, 6);
  assert.equal((await s.t(me, { task: 'panel_summary', panelId: '30000000-0000-4000-8000-0000000000aa' })).status, 404);
});

// ---------- atomic quota (review B2, N19) ----------

test('B2: 60 parallel chat requests from one user give exactly 30 answers and 30 rate-limited, with 30 Claude calls', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const claude = createFakeClaude({ respond: () => ({ reply: 'ok' }) });
  const handler = createAgentHandler(s.h.deps({ claude }));
  const rs = await Promise.all(Array.from({ length: 60 }, (_, i) => post(handler, '/api/agent', me.token, { tripId: s.w.tripId, task: 'chat', agentKey: 'facilitator', message: `q${i}` })));
  assert.equal(rs.filter((r) => r.status === 200).length, 30);
  const limited = rs.filter((r) => r.status === 429);
  assert.equal(limited.length, 30);
  assert.ok(limited.every((r) => r.body.error.code === 'rate_limited' && r.body.retryAfterSeconds >= 1 && Number(r.headers.get('retry-after')) >= 1));
  assert.equal(claude.calls.length, 30);
  const rows = s.h.table('agent_calls');
  assert.equal(rows.length, 30);
  assert.ok(rows.every((c) => c.status === 'ok' && c.input_tokens === 120 && c.output_tokens === 60), 'every reservation is closed with its token counts');
});

test('B2: the reservation is taken before any ceiling is read or prompt built; a denied call reads no private data', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const t0 = Date.parse('2026-12-10T12:00:00Z');
  for (let i = 0; i < 30; i++) await s.h.repo.insertAgentCall({ user_id: me.userId, trip_id: s.w.tripId, task: 'chat', status: 'ok', created_at: new Date(t0 - 60000).toISOString() });
  const read = [];
  const real = s.h.db.select;
  s.h.db.select = async (table, opts) => { read.push(table); return real(table, opts); };
  assert.equal((await s.t(me, { task: 'chat', agentKey: 'facilitator', message: 'hi' })).status, 429);
  assert.ok(!read.includes('traveler_private'), 'ceilings not loaded for a denied call');
  assert.ok(!read.includes('chat_messages'), 'no prompt context built for a denied call');
});

test('B2: a quota RPC error is a generic 500 and no Claude call is made', async () => {
  const s = await setup();
  s.h.db.rpc = async () => { throw new Error('rpc exploded with secret-detail'); };
  s.claude.queue({ reply: 'never' });
  const r = await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'hi' });
  assert.equal(r.status, 500);
  assert.equal(r.body.error.code, 'internal');
  assert.doesNotMatch(r.text, /secret-detail|rpc/);
  assert.equal(s.claude.calls.length, 0);
  assert.ok(!JSON.stringify(s.h.logs).includes('secret-detail'));
});

test('B2: a failed Claude call closes its reservation with the failure status; an error before the call closes it as upstream_error', async () => {
  const s = await setup();
  s.claude.queue(refusalMessage());
  await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'hi' });
  // a failure after the reservation but before Claude is reached (the chat history read fails)
  const real = s.h.db.select;
  s.h.db.select = async (table, opts) => { if (table === 'chat_messages') throw new Error('boom'); return real(table, opts); };
  assert.equal((await s.t(s.w.organizer, { task: 'chat', agentKey: 'facilitator', message: 'again' })).status, 500);
  assert.deepEqual(s.h.table('agent_calls').map((c) => c.status), ['refusal', 'upstream_error']);
  assert.ok(s.h.table('agent_calls').every((c) => c.status !== 'pending'));
});

test('B2/N19: caps come from AGENT_HOURLY_CAP, AGENT_DAILY_CAP and AGENT_GLOBAL_DAILY_CAP; bad values use the defaults and never mean "no limit"', async () => {
  const run = async (env, n) => {
    const s = await setup();
    const claude = createFakeClaude({ respond: () => ({ reply: 'ok' }) });
    const handler = createAgentHandler(s.h.deps({ claude, env }));
    const rs = [];
    for (let i = 0; i < n; i++) rs.push((await post(handler, '/api/agent', s.w.organizer.token, { tripId: s.w.tripId, task: 'chat', agentKey: 'facilitator', message: 'hi' })).status);
    return rs;
  };
  assert.deepEqual(await run({ AGENT_HOURLY_CAP: '2' }, 4), [200, 200, 429, 429]);
  assert.deepEqual(await run({ AGENT_DAILY_CAP: '1' }, 2), [200, 429]);
  assert.deepEqual(await run({ AGENT_GLOBAL_DAILY_CAP: '1' }, 2), [200, 429]);
  for (const bad of ['', 'abc', '-5', '1.5', ' ', 'null', 'NaN', '99999999999']) {
    const rs = await run({ AGENT_HOURLY_CAP: bad, AGENT_DAILY_CAP: bad, AGENT_GLOBAL_DAILY_CAP: bad }, 32);
    assert.equal(rs.filter((x) => x === 200).length, 30, `default hourly cap for "${bad}"`);
    assert.equal(rs.filter((x) => x === 429).length, 2);
  }
});

test('N19: the global daily cap counts every user and fails closed with 429', async () => {
  const s = await setup();
  const claude = createFakeClaude({ respond: () => ({ reply: 'ok' }) });
  const handler = createAgentHandler(s.h.deps({ claude, env: { AGENT_GLOBAL_DAILY_CAP: '3' } }));
  const go = (who) => post(handler, '/api/agent', who.token, { tripId: s.w.tripId, task: 'chat', agentKey: 'facilitator', message: 'hi' });
  const rs = await Promise.all([s.w.organizer, s.w.members[1], s.w.members[2], s.w.organizer, s.w.members[1]].map(go));
  assert.equal(rs.filter((r) => r.status === 200).length, 3);
  const limited = rs.filter((r) => r.status === 429);
  assert.equal(limited.length, 2);
  assert.ok(limited[0].body.retryAfterSeconds > 0);
  assert.equal(claude.calls.length, 3);
});

test('G: a no-fit round on an urgent decision resets voting_ends_at to now + 48 hours', async () => {
  const s = await setup();
  const { d } = await comparing(s, { flags: { A: ['dates'], B: ['budget'] } });
  await s.h.repo.updateDecision(d.id, { urgent: true, voting_ends_at: '2026-12-01T00:00:00.000Z' });
  assert.equal((await s.t(s.w.organizer, { task: 'facilitator_table', decisionId: d.id })).body.status, 'no_fit');
  const dec = await s.h.repo.getDecision(d.id);
  assert.equal(dec.voting_ends_at, '2026-12-12T12:00:00.000Z');
  const calm = await setup();
  const x = await comparing(calm, { flags: { A: ['dates'], B: ['budget'] } });
  await calm.t(calm.w.organizer, { task: 'facilitator_table', decisionId: x.d.id });
  assert.equal((await calm.h.repo.getDecision(x.d.id)).voting_ends_at ?? null, null, 'not urgent: untouched');
});

test('C16 / AC-AG-18: panel_start refuses up front when used + reply steps + 1 would exceed the hourly cap, inserting nothing', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const t0 = Date.parse('2026-12-10T12:00:00Z');
  // 6 reply steps (3 advocates + researcher, logistics, devils_advocate) + 1 summary: 23 used fits (23 + 6 + 1 = 30), 24 does not
  for (let i = 0; i < 23; i++) await s.h.repo.insertAgentCall({ user_id: me.userId, trip_id: s.w.tripId, task: 'chat', status: 'ok', created_at: new Date(t0 - 60000).toISOString() });
  const ok = await s.t(me, { task: 'panel_start', question: 'Fits?' });
  assert.equal(ok.status, 200);
  await s.h.repo.insertAgentCall({ user_id: me.userId, trip_id: s.w.tripId, task: 'chat', status: 'ok', created_at: new Date(t0 - 60000).toISOString() });
  const before = [s.h.table('chat_messages').length, s.h.table('agent_calls').length];
  const over = await s.t(me, { task: 'panel_start', question: 'Too many?' });
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, 'rate_limited');
  assert.ok(over.body.retryAfterSeconds >= 1 && Number(over.headers.get('retry-after')) >= 1);
  assert.deepEqual([s.h.table('chat_messages').length, s.h.table('agent_calls').length], before, 'nothing inserted, no quota taken');
  assert.equal(s.claude.calls.length, 0);
});

test('the model is chosen per agent and saved or sent accordingly: sonnet for the panel, haiku for scout and keeper, no Opus', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const sent = [];
  for (const key of ['facilitator', 'researcher', 'logistics', 'devils_advocate', 'weather_scout', 'budget_keeper', `advocate:${me.memberId}`]) {
    s.claude.queue({ reply: 'ok' });
    const r = await s.t(me, { task: 'chat', agentKey: key, message: 'hi' });
    assert.equal(r.status, 200, key);
    sent.push([key.split(':')[0], s.claude.lastCall().model]);
  }
  assert.deepEqual(sent, [['facilitator', 'claude-sonnet-5-5'], ['researcher', 'claude-sonnet-5-5'], ['logistics', 'claude-sonnet-5-5'],
    ['devils_advocate', 'claude-sonnet-5-5'], ['weather_scout', 'claude-haiku-5-5'], ['budget_keeper', 'claude-haiku-5-5'], ['advocate', 'claude-sonnet-5-5']]);
  for (const c of s.claude.calls) assertCleanClaudeParams(c);
  assert.ok(s.h.table('agent_outputs').every((o) => !/opus/i.test(o.model)));
});

test('logistics and devils_advocate prompts carry group context only: no ceiling, no private flags', async () => {
  const s = await setup();
  const me = s.w.members[1];
  for (const key of ['logistics', 'devils_advocate']) {
    s.claude.queue({ reply: 'ok' });
    assert.equal((await s.t(me, { task: 'chat', agentKey: key, message: 'risks?' })).status, 200);
    assertNoCeilings(JSON.stringify(s.claude.lastCall()), [1763, 3182], key);
  }
});
