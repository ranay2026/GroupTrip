# v1 build plan

Owner: orchestrator (Juniper) · Date: 2026-12-10 · Source request: build-log Entry 3

Goal: a small, reliable v1 of the app in `docs/product-brief.md`. Anything that puts reliability at risk goes to `docs/plan/v2-list.md`.

## Waves (run each wave's tasks in parallel)

| Wave | Tasks | Waits for |
|---|---|---|
| A | T1 | none |
| B | T2, T3, T4 | T1 |
| C | T5, T6, T7, T8 | T3 (T8 also needs T2) |
| D | T9, T10 | Wave C |
| E | T11 (fixes), then re-check by T9/T10 | D, only if there are blocking findings |
| F | T12, T13 | E |

## Tasks

| # | Task | Owner agent | Depends on | Inputs | Output | Acceptance criteria |
|---|---|---|---|---|---|---|
| T1 | v1 requirements, stories, acceptance criteria and v2 list | product-manager | none | brief, booking-windows.md, group-trip-planning.md, user request (Entry 3) | `docs/plan/v1-requirements.md`, `docs/plan/v2-list.md` | Covers every item the user listed: magic link; create trip and invite; Phase 1 (preferences → advocates → facilitator 2–3 shapes → vote → lock with commitment deadline); Phase 2 (paste 2–3 options, hard-limit filter, advocate scores, score table with who compromises, approve/veto, decision log, decide-by dates and priority order); Weather Scout; Budget Keeper and exact disclosure; private ceilings; agents page with name, role and model, chat, and "whole panel" mode; public demo with chat limits; Resources page in the footer. Numbered, testable acceptance criteria (AC IDs). |
| T2 | Flows, wireframes, copy, accessibility | ux-designer | T1 | v1-requirements.md, `ux-flows`, `accessibility-check` | `docs/design/v1-ux.md` | One screen spec per page, with empty, loading, error and demo read-only states. Exact disclosure copy. Budget ceiling shown only to its owner. |
| T3 | Architecture, API contracts, SQL setup design | software-architect | T1 | brief, v1-requirements, netlify-functions-claude.md, supabase-auth-rls.md, `claude-api` skill | `docs/adr/0001-v1-architecture.md`, `docs/plan/v1-contracts.md` | Plain HTML/JS with no build step. Few functions (`/api/config`, `/api/agent` router, data functions as needed). Every table, RLS rule and endpoint contract written out, including request/response JSON. One Claude call per request. "Whole panel" runs as client-driven sequential calls with the facilitator last. The SQL file list is fixed (`supabase/setup/01_schema.sql`, `02_policies.sql`, `03_demo_seed.sql`). The demo chat cap design is decided. |
| T4 | Verify every ⚠️ item in docs/ (WebSearch, official sources only) and fix the docs | software-architect (a separate call from T3) | T1 | open-meteo.md, frankfurter.md, supabase-auth-rls.md, netlify-functions-claude.md, weather-scout-data skill | Updated docs. A verified/corrected/unverified table at `docs/plan/v1-verification.md` | Every ⚠️ is resolved (✅ verified with source URL, corrected, or marked "unverified" with a code fallback named). No attempts to reach hosts the network policy blocks. |
| T5 | SQL setup files, RLS, private budget table, rate cache, demo seed, demo chat quota | database-engineer | T3 | v1-contracts, supabase-rls, demo-trip-data, private-budget-guard | `supabase/setup/01..03*.sql`, `supabase/tests/` | Paste-able in order. Idempotent where reasonable. RLS on every table. The ceiling table is owner-only. The demo is select-only. Fictional demo travelers with pre-seeded agent results. |
| T6 | Netlify Functions: config, agent router, weather, currency, trips/decisions | backend-developer | T3 | v1-contracts, netlify-functions, claude-api, weather-scout-data, currency-conversion, booking-priority | `netlify/functions/*.mjs`, `package.json`, `tests/functions/*.test.mjs` | JWT and membership check on every non-demo call. Keys come only from `process.env`. Upstream calls are mocked in tests. Tolerant fallbacks for unverified items (`cloud_cover_mean` → hourly average; Frankfurter `date` field used as-is). Demo chat is capped server-side. `node --test` passes. |
| T7 | In-app agent prompts, JSON schemas, scoring and compromise logic, evals | ai-agent-engineer | T3 | in-app-agents, claude-api, private-budget-guard | `netlify/functions/lib/agents/*` (per contract), `tests/agents/*` | Model `claude-opus-5-5`, adaptive thinking, explicit effort, JSON schema output, refusal check. Pasted options are delimited as data. No ceiling values in output meant for other travelers. |
| T8 | Front end: all pages, auth, demo, agents page, Resources page and footer | frontend-developer | T2, T3 | v1-ux, v1-contracts, vanilla-frontend, accessibility-check | `public/**` | No innerHTML with untrusted data. Config comes from `/api/config`. Demo works logged out. Disclosure sentence appears next to every converted price. |
| T9 | Test every acceptance criterion (unit, function, RLS SQL review, optional Playwright with stubs) | qa-tester | Wave C | v1-requirements, all code | `tests/**`, `docs/qa/v1-report.md` | Pass/fail per AC ID. Bugs listed as blocking or non-blocking. |
| T10 | Security and privacy audit, browser leak check, secrets scan | security-reviewer | Wave C | security-audit, private-budget-guard, secrets-hygiene | `docs/security/2026-12-10-v1-audit.md` | No keys, ceilings or personal data can reach the browser or the repo. Anonymous users can't trigger uncapped Claude calls. CSP set. |
| T11 | Fix blocking findings | owning developer(s) | T9, T10 | the reports | code fixes | Fixes re-checked by T9 and T10 |
| T12 | `netlify.toml` (publish, functions, `/api/*` redirects, CSP headers), `.env.example`, CI scan | devops-engineer | T11 | netlify-deploy | `netlify.toml`, `.env.example` | Names only, no values |
| T13 | README deploy guide for non-developers, build-log Entry 3, docs index | technical-writer | T12 | everything | `README.md`, `docs/build-log.md`, `docs/README.md` | Guide covers creating the Supabase project, running the SQL files in order, auth URL settings and the SMTP note, connecting Netlify to GitHub, and the env var names. Entry 3 quotes the prompt verbatim and reports real test results and unverified items. |

## Risks / unknowns
- Netlify sync function timeout (60 s, verified) → one Claude call per request. Whole panel runs as client-driven calls.
- Unverified upstream details (Open-Meteo variable names, Frankfurter weekend behaviour) → tolerant code plus mocked tests.
- No live Claude, Supabase, Open-Meteo or Frankfurter calls are possible in this container. The first real end-to-end check happens after the user deploys.
- Supabase's built-in email is heavily rate-limited. Real use needs custom SMTP (user action).
- Cost abuse on demo chat → server-side per-IP and global daily caps, or canned replies.
