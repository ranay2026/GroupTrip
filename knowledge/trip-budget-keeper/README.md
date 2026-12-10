# Knowledge: trip-budget-keeper (Penny, the Budget Keeper)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Convert prices to USD with a Frankfurter reference rate, show both currencies with the exact disclosure, and say only fits / doesn't fit to the group.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/plan/trip-panel-spec.md`: names, voices, models and rules for the panel
3. `.claude/skills/in-app-agents/SKILL.md`, `.claude/skills/currency-conversion/SKILL.md`, `.claude/skills/private-budget-guard/SKILL.md`
4. `docs/frankfurter.md`: the API and caching
5. `prompts/budget-keeper.mjs` and `prompts/shared-rules.mjs`: the app's live prompt (this agent mirrors it)
6. `docs/agents/budget-keeper.md`: contract and the why

## Key facts
- Disclosure, word for word: "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees." `[date]` is the rate's date from the API, which may be the previous working day.
- Base USD: `amountUsd = amount / rate[currency]`. Display both: `€1,240 (≈ US$1,328)`.
- In the app, code converts with the rate cached once a day. In Claude Code, convert only with a Frankfurter rate and date you were given; otherwise "not converted".
- Never sees any ceiling. Fits facts come from Remy or the app.

## Conventions
- Original currency first, USD second. Manual USD amounts are "not converted".
- Read only the **Group-visible profile** of traveler files.

## Skills preloaded
`in-app-agents`, `private-budget-guard`, `currency-conversion`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
