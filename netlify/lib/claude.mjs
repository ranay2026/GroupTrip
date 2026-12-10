// The only path to the Claude API. Official SDK, one call per request, structured JSON output.
// Rules (contract 7.1, claude-api skill; trip-panel-spec 3): model passed in per agent (must be an AGENT_MODELS value), adaptive thinking by omitting `thinking`
// (never budget_tokens, never disabled), explicit output_config.effort, output_config.format json_schema,
// refusal check first, no prefill, no tools, no forced tool_choice, timeout 50 s, maxRetries 0.
import Anthropic from '@anthropic-ai/sdk';
import { AGENT_MODELS } from '../../public/js/lib/constants.js';
import { ApiError } from './http.mjs';

export const CLAUDE_TIMEOUT_MS = 50_000;

/** Lazily builds the SDK client from env, so importing this module never needs a key. */
export function createClaudeClient(env) {
  let client = null;
  return {
    async create(params) {
      if (!client) {
        if (!env.ANTHROPIC_API_KEY) throw new ApiError(500, 'internal', 'Something went wrong. Please try again.');
        client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: CLAUDE_TIMEOUT_MS, maxRetries: 0 });
      }
      return client.messages.create(params);
    }
  };
}

function fail(status, code, message, callStatus, usage) {
  const err = new ApiError(status, code, message);
  err.callStatus = callStatus;
  err.usage = usage || null;
  return err;
}

function usageOf(msg) {
  const u = (msg && msg.usage) || {};
  return { inputTokens: Number(u.input_tokens) || 0, outputTokens: Number(u.output_tokens) || 0 };
}

function isTimeout(err) {
  return err instanceof Anthropic.APIConnectionTimeoutError || (err && err.name === 'APIConnectionTimeoutError');
}

/**
 * One Claude call that must return JSON matching `schema`.
 * @param deps  { claude: { create(params) } }
 * @param opts  { model, system, user, schema, effort, maxTokens, validate? }  model is required and must be in AGENT_MODELS
 *   validate(parsed) -> { ok: true, value } | { ok: false }   (hand-written task validator)
 * @returns { data, usage }. On failure throws ApiError with .callStatus ('refusal'|'invalid_output'|'timeout'|'upstream_error') and .usage.
 */
export async function callClaudeJson(deps, { model, system, user, schema, effort, maxTokens, validate }) {
  if (typeof model !== 'string' || !Object.values(AGENT_MODELS).includes(model)) throw new Error('callClaudeJson: model must be one of AGENT_MODELS');
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort, format: { type: 'json_schema', schema } }
  };
  let msg;
  try {
    msg = await deps.claude.create(params);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (isTimeout(err)) throw fail(504, 'agent_timeout', 'The agent took too long. Please try again.', 'timeout');
    throw fail(502, 'upstream_error', 'The agent is unavailable right now. Please try again.', 'upstream_error');
  }
  const usage = usageOf(msg);
  if (msg.stop_reason === 'refusal') throw fail(422, 'agent_refused', 'The agent declined this request.', 'refusal', usage);
  if (msg.stop_reason === 'max_tokens') throw fail(502, 'agent_invalid_output', 'The agent gave an unusable answer. Please try again.', 'invalid_output', usage);
  const text = (msg.content || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw fail(502, 'agent_invalid_output', 'The agent gave an unusable answer. Please try again.', 'invalid_output', usage);
  }
  if (validate) {
    let result;
    try { result = validate(parsed); } catch { result = { ok: false }; }
    if (!result || !result.ok) throw fail(502, 'agent_invalid_output', 'The agent gave an unusable answer. Please try again.', 'invalid_output', usage);
    return { data: result.value, usage };
  }
  return { data: parsed, usage };
}
