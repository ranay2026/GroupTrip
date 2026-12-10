---
name: test-writing
description: "GroupTrip testing strategy and conventions: unit tests for pure logic, function tests with mocked upstreams, RLS policy tests per role, end-to-end browser tests, and LLM eval cases. Use when adding or reviewing tests."
---

# Test writing

**Used by:** `qa-tester`, `frontend-developer`, `backend-developer`, `database-engineer`

| Layer | Tool | Location |
|---|---|---|
| Pure JS (formatting, date math, stats) | `node --test` | `tests/unit/` |
| Netlify Functions | `node --test`, with Claude, Supabase, Open-Meteo and Frankfurter mocked | `tests/functions/` |
| RLS policies | SQL tests run against a local or branch Supabase (pgTAP or plain SQL asserts) | `supabase/tests/` |
| End to end | Playwright (`--trace off` unless debugging) against `netlify dev` | `tests/e2e/` |
| In-app agent behavior | Eval cases: input fixture → expected properties (no budget leak, neutrality, schema valid) | `tests/evals/` |

Rules:
- Fake data only. No real emails. Use `@example.com`.
- Never call paid or rate-limited APIs in unit or function tests. Mock them.
- Every bug fix gets a regression test.
- Must-have tests: private budget not visible to other members; demo read-only for anon; disclosure present with converted prices; weather labelled "not a forecast"; hard-limit options filtered before scoring; decide-by date math.
- Report: command run, pass/fail counts, failures with the reason.
