---
name: claude-api
description: "How GroupTrip calls the Claude API from Netlify Functions with the official @anthropic-ai/sdk: per-agent model choice (ADR 0002), adaptive thinking and effort, structured JSON output, refusal handling, streaming and cost limits. Use when writing or reviewing any server code that calls Claude."
---

# Claude API from Netlify Functions

**Used by:** `backend-developer`, `ai-agent-engineer`

- SDK: `@anthropic-ai/sdk` (official). Never raw fetch, never an OpenAI-compatible shim, never from the browser.
- Key: `new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })`, in functions only.
- **Model: each in-app call uses its trip agent's model from `AGENT_MODELS` in `public/js/lib/constants.js` (ADR 0002).** Get it with `modelFor(agentKind)`, which throws on an unknown kind. `callClaudeJson` requires `opts.model` and throws if it is not an `AGENT_MODELS` value. No Opus inside the app. Changing an agent's model needs an ADR 0002 update and the user's approval. Use exact model ID strings with no date suffix.

  | Agent kind | Model |
  |---|---|
  | `facilitator`, `advocate`, `researcher`, `logistics`, `devils_advocate` | `claude-sonnet-5-5` |
  | `budget_keeper`, `weather_scout` | `claude-haiku-5-5` |

- **Per-model notes:**
  - **Sonnet 5.5:** effort defaults to `high`. `thinking: {type:'disabled'}` returns a 400. A non-default `temperature` returns a 400.
  - **Haiku 5.5:** effort defaults to `medium`. It accepts `thinking: {type:'disabled'}` only at effort `high` or below, but we never send it.
  - **Both:** no assistant prefill (400), no forced `tool_choice` `any`/`tool`, structured outputs supported.
- **Thinking and effort:** omit `thinking` (adaptive). Never send `budget_tokens`, `{ type: 'disabled' }` or `temperature`. Always set `output_config: { effort }` explicitly per task in `netlify/lib/agents/tasks.mjs`, because the defaults differ by model and the levels are calibrated per model. Tune effort there first if quality or latency is off.
- **Structured output:** request JSON with `output_config.format`, or use `client.messages.parse()` with a Zod schema (`zodOutputFormat` from `@anthropic-ai/sdk/helpers/zod`). Validate the result before saving. Do not use assistant prefill (it returns a 400 on current models), and do not force `tool_choice` `any`/`tool`.
- **Refusals:** check `stop_reason` before reading `content`. Handle `"refusal"` with a friendly message. Do not enable the server-side `fallbacks` option: a fallback would answer with a model the Agents page doesn't show (ADR 0002).
- **Timeouts:** long outputs should stream (`client.messages.stream(...)` then `.finalMessage()`), or run in a background function. Netlify's synchronous limit is short.
- **Cost guards:** cap input size, set `max_tokens` deliberately, enforce a per-user daily call cap, use prompt caching for long stable system prompts, and never let anonymous demo traffic trigger calls.
- **Errors:** catch specific SDK errors (`Anthropic.RateLimitError`, `Anthropic.APIError`) most specific first. `claude.mjs` sets `maxRetries: 0` and a 50 s timeout to stay under Netlify's 60 s limit. Don't add a retry loop; the user's "Try again" is the retry.
- **Privacy:** budgets may be sent to Claude (agents see them). Strip them from anything returned to the browser (`private-budget-guard`).
- Untrusted text (pasted options) goes in clearly delimited user content, never in the system prompt (`in-app-agents`).
