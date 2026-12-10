import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callClaudeJson, createClaudeClient, CLAUDE_TIMEOUT_MS } from '../../netlify/lib/claude.mjs';
import { AGENT_MODELS, modelFor, AGENT_NAMES } from '../../public/js/lib/constants.js';
import { createFakeClaude, fakeMessage, refusalMessage, maxTokensMessage, timeoutError, assertCleanClaudeParams } from '../helpers/fake-claude.mjs';

const opts = { model: AGENT_MODELS.facilitator, system: 'You are a test.', user: '<trip_context>{}</trip_context>', schema: { type: 'object', properties: { reply: { type: 'string' } }, required: ['reply'], additionalProperties: false }, effort: 'low', maxTokens: 500 };
const accept = (v) => (typeof v.reply === 'string' ? { ok: true, value: v } : { ok: false });

test('sends exactly the contract request: model, effort, json_schema, no thinking, no prefill, no tools', async () => {
  const claude = createFakeClaude().queue({ reply: 'hi' });
  const out = await callClaudeJson({ claude }, { ...opts, validate: accept });
  assert.deepEqual(out.data, { reply: 'hi' });
  assert.deepEqual(out.usage, { inputTokens: 120, outputTokens: 60 });
  assertCleanClaudeParams(claude.calls[0]);
  assert.equal(claude.calls[0].max_tokens, 500);
  assert.equal(claude.calls[0].output_config.effort, 'low');
  assert.equal(claude.calls[0].model, 'claude-sonnet-5-5');
});

test('the model comes from opts.model; haiku agents get haiku; a missing, unknown or Opus model throws before any call', async () => {
  const claude = createFakeClaude().queue({ reply: 'hi' });
  await callClaudeJson({ claude }, { ...opts, model: modelFor('weather_scout') });
  assert.equal(claude.calls[0].model, 'claude-haiku-5-5');
  for (const model of [undefined, '', 'claude-opus-5-5', 'claude-sonnet-4-6', 'nope']) {
    const c = createFakeClaude().queue({ reply: 'hi' });
    await assert.rejects(callClaudeJson({ claude: c }, { ...opts, model }), /AGENT_MODELS/);
    assert.equal(c.calls.length, 0);
  }
});

test('constants: one model per kind, no Opus, modelFor throws on unknown kinds, seven display names', () => {
  assert.deepEqual(Object.keys(AGENT_MODELS).sort(), ['advocate', 'budget_keeper', 'devils_advocate', 'facilitator', 'logistics', 'researcher', 'weather_scout']);
  assert.deepEqual(Object.keys(AGENT_NAMES).sort(), Object.keys(AGENT_MODELS).sort());
  assert.ok(Object.values(AGENT_MODELS).every((m) => /^claude-(sonnet|haiku)-5-5$/.test(m)));
  assert.equal(modelFor('budget_keeper'), 'claude-haiku-5-5');
  for (const k of ['opus', '', undefined, 'toString', '__proto__']) assert.throws(() => modelFor(k));
  assert.ok(Object.isFrozen(AGENT_MODELS) && Object.isFrozen(AGENT_NAMES));
});

test('refusal check comes first: 422 agent_refused', async () => {
  const claude = createFakeClaude().queue(refusalMessage());
  await assert.rejects(callClaudeJson({ claude }, opts), (e) => e.status === 422 && e.code === 'agent_refused' && e.callStatus === 'refusal');
});

test('max_tokens, bad JSON and failed validation are 502 agent_invalid_output', async () => {
  for (const item of [maxTokensMessage(), fakeMessage('not json'), fakeMessage({ nope: 1 })]) {
    const claude = createFakeClaude().queue(item);
    await assert.rejects(callClaudeJson({ claude }, { ...opts, validate: accept }), (e) => e.status === 502 && e.code === 'agent_invalid_output' && e.callStatus === 'invalid_output');
  }
});

test('SDK timeout is 504 agent_timeout; other failures are 502 upstream_error with no details', async () => {
  let claude = createFakeClaude().queue(timeoutError());
  await assert.rejects(callClaudeJson({ claude }, opts), (e) => e.status === 504 && e.code === 'agent_timeout');
  claude = createFakeClaude().queue(new Error('secret upstream body SECRET-UPSTREAM-BODY'));
  await assert.rejects(callClaudeJson({ claude }, opts), (e) => e.status === 502 && e.code === 'upstream_error' && !e.message.includes('SECRET'));
});

test('thinking blocks are ignored; only text blocks are parsed', async () => {
  const msg = fakeMessage({ reply: 'ok' });
  msg.content.unshift({ type: 'thinking', thinking: '...' });
  const out = await callClaudeJson({ claude: createFakeClaude().queue(msg) }, opts);
  assert.equal(out.data.reply, 'ok');
});

test('the real client is lazy: no key is read until the first call, and the timeout is under the 60 s Netlify wall', async () => {
  const c = createClaudeClient({});
  assert.equal(typeof c.create, 'function');
  assert.ok(CLAUDE_TIMEOUT_MS < 60_000);
  await assert.rejects(c.create({}), (e) => e.code === 'internal');
});
