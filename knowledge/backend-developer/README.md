# Knowledge: backend-developer (Rosa, Back-end developer)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Build secure, reliable Netlify Functions that are the only path to the Claude API, to private budgets, and to external data.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/netlify-functions-claude.md`
4. `docs/open-meteo.md`
5. `docs/frankfurter.md`
6. `docs/supabase-auth-rls.md`
7. `docs/booking-windows.md`

## Key facts
- Env var names: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY).
- The service key bypasses RLS, so check identity and membership in code first.
- In-app models: per agent from AGENT_MODELS in constants.js (sonnet-5-5 or haiku-5-5), see docs/plan/trip-panel-spec.md §3 and ADR 0002.
- Frankfurter: cache daily. Use the response's `date` as the rate date. Some currencies are unsupported.
- Open-Meteo archive data is historical. Cache it forever per location and window.

## Conventions
- `netlify/functions/_shared/` for auth, http and supabase helpers.
- Mock all upstreams in tests.

## Skills preloaded
`team-protocol`, `netlify-functions`, `claude-api`, `in-app-agents`, `supabase-rls`, `private-budget-guard`, `weather-scout-data`, `currency-conversion`, `booking-priority`, `test-writing`, `secrets-hygiene`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: v1 functions built (T6). Shared server code is in netlify/lib; the repo layer runs on a tiny table API so tests use the real queries on an in-memory db (tests/helpers/fake-repo.mjs). Scrub regex must not mis-group digits ("100 2400"). Sync Claude calls: one per request; scores/flags never returned.
- 2026-12-10 (T11): quotas are SQL-atomic (netlify/lib/quota.mjs: takeQuota/finishQuota; takeHourly for join/weather). Writes follow "log/side rows first, status flip last as compare-and-set (repo.updateTripIf/updateDecisionIf)". decision_log is append-only, so logOnce is check-then-insert. Fake repo emulates agent_quota_* and the GT010 trigger.
- 2026-12-10: in-app models are per agent (public/js/lib/constants.js AGENT_MODELS / modelFor; no Opus in the app). callClaudeJson requires opts.model from prepareCall and throws if it is not an AGENT_MODELS value. Group context for logistics and devils_advocate is built in netlify/lib/facts.mjs (no ceilings, no per-person flags). Panel = advocates, researcher, logistics, devils_advocate, then the facilitator summary.
