# 0001. v1 architecture: static pages, a handful of Netlify Functions, Supabase with RLS
Date: 2026-12-10 · Status: accepted (within the brief; no new services or frameworks). Amended by [0002](0002-in-app-models-per-agent.md) for the model only: in-app calls use each trip agent's model, not Opus 5.5.

## Context
The brief fixes the stack: plain HTML/JS, Netlify Functions for every Claude call, and Supabase for data and magic-link login. v1 must be small and reliable. Four developers will build it in parallel from one contract (`docs/plan/v1-contracts.md`). Verified constraints (T4, `docs/plan/v1-verification.md`): a Netlify synchronous function has a **60 s** limit that can't be changed. Background functions accept only 256 KB payloads. No live upstream is reachable from the build container, so every upstream must be mockable.

## Options considered
| Option | Costs | Buys |
|---|---|---|
| A. Browser reads through supabase-js under RLS. Browser writes only its own private rows. All shared state changes go through one `/api/trip` action function using the service key. | Function code must re-check membership and role, because the service key bypasses RLS. | One place for business rules, in JS, unit-testable with mocks. RLS stays the main read wall. Very few write policies to get wrong. |
| B. Everything through supabase-js plus many security-definer SQL RPCs | State-machine logic lives in SQL, which is harder to test with `node --test`. A larger SQL attack surface. | No function hop for writes. |
| C. A server "snapshot" API for all reads (service key) | Every read becomes a privacy-sensitive code path. The demo needs a separate path. | Simple client. |
| D. Background functions and Realtime for agent runs | New moving parts, plus polling or subscription logic. | Long agent runs. |

## Decision
- **Option A.** Reads go through supabase-js and RLS. The browser writes only `charter_answers` and `traveler_private` directly, and only its own rows. Every other write goes through `/api/trip`.
- **Seven function files:** `config`, `trip`, `agent`, `weather`, `fx`, `fx-refresh` (scheduled), `demo-chat`. Shared code lives in `netlify/lib/`, **outside** the functions directory, so Netlify can never expose it as an endpoint. It is imported by relative path and bundled by esbuild.
- **One Claude call per request.** Multi-agent flows (run advocates, compare, whole panel) are sequences of requests driven by the browser, with the facilitator last. The SDK runs with `timeout: 50_000` and `maxRetries: 0`, so a request finishes before the 60 s wall. The user's Retry button is the retry.
- **The model writes words. Code does the arithmetic.** Code handles the hard-limit price filter, score totals, the recommendation pick, the compromise list, decide-by dates, weather statistics and currency conversion. Weather Scout and Budget Keeper results are computed by code. Only chat with those two uses Claude.
- **Front end:** multi-page shells (`index.html`, `app.html` with hash routes, `demo.html`, `resources.html`) using ES modules and no build step. supabase-js is a **vendored, version-pinned UMD file** (`public/vendor/supabase.js`, copied from the pinned npm package), so CSP can be `script-src 'self'` and there is no runtime CDN dependency.
- **Pure modules shared by browser and server** (money and disclosure, decide-by math, limits, constants) live in `public/js/lib/` and are imported by functions through relative paths. `package.json` sets `"type": "module"`.
- **Dependencies:** `@anthropic-ai/sdk` and `@supabase/supabase-js`, pinned to exact versions. No zod (validators are written by hand). Dev dependencies: none. Tests use `node --test`.

## Consequences
- Good: few moving parts, nothing runs longer than one model turn, privacy logic sits in a small set of server modules, and everything can be tested offline with injected dependencies.
- Bad: the browser drives multi-step runs, so a closed tab stops a run partway. Results already saved stay, and the organizer resumes with "Continue". The vendored supabase-js file must be re-copied whenever the pinned version changes (a unit test compares it to `node_modules`). Opus 5.5 latency against the 60 s wall is unmeasured. The knob is `effort` per task, in one file.
- Follow-ups: devops sets CSP and `netlify.toml` per the contract (§10). The first real latency check happens after deploy. Custom SMTP needs its own ADR approved by the user (T4 risk R1). Background functions, Realtime, streaming and prompt caching are in `docs/plan/v2-list.md`.

## Brief check
1 ✅ plain HTML/JS, no build · 2 ✅ every Claude call is in functions, and the key is only in env · 3 ✅ Supabase and magic link · 4–7 ✅ flows are mapped in the contract · 8 ✅ archive endpoint only · 9 ✅ Frankfurter, daily cache, exact disclosure · 10 ✅ owner-only `traveler_private`, read only by server code · 11 ✅ anon select-only demo · 12 ✅ RLS on every table, fake seed data. No conflicts.
