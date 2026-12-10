# Knowledge: frontend-developer (Dante, Front-end developer)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Build an accessible, fast, framework-free front end that faithfully implements the UX specs and never exposes private data.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/ux/`: specs to implement
4. `docs/architecture.md`: API contracts
5. `docs/supabase-auth-rls.md` §2: magic-link client flow

## Key facts
- Magic link: `supabase.auth.signInWithOtp({ email, options: { emailRedirectTo } })`. Handle the session with `onAuthStateChange`. One request per 60 s per email.
- Calls to `/api/*` send `Authorization: Bearer <session.access_token>`.
- The demo page works logged out and is read-only.

## Conventions
- No framework, no build step, ES modules.
- `textContent`, never `innerHTML` with untrusted data.

## Skills preloaded
`team-protocol`, `ux-flows`, `accessibility-check`, `vanilla-frontend`, `private-budget-guard`, `currency-conversion`, `demo-trip-data`, `test-writing`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: v1 front end built. supabase-js UMD is a classic script (window.supabase), so getSupabase() is async. PKCE flow keeps the #/route after the magic link (?code=). Unpublished advocate_scores are unreadable, so compare resume asks facilitator_table first and re-runs only advocates the server lists as missing. Only data.js may name the ceiling table (tested). Smoke: node tests/e2e/frontend-smoke.mjs.
