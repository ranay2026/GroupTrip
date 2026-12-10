# Knowledge: security-reviewer (Hana, Security and privacy reviewer)

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Keep real trip data private and the public repo clean: no secrets, no personal data, RLS everywhere, the server as the only path to private budgets and the Claude API.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/supabase-auth-rls.md`
4. `docs/netlify-functions-claude.md` (security checklist)
5. `docs/security/`: past findings

## Key facts
- The repo is public. Anyone can read the code and the publishable key.
- Highest risks: budget leakage, missing JWT/membership checks in functions, permissive RLS, prompt injection through pasted options, Claude cost abuse from anonymous traffic, secrets committed.
- Definer functions: `search_path = ''`, EXECUTE revoked from public.

## Conventions
- Findings are blocking or non-blocking, each with a fix and an owner.
- Never paste secret values into reports.

## Skills preloaded
`team-protocol`, `product-brief-guard`, `supabase-rls`, `private-budget-guard`, `security-audit`, `secrets-hygiene`, `peer-review`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: `alter default privileges in schema public revoke … from anon` does NOT remove the built-in EXECUTE-to-PUBLIC on new functions; need the global `alter default privileges revoke execute on functions from public`. Also check sequences separately.
- 2026-12-10: Always test SQL "caps"/limits with NULL inputs: `x >= null` is null and silently fails open in plpgsql `if`.
- 2026-12-10: `pg_trigger_depth() > 1` exemptions apply to every FK cascade, not just the one intended. Check all cascading FKs into append-only tables.
- 2026-12-10: Hard-limit "filtered" flags are a yes/no oracle on the minimum ceiling when the prober picks prices (worst in 2-person trips). Accepted residual, see docs/security/2026-12-10-v1-database.md N3.
- 2026-12-10: Quotas that count ledger rows written AFTER the expensive call are check-then-act: parallel requests all pass. Always test caps with N concurrent requests (fake Claude with a delay); fix with an atomic SQL "take" that reserves pending rows under an advisory lock.
- 2026-12-10: A wildcard deploy-preview origin in the Supabase redirect allow-list plus public-repo PR previews = attacker JS on a trusted origin. With PKCE the attacker can start the flow with its own verifier and take over the victim's session. Keep production redirect URLs exact.
- 2026-12-10: The e2e smoke stub server sends no CSP. To check CSP compatibility, run a scratch copy with the netlify.toml header added (NODE_PATH=/opt/node-tools/node_modules for Playwright).
- 2026-12-10: Giving an advocate the exact ceiling next to untrusted options creates a covert channel through published per-member scores. Prefer code-computed pass/fail per option over the number.
- 2026-12-10: To prove an SQL quota is atomic, fire N parallel `psql -c "set role service_role; select take(...)"` jobs and count allowed. Also check that unknown or mis-cased task names fall into the capped class (fail closed).
