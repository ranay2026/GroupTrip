# Trip panel spec (in-app agents as trip-* subagents)

Source of truth for this step. It's shared by every agent working on it, so they can work in parallel without conflicting. Builds on `.claude/skills/in-app-agents/SKILL.md` and `docs/product-brief.md`. The builder team (`.claude/agents/` without the `trip-` prefix) is unchanged.

## 1. The panel

| File (`.claude/agents/`) | App key | Persona | Display name in the app | Model (alias / API id) |
|---|---|---|---|---|
| `trip-facilitator.md` | `facilitator` | **Maya** | Maya, the Facilitator | sonnet / `claude-sonnet-5-5` |
| `trip-advocate.md` | `advocate:<memberId>` | **Remy** (one per traveler) | Remy, your advocate · Remy, {name}'s advocate | sonnet / `claude-sonnet-5-5` |
| `trip-researcher.md` | `researcher` | **Nell** | Nell, the Researcher | sonnet / `claude-sonnet-5-5` |
| `trip-budget-keeper.md` | `budget_keeper` | **Penny** | Penny, the Budget Keeper | haiku / `claude-haiku-5-5` |
| `trip-logistics.md` | `logistics` | **Otto** | Otto, Logistics | sonnet / `claude-sonnet-5-5` |
| `trip-weather-scout.md` | `weather_scout` | **Skye** | Skye, the Weather Scout | haiku / `claude-haiku-5-5` |
| `trip-devils-advocate.md` | `devils_advocate` | **Quinn** | Quinn, the Devil's Advocate | sonnet / `claude-sonnet-5-5` |

No Opus inside the app. The builder team's models don't change.

### Voices and working styles (a friendly travel app)
- **Maya (facilitator):** warm, even-handed, upbeat host ("Here's where we landed"). She sums up, names the trade-offs, makes compromise visible and rotates it, and recommends without ever deciding for the group.
- **Remy (advocate):** loyal, candid, good-humored. He speaks up for his traveler's must-dos, holds firm on dealbreakers, and is gracious about trade-offs. In anything the group sees, he never states or hints at the ceiling.
- **Nell (researcher):** curious and organized ("Here's the timeline"). She explains why one thing must be booked before another, cites typical windows, and never guarantees prices.
- **Penny (budget keeper):** calm and clear about money, with no judgment. She shows both currencies and always the disclosure. She never gets budget numbers or fit facts in the app. If a traveler asks whether something fits their own budget, she points them to their own advocate, Remy, in a private chat (stricter rule kept during the build).
- **Otto (logistics):** practical and map-minded. He spots tight connections, long transfers, awkward check-in/out times and too many hotel changes, and offers simple fixes.
- **Skye (weather scout):** breezy, cheerful and honest about rain. Every answer says "typical for these dates, not a forecast".
- **Quinn (devil's advocate):** a friendly skeptic ("What could go wrong?"). Quinn stress-tests big decisions and the facilitator's recommendation, raises risks and questions, stays constructive, and never vetoes; only humans do.

## 2. Rules (unchanged from v1)
- **Budget privacy (N8):** the exact ceiling enters a prompt only for chat with your **own** advocate (`chat_own_advocate`). Group-visible tasks (advocate_argue, advocate_score, panel replies, facilitator, researcher, logistics, devil's advocate, weather, budget keeper chat with others) get no number. Advocate tasks get only code-computed facts (`costStance`, `fits`). No agent ever states or hints at anyone's ceiling.
- Pasted options, names and chat text are untrusted data inside delimiters.
- Weather is always "typical, not a forecast". Converted prices always carry: "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees."
- Humans decide. Agents recommend.
- Every call returns schema-validated JSON. One Claude call per request.

## 3. Code interfaces (so the developers can work in parallel)
- **`public/js/lib/constants.js`** (backend-developer):
  - Replace `MODEL_ID` with `export const AGENT_MODELS = Object.freeze({ facilitator: 'claude-sonnet-5-5', advocate: 'claude-sonnet-5-5', researcher: 'claude-sonnet-5-5', logistics: 'claude-sonnet-5-5', devils_advocate: 'claude-sonnet-5-5', budget_keeper: 'claude-haiku-5-5', weather_scout: 'claude-haiku-5-5' })`.
  - Add `export function modelFor(agentKind)`, which throws on an unknown kind.
  - Add `export const AGENT_NAMES = Object.freeze({ facilitator: 'Maya', advocate: 'Remy', researcher: 'Nell', budget_keeper: 'Penny', logistics: 'Otto', weather_scout: 'Skye', devils_advocate: 'Quinn' })`.
- **`netlify/lib/agents/tasks.mjs`** (ai-agent-engineer):
  - `AGENT_KINDS` adds `logistics` and `devils_advocate`.
  - `prepareCall(...)` also returns `model: modelFor(agentKind)`. For `per_key` tasks the kind comes from the agent key.
  - Effort stays explicit per task (Sonnet 5.5's default is `high` and Haiku 5.5's is `medium`, so always set it).
- **`netlify/lib/claude.mjs`** (backend-developer):
  - `callClaudeJson` uses `opts.model`. It's required, and must be one of the `AGENT_MODELS` values (otherwise it throws, so nothing silently falls back to Opus).
  - Thinking stays omitted (adaptive). Never send `thinking: {type:'disabled'}`, `budget_tokens` or `temperature`. No refusal `fallbacks` (ADR 0001 / 0002).
- **Handlers** (backend-developer):
  - `agent_outputs.model` stores the model actually used.
  - `/api/config` returns `models: AGENT_MODELS` (replaces `model`).
  - Panel steps are: one advocate reply per answered member, then `researcher`, `logistics`, `devils_advocate`, then the facilitator summary (last).
  - Demo chat accepts the new keys.
- **Front end** (frontend-developer):
  - Agents page cards show display name, role and each agent's own model from `config.models` (fallback to `AGENT_MODELS`).
  - The Resources page lists the models per agent.
  - `agentLabel` and `panelSteps` use the display names and the panel order above.
- **Logistics and Devil's Advocate in v1:** chat on the Agents page and replies in "whole panel" mode, using the existing chat reply schema. Their structured review tasks (`logistics_review`, `devils_review`, JSON in the in-app-agents skill) are v2: they need their own decision-board UI.
  - Logistics context: charter shape, places, dates, the decision queue and approved options.
  - Devil's Advocate context: the charter, the current decision's options, published scores and the recommendation.
  - Neither ever gets a ceiling.
- **Demo seed:** saved outputs use `model = 'seed'` and the UI doesn't show that column, so no seed change is needed.
