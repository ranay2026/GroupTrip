import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoChatHandler } from '../../netlify/lib/handlers/demo-chat.mjs';
import { visitorHash, cannedReply } from '../../netlify/lib/demo.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { createFakeClaude, refusalMessage, timeoutError, assertCleanClaudeParams, userText } from '../helpers/fake-claude.mjs';
import { post, call, makeRequest } from '../helpers/request.mjs';
import { assertNoCeilings } from '../helpers/assert-privacy.mjs';
import { DEMO_TRIP_ID } from '../../public/js/lib/constants.js';

const SALT = 'demo-salt-for-tests-0123456789abcdef-xyz';
const DEMO_CEILINGS = [4321, 5678];
const ADVOCATE = '00000000-0000-4000-8000-0000000001aa';
const ctxFor = (ip) => ({ ip });

async function setup(envExtra = {}) {
  const h = createHarness();
  const a = '00000000-0000-4000-8000-0000000001aa';
  const b = '00000000-0000-4000-8000-0000000001bb';
  await h.db.insert('trips', [{ id: DEMO_TRIP_ID, name: 'Demo: Seaside week (sample)', is_demo: true, charter_status: 'locked' }]);
  await h.db.insert('trip_members', [{ id: a, trip_id: DEMO_TRIP_ID, user_id: null, display_name: 'Demo Traveler A', role: 'organizer' },
    { id: b, trip_id: DEMO_TRIP_ID, user_id: null, display_name: 'Demo Traveler B', role: 'traveler' }]);
  await h.db.insert('traveler_private', [{ member_id: a, trip_id: DEMO_TRIP_ID, user_id: null, budget_ceiling_usd: DEMO_CEILINGS[0] },
    { member_id: b, trip_id: DEMO_TRIP_ID, user_id: null, budget_ceiling_usd: DEMO_CEILINGS[1] }]);
  const claude = createFakeClaude({ respond: () => ({ reply: 'A sample answer.' }) });
  const deps = h.deps({ claude, env: { DEMO_SALT: SALT, ...envExtra } });
  return { h, claude, deps, handler: createDemoChatHandler(deps) };
}
const chat = (handler, body, ip = '203.0.113.7') => post(handler, '/api/demo-chat', null, body, ctxFor(ip));

test('a valid message gets a live reply, remainingToday and the visitor limit; the call is clean and has no ceilings', async () => {
  const { handler, claude } = await setup();
  const res = await chat(handler, { agentKey: 'facilitator', message: 'Which option is best?' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { reply: 'A sample answer.', canned: false, reason: null, remainingToday: 4, perVisitorLimit: 5 });
  assert.equal(claude.calls.length, 1);
  assertCleanClaudeParams(claude.calls[0]);
  assert.equal(claude.calls[0].output_config.effort, 'low');
  assert.equal(claude.calls[0].max_tokens, 1000);
  assert.match(userText(claude.calls[0]), /Which option is best\?/);
  assertNoCeilings(JSON.stringify(claude.calls[0]), DEMO_CEILINGS, 'claude request');
  assertNoCeilings(res.body, DEMO_CEILINGS);
  assert.doesNotMatch(userText(claude.calls[0]), /traveler_private|ceiling/i);
});

test('demo chat needs no sign-in and every agent key works, including a demo advocate', async () => {
  const { handler, claude } = await setup();
  for (const k of ['facilitator', 'researcher', 'weather_scout', 'budget_keeper', `advocate:${ADVOCATE}`]) {
    const r = await chat(handler, { agentKey: k, message: 'Hello' }, `198.51.100.${k.length}`);
    assert.equal(r.status, 200, k);
    assert.equal(r.body.canned, false, k);
  }
  assert.equal(claude.calls.length, 5);
});

test('per-visitor cap: the 6th message gets a canned reply and no Claude call', async () => {
  const { handler, claude } = await setup();
  for (let i = 1; i <= 5; i++) {
    const r = await chat(handler, { agentKey: 'researcher', message: `q${i}` });
    assert.equal(r.body.remainingToday, 5 - i);
  }
  const over = await chat(handler, { agentKey: 'researcher', message: 'one more' });
  assert.equal(over.status, 200);
  assert.equal(over.body.canned, true);
  assert.equal(over.body.reason, 'visitor_cap');
  assert.equal(over.body.remainingToday, 0);
  assert.equal(over.body.reply, cannedReply('researcher'));
  assert.equal(claude.calls.length, 5);
  // a different visitor is unaffected
  assert.equal((await chat(handler, { agentKey: 'researcher', message: 'hi' }, '198.51.100.9')).body.canned, false);
});

test('global cap: after 200 live replies everyone gets canned replies; the visitor still sees their own remaining count', async () => {
  const { handler, claude, deps } = await setup({ DEMO_CHAT_GLOBAL_DAILY: '3', DEMO_CHAT_PER_VISITOR_DAILY: '5' });
  for (let i = 0; i < 3; i++) assert.equal((await chat(handler, { agentKey: 'facilitator', message: 'hi' }, `192.0.2.${i}`)).body.canned, false);
  const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' }, '192.0.2.99');
  assert.equal(r.body.canned, true);
  assert.equal(r.body.reason, 'global_cap');
  assert.equal(r.body.remainingToday, 5);
  assert.equal(claude.calls.length, 3);
  void deps;
});

test('the default global cap is 200 and the default per-visitor cap is 5, read from the server environment', async () => {
  const { handler } = await setup();
  const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' });
  assert.equal(r.body.perVisitorLimit, 5);
  const custom = await setup({ DEMO_CHAT_PER_VISITOR_DAILY: '2' });
  assert.equal((await chat(custom.handler, { agentKey: 'facilitator', message: 'hi' })).body.perVisitorLimit, 2);
  const junk = await setup({ DEMO_CHAT_PER_VISITOR_DAILY: 'lots' });
  assert.equal((await chat(junk.handler, { agentKey: 'facilitator', message: 'hi' })).body.perVisitorLimit, 5);
  assert.equal(JSON.stringify(r.body).includes('SALT'), false);
});

test('300 characters is the limit; longer, empty and non-string messages are rejected before any call', async () => {
  const { handler, claude } = await setup();
  assert.equal((await chat(handler, { agentKey: 'facilitator', message: 'x'.repeat(300) })).status, 200);
  for (const message of ['x'.repeat(301), '', '   ', 7, null, undefined]) {
    const r = await chat(handler, { agentKey: 'facilitator', message });
    assert.equal(r.status, 400, String(message));
    assert.equal(r.body.error.code, 'invalid_input');
    assert.equal(r.body.error.field, 'message');
  }
  assert.equal(claude.calls.length, 1);
});

test('agent key must be a demo agent; a client-supplied trip id is ignored; no panel mode', async () => {
  const { handler, claude, h } = await setup();
  for (const agentKey of ['panel', 'advocate', 'advocate:not-a-uuid', 'advocate:00000000-0000-4000-8000-0000000009ff', 'root', '', null, 7]) {
    const r = await chat(handler, { agentKey, message: 'hi' });
    assert.equal(r.status, 400, String(agentKey));
    assert.equal(r.body.error.field, 'agentKey');
  }
  // an advocate of a real (non-demo) trip is not reachable
  const real = await h.seedTrip({ travelers: 1 });
  const r = await chat(handler, { agentKey: `advocate:${real.members[0].memberId}`, message: 'hi' });
  assert.equal(r.status, 400);
  await chat(handler, { agentKey: 'facilitator', message: 'hi', tripId: real.tripId });
  assert.doesNotMatch(JSON.stringify(claude.calls), new RegExp(real.tripId));
  assert.equal(claude.calls.length, 1);
});

test('body over 2 KB is 413; malformed JSON is 400; only POST', async () => {
  const { handler, claude } = await setup();
  const big = await call(handler, makeRequest({ path: '/api/demo-chat', rawBody: JSON.stringify({ agentKey: 'facilitator', message: 'hi', pad: 'x'.repeat(3000) }) }), ctxFor('203.0.113.7'));
  assert.equal(big.status, 413);
  assert.equal((await call(handler, makeRequest({ path: '/api/demo-chat', rawBody: '{nope' }), ctxFor('203.0.113.7'))).status, 400);
  assert.equal((await call(handler, makeRequest({ method: 'GET', path: '/api/demo-chat' }), ctxFor('203.0.113.7'))).status, 405);
  assert.equal(claude.calls.length, 0);
});

test('no salt (or a short one) means canned replies only, and nothing is counted', async () => {
  for (const env of [{ DEMO_SALT: '' }, { DEMO_SALT: 'too-short' }]) {
    const { handler, claude, h } = await setup(env);
    const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' });
    assert.equal(r.status, 200);
    assert.equal(r.body.canned, true);
    assert.equal(r.body.reason, 'unavailable');
    assert.equal(claude.calls.length, 0);
    assert.equal(h.table('demo_chat_usage').length, 0);
  }
});

test('N15: the visitor IP comes only from context.ip. The client-controlled header is ignored and a missing IP shares one bucket', async () => {
  const { handler, claude, h } = await setup();
  const viaHeader = (ip) => call(handler, makeRequest({ path: '/api/demo-chat', body: { agentKey: 'facilitator', message: 'hi' }, headers: { 'x-nf-client-connection-ip': ip, 'x-forwarded-for': ip } }), {});
  // rotating the header does not give a fresh allowance: all of these land in the one shared bucket
  for (let i = 1; i <= 5; i++) assert.equal((await viaHeader(`203.0.113.${i}`)).body.canned, false);
  const sixth = await viaHeader('203.0.113.99');
  assert.equal(sixth.body.canned, true);
  assert.equal(sixth.body.reason, 'visitor_cap');
  assert.equal(claude.calls.length, 5);
  // a real context.ip is a different bucket
  assert.equal((await chat(handler, { agentKey: 'facilitator', message: 'hi' }, '198.51.100.7')).body.canned, false);
  assert.ok(!JSON.stringify([h.table('demo_chat_usage'), h.logs]).includes('203.0.113'), 'no raw IP stored or logged');
});

test('Claude errors, refusals and timeouts give a canned reply and the quota is NOT refunded', async () => {
  for (const failure of [new Error('upstream'), refusalMessage(), timeoutError(), { reply: '' }, { wrong: 1 }]) {
    const { handler, claude } = await setup();
    claude.queue(failure);
    const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' });
    assert.equal(r.status, 200);
    assert.equal(r.body.canned, true);
    assert.equal(r.body.reason, 'unavailable');
    assert.equal(r.body.remainingToday, 4, 'the attempt used one reply');
    assert.equal(r.body.reply, cannedReply('facilitator'));
  }
});

test('storage failures fail closed: counter errors give a canned reply with no Claude call', async () => {
  const { handler, claude, deps } = await setup();
  deps.repo.demoChatTake = async () => { throw new Error('db down'); };
  const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' });
  assert.equal(r.body.canned, true);
  assert.equal(claude.calls.length, 0);
});

test('privacy: the visitor is stored only as a salted hash, never the IP or the message', async () => {
  const { handler, h } = await setup();
  await chat(handler, { agentKey: 'facilitator', message: 'my secret question' }, '203.0.113.7');
  const dump = JSON.stringify({ usage: h.table('demo_chat_usage'), calls: h.table('agent_calls'), chat: h.table('chat_messages'), logs: h.logs });
  assert.ok(!dump.includes('203.0.113.7'));
  assert.ok(!dump.includes('my secret question'));
  assert.ok(!dump.includes(SALT));
  const hash = visitorHash(SALT, '2026-12-10', '203.0.113.7');
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(h.table('demo_chat_usage').some((r) => r.bucket === hash && r.count === 1));
  assert.ok(h.table('demo_chat_usage').some((r) => r.bucket === 'global' && r.count === 1));
  assert.equal(h.table('chat_messages').length, 0, 'demo chat is never stored');
  assert.notEqual(visitorHash(SALT, '2026-12-11', '203.0.113.7'), hash, 'the hash changes every UTC day');
  assert.notEqual(visitorHash(SALT + 'x', '2026-12-10', '203.0.113.7'), hash);
});

test('counters reset on a new UTC day, and expired rows are deleted', async () => {
  const { handler, h } = await setup();
  for (let i = 0; i < 5; i++) await chat(handler, { agentKey: 'facilitator', message: 'hi' });
  assert.equal((await chat(handler, { agentKey: 'facilitator', message: 'hi' })).body.canned, true);
  h.setNow(Date.parse('2026-12-11T08:00:00Z'));
  assert.equal((await chat(handler, { agentKey: 'facilitator', message: 'hi' })).body.canned, false);
  h.setNow(Date.parse('2026-12-13T08:00:00Z'));
  await chat(handler, { agentKey: 'facilitator', message: 'hi' });
  assert.ok(h.table('demo_chat_usage').every((r) => r.day >= '2026-12-12'));
});

test('the demo handler never reads the private budget table (no ceilings loaded at all)', async () => {
  const { handler, h } = await setup();
  const reads = [];
  const orig = h.db.select.bind(h.db);
  h.db.select = async (table, ...rest) => { reads.push(table); return orig(table, ...rest); };
  await chat(handler, { agentKey: `advocate:${ADVOCATE}`, message: 'What is my limit?' });
  assert.ok(!reads.includes('traveler_private'));
});

test('fail safe: missing, empty, NaN, negative or decimal caps use the defaults 5 and 200 and never reach the counter as null/NaN', async () => {
  for (const bad of [undefined, '', 'lots', '-3', '2.5', 'NaN', 'null', ' ']) {
    const { handler, deps } = await setup({ DEMO_CHAT_PER_VISITOR_DAILY: bad, DEMO_CHAT_GLOBAL_DAILY: bad });
    const seen = [];
    const orig = deps.repo.demoChatTake.bind(deps.repo);
    deps.repo.demoChatTake = async (...a) => { seen.push(a); return orig(...a); };
    const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' });
    assert.equal(r.body.perVisitorLimit, 5, String(bad));
    assert.equal(seen.length, 1);
    assert.equal(seen[0][1], 5); assert.equal(seen[0][2], 200);
    assert.ok(Number.isInteger(seen[0][1]) && Number.isInteger(seen[0][2]));
  }
  const zero = await setup({ DEMO_CHAT_PER_VISITOR_DAILY: '0' });
  const z = await chat(zero.handler, { agentKey: 'facilitator', message: 'hi' });
  assert.equal(z.body.canned, true); assert.equal(z.body.reason, 'visitor_cap');
  assert.equal(zero.claude.calls.length, 0);
});

test('fail safe: any error from the counter (for example 22023 on a bad cap) is a canned reply with no Claude call', async () => {
  const { DbError } = await import('../../netlify/lib/repo.mjs');
  for (const err of [new DbError('22023'), new Error('boom')]) {
    const { handler, claude, deps } = await setup();
    deps.repo.demoChatTake = async () => { throw err; };
    const r = await chat(handler, { agentKey: 'facilitator', message: 'hi' });
    assert.equal(r.status, 200); assert.equal(r.body.canned, true);
    assert.equal(r.body.remainingToday, 0);
    assert.equal(claude.calls.length, 0);
  }
  const { handler, claude, deps } = await setup();
  deps.repo.demoChatTake = async () => null; // malformed result
  assert.equal((await chat(handler, { agentKey: 'facilitator', message: 'hi' })).body.canned, true);
  assert.equal(claude.calls.length, 0);
});
