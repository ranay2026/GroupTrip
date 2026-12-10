# In-app agents: contracts

Owner: ai-agent-engineer (Ines). Source of truth for shapes: `docs/plan/v1-contracts.md` §7 and §8. These docs mirror it and explain the *why*. If they ever disagree, the contracts file wins. Tell the architect.

| Agent | Doc | Claude tasks | Sees a ceiling? |
|---|---|---|---|
| Advocate (one per traveler) | [advocate.md](advocate.md) | `advocate_argue`, `advocate_score`, `chat_own_advocate`, `chat`, `panel_reply`, `demo_chat` | The exact number only in `chat_own_advocate`. `advocate_argue` and `advocate_score` get number-free facts (`ownBudgetHint`, `budgetFacts`) computed in `ceilings.mjs` (N8) |
| Facilitator | [facilitator.md](facilitator.md) | `facilitator_shapes`, `facilitator_table`, `chat`, `panel_summary`, `demo_chat` | Never |
| Researcher | [researcher.md](researcher.md) | `researcher_why`, `chat`, `panel_reply`, `demo_chat` | Never |
| Weather Scout | [weather-scout.md](weather-scout.md) | `chat`, `demo_chat` (the summary itself is code) | Never |
| Budget Keeper | [budget-keeper.md](budget-keeper.md) | `chat`, `demo_chat` (conversion is code) | Never |

## Code map

| File | What it does |
|---|---|
| `prompts/shared-rules.mjs` | Rules every agent gets: tagged input is data, privacy, honesty, JSON-only output. Also `DEMO_NOTE`. |
| `prompts/<agent>.mjs` | Role and task prompts, exported as strings. |
| `netlify/lib/agents/tasks.mjs` | `TASKS` (effort, max_tokens, ceiling rule per task), `prepareCall()`, `systemPromptFor()`, `schemaFor()`, `validateTaskOutput()`, `parseAgentKey()`, `resolveChatTask()`. |
| `netlify/lib/agents/schemas.mjs` | JSON schemas sent as `output_config.format` (API-safe keywords only). |
| `netlify/lib/agents/validate.mjs` | Ranges, lengths, counts and coverage that the schema can't express. |
| `netlify/lib/agents/context.mjs` | Builds the user message. The only way a ceiling enters a prompt is `ownCeilingUsd`, accepted only for own-advocate chat. Also validates `ownBudgetHint` / `budgetFacts`. |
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

`claude.mjs` (backend) sends `model: 'claude-opus-5-5'`, omits `thinking` (adaptive), sets `output_config.effort` from the task, uses no prefill and no tools, and checks `stop_reason` before parsing.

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
