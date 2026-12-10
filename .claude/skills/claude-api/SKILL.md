---
name: claude-api
description: "How GroupTrip calls the Claude API from Netlify Functions with the official @anthropic-ai/sdk: model choice, adaptive thinking and effort, structured JSON output, refusal handling, streaming and cost limits. Use when writing or reviewing any server code that calls Claude."
---

# Claude API from Netlify Functions

**Used by:** `backend-developer`, `ai-agent-engineer`

- SDK: `@anthropic-ai/sdk` (official). Never raw fetch, never an OpenAI-compatible shim, never from the browser.
- Key: `new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })`, in functions only.
- **Default model: `claude-opus-5-5`.** Use a different model (for example `claude-sonnet-5-5` or `claude-haiku-5-5` for high-volume advocate scoring) only when the user approves it. Record that choice in an ADR. Use exact model ID strings with no date suffix, and check current IDs in the Claude API docs before shipping.
- Thinking: Opus 5.5 always runs adaptive thinking (`thinking: { type: 'adaptive' }` or omit). Do **not** send `budget_tokens` or `{ type: 'disabled' }`, which return a 400. Control depth and cost with `output_config: { effort: 'low' | 'medium' | 'high' }`. The default on Opus 5.5 is `medium`, so set it explicitly: `low` for advocate scoring, `medium`/`high` for facilitator synthesis.
- **Structured output:** request JSON with `output_config.format`, or use `client.messages.parse()` with a Zod schema (`zodOutputFormat` from `@anthropic-ai/sdk/helpers/zod`). Validate the result before saving. Do not use assistant prefill (it returns a 400 on current models), and do not force `tool_choice` `any`/`tool` (a 400 on Opus 5.5).
- **Refusals:** check `stop_reason` before reading `content`. Handle `"refusal"` with a friendly message. The server-side `fallbacks` option is available (beta). Ask the architect before enabling it.
- **Timeouts:** long outputs should stream (`client.messages.stream(...)` then `.finalMessage()`), or run in a background function. Netlify's synchronous limit is short.
- **Cost guards:** cap input size, set `max_tokens` deliberately, enforce a per-user daily call cap, use prompt caching for long stable system prompts, and never let anonymous demo traffic trigger calls.
- **Errors:** catch specific SDK errors (`Anthropic.RateLimitError`, `Anthropic.APIError`) most specific first. The SDK already retries twice, so don't add a retry loop.
- **Privacy:** budgets may be sent to Claude (agents see them). Strip them from anything returned to the browser (`private-budget-guard`).
- Untrusted text (pasted options) goes in clearly delimited user content, never in the system prompt (`in-app-agents`).
