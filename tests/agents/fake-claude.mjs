// A tiny local fake of the Claude client ({ create(params) -> message }) for tests/agents.
// Kept here (not tests/helpers) so these tests don't depend on the backend's helper timing.

export function createFakeClaude(replies = []) {
  const calls = [];
  const queue = [...replies];
  return {
    calls,
    async create(params) {
      calls.push(params);
      const next = queue.shift();
      if (next === undefined) throw new Error('fake claude: no reply queued');
      if (next.stop_reason) return { content: [], usage: { input_tokens: 1, output_tokens: 0 }, ...next };
      return {
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: typeof next === 'string' ? next : JSON.stringify(next) }],
        usage: { input_tokens: 100, output_tokens: 50 },
      };
    },
  };
}

/**
 * Minimal mirror of the claude.mjs call rules (§7.1), only to exercise this package end to
 * end. The real implementation belongs to backend-developer.
 */
export async function runCall(client, call, validate) {
  const msg = await client.create({
    model: 'claude-opus-5-5',
    max_tokens: call.maxTokens,
    system: call.system,
    messages: [{ role: 'user', content: call.user }],
    output_config: { effort: call.effort, format: { type: 'json_schema', schema: call.schema } },
  });
  if (msg.stop_reason === 'refusal') return { ok: false, code: 'agent_refused' };
  if (msg.stop_reason === 'max_tokens') return { ok: false, code: 'agent_invalid_output' };
  let parsed;
  try {
    parsed = JSON.parse(msg.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  } catch {
    return { ok: false, code: 'agent_invalid_output' };
  }
  const v = validate(parsed);
  return v.ok ? { ok: true, value: v.value } : { ok: false, code: 'agent_invalid_output', errors: v.errors };
}
