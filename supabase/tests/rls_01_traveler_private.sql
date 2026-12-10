-- =====================================================================
-- GroupTrip RLS test rls_01_traveler_private.sql
-- Tests: the private budget ceiling table (traveler_private): owner and server only.
--
-- Run AFTER 01_schema.sql and 02_policies.sql (03_demo_seed.sql is optional).
-- Paste the whole file into the Supabase SQL editor and press Run, as the default
-- "postgres" role. Everything happens inside one transaction that ends with
-- ROLLBACK, so nothing is saved (no test users or trips are left behind).
-- Roles are simulated with "set local role" + "request.jwt.claims", the same way
-- the Supabase API does. All names and emails are invented (@example.com).
--
-- PASS: the script finishes and the notices say "ok ..." with no error.
-- FAIL: it stops with an error that starts with "FAIL [label]".
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- Test helpers (live in a throwaway schema; the final ROLLBACK removes everything)
-- ---------------------------------------------------------------------
create schema rls_test;
grant usage on schema rls_test to public;

create function rls_test.expect_count(label text, q text, expected int) returns void
language plpgsql as $f$
declare n int;
begin
  execute 'select count(*) from (' || q || ') x' into n;
  if n is distinct from expected then
    raise exception 'FAIL [%]: expected % row(s), got %', label, expected, n;
  end if;
  raise notice 'ok   %', label;
end $f$;

-- Zero rows OR "permission denied": both mean the caller is locked out.
create function rls_test.expect_none(label text, q text) returns void
language plpgsql as $f$
declare n int;
begin
  begin
    execute 'select count(*) from (' || q || ') x' into n;
  exception when insufficient_privilege then
    raise notice 'ok   % (permission denied)', label;
    return;
  end;
  if n <> 0 then
    raise exception 'FAIL [%]: expected 0 rows, got %', label, n;
  end if;
  raise notice 'ok   % (0 rows)', label;
end $f$;

create function rls_test.expect_value(label text, q text, expected text) returns void
language plpgsql as $f$
declare v text;
begin
  execute q into v;
  if v is distinct from expected then
    raise exception 'FAIL [%]: expected %, got %', label, expected, v;
  end if;
  raise notice 'ok   %', label;
end $f$;

create function rls_test.expect_affected(label text, q text, expected int) returns void
language plpgsql as $f$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  if n <> expected then
    raise exception 'FAIL [%]: expected % row(s) changed, got %', label, expected, n;
  end if;
  raise notice 'ok   %', label;
end $f$;

-- The statement must fail with "permission denied" or an RLS violation (42501).
create function rls_test.expect_denied(label text, q text) returns void
language plpgsql as $f$
begin
  begin
    execute q;
  exception when insufficient_privilege then
    raise notice 'ok   % (denied)', label;
    return;
  end;
  raise exception 'FAIL [%]: statement was allowed', label;
end $f$;

-- The statement must fail with one of the given SQLSTATE codes.
create function rls_test.expect_error(label text, q text, states text[]) returns void
language plpgsql as $f$
begin
  begin
    execute q;
  exception when others then
    if sqlstate = any (states) then
      raise notice 'ok   % (error %)', label, sqlstate;
      return;
    end if;
    raise exception 'FAIL [%]: failed with % (%), expected one of %', label, sqlstate, sqlerrm, states;
  end;
  raise exception 'FAIL [%]: statement should have failed', label;
end $f$;

-- Functions created after setup are not executable by default (see 01_schema.sql, section 4)
grant execute on all functions in schema rls_test to public;

-- ---------------------------------------------------------------------
-- Fixture (all invented; created as the admin role, so RLS does not apply to it)
--   users:  u1 owner/organizer, u2 member, u3 NOT a member, u4 removed member, u5 member without answers
--   trip T (real, status 'voting'), demo trip DT (is_demo = true, one fictional member, no user)
-- ---------------------------------------------------------------------
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'owner@example.com'),
  ('10000000-0000-4000-8000-000000000002', 'member@example.com'),
  ('10000000-0000-4000-8000-000000000003', 'outsider@example.com'),
  ('10000000-0000-4000-8000-000000000004', 'removed@example.com'),
  ('10000000-0000-4000-8000-000000000005', 'newcomer@example.com');

insert into public.profiles (user_id, display_name) values
  ('10000000-0000-4000-8000-000000000001', 'Test Owner'),
  ('10000000-0000-4000-8000-000000000002', 'Test Member');

insert into public.trips (id, name, is_demo, charter_status, commitment_deadline) values
  ('20000000-0000-4000-8000-000000000001', 'Test trip', false, 'voting', null),
  ('20000000-0000-4000-8000-0000000000d1', 'Test demo trip', true, 'locked', '2099-01-01');

insert into public.trip_members (id, trip_id, user_id, display_name, role, removed_at) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Test Owner',   'organizer', null),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Test Member',  'traveler',  null),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'Test Removed', 'traveler',  now()),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'Test Newcomer','traveler',  null),
  ('30000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', null, 'Test Demo Traveler', 'organizer', null);
update public.trips set organizer_member_id = '30000000-0000-4000-8000-000000000001' where id = '20000000-0000-4000-8000-000000000001';

insert into public.trip_invites (trip_id, code) values
  ('20000000-0000-4000-8000-000000000001', 'ABCD2345'),
  ('20000000-0000-4000-8000-0000000000d1', 'EFGH6789');

insert into public.charter_answers
  (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band, non_negotiables) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'one_base', 6, 8, 7, 10, 'mid_range', array['None']),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'one_base', 6, 8, 7, 10, 'mid_range', array['None']),
  ('30000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', null, 'one_base', 6, 8, 7, 10, 'mid_range', array['None']);

-- Distinct ceilings so a leak is easy to spot: owner 1111, member 2222, demo traveler 4444
insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1111),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 2222),
  ('30000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', null, 4444);

insert into public.agent_outputs (id, trip_id, member_id, kind, output, published, model) values
  ('70000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'advocate_argument', '{"argument":"published"}', true,  'seed'),
  ('70000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-0000000000d1', 'advocate_argument', '{"argument":"published"}', true,  'seed');

insert into public.charter_shapes
  (id, trip_id, position, title, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band) values
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1, 'Shape one', 'one_base', 6, 8, 7, 10, 'mid_range'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 2, 'Shape two', 'one_base', 6, 8, 7, 10, 'mid_range'),
  ('40000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', 1, 'Demo shape', 'one_base', 6, 8, 7, 10, 'mid_range');

insert into public.shape_votes (trip_id, member_id, shape_ids) values
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', array['40000000-0000-4000-8000-000000000001']::uuid[]),
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', array['40000000-0000-4000-8000-000000000002']::uuid[]),
  ('20000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-0000000000d1', array['40000000-0000-4000-8000-0000000000d1']::uuid[]);

insert into public.commitments (trip_id, member_id, status) values
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'in'),
  ('20000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-0000000000d1', 'in');

-- Decision on T is open for voting; the demo decision is approved
insert into public.decisions (id, trip_id, type, title, priority, decide_by, status, round) values
  ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'hotel', 'Hotel', 1, '2099-01-01', 'voting',   1),
  ('50000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', 'hotel', 'Hotel', 1, '2099-01-01', 'approved', 1);

insert into public.agent_outputs (id, trip_id, decision_id, round, member_id, kind, output, published, model) values
  ('70000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 1, '30000000-0000-4000-8000-000000000001', 'advocate_scores', '{"scores":"hidden until published"}', false, 'seed'),
  ('70000000-0000-4000-8000-0000000000d2', '20000000-0000-4000-8000-0000000000d1', '50000000-0000-4000-8000-0000000000d1', 1, '30000000-0000-4000-8000-0000000000d1', 'advocate_scores', '{"scores":"hidden until published"}', false, 'seed');

insert into public.options (id, decision_id, trip_id, round, label, title, price_amount, price_currency, price_basis) values
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1, 'A', 'Option A', 100, 'USD', 'per_person'),
  ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1, 'B', 'Option B', 200, 'USD', 'per_person'),
  ('60000000-0000-4000-8000-0000000000d1', '50000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', 1, 'A', 'Demo option', 100, 'USD', 'per_person');

insert into public.option_flags (decision_id, round, option_id, member_id, codes) values
  ('50000000-0000-4000-8000-000000000001', 1, '60000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', array['budget']);

insert into public.decision_votes (decision_id, round, member_id, trip_id, vote, reason) values
  ('50000000-0000-4000-8000-000000000001', 1, '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'approve', null),
  ('50000000-0000-4000-8000-000000000001', 1, '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'veto', 'This is a long enough reason.'),
  ('50000000-0000-4000-8000-0000000000d1', 1, '30000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', 'veto', 'This is a long enough reason.');

insert into public.compromises (id, trip_id, decision_id, member_id, on_what) values
  ('90000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'Gave way on location'),
  ('90000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', '50000000-0000-4000-8000-0000000000d1', '30000000-0000-4000-8000-0000000000d1', 'Gave way on location');

insert into public.decision_log (id, trip_id, decision_id, kind, entry) values
  ('80000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', null, 'charter_locked', '{"note":"test"}'),
  ('80000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', null, 'charter_locked', '{"note":"test"}');

insert into public.chat_messages (id, trip_id, user_id, agent_key, role, content) values
  ('a0000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'facilitator', 'user', 'owner private chat'),
  ('a0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'facilitator', 'user', 'member private chat');

-- Service-only tables
insert into public.agent_calls (user_id, trip_id, task, status) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'chat', 'ok');
insert into public.fx_rates (rate_date, base, quote, rate, fetched_on) values ('1999-01-04', 'USD', 'ZZZ', 0.9, '1999-01-04');
insert into public.fx_currencies (code, name, fetched_on) values ('ZZZ', 'Test currency', '1999-01-04');
insert into public.weather_cache (key, summary) values ('rls-test-key', '{"test":true}');
insert into public.demo_chat_usage (day, bucket, count) values ((now() at time zone 'utc')::date, 'rls-test-bucket', 1);

-- ---------------------------------------------------------------------
-- Identity switches used below (statements, repeated in the tests):
--   reset role;
--   select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);
--   set local role authenticated;
-- ---------------------------------------------------------------------

-- ===================== traveler_private: owner and server only =====================

-- anon: nothing
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_none('anon cannot read traveler_private', $q$select 1 from public.traveler_private$q$);
select rls_test.expect_none('anon cannot read the demo ceilings', $q$select 1 from public.traveler_private where member_id = '30000000-0000-4000-8000-0000000000d1'$q$);
select rls_test.expect_denied('anon cannot insert', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001', 5)$q$);
select rls_test.expect_denied('anon cannot update', $q$update public.traveler_private set budget_ceiling_usd = 1$q$);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true); end $$;
set local role authenticated;
-- no error oracle, no side channel (run first, while the owner's ceiling is still 1111)
select rls_test.expect_denied('insert with the owner''s member_id is an RLS violation (no unique-key error, no existence oracle)', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002', 1)$q$);
select rls_test.expect_denied('upsert (on conflict do update) on the owner''s row is refused', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002', 1) on conflict (member_id) do update set budget_ceiling_usd = 1$q$);
select rls_test.expect_count('divide-by-zero side channel raises nothing (the owner''s row is never evaluated)', $q$select 1 from public.traveler_private where 1 / (budget_ceiling_usd - 1111) > 1000$q$, 0);
select rls_test.expect_count('count with a filter on the owner''s value is 0', $q$select 1 from public.traveler_private where budget_ceiling_usd = 1111$q$, 0);
select rls_test.expect_count('count with a range filter only counts own rows', $q$select 1 from public.traveler_private where budget_ceiling_usd between 1000 and 1200$q$, 0);
-- owner (u1): sees and edits only their own row
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('owner sees exactly one row (their own)', $q$select 1 from public.traveler_private$q$, 1);
select rls_test.expect_value('owner reads their own ceiling', $q$select budget_ceiling_usd::text from public.traveler_private where member_id = '30000000-0000-4000-8000-000000000001'$q$, '1111');
select rls_test.expect_count('owner cannot see the other member''s row', $q$select 1 from public.traveler_private where member_id = '30000000-0000-4000-8000-000000000002'$q$, 0);
select rls_test.expect_count('owner cannot see the demo ceilings', $q$select 1 from public.traveler_private where member_id = '30000000-0000-4000-8000-0000000000d1'$q$, 0);
select rls_test.expect_affected('owner can update own ceiling', $q$update public.traveler_private set budget_ceiling_usd = 1200 where member_id = '30000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_value('the update stuck', $q$select budget_ceiling_usd::text from public.traveler_private where member_id = '30000000-0000-4000-8000-000000000001'$q$, '1200');
select rls_test.expect_affected('owner can clear own ceiling (null = no ceiling)', $q$update public.traveler_private set budget_ceiling_usd = null where member_id = '30000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_affected('owner cannot update another member''s row (0 rows)', $q$update public.traveler_private set budget_ceiling_usd = 1 where member_id = '30000000-0000-4000-8000-000000000002'$q$, 0);
select rls_test.expect_denied('owner cannot insert a row for another member', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001', 100)$q$);
select rls_test.expect_denied('owner cannot insert a row in someone else''s name', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000005', 100)$q$);
select rls_test.expect_error('ceiling 0 is rejected', $q$update public.traveler_private set budget_ceiling_usd = 0 where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514']);
select rls_test.expect_error('ceiling over 1,000,000 is rejected', $q$update public.traveler_private set budget_ceiling_usd = 2000000 where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514']);
select rls_test.expect_error('owner cannot re-point the row at another member', $q$update public.traveler_private set member_id = '30000000-0000-4000-8000-000000000002' where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514','42501']);
select rls_test.expect_denied('nobody deletes through the API', $q$delete from public.traveler_private where member_id = '30000000-0000-4000-8000-000000000001'$q$);

-- other member (u2): sees only their own number, never the owner's
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('member sees exactly one row (their own)', $q$select 1 from public.traveler_private$q$, 1);
select rls_test.expect_value('member reads their own ceiling', $q$select budget_ceiling_usd::text from public.traveler_private$q$, '2222');
select rls_test.expect_count('member cannot see the owner''s ceiling', $q$select 1 from public.traveler_private where member_id = '30000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_affected('member cannot update the owner''s ceiling', $q$update public.traveler_private set budget_ceiling_usd = 1 where member_id = '30000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_denied('member cannot insert a row for the owner', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001', 1)$q$);

-- non-member (u3): nothing
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_none('non-member sees no ceilings', $q$select 1 from public.traveler_private$q$);
select rls_test.expect_denied('non-member cannot insert for a member', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003', 1)$q$);
select rls_test.expect_affected('non-member cannot update', $q$update public.traveler_private set budget_ceiling_usd = 1$q$, 0);

-- removed member (u4): no access, cannot write
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_none('removed member sees no ceilings', $q$select 1 from public.traveler_private$q$);
select rls_test.expect_denied('removed member cannot insert', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004', 100)$q$);

-- newcomer (u5): can create their own row once, then it is theirs alone
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_affected('active member can insert their own ceiling', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000005', 3333)$q$, 1);
select rls_test.expect_value('newcomer reads their own ceiling', $q$select budget_ceiling_usd::text from public.traveler_private$q$, '3333');
select rls_test.expect_error('a second row for the same member is rejected', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000005', 4)$q$, array['23505']);

-- after the charter locks, ceilings can no longer be written (still readable by the owner)
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
update public.trips set charter_status = 'locked', commitment_deadline = '2099-01-01' where id = '20000000-0000-4000-8000-000000000001';
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_affected('locked trip: owner cannot update the ceiling', $q$update public.traveler_private set budget_ceiling_usd = 5 where member_id = '30000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('locked trip: owner can still read their row', $q$select 1 from public.traveler_private$q$, 1);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_affected('locked trip: newcomer cannot update the ceiling', $q$update public.traveler_private set budget_ceiling_usd = 5$q$, 0);

-- the server (service role) reads every ceiling of the trip (after it checked membership itself)
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_count('service role reads all three trip ceilings', $q$select 1 from public.traveler_private where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 3);

reset role;
rollback;
