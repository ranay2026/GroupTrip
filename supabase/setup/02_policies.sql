-- =====================================================================
-- GroupTrip 02_policies.sql  (run SECOND, after 01_schema.sql, before 03_demo_seed.sql)
--
-- What this file does, in plain words:
--   * Turns row level security (RLS) ON for every table. A table with RLS on and
--     no policy returns nothing to the browser.
--   * Adds every policy. In short:
--       - Signed-in members read their own trip's rows.
--       - Anyone (even signed out) can READ the demo trip's rows. Nobody can write
--         them through the API.
--       - traveler_private (the private budget ceiling) can be read and written
--         ONLY by its owner. No member, demo or anon policy exists for it.
--       - The browser may write only its own charter_answers and
--         traveler_private row. Everything else is written by the server
--         (Netlify Functions with the service key, which bypasses RLS).
--       - Service-only tables have RLS on and no policy at all.
--
-- Safe to run again: each policy is dropped (if it exists) and re-created.
-- RLS is never disabled, not even briefly.
-- Policy roles: "anon" only ever gets select on demo rows. Policies that call
-- is_trip_member() are 'to authenticated' only (anon cannot execute it).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Enable RLS on every table
-- ---------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.trips            enable row level security;
alter table public.trip_invites     enable row level security;
alter table public.trip_members     enable row level security;
alter table public.charter_answers  enable row level security;
alter table public.traveler_private enable row level security;
alter table public.charter_shapes   enable row level security;
alter table public.shape_votes      enable row level security;
alter table public.commitments      enable row level security;
alter table public.decisions        enable row level security;
alter table public.options          enable row level security;
alter table public.decision_votes   enable row level security;
alter table public.compromises      enable row level security;
alter table public.agent_outputs    enable row level security;
alter table public.option_flags      enable row level security;
alter table public.decision_log     enable row level security;
alter table public.chat_messages    enable row level security;
alter table public.agent_calls      enable row level security;
alter table public.fx_rates         enable row level security;
alter table public.fx_currencies    enable row level security;
alter table public.weather_cache    enable row level security;
alter table public.demo_chat_usage  enable row level security;

-- ---------------------------------------------------------------------
-- 2. profiles: own row only, read only (written by /api/trip set_profile)
-- ---------------------------------------------------------------------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 3. trips
-- ---------------------------------------------------------------------
drop policy if exists trips_select_demo on public.trips;
create policy trips_select_demo on public.trips
  for select to anon, authenticated
  using (is_demo);

drop policy if exists trips_select_member on public.trips;
create policy trips_select_member on public.trips
  for select to authenticated
  using (public.is_trip_member(id));

-- ---------------------------------------------------------------------
-- 4. trip_invites: members only (NOT the demo)
-- ---------------------------------------------------------------------
drop policy if exists trip_invites_select_member on public.trip_invites;
create policy trip_invites_select_member on public.trip_invites
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 5. trip_members (removed members stay visible to members)
-- ---------------------------------------------------------------------
drop policy if exists trip_members_select_demo on public.trip_members;
create policy trip_members_select_demo on public.trip_members
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists trip_members_select_member on public.trip_members;
create policy trip_members_select_member on public.trip_members
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 6. charter_answers: members read; each member writes only their own row
--    (and not after the charter is locked)
-- ---------------------------------------------------------------------
drop policy if exists charter_answers_select_demo on public.charter_answers;
create policy charter_answers_select_demo on public.charter_answers
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists charter_answers_select_member on public.charter_answers;
create policy charter_answers_select_member on public.charter_answers
  for select to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists charter_answers_insert_own on public.charter_answers;
create policy charter_answers_insert_own on public.charter_answers
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_member(member_id, trip_id)
    and coalesce(public.trip_charter_status(trip_id), 'locked') <> 'locked'
  );

drop policy if exists charter_answers_update_own on public.charter_answers;
create policy charter_answers_update_own on public.charter_answers
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.owns_member(member_id, trip_id)
    and coalesce(public.trip_charter_status(trip_id), 'locked') <> 'locked'
  )
  with check (
    user_id = (select auth.uid())
    and public.owns_member(member_id, trip_id)
    and coalesce(public.trip_charter_status(trip_id), 'locked') <> 'locked'
  );
-- no delete policy

-- ---------------------------------------------------------------------
-- 7. traveler_private: THE private budget ceiling. Owner only.
--    No anon policy, no demo policy, no member policy, no delete policy.
--    The server reads it with the service key after checking membership.
-- ---------------------------------------------------------------------
drop policy if exists traveler_private_select_own on public.traveler_private;
create policy traveler_private_select_own on public.traveler_private
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists traveler_private_insert_own on public.traveler_private;
create policy traveler_private_insert_own on public.traveler_private
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.owns_member(member_id, trip_id)
    and coalesce(public.trip_charter_status(trip_id), 'locked') <> 'locked'
  );

drop policy if exists traveler_private_update_own on public.traveler_private;
create policy traveler_private_update_own on public.traveler_private
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and public.owns_member(member_id, trip_id)
    and coalesce(public.trip_charter_status(trip_id), 'locked') <> 'locked'
  )
  with check (
    user_id = (select auth.uid())
    and public.owns_member(member_id, trip_id)
    and coalesce(public.trip_charter_status(trip_id), 'locked') <> 'locked'
  );

-- ---------------------------------------------------------------------
-- 8. charter_shapes
-- ---------------------------------------------------------------------
drop policy if exists charter_shapes_select_demo on public.charter_shapes;
create policy charter_shapes_select_demo on public.charter_shapes
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists charter_shapes_select_member on public.charter_shapes;
create policy charter_shapes_select_member on public.charter_shapes
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 9. shape_votes: your own ballot always; everyone's only once voting is closed.
--    While voting is open, counts come from trip_tallies().
-- ---------------------------------------------------------------------
drop policy if exists shape_votes_select_own on public.shape_votes;
create policy shape_votes_select_own on public.shape_votes
  for select to authenticated
  using (public.owns_member(member_id, trip_id));

drop policy if exists shape_votes_select_closed on public.shape_votes;
create policy shape_votes_select_closed on public.shape_votes
  for select to authenticated
  using (public.trip_charter_status(trip_id) in ('voting_closed','locked'));

drop policy if exists shape_votes_select_demo on public.shape_votes;
create policy shape_votes_select_demo on public.shape_votes
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

-- ---------------------------------------------------------------------
-- 10. commitments
-- ---------------------------------------------------------------------
drop policy if exists commitments_select_demo on public.commitments;
create policy commitments_select_demo on public.commitments
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists commitments_select_member on public.commitments;
create policy commitments_select_member on public.commitments
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 11. decisions
-- ---------------------------------------------------------------------
drop policy if exists decisions_select_demo on public.decisions;
create policy decisions_select_demo on public.decisions
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists decisions_select_member on public.decisions;
create policy decisions_select_member on public.decisions
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 12. options
-- ---------------------------------------------------------------------
drop policy if exists options_select_demo on public.options;
create policy options_select_demo on public.options
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists options_select_member on public.options;
create policy options_select_member on public.options
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 13. decision_votes: your own always; everyone's once the round is closed
-- ---------------------------------------------------------------------
drop policy if exists decision_votes_select_own on public.decision_votes;
create policy decision_votes_select_own on public.decision_votes
  for select to authenticated
  using (public.owns_member(member_id, trip_id));

drop policy if exists decision_votes_select_closed on public.decision_votes;
create policy decision_votes_select_closed on public.decision_votes
  for select to authenticated
  using (public.decision_round_closed(decision_id, round));

drop policy if exists decision_votes_select_demo on public.decision_votes;
create policy decision_votes_select_demo on public.decision_votes
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

-- ---------------------------------------------------------------------
-- 14. compromises
-- ---------------------------------------------------------------------
drop policy if exists compromises_select_demo on public.compromises;
create policy compromises_select_demo on public.compromises
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists compromises_select_member on public.compromises;
create policy compromises_select_member on public.compromises
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 15. agent_outputs: only PUBLISHED rows (advocate_scores stay hidden until the
--     facilitator table publishes them)
-- ---------------------------------------------------------------------
drop policy if exists agent_outputs_select_demo on public.agent_outputs;
create policy agent_outputs_select_demo on public.agent_outputs
  for select to anon, authenticated
  using (published and public.is_demo_trip(trip_id));

drop policy if exists agent_outputs_select_member on public.agent_outputs;
create policy agent_outputs_select_member on public.agent_outputs
  for select to authenticated
  using (published and public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 16. option_flags: RLS on, NO policy (service role only).
--     This is why the group cannot tell whose advocate flagged an option.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 17. decision_log (append-only is enforced by a trigger in 01_schema.sql)
-- ---------------------------------------------------------------------
drop policy if exists decision_log_select_demo on public.decision_log;
create policy decision_log_select_demo on public.decision_log
  for select to anon, authenticated
  using (public.is_demo_trip(trip_id));

drop policy if exists decision_log_select_member on public.decision_log;
create policy decision_log_select_member on public.decision_log
  for select to authenticated
  using (public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 18. chat_messages: your own messages, and only while you are still a member.
--     Demo chat is never stored.
-- ---------------------------------------------------------------------
drop policy if exists chat_messages_select_own on public.chat_messages;
create policy chat_messages_select_own on public.chat_messages
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_trip_member(trip_id));

-- ---------------------------------------------------------------------
-- 19. Service-only tables: RLS on, deliberately NO policies:
--     agent_calls, fx_rates, fx_currencies, weather_cache, demo_chat_usage
-- ---------------------------------------------------------------------
