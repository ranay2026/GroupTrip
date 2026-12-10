-- =====================================================================
-- GroupTrip 01_schema.sql  (run FIRST, then 02_policies.sql, then 03_demo_seed.sql)
--
-- What this file does, in plain words:
--   * Creates every table GroupTrip needs, with checks that keep bad data out.
--   * Creates the indexes, the small trigger functions (updated_at, "keep the
--     owner columns fixed", "decision log is append-only") and the helper SQL
--     functions the security policies use (is_trip_member, is_demo_trip,
--     trip_charter_status, trip_tallies, demo_chat_take, and two small extras).
--   * Sets the table grants EXPLICITLY. We never rely on the platform's default
--     grants. Row level security itself is switched on in 02_policies.sql.
--
-- How to run: open the Supabase dashboard, SQL editor, paste this whole file,
-- press Run. Then do the same with 02 and 03. It is safe to run again: it uses
-- "if not exists" / "create or replace". Re-running does NOT alter a table that
-- already exists (to change a table, write a new migration). To start over on a
-- scratch project, drop the public tables first.
--
-- This file contains no secrets and no real data.
--
-- ---------------------------------------------------------------------
-- DEVIATIONS from docs/plan/v1-contracts.md (gaps decided by the database
-- engineer; the architect please confirm)
--  1. Two extra helper functions, both security definer, search_path '':
--       owns_member(member_id, trip_id)  -> true when the caller is that ACTIVE
--         member (used by write policies on charter_answers / traveler_private
--         and by the "own ballot" read policies).
--       decision_round_closed(decision_id, round) -> true when the caller is a
--         member and that round's votes are revealed (contract 4.1 decision_votes).
--     Two more tiny pure helpers: text_array_ok(), set_updated_at(), and the
--     trigger functions listed below.
--  2. trip_charter_status(t) returns NULL unless the caller is an active member
--     of t (so it can never leak a status to outsiders). Write policies treat
--     NULL as "locked" (fail closed).
--  3. Extra integrity beyond the contract: composite foreign keys
--     (member_id, trip_id) -> trip_members(id, trip_id) and (decision_id,
--     trip_id) -> decisions(id, trip_id), so a row can never point at a member
--     or decision of a different trip. A unique (trip_id, position) on
--     charter_shapes. A trigger that stops member_id/trip_id/user_id changing on
--     charter_answers and traveler_private.
--  4. decision_log is append-only for everyone (service role included): update,
--     delete and truncate raise. The ONE exception: rows may disappear when the
--     whole trip is deleted (foreign key cascade), detected with
--     pg_trigger_depth() > 1. A direct delete of a log row always raises.
--  5. Service-only tables (option_flags, agent_calls, fx_rates, fx_currencies,
--     weather_cache, demo_chat_usage) get NO grant to anon/authenticated, so a
--     direct query from the browser fails with "permission denied" (42501)
--     instead of returning zero rows. Both are a denial. Where a table has a
--     grant but no matching policy (e.g. traveler_private for another member),
--     the query returns zero rows.
--  6. trip_tallies().charterVoters counts ballots cast by active members,
--     including an explicit empty ballot (abstain on purpose).
--  7. charter_shapes.agent_output_id, agent_outputs.decision_id/member_id and
--     option_flags keys are real foreign keys (cascade) so deleting a trip or a
--     decision cleans up.
--  8. 'created_at' is added to every table, also where the contract lists
--     fetched_at/updated_at only.
--  9. alter default privileges: new tables, sequences and functions created later by
--     this role are not auto-granted to anon/authenticated, and new functions are not
--     executable by PUBLIC (defence in depth; security review N1).
-- 10. service_role gets select/insert/update/delete only (no truncate/trigger/references).
-- 11. decision_log.decision_id is ON DELETE NO ACTION (security review N2): deleting a lone
--     decision that has log rows is refused; deleting the whole trip still works.
-- 12. demo_chat_take raises 22023 on a null or negative cap (fails closed, review B1) and
--     checks the global cap before creating a visitor row (review N4).
-- 13. agent_quota_take / agent_quota_finish: atomic per-user and global Claude quota under an
--     advisory lock (review B2, N19). agent_calls.status gains 'pending'.
--     Non-Claude tasks (join, weather_geocode, weather_fetch, panel_start) take a ledger row without
--     touching the daily or global Claude caps. decision_log has partial unique indexes so a
--     racing first writer gets 23505 (charter_locked, decision_approved/skipped, round_vetoed per round).
-- 14. guard_trip_capacity trigger: max 10 active members per trip, SQLSTATE GT010 'trip_full' (QA BUG-1).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Small pure helpers (no data access)
-- ---------------------------------------------------------------------

-- True when every element of the array has a length between min_len and max_len.
-- Used inside CHECK constraints (checks cannot contain subqueries).
create or replace function public.text_array_ok(arr text[], min_len int, max_len int)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(bool_and(char_length(x) between min_len and max_len), true)
  from unnest(arr) as x
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

-- profiles: a person's display name (one per auth user). Email is never stored here.
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

-- trips (organizer_member_id and winning_shape_id foreign keys are added at the end of this section)
create table if not exists public.trips (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(name) between 1 and 80),
  destination_hint      text check (destination_hint is null or char_length(destination_hint) <= 120),
  is_demo               boolean not null default false,
  organizer_member_id   uuid,
  charter_status        text not null default 'preferences'
                          check (charter_status in ('preferences','voting','voting_closed','locked')),
  voting_deadline       date,
  commitment_deadline   date,
  winning_shape_id      uuid,
  tie_shape_ids         uuid[],
  charter               jsonb,
  locked_at             timestamptz,
  start_date            date,
  end_date              date,
  dates_outside_window  boolean not null default false,
  created_at            timestamptz not null default now(),
  check (charter_status <> 'locked' or commitment_deadline is not null),
  check (start_date is null or end_date is null or end_date >= start_date)
);

-- trip_invites: one invite code per trip (8 chars from an unambiguous alphabet)
create table if not exists public.trip_invites (
  trip_id    uuid primary key references public.trips (id) on delete cascade,
  code       text not null unique check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  created_at timestamptz not null default now()
);

-- trip_members: the memberId used everywhere. user_id is null for demo travelers.
create table if not exists public.trip_members (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  role         text not null check (role in ('organizer','traveler')),
  joined_at    timestamptz not null default now(),
  removed_at   timestamptz,
  created_at   timestamptz not null default now(),
  unique (id, trip_id)                       -- target of the composite foreign keys below
);
create unique index if not exists trip_members_trip_user_uidx
  on public.trip_members (trip_id, user_id) where user_id is not null;
create index if not exists trip_members_user_idx on public.trip_members (user_id);
create index if not exists trip_members_trip_idx on public.trip_members (trip_id);

-- charter_answers: shared preferences, one row per member
create table if not exists public.charter_answers (
  member_id          uuid primary key,
  trip_id            uuid not null,
  user_id            uuid references auth.users (id) on delete cascade,
  trip_shape         text not null check (trip_shape in ('one_base','multi_city')),
  window_start_month smallint not null check (window_start_month between 1 and 12),
  window_end_month   smallint not null check (window_end_month between 1 and 12),
  length_min_days    smallint not null check (length_min_days between 1 and 60),
  length_max_days    smallint not null check (length_max_days between 1 and 60),
  budget_band        text not null check (budget_band in ('budget','mid_range','comfortable','splurge')),
  vibes              text[] not null default '{}'
                       check (vibes <@ array['relaxed','adventure','culture','food','nightlife','nature']::text[]),
  vibe_note          text check (vibe_note is null or char_length(vibe_note) <= 200),
  non_negotiables    text[] not null
                       check (cardinality(non_negotiables) between 1 and 10
                              and public.text_array_ok(non_negotiables, 1, 200)),
  updated_at         timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  check (length_min_days <= length_max_days),
  foreign key (member_id, trip_id) references public.trip_members (id, trip_id) on delete cascade
);
create index if not exists charter_answers_trip_idx on public.charter_answers (trip_id);

-- traveler_private: the private budget ceiling. Owner and server only (see 02_policies.sql).
create table if not exists public.traveler_private (
  member_id          uuid primary key,
  trip_id            uuid not null,
  user_id            uuid references auth.users (id) on delete cascade,
  budget_ceiling_usd integer check (budget_ceiling_usd is null
                                    or (budget_ceiling_usd > 0 and budget_ceiling_usd <= 1000000)),
  updated_at         timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  foreign key (member_id, trip_id) references public.trip_members (id, trip_id) on delete cascade
);
create index if not exists traveler_private_trip_idx on public.traveler_private (trip_id);

-- decisions (created before agent_outputs and options, which point at it)
create table if not exists public.decisions (
  id                    uuid primary key default gen_random_uuid(),
  trip_id               uuid not null references public.trips (id) on delete cascade,
  type                  text not null check (type in ('limited_inventory_stay','vacation_rental','hotel',
                          'international_flight','domestic_flight','timed_tickets','rental_car','other')),
  title                 text not null check (char_length(title) between 1 and 80),
  priority              smallint not null check (priority >= 1),
  decide_by             date not null,
  booking_opens_on      date,
  urgent                boolean not null default false,
  why                   text check (why is null or char_length(why) <= 300),
  status                text not null default 'queued'
                          check (status in ('queued','collecting','comparing','voting','organizer_call','approved','skipped')),
  round                 smallint not null default 1 check (round >= 1),
  started_at            timestamptz,
  voting_ends_at        timestamptz,
  recommended_option_id uuid,
  final_option_id       uuid,
  closed_rule           text check (closed_rule is null
                          or closed_rule in ('majority','organizer_call','organizer_after_deadline','skipped')),
  closed_at             timestamptz,
  place                 jsonb,
  weather               jsonb,
  created_at            timestamptz not null default now(),
  unique (id, trip_id)
);
-- "One decision at a time"
create unique index if not exists decisions_one_active_uidx
  on public.decisions (trip_id) where status in ('collecting','comparing','voting','organizer_call');
create index if not exists decisions_trip_idx on public.decisions (trip_id, priority);

-- agent_outputs: saved, browser-safe agent results (already scrubbed of ceilings).
-- Created before charter_shapes because shapes point at it.
create table if not exists public.agent_outputs (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips (id) on delete cascade,
  decision_id     uuid references public.decisions (id) on delete cascade,
  round           smallint,
  member_id       uuid references public.trip_members (id) on delete cascade,
  kind            text not null check (kind in ('advocate_argument','facilitator_shapes','advocate_scores','facilitator_table')),
  output          jsonb not null,
  published       boolean not null default true,
  model           text not null,
  created_by_user uuid,
  created_at      timestamptz not null default now()
);
create index if not exists agent_outputs_lookup_idx
  on public.agent_outputs (trip_id, kind, created_at desc);
create index if not exists agent_outputs_decision_idx on public.agent_outputs (decision_id);

-- charter_shapes: the 2-3 proposed trip shapes
create table if not exists public.charter_shapes (
  id                 uuid primary key default gen_random_uuid(),
  trip_id            uuid not null references public.trips (id) on delete cascade,
  position           smallint not null check (position between 1 and 3),
  title              text not null check (char_length(title) between 1 and 80),
  summary            text check (summary is null or char_length(summary) <= 600),
  who_gains          text check (who_gains is null or char_length(who_gains) <= 300),
  who_gives          text check (who_gives is null or char_length(who_gives) <= 300),
  trip_shape         text not null check (trip_shape in ('one_base','multi_city')),
  window_start_month smallint not null check (window_start_month between 1 and 12),
  window_end_month   smallint not null check (window_end_month between 1 and 12),
  length_min_days    smallint not null check (length_min_days between 1 and 60),
  length_max_days    smallint not null check (length_max_days between 1 and 60),
  budget_band        text not null check (budget_band in ('budget','mid_range','comfortable','splurge')),
  vibes              text[] not null default '{}'
                       check (vibes <@ array['relaxed','adventure','culture','food','nightlife','nature']::text[]),
  agent_output_id    uuid references public.agent_outputs (id) on delete set null,
  created_at         timestamptz not null default now(),
  check (length_min_days <= length_max_days),
  unique (trip_id, position)
);

-- shape_votes: one approval ballot per member
create table if not exists public.shape_votes (
  trip_id    uuid not null,
  member_id  uuid not null,
  shape_ids  uuid[] not null default '{}' check (cardinality(shape_ids) <= 3),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (trip_id, member_id),
  foreign key (member_id, trip_id) references public.trip_members (id, trip_id) on delete cascade
);

-- commitments: "I'm in" / "I'm out"
create table if not exists public.commitments (
  trip_id    uuid not null,
  member_id  uuid not null,
  status     text not null check (status in ('in','out')),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (trip_id, member_id),
  foreign key (member_id, trip_id) references public.trip_members (id, trip_id) on delete cascade
);

-- options: 2-3 candidate options per decision round
create table if not exists public.options (
  id                 uuid primary key default gen_random_uuid(),
  decision_id        uuid not null,
  trip_id            uuid not null,
  round              smallint not null check (round >= 1),
  label              text not null check (label in ('A','B','C')),
  added_by_member_id uuid references public.trip_members (id) on delete set null,
  title              text not null check (char_length(title) between 1 and 120),
  details            text check (details is null or char_length(details) <= 2000),
  url                text check (url is null or char_length(url) <= 500),
  price_amount       numeric(12,2) not null check (price_amount > 0),
  price_currency     char(3) not null check (price_currency ~ '^[A-Z]{3}$'),
  price_basis        text not null check (price_basis in ('per_person','group_total')),
  manual_usd         numeric(12,2) check (manual_usd is null or manual_usd > 0),
  usd_amount         numeric,
  usd_source         text check (usd_source is null or usd_source in ('usd','converted','manual','unavailable')),
  fx_rate            numeric,
  rate_date          date,
  filtered           boolean not null default false,
  filter_reasons     text[] not null default '{}'
                       check (filter_reasons <@ array['over_budget','non_negotiable','dates']::text[]),
  created_at         timestamptz not null default now(),
  unique (decision_id, round, label),
  foreign key (decision_id, trip_id) references public.decisions (id, trip_id) on delete cascade
);
create index if not exists options_decision_idx on public.options (decision_id, round);

-- decision_votes: approve / veto per member per round
create table if not exists public.decision_votes (
  decision_id uuid not null,
  round       smallint not null check (round >= 1),
  member_id   uuid not null,
  trip_id     uuid not null,
  vote        text not null check (vote in ('approve','veto')),
  reason      text,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  primary key (decision_id, round, member_id),
  check (vote <> 'veto' or coalesce(char_length(reason), 0) between 10 and 300),
  foreign key (decision_id, trip_id) references public.decisions (id, trip_id) on delete cascade,
  foreign key (member_id, trip_id)   references public.trip_members (id, trip_id) on delete cascade
);
-- one veto per member per decision
create unique index if not exists decision_votes_one_veto_uidx
  on public.decision_votes (decision_id, member_id) where vote = 'veto';
create index if not exists decision_votes_trip_idx on public.decision_votes (trip_id);

-- compromises: written when a decision is approved (tally source)
create table if not exists public.compromises (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null,
  decision_id uuid not null,
  member_id   uuid not null,
  on_what     text not null check (char_length(on_what) between 1 and 200),
  created_at  timestamptz not null default now(),
  foreign key (decision_id, trip_id) references public.decisions (id, trip_id) on delete cascade,
  foreign key (member_id, trip_id)   references public.trip_members (id, trip_id) on delete cascade
);
create index if not exists compromises_trip_idx on public.compromises (trip_id, member_id);

-- option_flags: private hard-limit flags from advocates (server only)
create table if not exists public.option_flags (
  decision_id uuid not null references public.decisions (id) on delete cascade,
  round       smallint not null,
  option_id   uuid not null references public.options (id) on delete cascade,
  member_id   uuid not null references public.trip_members (id) on delete cascade,
  codes       text[] not null default '{}' check (codes <@ array['budget','non_negotiable','dates']::text[]),
  created_at  timestamptz not null default now(),
  primary key (decision_id, round, option_id, member_id)
);

-- decision_log: append-only history
create table if not exists public.decision_log (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  decision_id uuid references public.decisions (id) on delete no action,
  kind        text not null check (kind in ('charter_locked','decision_approved','decision_skipped',
                                            'round_vetoed','dates_outside_window')),
  entry       jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists decision_log_trip_idx on public.decision_log (trip_id, created_at);
-- One entry per event even when two requests race (the server treats 23505 as "already logged").
create unique index if not exists decision_log_charter_once_uidx
  on public.decision_log (trip_id, kind) where kind = 'charter_locked';
create unique index if not exists decision_log_closed_once_uidx
  on public.decision_log (decision_id, kind) where kind in ('decision_approved','decision_skipped');
create unique index if not exists decision_log_veto_round_once_uidx
  on public.decision_log (decision_id, kind, (entry->>'round')) where kind = 'round_vetoed';

-- chat_messages: private chat and panel history (owner only)
create table if not exists public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  agent_key  text not null check (agent_key ~ '^(advocate:[0-9a-fA-F-]{36}|facilitator|researcher|weather_scout|budget_keeper|panel)$'),
  panel_id   uuid,
  role       text not null check (role in ('user','assistant')),
  content    text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_thread_idx
  on public.chat_messages (user_id, trip_id, agent_key, created_at);
create index if not exists chat_messages_panel_idx on public.chat_messages (panel_id);

-- agent_calls: usage and quota ledger, no content (service only)
create table if not exists public.agent_calls (
  id            bigint generated always as identity primary key,
  user_id       uuid,
  trip_id       uuid,
  task          text not null,
  status        text not null,
  input_tokens  integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  created_at    timestamptz not null default now()
);
create index if not exists agent_calls_user_idx on public.agent_calls (user_id, created_at);
create index if not exists agent_calls_created_idx on public.agent_calls (created_at);
-- 'pending' = a quota reservation taken by agent_quota_take before the Claude call (review B2).
-- Idempotent: tables made by an older run get the widened list.
alter table public.agent_calls drop constraint if exists agent_calls_status_check;
alter table public.agent_calls add constraint agent_calls_status_check
  check (status in ('pending','ok','refusal','invalid_output','timeout','upstream_error'));

-- fx_rates: Frankfurter reference rates cached once a day (service only)
create table if not exists public.fx_rates (
  rate_date  date not null,
  base       text not null check (base = 'USD'),
  quote      char(3) not null check (quote ~ '^[A-Z]{3}$'),
  rate       numeric not null check (rate > 0),
  fetched_on date not null,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (rate_date, base, quote)
);
create index if not exists fx_rates_fetched_on_idx on public.fx_rates (fetched_on);

create table if not exists public.fx_currencies (
  code       char(3) primary key check (code ~ '^[A-Z]{3}$'),
  name       text not null,
  fetched_on date not null,
  created_at timestamptz not null default now()
);

-- weather_cache: Weather Scout summaries (service only)
create table if not exists public.weather_cache (
  key        text primary key,
  summary    jsonb not null,
  created_at timestamptz not null default now()
);

-- demo_chat_usage: daily caps for the public demo chat (service only)
create table if not exists public.demo_chat_usage (
  day        date not null,
  bucket     text not null,
  count      integer not null default 0 check (count >= 0),
  created_at timestamptz not null default now(),
  primary key (day, bucket)
);

-- ---------------------------------------------------------------------
-- 1b. Circular foreign keys (added after all tables exist; safe to re-run)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'trips_organizer_member_fk' and conrelid = 'public.trips'::regclass) then
    alter table public.trips
      add constraint trips_organizer_member_fk
      foreign key (organizer_member_id) references public.trip_members (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'trips_winning_shape_fk' and conrelid = 'public.trips'::regclass) then
    alter table public.trips
      add constraint trips_winning_shape_fk
      foreign key (winning_shape_id) references public.charter_shapes (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'decisions_recommended_option_fk' and conrelid = 'public.decisions'::regclass) then
    alter table public.decisions
      add constraint decisions_recommended_option_fk
      foreign key (recommended_option_id) references public.options (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'decisions_final_option_fk' and conrelid = 'public.decisions'::regclass) then
    alter table public.decisions
      add constraint decisions_final_option_fk
      foreign key (final_option_id) references public.options (id) on delete set null;
  end if;
end
$$;

-- decision_log.decision_id must be "no action" (a lone decision delete is refused so the
-- append-only log cannot be bypassed; deleting a whole trip still works because the
-- trip_id cascade removes the log rows first). Re-fix tables created by an older run.
do $$
begin
  if exists (select 1 from pg_constraint
             where conname = 'decision_log_decision_id_fkey'
               and conrelid = 'public.decision_log'::regclass
               and confdeltype <> 'a') then
    alter table public.decision_log drop constraint decision_log_decision_id_fkey;
    alter table public.decision_log
      add constraint decision_log_decision_id_fkey
      foreign key (decision_id) references public.decisions (id) on delete no action;
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 2. Trigger functions and triggers
-- ---------------------------------------------------------------------

-- member_id, trip_id and user_id never change after insert (charter_answers, traveler_private)
create or replace function public.guard_owner_keys()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.member_id is distinct from old.member_id
     or new.trip_id is distinct from old.trip_id
     or new.user_id is distinct from old.user_id then
    raise exception 'member_id, trip_id and user_id cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- decision_log is append-only, even for the service role.
-- Exception: rows may vanish when the whole trip is deleted (FK cascade runs at trigger depth 2).
create or replace function public.decision_log_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'decision_log is append-only' using errcode = '42501';
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists charter_answers_updated_at on public.charter_answers;
create trigger charter_answers_updated_at before update on public.charter_answers
  for each row execute function public.set_updated_at();

drop trigger if exists traveler_private_updated_at on public.traveler_private;
create trigger traveler_private_updated_at before update on public.traveler_private
  for each row execute function public.set_updated_at();

drop trigger if exists shape_votes_updated_at on public.shape_votes;
create trigger shape_votes_updated_at before update on public.shape_votes
  for each row execute function public.set_updated_at();

drop trigger if exists commitments_updated_at on public.commitments;
create trigger commitments_updated_at before update on public.commitments
  for each row execute function public.set_updated_at();

drop trigger if exists decision_votes_updated_at on public.decision_votes;
create trigger decision_votes_updated_at before update on public.decision_votes
  for each row execute function public.set_updated_at();

drop trigger if exists charter_answers_guard_keys on public.charter_answers;
create trigger charter_answers_guard_keys before update on public.charter_answers
  for each row execute function public.guard_owner_keys();

drop trigger if exists traveler_private_guard_keys on public.traveler_private;
create trigger traveler_private_guard_keys before update on public.traveler_private
  for each row execute function public.guard_owner_keys();

drop trigger if exists decision_log_no_update_delete on public.decision_log;
create trigger decision_log_no_update_delete before update or delete on public.decision_log
  for each row execute function public.decision_log_append_only();

drop trigger if exists decision_log_no_truncate on public.decision_log;
create trigger decision_log_no_truncate before truncate on public.decision_log
  for each statement execute function public.decision_log_append_only();

-- ---------------------------------------------------------------------
-- 3. Helper SQL functions used by policies and the API
--    All: security definer, search_path '', EXECUTE revoked from public/anon/authenticated
--    and then granted only where listed.
-- ---------------------------------------------------------------------

-- Is the caller an active member of trip t?
create or replace function public.is_trip_member(t uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.trip_id = t
      and m.user_id = (select auth.uid())
      and m.removed_at is null
  );
$$;

-- Is trip t the public demo trip?
create or replace function public.is_demo_trip(t uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select tr.is_demo from public.trips tr where tr.id = t), false);
$$;

-- Charter status of trip t, only for active members (NULL for everyone else).
create or replace function public.trip_charter_status(t uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select tr.charter_status
  from public.trips tr
  where tr.id = t
    and public.is_trip_member(t);
$$;

-- Is the caller this active member of this trip? (member_id and trip_id must agree)
create or replace function public.owns_member(p_member uuid, p_trip uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members m
    where m.id = p_member
      and m.trip_id = p_trip
      and m.user_id = (select auth.uid())
      and m.removed_at is null
  );
$$;

-- Caller is a member AND the votes of that round are revealed
-- (the decision moved past the round, or it is closed / waiting on the organizer).
create or replace function public.decision_round_closed(p_decision uuid, p_round smallint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.decisions d
    where d.id = p_decision
      and public.is_trip_member(d.trip_id)
      and (d.round > p_round or d.status in ('organizer_call','approved','skipped'))
  );
$$;

-- Counts only, never names. NULL unless the caller is a member or the trip is the demo.
create or replace function public.trip_tallies(t uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_members int;
  v_voters  int;
  v_dec     record;
  v_approve int;
  v_veto    int;
  v_decision jsonb := null;
begin
  if not (public.is_demo_trip(t) or public.is_trip_member(t)) then
    return null;
  end if;

  select count(*) into v_members
  from public.trip_members m
  where m.trip_id = t and m.removed_at is null;

  select count(*) into v_voters
  from public.shape_votes s
  join public.trip_members m on m.id = s.member_id
  where s.trip_id = t and m.removed_at is null;

  select d.id, d.round into v_dec
  from public.decisions d
  where d.trip_id = t and d.status = 'voting'
  limit 1;

  if v_dec.id is not null then
    select count(*) filter (where v.vote = 'approve'),
           count(*) filter (where v.vote = 'veto')
      into v_approve, v_veto
    from public.decision_votes v
    join public.trip_members m on m.id = v.member_id
    where v.decision_id = v_dec.id and v.round = v_dec.round and m.removed_at is null;

    v_decision := jsonb_build_object(
      'id', v_dec.id,
      'round', v_dec.round,
      'approvals', v_approve,
      'vetoes', v_veto,
      'notYet', greatest(v_members - v_approve - v_veto, 0)
    );
  end if;

  return jsonb_build_object(
    'membersActive', v_members,
    'charterVoters', v_voters,
    'decision', v_decision
  );
end;
$$;

-- Atomic demo chat quota. Service role only.
-- Expires rows older than yesterday, locks the global row then the visitor row,
-- checks the global cap first, then the visitor cap, then counts both.
create or replace function public.demo_chat_take(p_bucket text, p_per_visitor int, p_global int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_global int;
  v_visitor int;
begin
  if p_bucket is null or p_bucket = '' or p_bucket = 'global' or char_length(p_bucket) > 128 then
    raise exception 'invalid bucket' using errcode = '22023';
  end if;
  -- fail closed: a missing or invalid cap must never mean "no limit"
  if p_per_visitor is null or p_global is null or p_per_visitor < 0 or p_global < 0 then
    raise exception 'invalid cap' using errcode = '22023';
  end if;

  delete from public.demo_chat_usage where day < v_today - 1;

  -- always lock in the same order (global, then visitor) so two callers cannot deadlock
  insert into public.demo_chat_usage (day, bucket, count) values (v_today, 'global', 0)
    on conflict (day, bucket) do nothing;
  select u.count into v_global
  from public.demo_chat_usage u where u.day = v_today and u.bucket = 'global' for update;

  -- global cap first, and BEFORE any visitor row is created (no row growth once capped)
  if v_global >= p_global then
    select coalesce((select u.count from public.demo_chat_usage u
                      where u.day = v_today and u.bucket = p_bucket), 0) into v_visitor;
    return jsonb_build_object('allowed', false, 'reason', 'global_cap', 'visitorCount', v_visitor);
  end if;

  insert into public.demo_chat_usage (day, bucket, count) values (v_today, p_bucket, 0)
    on conflict (day, bucket) do nothing;
  select u.count into v_visitor
  from public.demo_chat_usage u where u.day = v_today and u.bucket = p_bucket for update;

  if v_visitor >= p_per_visitor then
    return jsonb_build_object('allowed', false, 'reason', 'visitor_cap', 'visitorCount', v_visitor);
  end if;

  update public.demo_chat_usage set count = count + 1
    where day = v_today and bucket in ('global', p_bucket);

  return jsonb_build_object('allowed', true, 'visitorCount', v_visitor + 1);
end;
$$;

-- ---------------------------------------------------------------------
-- Atomic Claude quota (security review B2, N19). Service role only.
-- One advisory lock serializes every take, so parallel requests cannot all pass a
-- check-then-act race. Counts the user's agent_calls in the last hour (chat family only,
-- and only when p_task is in the chat family) and since 00:00 UTC (Claude tasks), plus the
-- global Claude count since 00:00 UTC. The non-Claude tasks join, weather_geocode, weather_fetch
-- and panel_start only get a ledger row: no daily or global cap is applied or consumed. 'pending' rows count while they are younger than 5 minutes.
-- A pending row older than that is a crashed or timed-out call: it is closed as 'timeout'
-- (it may have cost money, so it keeps counting as a normal row until it ages out of the window).
-- ---------------------------------------------------------------------
create or replace function public.agent_quota_take(
  p_user_id uuid, p_trip_id uuid, p_task text,
  p_hourly_cap int, p_daily_cap int, p_global_daily_cap int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now      timestamptz := now();
  v_day      timestamptz := date_trunc('day', v_now at time zone 'utc') at time zone 'utc';
  v_chat     text[] := array['chat','panel_reply','panel_summary'];
  -- not Claude calls: they get a ledger row (the server counts them per hour itself) but never
  -- use up, or are blocked by, the daily and global Claude caps
  v_other    text[] := array['join','weather_geocode','weather_fetch','panel_start'];
  v_is_chat  boolean;
  v_is_other boolean;
  v_hourly   int;
  v_daily    int;
  v_global   int;
  v_oldest   timestamptz;
  v_retry    int := 0;
  v_reason   text := null;
  v_r        int;
  v_id       bigint;
begin
  if p_user_id is null or p_task is null or p_task = '' or char_length(p_task) > 64 then
    raise exception 'invalid argument' using errcode = '22023';
  end if;
  -- fail closed: a missing or invalid cap must never mean "no limit"
  if p_hourly_cap is null or p_daily_cap is null or p_global_daily_cap is null
     or p_hourly_cap < 0 or p_daily_cap < 0 or p_global_daily_cap < 0 then
    raise exception 'invalid cap' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('agent_quota_take', 0));

  update public.agent_calls set status = 'timeout'
    where status = 'pending' and created_at < v_now - interval '5 minutes';

  v_is_chat  := p_task = any (v_chat);
  v_is_other := p_task = any (v_other);

  if v_is_other then
    insert into public.agent_calls (user_id, trip_id, task, status)
      values (p_user_id, p_trip_id, p_task, 'pending')
      returning id into v_id;
    return jsonb_build_object('allowed', true, 'callId', v_id,
      'remaining', jsonb_build_object('hourly', null, 'daily', null, 'global', null));
  end if;

  select count(*) into v_global from public.agent_calls
    where created_at >= v_day and task <> all (v_other);
  select count(*) into v_daily  from public.agent_calls
    where user_id = p_user_id and created_at >= v_day and task <> all (v_other);
  select count(*), min(created_at) into v_hourly, v_oldest
    from public.agent_calls
    where user_id = p_user_id and task = any (v_chat) and created_at >= v_now - interval '1 hour';

  -- report the cap with the longest wait when several are hit
  if v_global >= p_global_daily_cap then
    v_reason := 'global_cap';
    v_retry := ceil(extract(epoch from (v_day + interval '1 day' - v_now)))::int;
  end if;
  if v_daily >= p_daily_cap then
    v_r := ceil(extract(epoch from (v_day + interval '1 day' - v_now)))::int;
    if v_reason is null or v_r > v_retry then v_reason := 'daily_cap'; v_retry := v_r; end if;
  end if;
  if v_is_chat and v_hourly >= p_hourly_cap then
    v_r := case when v_oldest is null then 3600
                else ceil(extract(epoch from (v_oldest + interval '1 hour' - v_now)))::int end;
    if v_reason is null or v_r > v_retry then v_reason := 'hourly_cap'; v_retry := v_r; end if;
  end if;

  if v_reason is not null then
    return jsonb_build_object('allowed', false, 'reason', v_reason,
                              'retryAfterSeconds', greatest(1, v_retry));
  end if;

  insert into public.agent_calls (user_id, trip_id, task, status)
    values (p_user_id, p_trip_id, p_task, 'pending')
    returning id into v_id;

  return jsonb_build_object(
    'allowed', true,
    'callId', v_id,
    'remaining', jsonb_build_object(
      'hourly', case when v_is_chat then p_hourly_cap - v_hourly - 1 else null end,
      'daily',  p_daily_cap - v_daily - 1,
      'global', p_global_daily_cap - v_global - 1));
end;
$$;

-- Close a reservation. Only a 'pending' row can be finished, once.
-- Returns true if a row was updated. Rows are never deleted: a failed call still costs.
create or replace function public.agent_quota_finish(
  p_call_id bigint, p_status text, p_input_tokens int default null, p_output_tokens int default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare n int;
begin
  if p_call_id is null or p_status is null
     or p_status not in ('ok','refusal','invalid_output','timeout','upstream_error')
     or coalesce(p_input_tokens, 0) < 0 or coalesce(p_output_tokens, 0) < 0 then
    raise exception 'invalid argument' using errcode = '22023';
  end if;
  update public.agent_calls
     set status = p_status, input_tokens = p_input_tokens, output_tokens = p_output_tokens
   where id = p_call_id and status in ('pending','timeout');
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- ---------------------------------------------------------------------
-- Trip size guard (QA BUG-1): at most 10 active members per trip, enforced under a row lock
-- on the trip so two simultaneous joins cannot both pass the server's count.
-- Error: SQLSTATE 'GT010', message 'trip_full'.
-- ---------------------------------------------------------------------
create or replace function public.guard_trip_capacity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare n int;
begin
  if new.removed_at is not null then
    return new;
  end if;
  -- an already-active row that stays in the same trip changes nothing
  if tg_op = 'UPDATE' and old.removed_at is null and old.trip_id = new.trip_id then
    return new;
  end if;
  perform 1 from public.trips t where t.id = new.trip_id for update;
  select count(*) into n from public.trip_members m
    where m.trip_id = new.trip_id and m.removed_at is null and m.id <> new.id;
  if n >= 10 then
    raise exception 'trip_full' using errcode = 'GT010';
  end if;
  return new;
end;
$$;

drop trigger if exists trip_members_capacity on public.trip_members;
create trigger trip_members_capacity before insert or update on public.trip_members
  for each row execute function public.guard_trip_capacity();

-- Execute grants (revoke everything first, then grant exactly what is listed)
revoke all on function public.is_trip_member(uuid)                  from public, anon, authenticated;
revoke all on function public.is_demo_trip(uuid)                    from public, anon, authenticated;
revoke all on function public.trip_charter_status(uuid)             from public, anon, authenticated;
revoke all on function public.owns_member(uuid, uuid)              from public, anon, authenticated;
revoke all on function public.decision_round_closed(uuid, smallint) from public, anon, authenticated;
revoke all on function public.trip_tallies(uuid)                    from public, anon, authenticated;
revoke all on function public.demo_chat_take(text, int, int)        from public, anon, authenticated;
revoke all on function public.agent_quota_take(uuid, uuid, text, int, int, int) from public, anon, authenticated;
revoke all on function public.agent_quota_finish(bigint, text, int, int)        from public, anon, authenticated;

grant execute on function public.is_trip_member(uuid)                  to authenticated, service_role;
grant execute on function public.is_demo_trip(uuid)                    to anon, authenticated, service_role;
grant execute on function public.trip_charter_status(uuid)             to authenticated, service_role;
grant execute on function public.owns_member(uuid, uuid)              to authenticated, service_role;
grant execute on function public.decision_round_closed(uuid, smallint) to authenticated, service_role;
grant execute on function public.trip_tallies(uuid)                    to anon, authenticated, service_role;
grant execute on function public.demo_chat_take(text, int, int)        to service_role;
grant execute on function public.agent_quota_take(uuid, uuid, text, int, int, int) to service_role;
grant execute on function public.agent_quota_finish(bigint, text, int, int)        to service_role;

-- Trigger functions are never called directly by clients
revoke all on function public.set_updated_at()            from public, anon, authenticated;
revoke all on function public.guard_owner_keys()          from public, anon, authenticated;
revoke all on function public.decision_log_append_only()  from public, anon, authenticated;
revoke all on function public.guard_trip_capacity()       from public, anon, authenticated;
-- text_array_ok() must stay executable by everyone (CHECK constraints call it as the inserting role).
-- It is pure and reads no data. Granted explicitly because of the default-privilege change in section 4.
grant execute on function public.text_array_ok(text[], int, int) to public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Table grants (explicit; nothing relies on platform defaults)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

-- Start from zero for the browser roles (and the service role, so platform default grants such as
-- TRUNCATE are removed) on every table we own ...
revoke all on table
  public.profiles, public.trips, public.trip_invites, public.trip_members,
  public.charter_answers, public.traveler_private, public.charter_shapes,
  public.shape_votes, public.commitments, public.decisions, public.options,
  public.decision_votes, public.compromises, public.agent_outputs,
  public.option_flags, public.decision_log, public.chat_messages,
  public.agent_calls, public.fx_rates, public.fx_currencies,
  public.weather_cache, public.demo_chat_usage
from anon, authenticated, service_role;

-- ... and the server (service role) gets select/insert/update/delete (no truncate,
-- trigger or references: the server never needs them).
grant select, insert, update, delete on table
  public.profiles, public.trips, public.trip_invites, public.trip_members,
  public.charter_answers, public.traveler_private, public.charter_shapes,
  public.shape_votes, public.commitments, public.decisions, public.options,
  public.decision_votes, public.compromises, public.agent_outputs,
  public.option_flags, public.decision_log, public.chat_messages,
  public.agent_calls, public.fx_rates, public.fx_currencies,
  public.weather_cache, public.demo_chat_usage
to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Tables with a demo (anon) select policy: anon + authenticated may select.
grant select on table
  public.trips, public.trip_members, public.charter_answers, public.charter_shapes,
  public.shape_votes, public.commitments, public.decisions, public.options,
  public.decision_votes, public.compromises, public.agent_outputs, public.decision_log
to anon, authenticated;

-- Members-only select (no demo): authenticated only.
grant select on table public.profiles, public.trip_invites, public.chat_messages to authenticated;

-- The two tables the browser may write (RLS restricts to the caller's own row).
grant select, insert, update on table public.charter_answers to authenticated;
grant select, insert, update on table public.traveler_private to authenticated;

-- Everything else (option_flags, agent_calls, fx_rates, fx_currencies,
-- weather_cache, demo_chat_usage) has NO grant for anon/authenticated: service only.

-- Tables created later by this role are not auto-granted to the browser roles.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- PostgreSQL gives EXECUTE to PUBLIC on every new function; take that default away too, so a
-- function added later is NOT callable by anon unless someone grants it on purpose.
alter default privileges revoke execute on functions from public;
-- Sequences: the browser roles never need them.
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
