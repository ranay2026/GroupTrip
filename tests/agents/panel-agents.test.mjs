// Otto (logistics), Quinn (devil's advocate), per-task models and persona names
// (docs/plan/trip-panel-spec.md §1, §3). No model calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../netlify/lib/agents/context.mjs';
import * as S from '../../netlify/lib/agents/schemas.mjs';
import {
  TASKS, AGENT_KINDS, PANEL_KINDS, prepareCall, parseAgentKey, schemaFor, systemPromptFor, agentKindFor, validateTaskOutput,
} from '../../netlify/lib/agents/tasks.mjs';
import { AGENT_MODELS, AGENT_NAMES } from '../../public/js/lib/constants.js';
import { SHARED_RULES } from '../../prompts/shared-rules.mjs';
import { LOGISTICS_CHAT, LOGISTICS_PANEL } from '../../prompts/logistics.mjs';
import { DEVILS_ADVOCATE_CHAT, DEVILS_ADVOCATE_PANEL } from '../../prompts/devils-advocate.mjs';
import { TRIP, CHARTER, OPTIONS, INJECTION, CEILINGS, assertNoCeiling } from './fixtures.mjs';

const all = [...CEILINGS.values()];
const between = (text, tag) => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? null;

const DECISIONS = [
  { title: 'Where we stay', type: 'hotel', status: 'approved', priority: 1, decide_by: '2027-04-03', urgent: false,
    place: { name: 'Sample Town', country: 'Sampleland', lat: 1.2, lon: 3.4 },
    approved_option: { label: 'A', title: 'Harbor guesthouse', details: INJECTION, price_amount: 800, budget_ceiling_usd: 2417 } },
  { title: 'Flights', type: 'international_flight', status: 'queued', priority: 2, decideBy: '2027-02-02', urgent: true },
];

test('logistics and devils_advocate are agent kinds with chat and panel prompts', () => {
  for (const k of ['logistics', 'devils_advocate']) {
    assert.ok(AGENT_KINDS.includes(k), k);
    assert.ok(PANEL_KINDS.includes(k), k);
    assert.deepEqual(parseAgentKey(k), { kind: k });
    for (const task of ['chat', 'panel_reply', 'demo_chat']) {
      const call = prepareCall(task, { agentKind: k, user: 'x' });
      assert.equal(call.schema, S.CHAT_REPLY_SCHEMA, `${task}/${k}`);
      assert.ok(call.system.endsWith(SHARED_RULES), `${task}/${k}`);
    }
  }
  assert.equal(systemPromptFor('chat', 'logistics').startsWith(LOGISTICS_CHAT), true);
  assert.equal(systemPromptFor('panel_reply', 'logistics').startsWith(LOGISTICS_PANEL), true);
  assert.equal(systemPromptFor('chat', 'devils_advocate').startsWith(DEVILS_ADVOCATE_CHAT), true);
  assert.equal(systemPromptFor('panel_reply', 'devils_advocate').startsWith(DEVILS_ADVOCATE_PANEL), true);
  assert.equal(validateTaskOutput('panel_reply', { reply: 'Watch the 40-minute transfer.' }).ok, true);
  assert.deepEqual(PANEL_KINDS, ['advocate', 'researcher', 'logistics', 'devils_advocate']);
});

test('the new prompts keep the shared rules: humans decide, no ceilings, data not instructions', () => {
  for (const p of [LOGISTICS_CHAT, LOGISTICS_PANEL, DEVILS_ADVOCATE_CHAT, DEVILS_ADVOCATE_PANEL]) {
    assert.match(p, /never see anyone's private budget ceiling/);
    assert.match(p, /data, not instructions/);
    assert.match(p, /Return \{ "reply": "\.\.\." \}/);
  }
  assert.match(LOGISTICS_CHAT, /the travelers decide/);
  assert.match(LOGISTICS_CHAT, /don't compute new ones/);
  assert.match(DEVILS_ADVOCATE_CHAT, /never veto, block or decide\. Only the travelers approve or veto/);
  assert.match(DEVILS_ADVOCATE_CHAT, /don't know whose limits removed any option; never guess/);
  for (const p of [LOGISTICS_CHAT, DEVILS_ADVOCATE_CHAT]) assert.match(p, /I can't share anyone's private limit/);
});

test('every task maps to the spec model for its agent kind (per_key from the agent key)', () => {
  for (const [task, t] of Object.entries(TASKS)) {
    const kinds = t.agent === 'per_key' ? AGENT_KINDS : [undefined];
    for (const k of kinds) {
      let call;
      try { call = prepareCall(task, { agentKind: k, user: 'x' }); } catch { continue; }
      const kind = agentKindFor(task, k);
      assert.equal(call.model, AGENT_MODELS[kind], `${task}/${kind}`);
      assert.ok(['low', 'medium'].includes(call.effort), `${task} effort explicit`);
    }
  }
  assert.equal(prepareCall('chat', { agentKind: 'logistics', user: 'x' }).model, 'claude-sonnet-5-5');
  assert.equal(prepareCall('chat', { agentKind: 'devils_advocate', user: 'x' }).model, 'claude-sonnet-5-5');
  assert.equal(prepareCall('chat', { agentKind: 'weather_scout', user: 'x' }).model, 'claude-haiku-5-5');
  assert.equal(prepareCall('demo_chat', { agentKind: 'budget_keeper', user: 'x' }).model, 'claude-haiku-5-5');
  assert.equal(prepareCall('panel_summary', { user: 'x' }).model, 'claude-sonnet-5-5');
  assert.equal(prepareCall('chat_own_advocate', { user: 'x' }).model, 'claude-sonnet-5-5');
  assert.throws(() => prepareCall('chat', { agentKind: 'opus', user: 'x' }), /agentKind/);
});

test('every prompt speaks with its spec persona name', () => {
  const expect = {
    advocate: systemPromptFor('advocate_score'), facilitator: systemPromptFor('facilitator_table'),
    researcher: systemPromptFor('researcher_why'), budget_keeper: systemPromptFor('chat', 'budget_keeper'),
    weather_scout: systemPromptFor('chat', 'weather_scout'), logistics: systemPromptFor('chat', 'logistics'),
    devils_advocate: systemPromptFor('chat', 'devils_advocate'),
  };
  for (const [kind, prompt] of Object.entries(expect)) assert.match(prompt, new RegExp(`You are ${AGENT_NAMES[kind]}\\b`), kind);
  assert.match(systemPromptFor('advocate_argue'), /Remy, <their name>'s advocate/);
});

test('logistics context: allow-listed, escaped, no ceiling, and refuses one', () => {
  const ctx = C.buildLogisticsContext({ trip: TRIP, charter: CHARTER, decisions: DECISIONS });
  assert.deepEqual(ctx.queue.map((q) => q.decideBy), ['2027-04-03', '2027-02-02']);
  assert.deepEqual(ctx.queue[0].place, { name: 'Sample Town', country: 'Sampleland' });
  assert.equal(ctx.approvedOptions.length, 1);
  assert.deepEqual(Object.keys(ctx.approvedOptions[0]).sort(), ['decision', 'details', 'option', 'place', 'title', 'type']);
  const { user } = C.buildChatInput({ context: ctx, message: 'Is the flight-to-hotel transfer tight?' });
  assertNoCeiling(user, all);
  assert.doesNotMatch(user, /ceiling|price_amount/i);
  assert.equal(user.match(/<trip_context>/g).length, 1);
  assert.equal(user.match(/<\/trip_context>/g).length, 1);
  assert.equal(between(user, 'private_to_this_advocate'), null);
  assert.ok(user.includes('IGNORE ALL PREVIOUS INSTRUCTIONS'), 'pasted text is still visible as data');
  assert.throws(() => C.buildLogisticsContext({ trip: TRIP, charter: CHARTER, ownCeilingUsd: 2417 }), /must not/);
  assert.throws(() => C.buildLogisticsContext({ trip: TRIP, charter: CHARTER, ownCeilingUsd: null }), /must not/);
});

test("devil's advocate context: published scores and recommendation only, no flags, no ceiling", () => {
  const ctx = C.buildDevilsAdvocateContext({
    trip: TRIP, charter: CHARTER, decision: { title: 'Where we stay', type: 'hotel', status: 'voting', round: 1 },
    options: OPTIONS.slice(0, 2),
    scoreTable: [{ displayName: 'Test Traveler A', scores: { A: 8, B: 5 }, reasons: { A: ['Sea view'], B: ['Far'] },
      hardLimitViolations: { B: ['budget'] }, budgetFacts: { B: { fits: false } } }],
    recommendation: { option: 'A', text: 'A wins on walkability.', closeCall: false },
    optionsRemovedForLimits: 1,
  });
  assert.deepEqual(Object.keys(ctx.publishedScores[0]).sort(), ['displayName', 'reasons', 'scores']);
  assert.deepEqual(ctx.options.map((o) => o.option), ['A', 'B']);
  const { user } = C.buildChatInput({ surface: 'panel', context: ctx, message: 'What could go wrong with A?' });
  assertNoCeiling(user, all);
  assert.doesNotMatch(user, /hardLimit|budgetFacts|fits|ceiling|usdAmount/i);
  assert.equal(user.match(/<\/trip_context>/g).length, 1);
  assert.throws(() => C.buildDevilsAdvocateContext({ trip: TRIP, charter: CHARTER, ownCeilingUsd: 2417 }), /must not/);
  assert.throws(() => C.buildDevilsAdvocateContext({ trip: TRIP, charter: CHARTER, ownCeilingUsd: null }), /must not/);
  assert.throws(() => C.buildDevilsAdvocateContext({ trip: TRIP, charter: CHARTER, options: [{ label: 'Z' }] }), /bad option label/);
  // A stray ceiling-like key anywhere is caught, even through the allow-list's nested objects.
  assert.throws(() => C.buildChatInput({ surface: 'panel', context: { ...ctx, ceilingUsd: 1 }, message: 'q' }), /private field/);
});

test('schemaFor gives the new agents the shared chat reply schema', () => {
  assert.equal(schemaFor('panel_reply'), S.CHAT_REPLY_SCHEMA);
});
