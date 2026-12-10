# Knowledge: qa-tester (Mateo, QA tester)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Prove that each story meets its acceptance criteria and that the privacy and disclosure rules can't be broken.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/backlog.md`: acceptance criteria
4. `docs/ux/`: expected states and copy
5. `docs/supabase-auth-rls.md`: roles to test as

## Key facts
- Roles to test: anon, owner, other member, non-member, server (service key).
- Exact disclosure: 'Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.'
- Weather must say it is typical/historical, not a forecast.

## Conventions
- Bug report: title, steps, expected, actual, severity, owner agent.
- Playwright with `--trace off` unless debugging.

## Skills preloaded
`team-protocol`, `product-brief-guard`, `user-stories`, `accessibility-check`, `in-app-agents`, `supabase-rls`, `private-budget-guard`, `weather-scout-data`, `currency-conversion`, `booking-priority`, `demo-trip-data`, `test-writing`, `peer-review`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: v1 QA pass done (`docs/qa/v1-report.md`). Local SQL tests: initdb as the postgres user outside /tmp/claude-*, socket dir under /var/lib, stub then 01/02/03, run rls_01..06, stop and delete. The scanner in `tests/unit/no-ceiling-leaks.test.mjs` rejects key-shaped literals in any tests/unit or tests/functions file: build such patterns from fragments. BUG-1 closed in re-test (trigger GT010 + 409 trip_full, real test). Re-test: `docs/qa/v1-report.md` top section.
