-- =====================================================================
-- GroupTrip RLS test rls_03_trips_members_charter.sql
-- Tests: trips, members, invites, profiles, charter answers, ballots and chat.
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

-- ===================== trips, members, invites, profiles, charter answers, shapes, ballots =====================

-- trips + members: members only
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('owner sees their trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('owner sees all member rows incl. the removed one', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 4);
select rls_test.expect_count('owner sees the invite code', $q$select 1 from public.trip_invites where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('owner sees only their own profile', $q$select 1 from public.profiles$q$, 1);
select rls_test.expect_denied('owner cannot update the trip through the API', $q$update public.trips set name = 'x' where id = '20000000-0000-4000-8000-000000000001'$q$);
select rls_test.expect_denied('owner cannot insert a trip through the API', $q$insert into public.trips (name) values ('x')$q$);
select rls_test.expect_denied('owner cannot add members through the API', $q$insert into public.trip_members (trip_id, user_id, display_name, role) values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','x','traveler')$q$);
select rls_test.expect_denied('owner cannot update members through the API', $q$update public.trip_members set role = 'organizer'$q$);
select rls_test.expect_denied('owner cannot write profiles through the API', $q$update public.profiles set display_name = 'x'$q$);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('other member sees the trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('other member sees the members', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 4);
select rls_test.expect_count('other member sees the invite code', $q$select 1 from public.trip_invites where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('other member sees only their own profile', $q$select 1 from public.profiles$q$, 1);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('non-member does not see the trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member does not see members', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member does not see the invite code', $q$select 1 from public.trip_invites where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member sees no profiles', $q$select 1 from public.profiles$q$, 0);
select rls_test.expect_count('non-member sees no shapes', $q$select 1 from public.charter_shapes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member sees no commitments', $q$select 1 from public.commitments where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member sees no chat', $q$select 1 from public.chat_messages$q$, 0);
select rls_test.expect_count('non-member sees no agent outputs of the trip', $q$select 1 from public.agent_outputs where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('removed member no longer sees the trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('removed member no longer sees members', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_count('anon does not see the real trip', $q$select 1 from public.trips where id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_none('anon cannot read invites', $q$select 1 from public.trip_invites$q$);

-- charter_answers: members read; members write only their own; not after the lock
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('member sees both members'' answers', $q$select 1 from public.charter_answers where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 2);
select rls_test.expect_affected('member updates own answers', $q$update public.charter_answers set vibe_note = 'beach' where member_id = '30000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_affected('member cannot update someone else''s answers', $q$update public.charter_answers set vibe_note = 'x' where member_id = '30000000-0000-4000-8000-000000000002'$q$, 0);
select rls_test.expect_error('answers: bad enum is rejected', $q$update public.charter_answers set trip_shape = 'nonsense' where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514']);
select rls_test.expect_error('answers: min length above max is rejected', $q$update public.charter_answers set length_min_days = 20 where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514']);
select rls_test.expect_error('answers: empty non-negotiables rejected', $q$update public.charter_answers set non_negotiables = '{}' where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514']);
select rls_test.expect_error('answers: unknown vibe rejected', $q$update public.charter_answers set vibes = array['skiing'] where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514']);
select rls_test.expect_error('answers cannot be re-pointed at another member', $q$update public.charter_answers set member_id = '30000000-0000-4000-8000-000000000005' where member_id = '30000000-0000-4000-8000-000000000001'$q$, array['23514','42501']);
select rls_test.expect_denied('nobody deletes answers through the API', $q$delete from public.charter_answers$q$);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_affected('newcomer inserts their own answers', $q$insert into public.charter_answers (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band, non_negotiables) values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000005','multi_city',9,11,5,8,'budget',array['None'])$q$, 1);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_denied('non-member cannot insert answers for a member', $q$insert into public.charter_answers (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band, non_negotiables) values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','one_base',1,2,3,4,'budget',array['x'])$q$);
select rls_test.expect_affected('non-member cannot update answers', $q$update public.charter_answers set vibe_note = 'x'$q$, 0);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_denied('removed member cannot insert answers', $q$insert into public.charter_answers (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band, non_negotiables) values ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','one_base',1,2,3,4,'budget',array['x'])$q$);

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_denied('anon cannot insert answers', $q$insert into public.charter_answers (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month, length_min_days, length_max_days, budget_band, non_negotiables) values ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000001',null,'one_base',1,2,3,4,'budget',array['x'])$q$);

-- shape ballots: only your own while voting is open; everyone's after it closes
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('voting open: member sees only their own ballot', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('voting open: the ballot seen is their own', $q$select 1 from public.shape_votes where member_id = '30000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('voting open: other member''s ballot is hidden', $q$select 1 from public.shape_votes where member_id = '30000000-0000-4000-8000-000000000002'$q$, 0);
select rls_test.expect_denied('member cannot cast a ballot through the API', $q$insert into public.shape_votes (trip_id, member_id, shape_ids) values ('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000005','{}')$q$);
select rls_test.expect_denied('member cannot edit a ballot through the API', $q$update public.shape_votes set shape_ids = '{}'$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('non-member sees no ballots', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_count('anon sees no real ballots', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
update public.trips set charter_status = 'voting_closed' where id = '20000000-0000-4000-8000-000000000001';
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('voting closed: member sees all ballots', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 2);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('voting closed: the other member sees all ballots too', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 2);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('voting closed: non-member still sees none', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('voting closed: removed member still sees none', $q$select 1 from public.shape_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);

-- locked charter: answers are frozen
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
update public.trips set charter_status = 'locked', commitment_deadline = '2099-01-01' where id = '20000000-0000-4000-8000-000000000001';
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_affected('locked: member cannot update answers', $q$update public.charter_answers set vibe_note = 'late' where member_id = '30000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('locked: member still reads answers', $q$select 1 from public.charter_answers where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 3);

-- chat: your own messages only
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('chat: owner sees only their own message', $q$select 1 from public.chat_messages$q$, 1);
select rls_test.expect_value('chat: and it is theirs', $q$select content from public.chat_messages$q$, 'owner private chat');
select rls_test.expect_denied('chat: members cannot write through the API', $q$insert into public.chat_messages (trip_id, user_id, agent_key, role, content) values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','facilitator','user','hi')$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_value('chat: other member sees only theirs', $q$select content from public.chat_messages$q$, 'member private chat');
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_none('chat: anon sees nothing', $q$select 1 from public.chat_messages$q$);

reset role;
rollback;
