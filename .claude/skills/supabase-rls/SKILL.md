---
name: supabase-rls
description: "GroupTrip Supabase conventions: migrations, row-level security on every table, policy patterns using (select auth.uid()), security-definer helpers, views with security_invoker, and testing policies per role. Use for any schema, policy or query work."
---

# Supabase RLS conventions

**Used by:** `database-engineer`, `backend-developer`, `security-reviewer`, `qa-tester`

Reference: `docs/supabase-auth-rls.md`.

- All schema changes are SQL migrations in `supabase/migrations/` (timestamped). Never click-ops schema in production.
- `alter table … enable row level security;` in the **same migration** that creates the table.
- Policies `to authenticated` by default. `anon` gets only `select` on demo rows (`using (is_demo)`).
- Use `(select auth.uid())` in policies (evaluated once per query).
- Membership checks go through `public.is_trip_member(trip_id)` (security definer, `set search_path = ''`, EXECUTE revoked from `public`/`anon`).
- Views: `with (security_invoker = on)`.
- Server code using the service/secret key **bypasses RLS**, so it must check the caller's identity and membership itself.
- Core tables (sketch): `trips`, `trip_members`, `charter_answers`, `traveler_private`, `charter_proposals`, `votes`, `decisions`, `options`, `option_scores`, `decision_log`, `fx_rates`, `weather_cache`, `demo_*` or `is_demo` flags.

**Testing policies** (`supabase/tests/`): for each table, test as anon, as the owner, as another member, and as a non-member. Check `select`/`insert`/`update`/`delete` results against the expected allow or deny. Denied reads should return zero rows, not errors.
