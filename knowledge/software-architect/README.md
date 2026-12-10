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
- Netlify synchronous functions have short timeouts. Use one agent turn per request, or background functions plus Supabase Realtime.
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
