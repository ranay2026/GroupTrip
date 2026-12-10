-- =====================================================================
-- GroupTrip RLS test rls_04_decisions.sql
-- Tests: decisions, options, votes, agent outputs and the append-only log.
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

-- ===================== decisions, options, votes, outputs, log =====================

reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('member sees decisions', $q$select 1 from public.decisions where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('member sees options', $q$select 1 from public.options where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 2);
select rls_test.expect_count('member sees compromises', $q$select 1 from public.compromises where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('member sees the log', $q$select 1 from public.decision_log where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_denied('member cannot create decisions through the API', $q$insert into public.decisions (trip_id, type, title, priority, decide_by) values ('20000000-0000-4000-8000-000000000001','hotel','x',2,'2099-01-01')$q$);
select rls_test.expect_denied('member cannot change options through the API', $q$update public.options set price_amount = 1$q$);
select rls_test.expect_denied('member cannot vote through the API', $q$insert into public.decision_votes (decision_id, round, member_id, trip_id, vote) values ('50000000-0000-4000-8000-000000000001', 2, '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'approve')$q$);
select rls_test.expect_denied('member cannot write the log through the API', $q$insert into public.decision_log (trip_id, kind, entry) values ('20000000-0000-4000-8000-000000000001','charter_locked','{}')$q$);
select rls_test.expect_denied('member cannot rewrite the log through the API', $q$update public.decision_log set entry = '{}'$q$);
select rls_test.expect_denied('member cannot delete log rows through the API', $q$delete from public.decision_log$q$);

-- agent outputs: unpublished advocate scores are invisible to everyone but the server
select rls_test.expect_count('member sees published outputs only', $q$select 1 from public.agent_outputs where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('unpublished scores are hidden from members', $q$select 1 from public.agent_outputs where kind = 'advocate_scores' and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_denied('member cannot publish outputs', $q$update public.agent_outputs set published = true$q$);

-- decision votes: only your own while the round is open
select rls_test.expect_count('open round: member sees only their own vote', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_count('open round: the veto of the other member is hidden', $q$select 1 from public.decision_votes where vote = 'veto' and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('open round: the veto-caster sees their own veto', $q$select 1 from public.decision_votes where vote = 'veto' and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('non-member: no decisions', $q$select 1 from public.decisions where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member: no options', $q$select 1 from public.options where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member: no votes', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member: no compromises', $q$select 1 from public.compromises where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('non-member: no log', $q$select 1 from public.decision_log where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_count('anon: no real decisions', $q$select 1 from public.decisions where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('anon: no real options', $q$select 1 from public.options where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('anon: no real outputs', $q$select 1 from public.agent_outputs where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
select rls_test.expect_count('anon: no real log', $q$select 1 from public.decision_log where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('removed member: no decisions', $q$select 1 from public.decisions where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);

-- once the round is closed (decision approved), every member sees every vote, including the veto
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
update public.decisions set status = 'approved' where id = '50000000-0000-4000-8000-000000000001';
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('closed round: member sees all votes', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 2);
select rls_test.expect_count('closed round: including the veto', $q$select 1 from public.decision_votes where vote = 'veto' and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('closed round: non-member still sees none', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('closed round: removed member still sees none', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_count('closed round: anon still sees no real votes', $q$select 1 from public.decision_votes where trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);

-- a reopened round: votes of the earlier round become visible once the decision moves on
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
update public.decisions set status = 'voting', round = 2 where id = '50000000-0000-4000-8000-000000000001';
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('reopened: round-1 votes are revealed to members', $q$select 1 from public.decision_votes where round = 1 and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 2);

-- the server publishes scores; then they become visible
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
update public.agent_outputs set published = true where id = '70000000-0000-4000-8000-000000000002';
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('published scores are visible to members', $q$select 1 from public.agent_outputs where kind = 'advocate_scores' and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 1);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_count('published scores are still hidden from non-members', $q$select 1 from public.agent_outputs where kind = 'advocate_scores' and trip_id = '20000000-0000-4000-8000-000000000001'$q$, 0);

-- integrity rules (as the admin/server role: these hold for everyone)
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
select rls_test.expect_error('one veto per member per decision', $q$insert into public.decision_votes (decision_id, round, member_id, trip_id, vote, reason) values ('50000000-0000-4000-8000-000000000001', 3, '30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'veto', 'A second veto should not be allowed.')$q$, array['23505']);
select rls_test.expect_error('a veto needs a reason', $q$insert into public.decision_votes (decision_id, round, member_id, trip_id, vote, reason) values ('50000000-0000-4000-8000-000000000001', 3, '30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', 'veto', null)$q$, array['23514']);
select rls_test.expect_error('a veto reason must be at least 10 characters', $q$insert into public.decision_votes (decision_id, round, member_id, trip_id, vote, reason) values ('50000000-0000-4000-8000-000000000001', 3, '30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', 'veto', 'too short')$q$, array['23514']);
select rls_test.expect_error('one active decision at a time', $q$insert into public.decisions (trip_id, type, title, priority, decide_by, status) values ('20000000-0000-4000-8000-000000000001','hotel','Second',2,'2099-01-01','collecting')$q$, array['23505']);
select rls_test.expect_error('a vote cannot point at a member of another trip', $q$insert into public.decision_votes (decision_id, round, member_id, trip_id, vote) values ('50000000-0000-4000-8000-000000000001', 3, '30000000-0000-4000-8000-0000000000d1', '20000000-0000-4000-8000-000000000001', 'approve')$q$, array['23503']);

-- decision_log is append-only, even for the admin/service role
select rls_test.expect_error('log: update raises', $q$update public.decision_log set entry = '{}'$q$, array['42501']);
select rls_test.expect_error('log: delete raises', $q$delete from public.decision_log where id = '80000000-0000-4000-8000-000000000001'$q$, array['42501']);
select rls_test.expect_error('log: truncate raises', $q$truncate public.decision_log$q$, array['42501']);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_error('log: the service role cannot update either', $q$update public.decision_log set entry = '{}'$q$, array['42501']);
select rls_test.expect_error('log: the service role cannot delete either', $q$delete from public.decision_log$q$, array['42501']);
select rls_test.expect_affected('log: the service role CAN append', $q$insert into public.decision_log (trip_id, kind, entry) values ('20000000-0000-4000-8000-000000000001','round_vetoed','{"round":1}')$q$, 1);

-- the log cannot be bypassed by deleting a decision (N2)
insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'decision_approved', '{}');
select rls_test.expect_error('deleting a decision that has log rows is refused', $q$delete from public.decisions where id = '50000000-0000-4000-8000-000000000001'$q$, array['23503']);
select rls_test.expect_count('...and its log row is still there', $q$select 1 from public.decision_log where decision_id = '50000000-0000-4000-8000-000000000001'$q$, 1);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_error('the service role cannot delete a decision with log rows either', $q$delete from public.decisions where id = '50000000-0000-4000-8000-000000000001'$q$, array['23503']);
select rls_test.expect_denied('the service role has no TRUNCATE privilege', $q$truncate public.agent_calls$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
-- deleting a whole trip still works (log rows go with it); the demo trip stays untouched
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
insert into public.trips (id, name) values ('20000000-0000-4000-8000-0000000000e1', 'Disposable trip');
insert into public.decision_log (trip_id, kind, entry) values ('20000000-0000-4000-8000-0000000000e1', 'charter_locked', '{}');
insert into public.trips (id, name) values ('20000000-0000-4000-8000-0000000000e2', 'Disposable trip with a decision');
insert into public.decisions (id, trip_id, type, title, priority, decide_by) values ('50000000-0000-4000-8000-0000000000e2', '20000000-0000-4000-8000-0000000000e2', 'hotel', 'Hotel', 1, '2099-01-01');
insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-0000000000e2', '50000000-0000-4000-8000-0000000000e2', 'decision_approved', '{}');
select rls_test.expect_affected('deleting a trip that has decisions and decision log rows still works', $q$delete from public.trips where id = '20000000-0000-4000-8000-0000000000e2'$q$, 1);
select rls_test.expect_affected('deleting a trip cascades through the append-only log', $q$delete from public.trips where id = '20000000-0000-4000-8000-0000000000e1'$q$, 1);
select rls_test.expect_count('...and its log rows are gone', $q$select 1 from public.decision_log where trip_id = '20000000-0000-4000-8000-0000000000e1'$q$, 0);

reset role;
rollback;
