# 0002. In-app Claude calls use each trip agent's own model (Sonnet 5.5 / Haiku 5.5, no Opus)
Date: 2026-12-10 · Status: accepted (user decision). Amends ADR 0001 for the model only.

## Context
ADR 0001 sent every in-app Claude call to `claude-opus-5-5`. The app runs on the user's own API key, and Opus is the most expensive model per token. The panel now has seven trip agents (`docs/plan/trip-panel-spec.md` §1), including two new chat-only voices (logistics, devil's advocate), so call volume goes up. The user decided to keep costs low by giving each trip agent its own, smaller model. The builder team (Claude Code subagents) keeps its models. This ADR covers only calls made by the app at runtime.

## Options considered
| Option | Costs | Buys |
|---|---|---|
| A. Keep Opus 5.5 for everything | Highest cost per call on the user's key | Best quality, no change |
| B. One cheaper model for everything (Sonnet 5.5) | Overpays for the two simple, code-backed agents | One model to test |
| C. Model per agent: Sonnet 5.5 for reasoning-heavy voices, Haiku 5.5 for the two agents whose numbers come from code | Two models to test and tune. Smaller models may write weaker arguments or follow privacy rules less reliably | Lowest cost that still fits each job. A single agent can be moved later by changing one constant |

## Decision
**Option C** (user decision). One frozen map, `AGENT_MODELS` in `public/js/lib/constants.js`, shared by server and browser. `modelFor(agentKind)` throws on an unknown kind.

| Agent kind (app key) | Persona | Model |
|---|---|---|
| `facilitator` | Maya | `claude-sonnet-5-5` |
| `advocate` (`advocate:<memberId>`) | Remy | `claude-sonnet-5-5` |
| `researcher` | Nell | `claude-sonnet-5-5` |
| `logistics` | Otto | `claude-sonnet-5-5` |
| `devils_advocate` | Quinn | `claude-sonnet-5-5` |
| `budget_keeper` | Penny | `claude-haiku-5-5` |
| `weather_scout` | Skye | `claude-haiku-5-5` |

No Opus inside the app. `netlify/lib/claude.mjs` requires `opts.model` and **throws** if it is not one of the `AGENT_MODELS` values, so nothing silently falls back to another model.

## Consequences
- **Effort is set explicitly on every task** (`agents/tasks.mjs`). Defaults differ (Sonnet 5.5: `high`; Haiku 5.5: `medium`) and the levels are recalibrated per model, so the v1 levels are a starting point, not a carry-over from Opus.
- **Thinking stays adaptive by omission.** Sonnet 5.5 rejects `thinking: {type:'disabled'}` (400). Haiku 5.5 accepts `disabled` only at effort `high` or below, but we never send it, so one rule covers both. Never send `budget_tokens`.
- **No `temperature`** (Sonnet 5.5 returns 400 on non-default values). No assistant prefill, no forced `tool_choice`.
- **Structured output** stays `output_config.format: { type: 'json_schema', schema }`, with the hand-written validators unchanged. The `stop_reason === 'refusal'` check stays first.
- **No server-side `fallbacks`.** A fallback would answer with a model the page doesn't show, so the model shown on the Agents page stays honest (AC-AG-2).
- **Shown and stored:** `/api/config` returns `models: AGENT_MODELS` (replaces `model`). The Agents page shows each agent's own model. `agent_outputs.model` stores the model actually used.
- **Good:** much lower cost per call, the 60 s wall is easier to meet, one constant to change per agent.
- **Bad / risk:** smaller models may argue less well, summarize less well or follow the privacy and injection rules less reliably. Code still does all arithmetic, filtering and scrubbing (ADR 0001), which limits the damage.
- **Follow-ups:** after deploy, run the tests and the evals (`tests/evals/`) live, including privacy and injection probes. Tune `effort` per task first. If one agent is still not good enough, switch **only that agent** in `AGENT_MODELS`; that needs an update to this ADR and the user's approval.

## Brief check
1 ✅ no front-end change in kind · 2 ✅ every call still goes through functions, the key stays in env · 5–7 ✅ same agents and flows, plus two advisory voices · 8–9 ✅ weather and FX numbers still come from code · 10 ✅ ceiling rules unchanged (only own-advocate chat sees the number) · 11–12 ✅ unchanged. The brief names no model. No conflicts.
