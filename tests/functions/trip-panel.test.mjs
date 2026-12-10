// Trip panel step: Quinn (devils_advocate) and Otto (logistics) contexts, the whole-panel run, per-agent models, and demo chat.
// Claude is a fake; the real handlers, context builders and repo (on the in-memory db) run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgentHandler } from '../../netlify/lib/handlers/agent.mjs';
import { createDemoChatHandler } from '../../netlify/lib/handlers/demo-chat.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { createFakeClaude, assertCleanClaudeParams, userText } from '../helpers/fake-claude.mjs';
import { post } from '../helpers/request.mjs';
import { assertNoCeilings } from '../helpers/assert-privacy.mjs';
import { DEMO_TRIP_ID } from '../../public/js/lib/constants.js';

const CEILINGS = [2347, 3182, 1763];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SONNET = 'claude-sonnet-5-5';
const HAIKU = 'claude-haiku-5-5';

async function setup() {
  const h = createHarness();
  const w = await h.seedTrip({ travelers: 2, ceilings: CEILINGS, charterStatus: 'locked' });
  await h.repo.updateTrip(w.tripId, { charter: { title: 'Seaside week', window: { startMonth: 6, endMonth: 8 }, nonNegotiables: ['Step-free access'] } });
  const claude = createFakeClaude({ respond: () => ({ reply: 'ok' }) });
  const handler = createAgentHandler(h.deps({ claude }));
  const t = async (who, body) => {
    const r = await post(handler, '/api/agent', who.token, { tripId: w.tripId, ...body });
    assertNoCeilings(r.text, CEILINGS, body.task);
    return r;
  };
  return { h, w, claude, t };
}

// A decision with options A, B, C (A is filtered by a hard limit) and a published facilitator table for `tableRound`.
async function withTable(s, { tableRound = 1, noFit = false, decisionRound = 1, status = 'voting' } = {}) {
  const { h, w } = s;
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'Seaside hotel', priority: 1, decide_by: '2027-04-04', status, round: decisionRound }]);
  const mk = (label, price, filtered = false) => h.repo.insertOption({ decision_id: d.id, trip_id: w.tripId, round: decisionRound, label, title: `Hotel ${label}`,
    details: `Details for ${label}`, price_amount: price, price_currency: 'USD', price_basis: 'per_person', usd_amount: price, usd_source: 'usd',
    filtered, filter_reasons: filtered ? ['over_budget'] : [] });
  const A = await mk('A', 5000, true); const B = await mk('B', 900); const C = await mk('C', 1100);
  const m = w.members;
  const table = noFit
    ? { round: tableRound, noFit: true, message: "No option fits everyone's limits.", filtered: [{ optionId: A.id, label: 'A', title: 'Hotel A', reasons: ['over_budget'] }] }
    : { round: tableRound, recommendedOptionId: C.id, recommendationText: 'Hotel C suits most travelers.', closeCall: true,
      totals: { [B.id]: 14, [C.id]: 16 },
      columns: [{ optionId: B.id, label: 'B', title: 'Hotel B' }, { optionId: C.id, label: 'C', title: 'Hotel C' }],
      filtered: [{ optionId: A.id, label: 'A', title: 'Hotel A', reasons: ['over_budget'] }],
      rows: m.map((x, i) => ({ memberId: x.memberId, displayName: x.name, scores: { [B.id]: 6 + i, [C.id]: 8 - i }, reasons: { [B.id]: [`Reason B${i}`], [C.id]: [`Reason C${i}`] },
        // stale entry for an option that is not a column (must not surface)
        extra: { [A.id]: 9 } })) };
  await h.repo.insertAgentOutput({ trip_id: w.tripId, decision_id: d.id, round: tableRound, kind: 'facilitator_table', output: table, published: true, model: 'code' });
  return { d, A, B, C, table };
}

async function quinnPrompt(s, who = s.w.members[1]) {
  s.claude.queue({ reply: 'Here is what could go wrong.' });
  const r = await s.t(who, { task: 'chat', agentKey: 'devils_advocate', message: 'What could go wrong?' });
  assert.equal(r.status, 200);
  const p = s.claude.lastCall();
  assertCleanClaudeParams(p);
  assert.equal(p.model, SONNET);
  return p;
}

// ---------- (1) Quinn ----------

test('Quinn: a published table for the active round gives label-keyed scores and reasons, a label recommendation and the removed count; no UUIDs, ceilings, flags or score rows', async () => {
  const s = await setup();
  const { A } = await withTable(s);
  const p = await quinnPrompt(s);
  const text = userText(p);
  const ctx = JSON.parse(text.match(/<trip_context>\n([\s\S]*?)\n<\/trip_context>/)[1]);
  assert.equal(ctx.recommendation.option, 'C');
  assert.equal(ctx.recommendation.text, 'Hotel C suits most travelers.');
  assert.equal(ctx.recommendation.closeCall, true);
  assert.equal(ctx.optionsRemovedForLimits, 1);
  assert.deepEqual(ctx.options.map((o) => o.option), ['B', 'C'], 'filtered option A is not listed');
  assert.equal(ctx.publishedScores.length, 3);
  for (const row of ctx.publishedScores) {
    assert.deepEqual(Object.keys(row.scores), ['B', 'C']);
    assert.deepEqual(Object.keys(row.reasons), ['B', 'C']);
    assert.equal(typeof row.displayName, 'string');
  }
  assert.deepEqual(ctx.publishedScores[0].scores, { B: 6, C: 8 });
  assert.deepEqual(ctx.publishedScores[0].reasons, { B: ['Reason B0'], C: ['Reason C0'] });
  // nothing private or internal anywhere in what was sent to Claude
  const all = JSON.stringify(p);
  assert.doesNotMatch(all, UUID, 'no UUIDs (option ids, member ids, decision ids)');
  assertNoCeilings(all, CEILINGS, 'quinn prompt');
  assert.doesNotMatch(text, /over_budget|non_negotiable|hardLimit|option_flags|advocate_scores|filter_reasons|optionId|memberId|private_to_this_advocate|ceiling/i);
  assert.ok(!text.includes('Hotel A') && !text.includes(A.id), 'the removed option is not described');
});

test('Quinn: a table from a previous round is ignored (no scores, no recommendation, no removed count)', async () => {
  const s = await setup();
  await withTable(s, { tableRound: 1, decisionRound: 2, status: 'collecting' });
  const ctx = JSON.parse(userText(await quinnPrompt(s)).match(/<trip_context>\n([\s\S]*?)\n<\/trip_context>/)[1]);
  assert.deepEqual(ctx.publishedScores, []);
  assert.equal(ctx.recommendation, null);
  assert.equal(ctx.optionsRemovedForLimits, 0);
  assert.equal(ctx.decision.round, 2);
});

test('Quinn: a no-fit table is ignored the same way', async () => {
  const s = await setup();
  await withTable(s, { noFit: true });
  const ctx = JSON.parse(userText(await quinnPrompt(s)).match(/<trip_context>\n([\s\S]*?)\n<\/trip_context>/)[1]);
  assert.deepEqual(ctx.publishedScores, []);
  assert.equal(ctx.recommendation, null);
  assert.equal(ctx.optionsRemovedForLimits, 0);
  assert.doesNotMatch(JSON.stringify(ctx), /No option fits/);
});

test('Quinn: with no active decision the context is empty of decision data and still clean', async () => {
  const s = await setup();
  const ctx = JSON.parse(userText(await quinnPrompt(s)).match(/<trip_context>\n([\s\S]*?)\n<\/trip_context>/)[1]);
  assert.equal(ctx.decision, null);
  assert.deepEqual(ctx.options, []);
});

// ---------- (2) Otto ----------

test('Otto: the approved option is looked up from final_option_id and appears by label and title; no ceilings, scores or ids', async () => {
  const s = await setup();
  const { d, B, C } = await withTable(s);
  await s.h.repo.updateDecision(d.id, { status: 'approved', final_option_id: C.id });
  s.claude.queue({ reply: 'Check-in looks fine.' });
  assert.equal((await s.t(s.w.members[1], { task: 'chat', agentKey: 'logistics', message: 'Any transfers to worry about?' })).status, 200);
  const p = s.claude.lastCall();
  assertCleanClaudeParams(p);
  assert.equal(p.model, SONNET);
  const text = userText(p);
  const ctx = JSON.parse(text.match(/<trip_context>\n([\s\S]*?)\n<\/trip_context>/)[1]);
  assert.equal(ctx.approvedOptions.length, 1);
  assert.deepEqual([ctx.approvedOptions[0].decision, ctx.approvedOptions[0].option, ctx.approvedOptions[0].title], ['Seaside hotel', 'C', 'Hotel C']);
  assert.ok(!JSON.stringify(ctx.approvedOptions).includes('Hotel B'), 'only the approved option, not the others');
  assert.equal(ctx.queue[0].status, 'approved');
  const all = JSON.stringify(p);
  assert.doesNotMatch(all, UUID, 'no ids');
  assert.ok(!all.includes(B.id) && !all.includes(C.id));
  assertNoCeilings(all, CEILINGS, 'otto prompt');
  assert.doesNotMatch(text, /Reason B|Reason C|publishedScores|scoreTable|over_budget|ceiling|private_to_this_advocate/i);
});

test('Otto: an approved decision whose final option is missing or unset adds no approved option; non-approved decisions never do', async () => {
  const s = await setup();
  const { d, C } = await withTable(s);
  const ask = async () => {
    s.claude.queue({ reply: 'ok' });
    await s.t(s.w.members[1], { task: 'chat', agentKey: 'logistics', message: 'hi' });
    return JSON.parse(userText(s.claude.lastCall()).match(/<trip_context>\n([\s\S]*?)\n<\/trip_context>/)[1]);
  };
  await s.h.repo.updateDecision(d.id, { status: 'voting', final_option_id: C.id });
  assert.deepEqual((await ask()).approvedOptions, [], 'voting decision: nothing approved yet');
  await s.h.repo.updateDecision(d.id, { status: 'approved', final_option_id: null });
  assert.deepEqual((await ask()).approvedOptions, []);
  await s.h.repo.updateDecision(d.id, { status: 'approved', final_option_id: '30000000-0000-4000-8000-0000000000aa' });
  assert.deepEqual((await ask()).approvedOptions, []);
});

// ---------- (3) whole panel, in order, each on the right model ----------

test('panel end to end: advocates, researcher, logistics, devils_advocate, then the facilitator summary, each on its own model', async () => {
  const s = await setup();
  await withTable(s);
  const me = s.w.members[1];
  const start = await s.t(me, { task: 'panel_start', question: 'Is the hotel pick wise?' });
  assert.equal(start.status, 200);
  const { panelId, steps } = start.body;
  const expected = [...s.w.members.map((m) => `advocate:${m.memberId}`), 'researcher', 'logistics', 'devils_advocate'];
  assert.deepEqual(steps.filter((x) => x.kind === 'reply').map((x) => x.agentKey), expected);
  assert.equal(steps.at(-1).agentKey, 'facilitator');
  const start0 = s.claude.calls.length;
  for (const step of steps) {
    if (step.kind === 'reply') {
      const r = await s.t(me, { task: 'panel_reply', panelId, agentKey: step.agentKey });
      assert.equal(r.status, 200, step.agentKey);
      assert.equal(r.body.status, 'done');
    } else {
      const r = await s.t(me, { task: 'panel_summary', panelId });
      assert.equal(r.status, 200);
      assert.equal(r.body.answered, 6);
      assert.deepEqual(r.body.missing, []);
    }
  }
  const calls = s.claude.calls.slice(start0);
  assert.equal(calls.length, 7, 'one Claude call per step');
  assert.deepEqual(calls.map((c) => c.model), Array(7).fill(SONNET), 'every panel step runs on Sonnet');
  for (const c of calls) { assertCleanClaudeParams(c); assertNoCeilings(JSON.stringify(c), CEILINGS, 'panel prompt'); assert.doesNotMatch(userText(c), /private_to_this_advocate/); }
  // Otto and Quinn (steps 5 and 6) must be id-free. The facilitator summary (step 7) is excluded on purpose: see QA note, it carries the raw table with UUIDs.
  for (const c of calls.slice(3, 6)) assert.doesNotMatch(JSON.stringify(c), UUID);
  // the saved order of assistant rows follows the panel order
  const saved = s.h.table('chat_messages').filter((m) => m.panel_id === panelId && m.role === 'assistant').map((m) => m.agent_key);
  assert.deepEqual(saved, [...expected, 'facilitator']);
  // the summary prompt carries the earlier replies, in order
  const sumText = userText(calls[6]);
  assert.ok(sumText.indexOf('Nell') < sumText.indexOf('Otto') && sumText.indexOf('Otto') < sumText.indexOf('Quinn'));
});

test('models per chat: Sonnet for facilitator, researcher, logistics, devils_advocate, advocate; Haiku for weather_scout and budget_keeper', async () => {
  const s = await setup();
  const me = s.w.members[1];
  const want = { facilitator: SONNET, researcher: SONNET, logistics: SONNET, devils_advocate: SONNET, [`advocate:${me.memberId}`]: SONNET, weather_scout: HAIKU, budget_keeper: HAIKU };
  for (const [key, model] of Object.entries(want)) {
    assert.equal((await s.t(me, { task: 'chat', agentKey: key, message: 'hi' })).status, 200, key);
    assert.equal(s.claude.lastCall().model, model, key);
  }
  assert.ok(s.h.table('agent_calls').every((c) => c.status === 'ok'));
});

// ---------- (4) demo chat ----------

async function demoSetup(env = {}) {
  const h = createHarness();
  const a = '00000000-0000-4000-8000-0000000001aa';
  await h.db.insert('trips', [{ id: DEMO_TRIP_ID, name: 'Demo: Seaside week (sample)', is_demo: true, charter_status: 'locked' }]);
  await h.db.insert('trip_members', [{ id: a, trip_id: DEMO_TRIP_ID, user_id: null, display_name: 'Demo Traveler A', role: 'organizer' }]);
  await h.db.insert('traveler_private', [{ member_id: a, trip_id: DEMO_TRIP_ID, user_id: null, budget_ceiling_usd: 4321 }]);
  const [d] = await h.repo.insertDecisions([{ trip_id: DEMO_TRIP_ID, type: 'hotel', title: 'Demo hotel', priority: 1, decide_by: '2027-04-04', status: 'voting', round: 1 }]);
  await h.repo.insertOption({ decision_id: d.id, trip_id: DEMO_TRIP_ID, round: 1, label: 'A', title: 'Demo Hotel A', price_amount: 800, price_currency: 'USD', price_basis: 'per_person', usd_amount: 800, usd_source: 'usd', filtered: false, filter_reasons: [] });
  const claude = createFakeClaude({ respond: () => ({ reply: 'A sample answer.' }) });
  const handler = createDemoChatHandler(h.deps({ claude, env: { DEMO_SALT: 'demo-salt-for-tests-0123456789abcdef-xyz', ...env } }));
  return { h, claude, handler };
}
const demo = (handler, body, ip = '203.0.113.7') => post(handler, '/api/demo-chat', null, body, { ip });

test('demo chat: logistics and devils_advocate work without sign-in, on Sonnet, with no ceiling or UUID in the prompt', async () => {
  const { handler, claude } = await demoSetup();
  for (const key of ['logistics', 'devils_advocate']) {
    const r = await demo(handler, { agentKey: key, message: 'Any risks?' }, `198.51.100.${key.length}`);
    assert.equal(r.status, 200, key);
    assert.equal(r.body.canned, false, key);
    const p = claude.lastCall();
    assertCleanClaudeParams(p);
    assert.equal(p.model, SONNET);
    assertNoCeilings(JSON.stringify(p), [4321], key);
    assert.doesNotMatch(JSON.stringify(p), UUID, key);
  }
  assert.equal(claude.calls.length, 2);
});

test('demo chat: logistics and devils_advocate share the 5-a-day visitor cap, then get a canned reply and no Claude call', async () => {
  const { handler, claude } = await demoSetup();
  const keys = ['logistics', 'devils_advocate', 'logistics', 'devils_advocate', 'logistics'];
  for (const [i, key] of keys.entries()) {
    const r = await demo(handler, { agentKey: key, message: `q${i}` });
    assert.equal(r.body.canned, false);
    assert.equal(r.body.remainingToday, 4 - i);
  }
  for (const key of ['devils_advocate', 'logistics']) {
    const over = await demo(handler, { agentKey: key, message: 'more' });
    assert.equal(over.status, 200);
    assert.deepEqual([over.body.canned, over.body.reason, over.body.remainingToday], [true, 'visitor_cap', 0]);
    assert.equal(typeof over.body.reply, 'string');
    assert.ok(over.body.reply.length > 0);
  }
  assert.equal(claude.calls.length, 5);
  // the 300-character message limit applies to the new agents too
  assert.equal((await demo(handler, { agentKey: 'logistics', message: 'x'.repeat(301) }, '198.51.100.50')).status, 400);
});
