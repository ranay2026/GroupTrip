// Fake Claude client for tests. Never touches the network.
//
// USAGE
//   import { createFakeClaude, fakeMessage, refusalMessage, maxTokensMessage, timeoutError, assertCleanClaudeParams } from '../helpers/fake-claude.mjs';
//   const claude = createFakeClaude();
//   claude.queue({ reply: 'Hi' });          // next call returns a message whose text is JSON.stringify(obj)
//   claude.queue(refusalMessage());         // next call returns stop_reason 'refusal'
//   claude.queue(maxTokensMessage());       // next call returns stop_reason 'max_tokens'
//   claude.queue(timeoutError());           // next call throws the SDK timeout error
//   claude.queue(new Error('boom'));        // any Error is thrown
//   claude.queue(fakeMessage(obj, { usage: { input_tokens: 10, output_tokens: 5 } }));   // full control
//   const deps = { claude };                // deps.claude.create(params) is what netlify/lib/claude.mjs calls
//
//   Or give a responder instead of a queue:  createFakeClaude({ respond: (params, index) => ({ reply: 'ok' }) })
//   (a responder may return the same things queue() accepts)
//
//   claude.calls          array of the exact `params` sent (model, max_tokens, system, messages, output_config)
//   claude.lastCall()     the most recent params, or null
//   claude.calls.length   how many Claude calls were made (assert 0 for "no Claude call")
//   assertCleanClaudeParams(params)   asserts the contract rules: model in AGENT_MODELS (never an Opus id), no thinking/budget_tokens/
//                                     temperature/tools/tool_choice, last message is a user turn (no prefill),
//                                     explicit output_config.effort and a json_schema format.
//   userText(params)      the user message content as a string
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { AGENT_MODELS } from '../../public/js/lib/constants.js';

export function fakeMessage(payload, { stopReason = 'end_turn', usage } = {}) {
  return {
    id: 'msg_fake',
    type: 'message',
    role: 'assistant',
    model: AGENT_MODELS.facilitator,
    content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload) }],
    stop_reason: stopReason,
    usage: usage || { input_tokens: 120, output_tokens: 60 }
  };
}

export const refusalMessage = () => ({ ...fakeMessage(''), content: [], stop_reason: 'refusal',
  stop_details: { type: 'refusal', category: null, explanation: null } });
export const maxTokensMessage = () => fakeMessage('{"reply":"cut off', { stopReason: 'max_tokens' });
export const timeoutError = () => new Anthropic.APIConnectionTimeoutError();

const isMessage = (v) => v && typeof v === 'object' && v.type === 'message' && 'stop_reason' in v;

export function createFakeClaude({ respond } = {}) {
  const queued = [];
  const calls = [];
  return {
    calls,
    queue(item) { queued.push(item); return this; },
    lastCall: () => (calls.length ? calls[calls.length - 1] : null),
    async create(params) {
      calls.push(structuredClone(params));
      let item;
      if (queued.length) item = queued.shift();
      else if (respond) item = respond(params, calls.length - 1);
      else throw new Error('fake claude: no canned reply queued');
      if (item instanceof Error) throw item;
      return isMessage(item) ? item : fakeMessage(item);
    }
  };
}

export const userText = (params) => {
  const c = params.messages[params.messages.length - 1].content;
  return typeof c === 'string' ? c : c.map((b) => b.text || '').join('');
};

export function assertCleanClaudeParams(params) {
  assert.ok(Object.values(AGENT_MODELS).includes(params.model), `model ${params.model} must be one of AGENT_MODELS`);
  assert.ok(!/opus/i.test(params.model), 'no Opus inside the app');
  for (const k of ['thinking', 'temperature', 'top_p', 'top_k', 'tools', 'tool_choice', 'budget_tokens', 'stream']) {
    assert.ok(!(k in params), `must not send ${k}`);
  }
  assert.ok(!JSON.stringify(params).includes('budget_tokens'));
  assert.equal(params.messages[params.messages.length - 1].role, 'user', 'no assistant prefill');
  assert.ok(['low', 'medium', 'high', 'xhigh', 'max'].includes(params.output_config.effort), 'explicit effort');
  assert.equal(params.output_config.format.type, 'json_schema');
  assert.ok(params.output_config.format.schema && typeof params.output_config.format.schema === 'object');
  assert.ok(Number.isInteger(params.max_tokens) && params.max_tokens > 0);
  assert.equal(typeof params.system, 'string');
}
