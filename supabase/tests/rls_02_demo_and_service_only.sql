-- =====================================================================
-- GroupTrip RLS test rls_02_demo_and_service_only.sql
-- Tests: the public demo (read-only for anon) and the service-only tables.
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

-- ===================== demo rows are public and read-only; service-only tables are closed =====================

-- anon sees the demo trip and only the demo trip
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_count('anon sees the demo trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon does NOT see a real trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('anon sees demo members', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon does NOT see real members', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('anon sees demo answers', $q$select 1 from public.charter_answers where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon does NOT see real answers', $q$select 1 from public.charter_answers where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('anon sees demo shapes', $q$select 1 from public.charter_shapes where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo ballots', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo commitments', $q$select 1 from public.commitments where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo decisions', $q$select 1 from public.decisions where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo options', $q$select 1 from public.options where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo decision votes (incl. the veto)', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo compromises', $q$select 1 from public.compromises where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees demo log', $q$select 1 from public.decision_log where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees only PUBLISHED demo outputs', $q$select 1 from public.agent_outputs where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('anon sees no real votes', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_none('anon cannot read demo invite codes', $q$select 1 from public.trip_invites$q$);
select rls_test.expect_none('anon cannot read profiles', $q$select 1 from public.profiles$q$);
select rls_test.expect_none('anon cannot read chat messages', $q$select 1 from public.chat_messages$q$);
select rls_test.expect_none('anon cannot read demo ceilings', $q$select 1 from public.traveler_private$q$);

-- nobody writes demo rows through the API
select rls_test.expect_denied('anon cannot insert a trip', $q$insert into public.trips (name, is_demo) values ('x', true)$q$);
select rls_test.expect_denied('anon cannot update a trip', $q$update public.trips set name = 'hacked'$q$);
select rls_test.expect_denied('anon cannot delete a trip', $q$delete from public.trips$q$);
select rls_test.expect_denied('anon cannot update demo answers', $q$update public.charter_answers set trip_shape = 'multi_city'$q$);
select rls_test.expect_denied('anon cannot insert votes', $q$insert into public.decision_votes (decision_id, round, member_id, trip_id, vote) values ('50000000-0000-4000-8000-0000000000d1', 1, '30000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-0000000000d1', 'approve')$q$);

-- a signed-in stranger (u3) can read the demo but not write it
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('signed-in stranger sees the demo trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-0000000000d1'$q$, 1);
select rls_test.expect_count('signed-in stranger does not see the real trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_none('signed-in stranger cannot read demo invite codes', $q$select 1 from public.trip_invites$q$);
select rls_test.expect_none('signed-in stranger cannot read demo ceilings', $q$select 1 from public.traveler_private$q$);
select rls_test.expect_denied('signed-in stranger cannot insert answers for a demo traveler', $q$insert into public.charter_answers (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band, non_negotiables) values ('30000000-0000-4000-8000-0000000000d1','20000000-0000-4000-8000-0000000000d1','10000000-0000-4000-8000-000000000003','one_base',1,2,3,4,'budget',array['x'])$q$);
select rls_test.expect_denied('signed-in stranger cannot insert a ceiling for a demo traveler', $q$insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd) values ('30000000-0000-4000-8000-0000000000d1','20000000-0000-4000-8000-0000000000d1','10000000-0000-4000-8000-000000000003', 5)$q$);
select rls_test.expect_affected('signed-in stranger cannot update demo answers', $q$update public.charter_answers set trip_shape = 'multi_city' where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 0);
select rls_test.expect_denied('signed-in stranger cannot delete demo decisions', $q$delete from public.decisions where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$);

-- even a real member of ANOTHER trip cannot touch the demo
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_affected('member cannot update demo answers', $q$update public.charter_answers set trip_shape = 'multi_city' where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 0);
select rls_test.expect_affected('member cannot update demo ceilings', $q$update public.traveler_private set budget_ceiling_usd = 1 where trip_id = '20000000-0000-4000-8000-0000000000d1'$q$, 0);

-- trip_tallies: counts only, only for members and the demo
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_value('anon gets demo tallies', $q$select (public.trip_tallies('20000000-0000-4000-8000-0000000000d1')->>'membersActive')$q$, '1');
select rls_test.expect_value('anon gets NULL tallies for a real trip', $q$select coalesce(public.trip_tallies('20000000-0000-4000-8000-000000000001')::text, 'null')$q$, 'null');
select rls_test.expect_denied('anon cannot call is_trip_member', $q$select public.is_trip_member('20000000-0000-4000-8000-000000000001')$q$);
select rls_test.expect_value('anon can call is_demo_trip', $q$select public.is_demo_trip('20000000-0000-4000-8000-0000000000d1')::text$q$, 'true');
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_value('member tallies: 3 active members (owner, member, newcomer; the removed one is not counted)', $q$select (public.trip_tallies('20000000-0000-4000-8000-000000000001')->>'membersActive')$q$, '3');
select rls_test.expect_value('member tallies: 2 ballots', $q$select (public.trip_tallies('20000000-0000-4000-8000-000000000001')->>'charterVoters')$q$, '2');
select rls_test.expect_value('member tallies: one decision open, 1 approval + 1 veto + 1 not yet', $q$select (t->'decision'->>'approvals') || '/' || (t->'decision'->>'vetoes') || '/' || (t->'decision'->>'notYet') from (select public.trip_tallies('20000000-0000-4000-8000-000000000001') t) x$q$, '1/1/1');
select rls_test.expect_value('tallies contain no names', $q$select (public.trip_tallies('20000000-0000-4000-8000-000000000001')::text like '%Test Owner%')::text$q$, 'false');
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_value('non-member gets NULL tallies', $q$select coalesce(public.trip_tallies('20000000-0000-4000-8000-000000000001')::text, 'null')$q$, 'null');

-- service-only tables: no policies, no browser grants
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_none('anon: option_flags', $q$select 1 from public.option_flags$q$);
select rls_test.expect_none('anon: agent_calls', $q$select 1 from public.agent_calls$q$);
select rls_test.expect_none('anon: fx_rates', $q$select 1 from public.fx_rates$q$);
select rls_test.expect_none('anon: fx_currencies', $q$select 1 from public.fx_currencies$q$);
select rls_test.expect_none('anon: weather_cache', $q$select 1 from public.weather_cache$q$);
select rls_test.expect_none('anon: demo_chat_usage', $q$select 1 from public.demo_chat_usage$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_none('member: option_flags', $q$select 1 from public.option_flags$q$);
select rls_test.expect_none('member: agent_calls', $q$select 1 from public.agent_calls$q$);
select rls_test.expect_none('member: fx_rates', $q$select 1 from public.fx_rates$q$);
select rls_test.expect_none('member: fx_currencies', $q$select 1 from public.fx_currencies$q$);
select rls_test.expect_none('member: weather_cache', $q$select 1 from public.weather_cache$q$);
select rls_test.expect_none('member: demo_chat_usage', $q$select 1 from public.demo_chat_usage$q$);
select rls_test.expect_denied('member cannot write fx_rates', $q$insert into public.fx_rates (rate_date, base, quote, rate, fetched_on) values ('1999-01-05','USD','ZZY',1,'1999-01-05')$q$);
select rls_test.expect_denied('member cannot write option_flags', $q$delete from public.option_flags$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_count('service: option_flags', $q$select 1 from public.option_flags$q$, 1);
select rls_test.expect_count('service: agent_calls', $q$select 1 from public.agent_calls where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('service: fx_rates', $q$select 1 from public.fx_rates where quote = 'ZZZ'$q$, 1);
select rls_test.expect_count('service: fx_currencies', $q$select 1 from public.fx_currencies where code = 'ZZZ'$q$, 1);
select rls_test.expect_count('service: weather_cache', $q$select 1 from public.weather_cache where key = 'rls-test-key'$q$, 1);
select rls_test.expect_count('service: demo_chat_usage', $q$select 1 from public.demo_chat_usage where bucket = 'rls-test-bucket'$q$, 1);

reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
-- a function created later is NOT executable by anon or authenticated (default privileges, N1)
create function public.rls_test_later_function() returns int language sql security definer set search_path = '' as $f$ select 1 $f$;
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_denied('anon cannot execute a function created after setup', $q$select public.rls_test_later_function()$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_denied('authenticated cannot execute a function created after setup', $q$select public.rls_test_later_function()$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
select rls_test.expect_count('anon and authenticated have no privilege on any sequence in public', $q$select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'S' and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('anon', c.oid, 'SELECT') or has_sequence_privilege('anon', c.oid, 'UPDATE') or has_sequence_privilege('authenticated', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'SELECT') or has_sequence_privilege('authenticated', c.oid, 'UPDATE'))$q$, 0);

-- RLS is on for every table in public (a table with RLS off is a data leak)
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
select rls_test.expect_count('every public table has RLS enabled', $q$select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$q$, 0);

-- the real demo seed (only checked when 03_demo_seed.sql has been run)
do $$
declare demo constant uuid := '00000000-0000-4000-8000-000000000001';
begin
  if not exists (select 1 from public.trips where id = demo) then
    raise notice 'skip demo seed checks (03_demo_seed.sql not loaded)';
    return;
  end if;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if (select count(*) from public.trip_members where trip_id = demo) <> 4 then raise exception 'FAIL [seed]: anon should see 4 demo travelers'; end if;
  if (select count(*) from public.decisions where trip_id = demo) <> 3 then raise exception 'FAIL [seed]: anon should see 3 demo decisions'; end if;
  if (select count(*) from public.decision_votes where trip_id = demo and vote = 'veto') <> 1 then raise exception 'FAIL [seed]: anon should see exactly one demo veto'; end if;
  if (select count(*) from public.agent_outputs where trip_id = demo and not published) <> 0 then raise exception 'FAIL [seed]: unpublished outputs visible'; end if;
  begin
    perform 1 from public.traveler_private;
    if found then raise exception 'FAIL [seed]: anon read demo ceilings'; end if;
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'ok   demo seed is readable by anon, ceilings are not';
end $$;

reset role;
rollback;
