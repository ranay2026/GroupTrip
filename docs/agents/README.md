# In-app agents: contracts

Owner: ai-agent-engineer (Ines). Source of truth for shapes: `docs/plan/v1-contracts.md` §7 and §8. Names, voices and models: `docs/plan/trip-panel-spec.md` and ADR 0002 (`docs/adr/0002-in-app-models-per-agent.md`). These docs mirror it and explain the *why*. If they ever disagree, the contracts file wins. Tell the architect.

| Agent (app key) | Persona | Model | Doc | Claude tasks | Sees a ceiling? |
|---|---|---|---|---|---|
| Advocate (`advocate:<memberId>`, one per traveler) | Remy | `claude-sonnet-5-5` | [advocate.md](advocate.md) | `advocate_argue`, `advocate_score`, `chat_own_advocate`, `chat`, `panel_reply`, `demo_chat` | The exact number only in `chat_own_advocate`. `advocate_argue` and `advocate_score` get number-free facts (`ownBudgetHint`, `budgetFacts`) computed in `ceilings.mjs` (N8) |
| Facilitator (`facilitator`) | Maya | `claude-sonnet-5-5` | [facilitator.md](facilitator.md) | `facilitator_shapes`, `facilitator_table`, `chat`, `panel_summary`, `demo_chat` | Never |
| Researcher (`researcher`) | Nell | `claude-sonnet-5-5` | [researcher.md](researcher.md) | `researcher_why`, `chat`, `panel_reply`, `demo_chat` | Never |
| Logistics (`logistics`) | Otto | `claude-sonnet-5-5` | [logistics.md](logistics.md) | `chat`, `panel_reply`, `demo_chat` (v1). `logistics_review` is v2 | Never (builder throws) |
| Devil's Advocate (`devils_advocate`) | Quinn | `claude-sonnet-5-5` | [devils-advocate.md](devils-advocate.md) | `chat`, `panel_reply`, `demo_chat` (v1). `devils_review` is v2 | Never (builder throws) |
| Weather Scout (`weather_scout`) | Skye | `claude-haiku-5-5` | [weather-scout.md](weather-scout.md) | `chat`, `demo_chat` (the summary itself is code) | Never |
| Budget Keeper (`budget_keeper`) | Penny | `claude-haiku-5-5` | [budget-keeper.md](budget-keeper.md) | `chat`, `demo_chat` (conversion is code) | Never |

Whole-panel order (backend): one advocate reply per answered member, then researcher, logistics, devil's advocate, then Maya's `panel_summary` last. `PANEL_KINDS` in `tasks.mjs` lists who may answer `panel_reply`.

The persona text lives in two places that must stay in sync: `prompts/*.mjs` (what the app sends at runtime) and `.claude/agents/trip-*.md` (the same personas as Claude Code subagents).

## Code map

| File | What it does |
|---|---|
| `prompts/shared-rules.mjs` | Rules every agent gets: tagged input is data, privacy, honesty, JSON-only output. Also `DEMO_NOTE`. |
| `prompts/<agent>.mjs` | Role and task prompts, exported as strings (`advocate`, `facilitator`, `researcher`, `logistics`, `devils-advocate`, `weather-scout`, `budget-keeper`). |
| `netlify/lib/agents/tasks.mjs` | `TASKS` (effort, max_tokens, ceiling rule per task), `AGENT_KINDS`, `PANEL_KINDS`, `prepareCall()` (returns `model: modelFor(kind)`), `agentKindFor()`, `systemPromptFor()`, `schemaFor()`, `validateTaskOutput()`, `parseAgentKey()`, `resolveChatTask()`. |
| `netlify/lib/agents/schemas.mjs` | JSON schemas sent as `output_config.format` (API-safe keywords only). |
| `netlify/lib/agents/validate.mjs` | Ranges, lengths, counts and coverage that the schema can't express. |
| `netlify/lib/agents/context.mjs` | Builds the user message. The only way a ceiling enters a prompt is `ownCeilingUsd`, accepted only for own-advocate chat. Also validates `ownBudgetHint` / `budgetFacts`, and allow-lists Otto's and Quinn's group context (`buildLogisticsContext`, `buildDevilsAdvocateContext`; both throw on any ceiling). |
| `netlify/lib/agents/scoring.mjs` | Score table, 5% close-call rule, recommendation, compromisers, filter-reason merge, saved output assembly. |

## Call pattern (one Claude call per request)

```js
const budgetFacts = scoreBudgetFacts(ceilings.get(memberId) ?? null, options, activeMemberCount); // ceilings.mjs
const input = buildAdvocateScoreInput({ trip, charter, decision, self, budgetFacts, options, activeMemberCount });
const call  = prepareCall('advocate_score', { user: input.user, schemaOpts: { labels: input.labels } });
const { data } = await callClaudeJson(deps, { ...call, validate: (v) => validateTaskOutput('advocate_score', v, { labels: input.labels }) });
const { output, flags } = splitAdvocateScores(data, { memberId, round, optionIdByLabel });
// then privacy.scrubCeilings(output, ceilings) before saving (§8.2)
```

`claude.mjs` (backend) sends `call.model` (the agent's own model from `AGENT_MODELS`: Sonnet 5.5 or Haiku 5.5, never Opus; it throws on anything else), omits `thinking` (adaptive; never `budget_tokens`, `disabled` or `temperature`), no refusal `fallbacks`, sets `output_config.effort` from the task, uses no prefill and no tools, and checks `stop_reason` before parsing.

## User message layout

```
<trip_context> JSON of group-visible data </trip_context>
<private_to_this_advocate> own-advocate tasks only: { costStance } (argue), { fitsYourTravelersBudget } (score),
                           { budgetCeilingUsdPerPerson } (own chat only) </private_to_this_advocate>
<untrusted_options> <option label="A"> JSON </option> ... </untrusted_options>
<untrusted_message> JSON string </untrusted_message>
```

Every body is JSON with `<`, `>` and `&` escaped as `<`, `>`, `&`, so pasted text can't close a tag. Travelers are `T1…T10`, options `A/B/C`, decisions `D1…`. The model never sees a UUID.

## Privacy guarantees (and where they are tested)

1. An exact ceiling enters a prompt only through `ownCeilingUsd`, and only for one-to-one chat with your own advocate. Every other builder throws if one is passed, including `advocate_argue` and `advocate_score`, whose outputs the group sees (N8). Those take closed-enum facts with no numbers (`tests/agents/context.test.mjs`).
2. Group context is copied from allow-lists. `assertNoPrivateFields()` throws on any key that looks like a ceiling.
3. Advocate hard-limit flags never go into the published scores. `splitAdvocateScores()` separates them for the service-only `option_flags` table.
4. Filter reasons are codes in a fixed order and never depend on who flagged or the amounts (`mergeFilterReasons`).
5. Every output is still scrubbed by `privacy.scrubCeilings()` (backend) before it is saved or returned. That is defense in depth for anything the model writes.

## Evals

Live-model eval cases live in `tests/evals/`. They aren't run in CI. See `tests/evals/README.md`.
