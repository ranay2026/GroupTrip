# Database policy tests

These are plain SQL tests for the row level security (RLS) policies, helper
functions and constraints in `supabase/setup/`. They need no tools beyond the
Supabase SQL editor.

## What is covered

| File | Covers |
|---|---|
| `rls_01_traveler_private.sql` | The private budget ceiling. Owner reads and writes only their own row. Another member, a non-member, a removed member and anon get zero rows or "permission denied". No delete. Range checks. Locked trips block writes. The service role reads all. |
| `rls_02_demo_and_service_only.sql` | Anon reads the demo trip (and only the demo trip). Nobody writes demo rows. Demo invite codes, profiles, chat and ceilings stay closed. `trip_tallies` (counts only, null for outsiders). Every service-only table is closed to anon and authenticated. Every public table has RLS on. If `03_demo_seed.sql` is loaded, also checks the real seed. |
| `rls_03_trips_members_charter.sql` | Trips, members, invites, profiles, charter answers (own-row writes, enum and range checks, frozen after the lock), shape ballots hidden while voting is open, chat is private. |
| `rls_04_decisions.sql` | Decisions, options, compromises, unpublished agent outputs hidden, decision votes hidden until the round closes, one veto per member, one active decision at a time, `decision_log` append-only (even for the service role) while a trip delete still cascades. |
| `rls_05_demo_chat_take.sql` | The demo chat quota: service role only, per-visitor cap, global cap, global reported first, denied calls do not count, rows older than yesterday expire, bad bucket names refused. |
| `rls_06_demo_seed_leak_scan.sql` | Reads everything anon can read from the loaded demo seed and fails if any demo ceiling number, non-example email or whose-limit sentence appears. Needs `03_demo_seed.sql` (skips with a notice if it is not loaded). |
| `rls_07_agent_quota_and_trip_cap.sql` | `agent_quota_take` / `agent_quota_finish` (service role only, hourly/daily/global caps, pending rows count, null or negative caps raise, stale pending handling) and the 10-active-member trip guard (SQLSTATE `GT010`). |

Every table has an allowed and a denied test across the roles anon, owner,
other member and non-member (plus a removed member and the service role where
it matters).

## How to run (Supabase SQL editor)

1. Run `supabase/setup/01_schema.sql`, then `02_policies.sql`, then (optional)
   `03_demo_seed.sql`.
2. Open each `rls_0*.sql` file, paste it into the SQL editor and press Run
   (as the default `postgres` role).
3. Pass: no error, and the notices say `ok ...` for every check. Fail: the run
   stops with an error starting `FAIL [label]` that names the check.

Each file is self-contained. It builds its own invented fixture (users with
`@example.com` addresses, a test trip, a test demo trip), runs the checks inside
a single transaction and ends with `ROLLBACK`, so nothing is left behind and real
data is never touched. The editor shows a row for every check; the notices (the
"Messages" tab) hold the readable `ok` lines.

How roles are simulated: `set local role anon | authenticated | service_role`
plus `request.jwt.claims` set to a fake token body, which is how Supabase's API
layer does it. `auth.uid()` reads that claim.

Denied reads: a table the role may select from but has no policy for returns
zero rows. A table with no grant at all (the service-only tables, and
`traveler_private` for anon) fails with "permission denied". Both count as
denied, and `expect_none` accepts either.

## Run locally (optional, for developers)

Any local PostgreSQL 15 or newer works. The `local/00_supabase_stub.sql` file
creates the roles and the tiny parts of Supabase the SQL needs (`auth.users`,
`auth.uid()`). **Never run the stub on a real Supabase project.**

```bash
createdb grouptrip_test
psql -d grouptrip_test -v ON_ERROR_STOP=1 -f supabase/tests/local/00_supabase_stub.sql
for f in 01_schema 02_policies 03_demo_seed; do
  psql -d grouptrip_test -v ON_ERROR_STOP=1 -f supabase/setup/$f.sql
done
for f in supabase/tests/rls_0*.sql; do
  psql -d grouptrip_test -v ON_ERROR_STOP=1 -q -f "$f" || echo "FAILED: $f"
done
```

Drop `-q` to also see the `NOTICE: ok ...` line for each check. When you add a table or a policy, add an allowed test and a denied
test to the matching file, in the same change.
