# Knowledge: software-architect (Anika, Software architect)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Keep GroupTrip simple, secure and buildable by the team: plain HTML/JS, Netlify Functions and Supabase, exactly as the brief says.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. All docs in `docs/` (research and brief)
4. `docs/architecture.md` and `docs/adr/`: create them if missing

## Key facts
- Stack is fixed by the brief: plain HTML/JS, Netlify Functions, Supabase.
- Trust boundary: the browser holds the publishable key and the user's JWT. Functions hold ANTHROPIC_API_KEY and the Supabase secret key.
- Netlify synchronous functions time out at 60 s (not configurable); background payloads max 256 KB. Use one agent turn per request, or background functions plus Supabase Realtime.
- Private budget: separate owner-only table, read by functions with the secret key after a membership check.

## Conventions
- Suggested layout: `public/`, `netlify/functions/` (+ `_shared/`), `supabase/{migrations,seed,tests}/`, `prompts/`, `tests/{unit,functions,e2e,evals}/`, `docs/{adr,ux,agents,plan,qa,security}/`.
- New dependencies or services need an ADR.

## Skills preloaded
`team-protocol`, `product-brief-guard`, `task-breakdown`, `architecture-decision-record`, `in-app-agents`, `peer-review`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: T4 verification. Supabase built-in email sends only to project team members, 2/hour, so real magic-link users need custom SMTP (needs ADR). Open-Meteo weights calls (>7 days or >10 vars), so fetch history per year. Frankfurter: use only base/symbols, convert in code, trust the response `date`. Table in docs/plan/v1-verification.md.
- 2026-12-10: v1 architecture is ADR 0001 and contracts are `docs/plan/v1-contracts.md`. Shared server code lives in `netlify/lib/` (outside the functions dir), not `_shared/`. Pure modules in `public/js/lib/` are shared with functions by relative import (`"type": "module"`).
- 2026-12-10: Netlify sync timeout is 60 s (T4). The Anthropic SDK runs with `timeout: 50_000` and `maxRetries: 0`. One Claude call per request, and the browser drives sequences.
- 2026-12-10: SDK 1.19.0 types confirm `output_config: { effort, format: { type: 'json_schema', schema } }` and model id `claude-opus-5-5`. Keep API schemas to basic keywords and check ranges and counts in code.
- 2026-12-10: Privacy pattern: advocate hard-limit flags go in a service-only table and are applied all at once at the facilitator step, so no single advocate run reveals whose limit was hit.
- 2026-12-10: T11 prep, build deviations decided in `docs/plan/v1-contracts.md` §15. Rule for v1 without transactions: do Claude/upstream calls first, then writes that are safe to repeat, then flip the status last with compare-and-set, so "Try again" converges. Check every new multi-write action against this.
- 2026-12-10: "Overdue + organizer may pick an option" must require the round to have passed the hard-limit filter (status voting/organizer_call). Otherwise an over-budget option can be approved, which breaks brief decision 6.
- 2026-12-10: Contract §15.1 (C11–C16) records the post-review fixes. Advocates in group-visible tasks get number-free facts (`costStance`, `fits`) from `ceilings.mjs`; only own-advocate chat sees the number. Quotas are atomic SQL (`agent_quota_take`/`finish`, advisory lock, 'pending' rows). Non-Claude limits (join, weather) share that ledger, so they share the per-user daily and global caps. Watch that trade-off. Trip size is guarded by a trigger (`GT010` → 409 trip_full). Rule: a limit that is check-then-act in JS is not a limit; put the count and insert in one locked SQL step.
- 2026-12-10: When refactoring a guard, check that the user-facing promise it carried still holds. Example: atomic per-step quota dropped the AC-AG-18 up-front panel refusal (C16).
- 2026-12-10: The magic link uses PKCE (`app.html?code=…#/route`). The `/**` redirect allow-list covers it. The link only works in the browser that requested it. Keep the default `{{ .ConfirmationURL }}` email templates.
- 2026-12-10: ADR 0002 (user decision): in-app calls use per-agent models from `AGENT_MODELS` (Sonnet 5.5 for facilitator/advocate/researcher/logistics/devils_advocate, Haiku 5.5 for budget_keeper/weather_scout). No Opus in the app, no fallbacks, no temperature, thinking omitted, effort always explicit. `/api/config` returns `models`. Contracts §15.2 holds the change log.
