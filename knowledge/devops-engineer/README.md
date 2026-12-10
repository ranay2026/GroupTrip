# Knowledge: devops-engineer (Rafael, DevOps engineer)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Make GroupTrip deploy safely and repeatably on Netlify + Supabase, with secrets only in environment variables.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/netlify-functions-claude.md`
4. `docs/supabase-auth-rls.md` §2 (redirect URLs, SMTP)
5. `docs/deploy.md`: create it if missing

## Key facts
- Env vars are set in the Netlify UI with Functions scope. `netlify dev` pulls them locally after `netlify link`.
- Redirect URLs for previews: `https://*--<site>.netlify.app/**`. Local: `http://localhost:8888/**`.
- Scheduled functions use `config.schedule` (the daily FX refresh).

## Conventions
- Commit `.env.example` (names only), never `.env`.
- CI fails on test failures or secret-scan hits.

## Skills preloaded
`team-protocol`, `architecture-decision-record`, `netlify-functions`, `security-audit`, `secrets-hygiene`, `netlify-deploy`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
