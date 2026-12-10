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
