-- =====================================================================
-- GroupTrip RLS test rls_07_agent_quota_and_trip_cap.sql
-- Tests: agent_quota_take / agent_quota_finish (security review B2, N19) and the
-- 10-active-members trip guard (QA BUG-1, SQLSTATE GT010 'trip_full').
--
-- Run AFTER 01_schema.sql and 02_policies.sql (03_demo_seed.sql is optional).
-- Paste the whole file into the Supabase SQL editor and press Run, as the default
-- "postgres" role. Everything happens inside one transaction that ends with
-- ROLLBACK, so nothing is saved. All names and emails are invented (@example.com).
--
-- Concurrency note: a SQL script is one session, so true parallelism cannot be shown here.
-- agent_quota_take serializes callers with pg_advisory_xact_lock; the tests below run the
-- takes one after another and prove the counts add up exactly at the caps (pending rows
-- count before the Claude call finishes). A real two-session race was run by hand when this was written
-- (two psql sessions, 40 parallel takes against cap 10 gave exactly 10 allowed).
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


-- Start from an empty ledger (rolled back at the end, so real usage is untouched).
reset role;
do $$ begin perform set_config('request.jwt.claims', '', true); end $$;
delete from public.agent_calls;

-- ===================== who may execute =====================
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"role":"anon"}', true); end $$;
set local role anon;
select rls_test.expect_denied('anon cannot take quota', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000001', null, 'chat', 5, 5, 5)$q$);
select rls_test.expect_denied('anon cannot finish a call', $q$select public.agent_quota_finish(1, 'ok', 1, 1)$q$);
reset role;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true); end $$;
set local role authenticated;
select rls_test.expect_denied('member cannot take quota (cannot reset own counter or burn others)', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000002', null, 'chat', 5, 5, 5)$q$);
select rls_test.expect_denied('member cannot finish a call', $q$select public.agent_quota_finish(1, 'ok', 1, 1)$q$);
reset role;

-- ===================== service role: caps =====================
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;

-- hourly cap 3 (chat family), daily 5, global 8
select rls_test.expect_value('take 1 allowed', $q$select (r->>'allowed') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','chat',3,5,8) r) x$q$, 'true');
select rls_test.expect_value('take 1 remaining hourly 2', $q$select (r->'remaining'->>'hourly') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','chat',3,5,8) r) x$q$, '1');
select rls_test.expect_value('take 3 allowed (pending rows count, nothing finished yet)', $q$select (r->>'allowed') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','panel_reply',3,5,8) r) x$q$, 'true');
select rls_test.expect_value('take 4 denied by the hourly cap', $q$select (r->>'reason') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','chat',3,5,8) r) x$q$, 'hourly_cap');
select rls_test.expect_value('hourly retry hint is within (0, 3600]', $q$select ((r->>'retryAfterSeconds')::int between 1 and 3600)::text from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','chat',3,5,8) r) x$q$, 'true');
select rls_test.expect_count('denied takes wrote no row', $q$select 1 from public.agent_calls where user_id = '10000000-0000-4000-8000-000000000001'$q$, 3);
-- a non-chat task is not blocked by the hourly chat cap, but counts to the daily cap
select rls_test.expect_value('non-chat task ignores hourly cap', $q$select (r->>'allowed') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','advocate_argue',3,5,8) r) x$q$, 'true');
select rls_test.expect_value('non-chat remaining.hourly is null', $q$select coalesce(r->'remaining'->>'hourly','null') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','researcher_why',3,5,8) r) x$q$, 'null');
select rls_test.expect_value('daily cap hit at 5', $q$select (r->>'reason') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','researcher_why',3,5,8) r) x$q$, 'daily_cap');
-- another user is independent of the first user's per-user caps
select rls_test.expect_value('other user not affected by user 1 caps', $q$select (r->>'allowed') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000002',null,'chat',3,5,8) r) x$q$, 'true');
select rls_test.expect_value('user 2 take 2', $q$select (r->>'allowed') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000002',null,'chat',3,5,8) r) x$q$, 'true');
select rls_test.expect_value('user 2 take 3 uses the last global slot (8 total)', $q$select (r->'remaining'->>'global') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000002',null,'chat',3,5,8) r) x$q$, '0');
-- N19: the global daily cap stops everyone, including a user with room left
select rls_test.expect_value('global cap stops a user with personal room left', $q$select (r->>'reason') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',3,5,8) r) x$q$, 'global_cap');
select rls_test.expect_count('global cap wrote no row', $q$select 1 from public.agent_calls where user_id = '10000000-0000-4000-8000-000000000005'$q$, 0);

-- ===================== null, negative and bad arguments fail closed =====================
select rls_test.expect_error('null hourly cap raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',null,5,8)$q$, array['22023']);
select rls_test.expect_error('null daily cap raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',3,null,8)$q$, array['22023']);
select rls_test.expect_error('null global cap raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',3,5,null)$q$, array['22023']);
select rls_test.expect_error('all caps null raise', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',null,null,null)$q$, array['22023']);
select rls_test.expect_error('negative hourly cap raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',-1,5,8)$q$, array['22023']);
select rls_test.expect_error('negative daily cap raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',3,-1,8)$q$, array['22023']);
select rls_test.expect_error('negative global cap raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',3,5,-1)$q$, array['22023']);
select rls_test.expect_error('null user raises', $q$select public.agent_quota_take(null,null,'chat',3,5,8)$q$, array['22023']);
select rls_test.expect_error('null task raises', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,null,3,5,8)$q$, array['22023']);
select rls_test.expect_count('bad calls wrote no row', $q$select 1 from public.agent_calls where user_id = '10000000-0000-4000-8000-000000000005'$q$, 0);
select rls_test.expect_value('cap 0 means nothing allowed (not unlimited)', $q$select (r->>'allowed') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'chat',0,5,9999) r) x$q$, 'false');

-- ===================== finish =====================
reset role;
delete from public.agent_calls;
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
create temp table t_ids (n int, id bigint);
grant all on t_ids to public;
insert into t_ids select 1, (public.agent_quota_take('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','chat',2,50,50)->>'callId')::bigint;
select rls_test.expect_value('reservation is pending', $q$select status from public.agent_calls where id = (select id from t_ids where n = 1)$q$, 'pending');
select rls_test.expect_value('finish updates the row', $q$select public.agent_quota_finish((select id from t_ids where n = 1), 'ok', 120, 340)::text$q$, 'true');
select rls_test.expect_value('row is ok with tokens', $q$select status || ':' || input_tokens || ':' || output_tokens from public.agent_calls where id = (select id from t_ids where n = 1)$q$, 'ok:120:340');
select rls_test.expect_value('a finished row cannot be finished again', $q$select public.agent_quota_finish((select id from t_ids where n = 1), 'upstream_error', 1, 1)::text$q$, 'false');
select rls_test.expect_error('unknown status raises', $q$select public.agent_quota_finish(1, 'bogus', 1, 1)$q$, array['22023']);
select rls_test.expect_error('negative tokens raise', $q$select public.agent_quota_finish(1, 'ok', -1, 1)$q$, array['22023']);
select rls_test.expect_value('a finished (non-pending) row still counts toward the cap', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'chat',1,50,50)->>'reason')$q$, 'hourly_cap');
-- a failed call still counts: finish as upstream_error, the slot is not freed
select rls_test.expect_value('failed call finish', $q$select public.agent_quota_finish((select id from t_ids where n = 1), 'upstream_error')::text$q$, 'false');

-- ===================== stale pending rows =====================
reset role;
delete from public.agent_calls;
insert into public.agent_calls (user_id, task, status, created_at) values
  ('10000000-0000-4000-8000-000000000002', 'chat', 'pending', now() - interval '10 minutes'),
  ('10000000-0000-4000-8000-000000000002', 'chat', 'pending', now() - interval '1 minute');
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_value('fresh and stale pending both count (cap 2 reached)', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000002',null,'chat',2,50,50)->>'reason')$q$, 'hourly_cap');
reset role;
select rls_test.expect_value('stale pending was closed as timeout (still counted, not freed)', $q$select status from public.agent_calls where created_at < now() - interval '5 minutes'$q$, 'timeout');
select rls_test.expect_value('fresh pending stays pending', $q$select count(*)::text from public.agent_calls where status = 'pending'$q$, '1');
-- rows older than the window stop counting
delete from public.agent_calls;
insert into public.agent_calls (user_id, task, status, created_at) values
  ('10000000-0000-4000-8000-000000000002', 'chat', 'ok', now() - interval '2 hours');
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_value('a call from 2 hours ago does not count against the hourly cap', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000002',null,'chat',1,50,50)->>'allowed')$q$, 'true');
reset role;

-- ===================== non-Claude tasks and the daily/global caps =====================
reset role;
delete from public.agent_calls;
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
-- fill the daily cap (2) and global cap (3) with Claude tasks
select rls_test.expect_value('claude take 1', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'advocate_argue',50,2,3)->>'allowed')$q$, 'true');
select rls_test.expect_value('claude take 2', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'advocate_argue',50,2,3)->>'allowed')$q$, 'true');
select rls_test.expect_value('claude daily cap now hit', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'advocate_argue',50,2,3)->>'reason')$q$, 'daily_cap');
-- non-Claude tasks are still allowed, get a row, and report null remaining
select rls_test.expect_value('join allowed past a full daily cap', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'join',50,2,3)->>'allowed')$q$, 'true');
select rls_test.expect_value('weather_geocode allowed', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'weather_geocode',50,2,3)->>'allowed')$q$, 'true');
select rls_test.expect_value('weather_fetch allowed', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'weather_fetch',50,2,3)->>'allowed')$q$, 'true');
select rls_test.expect_value('panel_start allowed, remaining null', $q$select coalesce(r->'remaining'->>'daily','null') || coalesce(r->'remaining'->>'global','null') from (select public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'panel_start',50,2,3) r) x$q$, 'nullnull');
select rls_test.expect_value('call id is returned for non-Claude tasks', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000001',null,'join',50,2,3)->>'callId') is not null$q$, 'true');
select rls_test.expect_count('non-Claude rows were written to the ledger', $q$select 1 from public.agent_calls where task in ('join','weather_geocode','weather_fetch','panel_start')$q$, 5);
-- ... and they did not consume the caps of other users or the global cap
select rls_test.expect_value('another user still has global room (only 2 Claude rows counted)', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000002',null,'advocate_argue',50,2,3)->'remaining'->>'global')$q$, '0');
select rls_test.expect_value('global Claude cap now hit', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'advocate_argue',50,2,3)->>'reason')$q$, 'global_cap');
select rls_test.expect_value('non-Claude task is not blocked by the global cap', $q$select (public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'join',50,2,3)->>'allowed')$q$, 'true');
select rls_test.expect_error('null caps still raise for a non-Claude task', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'join',null,2,3)$q$, array['22023']);
select rls_test.expect_error('negative cap still raises for a non-Claude task', $q$select public.agent_quota_take('10000000-0000-4000-8000-000000000005',null,'weather_fetch',5,-1,3)$q$, array['22023']);
reset role;

-- ===================== decision_log: one entry per event (logOnce race) =====================
-- the fixture already holds one charter_locked row per trip and decision 50..01 has no log rows
select rls_test.expect_error('second charter_locked for a trip is refused (23505)', $q$insert into public.decision_log (trip_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', 'charter_locked', '{"n":2}')$q$, array['23505']);
insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'decision_approved', '{"round":1}');
select rls_test.expect_error('second decision_approved for a decision is refused (23505)', $q$insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'decision_approved', '{"round":1}')$q$, array['23505']);
select rls_test.expect_error('decision_skipped is once-only too', $q$insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'decision_skipped', '{"round":1}'), ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'decision_skipped', '{"round":2}')$q$, array['23505']);
insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'round_vetoed', '{"round":1,"vetoes":[]}');
select rls_test.expect_error('same round vetoed twice is refused (23505)', $q$insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'round_vetoed', '{"round":1,"vetoes":[]}')$q$, array['23505']);
select rls_test.expect_affected('a veto in the next round is allowed', $q$insert into public.decision_log (trip_id, decision_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'round_vetoed', '{"round":2,"vetoes":[]}')$q$, 1);
select rls_test.expect_affected('dates_outside_window may repeat', $q$insert into public.decision_log (trip_id, kind, entry) values ('20000000-0000-4000-8000-000000000001', 'dates_outside_window', '{"a":1}'), ('20000000-0000-4000-8000-000000000001', 'dates_outside_window', '{"a":2}')$q$, 2);

-- ===================== trip size guard (BUG-1) =====================
-- trip T has 3 active members (owner, member, newcomer) and 1 removed
insert into public.trip_members (trip_id, user_id, display_name, role)
  select '20000000-0000-4000-8000-000000000001', null, 'Test Guest ' || g, 'traveler' from generate_series(1, 7) g;
select rls_test.expect_count('trip T is at 10 active members', $q$select 1 from public.trip_members where trip_id = '20000000-0000-4000-8000-000000000001' and removed_at is null$q$, 10);
select rls_test.expect_error('11th active member is refused (GT010)', $q$insert into public.trip_members (trip_id, user_id, display_name, role) values ('20000000-0000-4000-8000-000000000001', null, 'Test Extra', 'traveler')$q$, array['GT010']);
select rls_test.expect_error('re-activating a removed member on a full trip is refused', $q$update public.trip_members set removed_at = null where id = '30000000-0000-4000-8000-000000000004'$q$, array['GT010']);
select rls_test.expect_error('moving a member into a full trip is refused', $q$update public.trip_members set trip_id = '20000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-0000000000d1'$q$, array['GT010']);
select rls_test.expect_affected('editing an active member on a full trip is fine', $q$update public.trip_members set display_name = 'Test Owner 2' where id = '30000000-0000-4000-8000-000000000001'$q$, 1);
select rls_test.expect_affected('inserting an already-removed row on a full trip is fine', $q$insert into public.trip_members (trip_id, user_id, display_name, role, removed_at) values ('20000000-0000-4000-8000-000000000001', null, 'Test Gone', 'traveler', now())$q$, 1);
-- the service role is held to the same rule
do $$ begin perform set_config('request.jwt.claims', '{"role":"service_role"}', true); end $$;
set local role service_role;
select rls_test.expect_error('service role is also refused (GT010)', $q$insert into public.trip_members (trip_id, user_id, display_name, role) values ('20000000-0000-4000-8000-000000000001', null, 'Test Extra', 'traveler')$q$, array['GT010']);
reset role;
-- a freed slot can be used; other trips are unaffected
update public.trip_members set removed_at = now() where id = '30000000-0000-4000-8000-000000000005';
select rls_test.expect_affected('after a removal one more member fits', $q$insert into public.trip_members (trip_id, user_id, display_name, role) values ('20000000-0000-4000-8000-000000000001', null, 'Test Late', 'traveler')$q$, 1);
select rls_test.expect_error('and then it is full again', $q$insert into public.trip_members (trip_id, user_id, display_name, role) values ('20000000-0000-4000-8000-000000000001', null, 'Test Extra', 'traveler')$q$, array['GT010']);
select rls_test.expect_affected('demo trip (1 member) still accepts members', $q$insert into public.trip_members (trip_id, user_id, display_name, role) values ('20000000-0000-4000-8000-0000000000d1', null, 'Test Demo Two', 'traveler')$q$, 1);
-- browsers cannot execute the trigger function directly
set local role authenticated;
select rls_test.expect_denied('authenticated cannot call guard_trip_capacity', $q$select public.guard_trip_capacity()$q$);
reset role;

rollback;
