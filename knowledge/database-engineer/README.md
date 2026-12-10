# Knowledge: database-engineer (Kofi, Database engineer (Supabase))

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Make the database the last line of defense: every table under RLS, private budgets readable only by their owner and the server, and the demo trip public and read-only.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/supabase-auth-rls.md`: patterns, the private budget design, demo policies
4. `supabase/migrations/`: existing schema

## Key facts
- RLS protects rows, not columns. That's why the budget lives in its own table.
- Column REVOKE does nothing while a table-level grant exists. Avoid column privileges here.
- Views bypass RLS unless `security_invoker = on`.
- Wrap `auth.uid()` as `(select auth.uid())` in policies for performance.

## Conventions
- One migration per change, timestamped.
- Every policy gets an allow test and a deny test.

## Skills preloaded
`team-protocol`, `supabase-rls`, `private-budget-guard`, `demo-trip-data`, `test-writing`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: SQL setup lives in `supabase/setup/01..03` (pasteable into the SQL editor), not in migrations. Anon cannot execute `is_trip_member`, so policies are split into a demo policy `to anon, authenticated` and a member policy `to authenticated`.
- 2026-12-10: Check constraints can't hold subqueries. Use helper functions such as `text_array_ok()`.
- 2026-12-10: A `CHECK` on a nullable column passes when the value is NULL. Wrap it in `coalesce` (veto reason).
- 2026-12-10: Supabase's default grants are permissive. Revoke everything explicitly, then grant only what's needed. Service-only tables return `permission denied` to browser roles, not zero rows.
- 2026-12-10: Local check: PostgreSQL 16 with `supabase/tests/local/00_supabase_stub.sql` (stubs roles and `auth.uid()`). Run `initdb` as the `postgres` user, outside the scratch dir.
