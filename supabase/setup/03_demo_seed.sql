-- =====================================================================
-- GroupTrip 03_demo_seed.sql  (run THIRD, after 01_schema.sql and 02_policies.sql)
--
-- What this file does, in plain words:
--   * Creates the public, read-only DEMO trip ("Demo: Seaside week (sample)") so
--     anyone can see the app working without logging in.
--   * EVERYTHING here is invented: four fictional travelers (Demo Traveler A to D,
--     no email, no login), fake budget ceilings, made-up options, made-up weather
--     numbers and made-up exchange rates for a sample date. No real people, no real
--     bookings, no real trip data.
--   * The agent results are PRE-WRITTEN and stored, so visitors to the demo never
--     trigger a Claude call.
--   * Fixed IDs (contract section 9.1): trip 00000000-0000-4000-8000-000000000001,
--     members ...0001aa to ...0001dd. Other rows use ids 00000000-0000-4000-8000-...
--   * The demo is marked is_demo = true. Anyone may READ it (anon select policies);
--     nobody can change it through the API. The fake ceilings in traveler_private
--     are never readable by any policy (they exist only to show the privacy model).
--
-- How to run: paste the whole file into the Supabase SQL editor and press Run
-- (as the default "postgres" role; it bypasses RLS, which is how seeding works).
-- Safe to run again: every insert uses "on conflict do nothing" and the few
-- updates only fill empty links. To REFRESH the demo after editing this file,
-- delete the demo trip first (delete from public.trips where id = '0000...0001';
-- the decision log rows go with it) and run this file again.
--
-- Sample dates: activity happened in Nov-Dec 2026, the sample trip is 10-17 July
-- 2027. The UI labels these as sample dates and hides overdue banners in demo mode.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The trip (links to the organizer and winning shape are filled in below)
-- ---------------------------------------------------------------------
insert into public.trips
  (id, name, destination_hint, is_demo, charter_status, voting_deadline, commitment_deadline,
   charter, locked_at, start_date, end_date, dates_outside_window, created_at)
values
  ('00000000-0000-4000-8000-000000000001',
   'Demo: Seaside week (sample)',
   'A sunny coastal town (sample)',
   true, 'locked', '2026-11-12', '2027-02-01',
   $j${
     "shapeId": "00000000-0000-4000-8000-000000000201",
     "title": "One seaside base, relaxed week",
     "summary": "Pick one coastal town, unpack once, and spend the week at an easy pace with good food nearby.",
     "tripShape": "one_base",
     "window": { "startMonth": 6, "endMonth": 8 },
     "lengthDays": { "min": 7, "max": 10 },
     "budgetBand": "mid_range",
     "vibes": ["relaxed", "food", "nature"],
     "nonNegotiables": ["Good vegetarian food options", "Needs step-free access", "No more than one long travel day"],
     "commitmentDeadline": "2027-02-01",
     "lockedAt": "2026-11-14T12:00:00Z"
   }$j$::jsonb,
   '2026-11-14T12:00:00Z', '2027-07-10', '2027-07-17', false, '2026-10-28T09:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. The four fictional travelers (no user_id, no email)
-- ---------------------------------------------------------------------
insert into public.trip_members (id, trip_id, user_id, display_name, role, joined_at, created_at) values
  ('00000000-0000-4000-8000-0000000001aa', '00000000-0000-4000-8000-000000000001', null, 'Demo Traveler A', 'organizer', '2026-10-28T09:00:00Z', '2026-10-28T09:00:00Z'),
  ('00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-000000000001', null, 'Demo Traveler B', 'traveler',  '2026-10-28T09:30:00Z', '2026-10-28T09:30:00Z'),
  ('00000000-0000-4000-8000-0000000001cc', '00000000-0000-4000-8000-000000000001', null, 'Demo Traveler C', 'traveler',  '2026-10-28T10:00:00Z', '2026-10-28T10:00:00Z'),
  ('00000000-0000-4000-8000-0000000001dd', '00000000-0000-4000-8000-000000000001', null, 'Demo Traveler D', 'traveler',  '2026-10-28T10:30:00Z', '2026-10-28T10:30:00Z')
on conflict (id) do nothing;

update public.trips
   set organizer_member_id = '00000000-0000-4000-8000-0000000001aa'
 where id = '00000000-0000-4000-8000-000000000001' and organizer_member_id is null;

-- ---------------------------------------------------------------------
-- 3. Charter answers (shared) and FAKE private ceilings (never served to anyone)
-- ---------------------------------------------------------------------
insert into public.charter_answers
  (member_id, trip_id, user_id, trip_shape, window_start_month, window_end_month,
   length_min_days, length_max_days, budget_band, vibes, vibe_note, non_negotiables, updated_at, created_at)
values
  ('00000000-0000-4000-8000-0000000001aa', '00000000-0000-4000-8000-000000000001', null, 'one_base', 6, 8, 7, 10, 'mid_range',
   array['relaxed','food'], 'Slow mornings, long lunches.', array['None'], '2026-11-02T10:00:00Z', '2026-11-02T10:00:00Z'),
  ('00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-000000000001', null, 'multi_city', 6, 9, 6, 9, 'mid_range',
   array['culture','food'], 'Markets, old streets and small museums.', array['Good vegetarian food options'], '2026-11-02T11:00:00Z', '2026-11-02T11:00:00Z'),
  ('00000000-0000-4000-8000-0000000001cc', '00000000-0000-4000-8000-000000000001', null, 'one_base', 7, 8, 7, 10, 'mid_range',
   array['nature','relaxed'], 'Quiet evenings and time outdoors.', array['Needs step-free access'], '2026-11-02T12:00:00Z', '2026-11-02T12:00:00Z'),
  ('00000000-0000-4000-8000-0000000001dd', '00000000-0000-4000-8000-000000000001', null, 'one_base', 6, 8, 8, 12, 'comfortable',
   array['adventure','nightlife'], 'Active days, lively evenings.', array['No more than one long travel day'], '2026-11-02T13:00:00Z', '2026-11-02T13:00:00Z')
on conflict (member_id) do nothing;

-- Fake ceilings. Invented numbers. No policy lets anyone read these demo rows.
insert into public.traveler_private (member_id, trip_id, user_id, budget_ceiling_usd, updated_at, created_at) values
  ('00000000-0000-4000-8000-0000000001aa', '00000000-0000-4000-8000-000000000001', null, 2400, '2026-11-02T10:00:00Z', '2026-11-02T10:00:00Z'),
  ('00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-000000000001', null, 1500, '2026-11-02T11:00:00Z', '2026-11-02T11:00:00Z'),
  ('00000000-0000-4000-8000-0000000001cc', '00000000-0000-4000-8000-000000000001', null, 1900, '2026-11-02T12:00:00Z', '2026-11-02T12:00:00Z'),
  ('00000000-0000-4000-8000-0000000001dd', '00000000-0000-4000-8000-000000000001', null, 2800, '2026-11-02T13:00:00Z', '2026-11-02T13:00:00Z')
on conflict (member_id) do nothing;

-- ---------------------------------------------------------------------
-- 4. Decisions (the board): stay (approved after a veto), flight (approved), tickets (queued)
-- ---------------------------------------------------------------------
insert into public.decisions
  (id, trip_id, type, title, priority, decide_by, booking_opens_on, urgent, why, status, round,
   started_at, closed_rule, closed_at, place, weather, created_at)
values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001',
   'limited_inventory_stay', 'Place to stay (limited availability)', 1, '2027-02-11', '2027-02-10', false,
   'Popular places sell out far ahead, so this one is decided first and sets the base for everything else.',
   'approved', 2, '2026-11-16T10:00:00Z', 'majority', '2026-11-27T18:00:00Z',
   $j${"name":"Sample Harbor","admin1":"Demo Region","country":"Demo Country","latitude":0.0,"longitude":0.0,"timezone":"UTC"}$j$::jsonb,
   $j${
     "label": "Typical for these dates, based on 2016–2025. Not a forecast.",
     "place": { "name": "Sample Harbor", "country": "Demo Country" },
     "window": { "start": "07-10", "end": "07-17" },
     "years": { "from": 2016, "to": 2025, "count": 10 },
     "highs": { "c": { "p25": 26, "median": 28, "p75": 30 }, "f": { "p25": 79, "median": 82, "p75": 86 } },
     "lows":  { "c": { "p25": 19, "median": 20, "p75": 22 }, "f": { "p25": 66, "median": 68, "p75": 72 } },
     "extremes": { "hotDayC": 34, "hotDayF": 93, "coldNightC": 16, "coldNightF": 61 },
     "rainChance": 0.05, "wetDayMedianMm": 2.4,
     "cloud": { "meanPct": 18, "bucket": "mostly_sunny" },
     "sunshineHoursMedian": 12.8, "warmestYear": 2022, "coolestYear": 2019,
     "notes": [],
     "summary": "Sample numbers for the demo: usually warm and mostly sunny, with little rain.",
     "attribution": "Weather data by Open-Meteo.com",
     "computedAt": "2026-11-16T09:00:00Z"
   }$j$::jsonb,
   '2026-11-14T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000001',
   'international_flight', 'International flight', 2, '2027-03-05', null, false,
   'Fares and seats change with demand, so flights are decided once the stay is settled.',
   'approved', 1, '2026-11-28T09:00:00Z', 'majority', '2026-12-03T17:00:00Z',
   null, null, '2026-11-14T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-000000000001',
   'timed_tickets', 'Timed-entry tickets', 3, '2027-05-19', null, false,
   'Timed tickets usually open about six weeks ahead, so this one waits its turn.',
   'queued', 1, null, null, null, null, null, '2026-11-14T12:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 5. Options with frozen USD fields (rates for sample dates, see section 11)
-- ---------------------------------------------------------------------
insert into public.options
  (id, decision_id, trip_id, round, label, added_by_member_id, title, details, url,
   price_amount, price_currency, price_basis, manual_usd, usd_amount, usd_source, fx_rate, rate_date,
   filtered, filter_reasons, created_at)
values
  -- Stay, round 1 (frozen on 17 Nov 2026). Option C is filtered: over at least one traveler's budget.
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', 1, 'A',
   '00000000-0000-4000-8000-0000000001aa', 'Harbor View Apartment', 'Two bedrooms, balcony over the harbor (sample listing).', null,
   3200.00, 'EUR', 'group_total', null, 3200 / 0.9350, 'converted', 0.9350, '2026-11-17', false, '{}', '2026-11-16T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', 1, 'B',
   '00000000-0000-4000-8000-0000000001bb', 'Old Town Guesthouse', 'Three rooms, shared courtyard, ten minutes from the market (sample listing).', null,
   2600.00, 'USD', 'group_total', null, 2600, 'usd', null, null, false, '{}', '2026-11-16T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', 1, 'C',
   '00000000-0000-4000-8000-0000000001dd', 'Clifftop Villa', 'Pool and sea views, car recommended (sample listing).', null,
   6400.00, 'EUR', 'group_total', null, 6400 / 0.9350, 'converted', 0.9350, '2026-11-17', true, array['over_budget'], '2026-11-16T13:00:00Z'),
  -- Stay, round 2 (frozen on 24 Nov 2026). The guesthouse carried over; the recommended apartment did not.
  ('00000000-0000-4000-8000-000000000411', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', 2, 'A',
   '00000000-0000-4000-8000-0000000001bb', 'Old Town Guesthouse', 'Three rooms, shared courtyard, ten minutes from the market (sample listing).', null,
   2600.00, 'USD', 'group_total', null, 2600, 'usd', null, null, false, '{}', '2026-11-21T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000412', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', 2, 'B',
   '00000000-0000-4000-8000-0000000001cc', 'Step-free Garden Flat', 'Ground floor, no steps, shaded garden, short walk to the beach (sample listing).', null,
   2100.00, 'GBP', 'group_total', null, 2100 / 0.7900, 'converted', 0.7900, '2026-11-24', false, '{}', '2026-11-21T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000413', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', 2, 'C',
   '00000000-0000-4000-8000-0000000001dd', 'Marina Rooms', 'Four rooms above a cafe, breakfast included (sample listing).', null,
   3500.00, 'CAD', 'group_total', null, 3500 / 1.3700, 'converted', 1.3700, '2026-11-24', false, '{}', '2026-11-21T11:00:00Z'),
  -- Flight, round 1 (frozen on 1 Dec 2026)
  ('00000000-0000-4000-8000-000000000421', '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000001', 1, 'A',
   '00000000-0000-4000-8000-0000000001aa', 'Direct morning flight', 'Non-stop, leaves early, one checked bag (sample fare).', null,
   650.00, 'EUR', 'per_person', null, 650 / 0.9312, 'converted', 0.9312, '2026-12-01', false, '{}', '2026-11-29T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000422', '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000001', 1, 'B',
   '00000000-0000-4000-8000-0000000001bb', 'One-stop midday flight', 'One short connection, cheaper fare (sample fare).', null,
   480.00, 'EUR', 'per_person', null, 480 / 0.9312, 'converted', 0.9312, '2026-12-01', false, '{}', '2026-11-29T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000423', '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000001', 1, 'C',
   '00000000-0000-4000-8000-0000000001dd', 'Overnight flight', 'Leaves late, arrives at dawn (sample fare).', null,
   560.00, 'USD', 'per_person', null, 560, 'usd', null, null, false, '{}', '2026-11-29T11:00:00Z')
on conflict (id) do nothing;

update public.decisions set recommended_option_id = '00000000-0000-4000-8000-000000000412',
                            final_option_id       = '00000000-0000-4000-8000-000000000412'
 where id = '00000000-0000-4000-8000-000000000301' and final_option_id is null;
update public.decisions set recommended_option_id = '00000000-0000-4000-8000-000000000422',
                            final_option_id       = '00000000-0000-4000-8000-000000000422'
 where id = '00000000-0000-4000-8000-000000000302' and final_option_id is null;

-- ---------------------------------------------------------------------
-- 6. Saved agent outputs. Pre-written sample text (model = 'seed'). No ceilings in any of it.
-- ---------------------------------------------------------------------

-- 6a. Phase 1: one argument per traveler
insert into public.agent_outputs (id, trip_id, member_id, kind, output, published, model, created_at) values
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001aa', 'advocate_argument',
   $j${"memberId":"00000000-0000-4000-8000-0000000001aa","priorities":["A relaxed pace","Good food within walking distance","One base for the whole week"],"dealbreakers":[],"argument":"Traveler A wants a slow, easy week: unpack once, eat well, and not spend the holiday on trains. Flexible on almost everything else."}$j$::jsonb,
   true, 'seed', '2026-11-03T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001bb', 'advocate_argument',
   $j${"memberId":"00000000-0000-4000-8000-0000000001bb","priorities":["Local food and markets","Walkable old streets","A little culture"],"dealbreakers":["Needs vegetarian-friendly food"],"argument":"Traveler B would happily visit two towns if the pace stays gentle, and needs vegetarian food to be easy to find wherever the group lands."}$j$::jsonb,
   true, 'seed', '2026-11-03T09:05:00Z'),
  ('00000000-0000-4000-8000-000000000503', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001cc', 'advocate_argument',
   $j${"memberId":"00000000-0000-4000-8000-0000000001cc","priorities":["Step-free access","Quiet evenings","Nature close by"],"dealbreakers":["Step-free access is required"],"argument":"Traveler C is easy-going about almost everything, but step-free access is not optional. Quiet evenings and time outdoors matter most."}$j$::jsonb,
   true, 'seed', '2026-11-03T09:10:00Z'),
  ('00000000-0000-4000-8000-000000000504', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001dd', 'advocate_argument',
   $j${"memberId":"00000000-0000-4000-8000-0000000001dd","priorities":["Active days outdoors","Some lively evenings","Short travel days"],"dealbreakers":["No more than one long travel day"],"argument":"Traveler D wants energy: things to do outdoors by day and somewhere lively at night, with travel kept short."}$j$::jsonb,
   true, 'seed', '2026-11-03T09:15:00Z')
on conflict (id) do nothing;

-- 6b. Phase 1: the facilitator's three shapes (saved output, then the shape rows)
insert into public.agent_outputs (id, trip_id, kind, output, published, model, created_at) values
  ('00000000-0000-4000-8000-000000000505', '00000000-0000-4000-8000-000000000001', 'facilitator_shapes',
   $j${"shapes":[
     {"id":"00000000-0000-4000-8000-000000000201","position":1,"title":"One seaside base, relaxed week","summary":"Pick one coastal town, unpack once, and spend the week at an easy pace with good food nearby.","whoGains":"Travelers A and C get the slow pace and quiet evenings they asked for.","whoGives":"Traveler B sees fewer places, and Traveler D gets fewer big outings.","tripShape":"one_base","window":{"startMonth":6,"endMonth":8},"lengthDays":{"min":7,"max":10},"budgetBand":"mid_range","vibes":["relaxed","food","nature"]},
     {"id":"00000000-0000-4000-8000-000000000202","position":2,"title":"Two towns by the sea","summary":"Split the week between two nearby coastal towns with one short transfer in the middle.","whoGains":"Travelers B and D get more variety and more to explore.","whoGives":"Traveler C faces one more move, and Traveler A repacks once.","tripShape":"multi_city","window":{"startMonth":6,"endMonth":8},"lengthDays":{"min":8,"max":10},"budgetBand":"mid_range","vibes":["culture","food"]},
     {"id":"00000000-0000-4000-8000-000000000203","position":3,"title":"Active coast, adventure week","summary":"One base with plenty to do outdoors: hikes, boat trips and a lively harbor in the evening.","whoGains":"Traveler D gets the active days and nightlife.","whoGives":"Travelers A and C trade some quiet time for a fuller schedule.","tripShape":"one_base","window":{"startMonth":7,"endMonth":9},"lengthDays":{"min":6,"max":9},"budgetBand":"comfortable","vibes":["adventure","nature"]}
   ]}$j$::jsonb,
   true, 'seed', '2026-11-05T10:00:00Z')
on conflict (id) do nothing;

insert into public.charter_shapes
  (id, trip_id, position, title, summary, who_gains, who_gives, trip_shape,
   window_start_month, window_end_month, length_min_days, length_max_days, budget_band, vibes, agent_output_id, created_at)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 1, 'One seaside base, relaxed week',
   'Pick one coastal town, unpack once, and spend the week at an easy pace with good food nearby.',
   'Travelers A and C get the slow pace and quiet evenings they asked for.',
   'Traveler B sees fewer places, and Traveler D gets fewer big outings.',
   'one_base', 6, 8, 7, 10, 'mid_range', array['relaxed','food','nature'], '00000000-0000-4000-8000-000000000505', '2026-11-05T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 2, 'Two towns by the sea',
   'Split the week between two nearby coastal towns with one short transfer in the middle.',
   'Travelers B and D get more variety and more to explore.',
   'Traveler C faces one more move, and Traveler A repacks once.',
   'multi_city', 6, 8, 8, 10, 'mid_range', array['culture','food'], '00000000-0000-4000-8000-000000000505', '2026-11-05T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 3, 'Active coast, adventure week',
   'One base with plenty to do outdoors: hikes, boat trips and a lively harbor in the evening.',
   'Traveler D gets the active days and nightlife.',
   'Travelers A and C trade some quiet time for a fuller schedule.',
   'one_base', 7, 9, 6, 9, 'comfortable', array['adventure','nature'], '00000000-0000-4000-8000-000000000505', '2026-11-05T10:00:00Z')
on conflict (id) do nothing;

update public.trips set winning_shape_id = '00000000-0000-4000-8000-000000000201'
 where id = '00000000-0000-4000-8000-000000000001' and winning_shape_id is null;

-- 6c. Phase 2: advocate scores. One row per member x option, kept in a temporary table
--     so the saved outputs (and the facilitator tables) are built from the same numbers.
create temp table if not exists _demo_scores (
  out_id uuid, decision_id uuid, round smallint, member_id uuid,
  option_id uuid, option_order int, score int, reason text
);
truncate _demo_scores;
insert into _demo_scores values
  -- Stay, round 1: A = apartment (401), B = guesthouse (402). The villa (403) was filtered before scoring.
  ('00000000-0000-4000-8000-000000000511','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000401',1,8,'Harbor views and an easy walk to lunch spots.'),
  ('00000000-0000-4000-8000-000000000511','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000402',2,6,'Charming, but further from the water.'),
  ('00000000-0000-4000-8000-000000000512','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000401',1,7,'Comfortable and close to the harbor cafes.'),
  ('00000000-0000-4000-8000-000000000512','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000402',2,8,'Right by the market and the old streets.'),
  ('00000000-0000-4000-8000-000000000513','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000401',1,5,'Pleasant, but not the quiet setting preferred.'),
  ('00000000-0000-4000-8000-000000000513','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000402',2,6,'Calm courtyard and a gentle neighborhood.'),
  ('00000000-0000-4000-8000-000000000514','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000401',1,7,'Central, with lively evenings nearby.'),
  ('00000000-0000-4000-8000-000000000514','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000402',2,7,'Good location, fewer outdoor options close by.'),
  -- Stay, round 2: A = guesthouse (411), B = garden flat (412), C = marina rooms (413)
  ('00000000-0000-4000-8000-000000000521','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000411',1,6,'Pleasant, but a longer walk to the water.'),
  ('00000000-0000-4000-8000-000000000521','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000412',2,8,'Quiet garden and a short walk to the beach.'),
  ('00000000-0000-4000-8000-000000000521','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000413',3,7,'Breakfast included is a nice touch.'),
  ('00000000-0000-4000-8000-000000000522','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000411',1,8,'Best location for the market and old streets.'),
  ('00000000-0000-4000-8000-000000000522','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000412',2,7,'Lovely, though further from the old town.'),
  ('00000000-0000-4000-8000-000000000522','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000413',3,5,'Handy, but noisy above a cafe.'),
  ('00000000-0000-4000-8000-000000000523','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000411',1,4,'Steps at the entrance make daily life harder.'),
  ('00000000-0000-4000-8000-000000000523','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000412',2,9,'Fully step-free, quiet, and close to nature.'),
  ('00000000-0000-4000-8000-000000000523','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000413',3,6,'Step-free access, but busy in the evenings.'),
  ('00000000-0000-4000-8000-000000000524','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000411',1,7,'Central, good for evenings out.'),
  ('00000000-0000-4000-8000-000000000524','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000412',2,7,'Good base for day trips, quieter at night.'),
  ('00000000-0000-4000-8000-000000000524','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000413',3,8,'Right on the marina, plenty going on.'),
  -- Flight, round 1: A = direct (421), B = one stop (422), C = overnight (423)
  ('00000000-0000-4000-8000-000000000531','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000421',1,8,'Simple and fast, with no connection to worry about.'),
  ('00000000-0000-4000-8000-000000000531','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000422',2,6,'Fine, with one connection to manage.'),
  ('00000000-0000-4000-8000-000000000531','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001aa','00000000-0000-4000-8000-000000000423',3,5,'Arriving at dawn is tiring.'),
  ('00000000-0000-4000-8000-000000000532','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000421',1,5,'Comfortable, but the fare is the highest.'),
  ('00000000-0000-4000-8000-000000000532','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000422',2,9,'Best value, and the connection is short.'),
  ('00000000-0000-4000-8000-000000000532','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001bb','00000000-0000-4000-8000-000000000423',3,6,'Cheaper, but the timing is awkward.'),
  ('00000000-0000-4000-8000-000000000533','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000421',1,9,'Shortest travel day and easiest on the body.'),
  ('00000000-0000-4000-8000-000000000533','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000422',2,5,'A connection means more walking and waiting.'),
  ('00000000-0000-4000-8000-000000000533','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001cc','00000000-0000-4000-8000-000000000423',3,4,'Overnight travel is hard to recover from.'),
  ('00000000-0000-4000-8000-000000000534','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000421',1,7,'Quick, but it costs more.'),
  ('00000000-0000-4000-8000-000000000534','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000422',2,8,'Good balance of price and travel time.'),
  ('00000000-0000-4000-8000-000000000534','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-0000000001dd','00000000-0000-4000-8000-000000000423',3,5,'Eats into the first day.');

-- The sample scores are saved as published (the facilitator tables below already revealed them).
insert into public.agent_outputs (id, trip_id, decision_id, round, member_id, kind, output, published, model, created_at)
select s.out_id,
       '00000000-0000-4000-8000-000000000001',
       s.decision_id, s.round, s.member_id, 'advocate_scores',
       jsonb_build_object(
         'memberId', s.member_id,
         'round', s.round,
         'scores', jsonb_agg(jsonb_build_object('optionId', s.option_id, 'score', s.score,
                                                'reasons', jsonb_build_array(s.reason)) order by s.option_order)),
       true, 'seed',
       case s.round when 2 then '2026-11-24T10:00:00Z'::timestamptz
            else case s.decision_id when '00000000-0000-4000-8000-000000000302' then '2026-12-01T10:00:00Z'::timestamptz
                                    else '2026-11-17T10:00:00Z'::timestamptz end end
from _demo_scores s
group by s.out_id, s.decision_id, s.round, s.member_id
on conflict (id) do nothing;

-- 6d. Phase 2: facilitator tables (rows and columns come from the same numbers)
create temp table if not exists _demo_tables (
  out_id uuid, decision_id uuid, round smallint, recommended uuid, close_call boolean,
  text_ text, totals jsonb, gave_way jsonb, filtered jsonb, compromises jsonb, ts timestamptz
);
truncate _demo_tables;
insert into _demo_tables values
  ('00000000-0000-4000-8000-000000000515','00000000-0000-4000-8000-000000000301',1,'00000000-0000-4000-8000-000000000401', true,
   'It is a close call. The apartment edges ahead on location, and the group can still veto it.',
   $j${"00000000-0000-4000-8000-000000000401":27,"00000000-0000-4000-8000-000000000402":27}$j$::jsonb,
   $j${"00000000-0000-4000-8000-000000000401":["00000000-0000-4000-8000-0000000001bb","00000000-0000-4000-8000-0000000001cc"],"00000000-0000-4000-8000-000000000402":["00000000-0000-4000-8000-0000000001aa"]}$j$::jsonb,
   $j$[{"optionId":"00000000-0000-4000-8000-000000000403","label":"C","title":"Clifftop Villa","reasons":["over_budget"]}]$j$::jsonb,
   $j$[{"memberId":"00000000-0000-4000-8000-0000000001bb","displayName":"Demo Traveler B","onWhat":"Gave up the guesthouse next to the market."},{"memberId":"00000000-0000-4000-8000-0000000001cc","displayName":"Demo Traveler C","onWhat":"Accepted a busier setting than preferred."}]$j$::jsonb,
   '2026-11-17T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000525','00000000-0000-4000-8000-000000000301',2,'00000000-0000-4000-8000-000000000412', false,
   'The step-free garden flat scores highest overall and meets everyone''s limits. Two travelers give way on location.',
   $j${"00000000-0000-4000-8000-000000000411":25,"00000000-0000-4000-8000-000000000412":31,"00000000-0000-4000-8000-000000000413":26}$j$::jsonb,
   $j${"00000000-0000-4000-8000-000000000411":["00000000-0000-4000-8000-0000000001aa","00000000-0000-4000-8000-0000000001cc","00000000-0000-4000-8000-0000000001dd"],"00000000-0000-4000-8000-000000000412":["00000000-0000-4000-8000-0000000001bb","00000000-0000-4000-8000-0000000001dd"],"00000000-0000-4000-8000-000000000413":["00000000-0000-4000-8000-0000000001aa","00000000-0000-4000-8000-0000000001bb","00000000-0000-4000-8000-0000000001cc"]}$j$::jsonb,
   '[]'::jsonb,
   $j$[{"memberId":"00000000-0000-4000-8000-0000000001bb","displayName":"Demo Traveler B","onWhat":"Gave up the old-town location."},{"memberId":"00000000-0000-4000-8000-0000000001dd","displayName":"Demo Traveler D","onWhat":"Gave up the marina and breakfast included."}]$j$::jsonb,
   '2026-11-24T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000535','00000000-0000-4000-8000-000000000302',1,'00000000-0000-4000-8000-000000000422', true,
   'A close call between the direct and one-stop flights. The one-stop fare wins because the travelers who gave way on the stay are not asked to give way again.',
   $j${"00000000-0000-4000-8000-000000000421":29,"00000000-0000-4000-8000-000000000422":28,"00000000-0000-4000-8000-000000000423":20}$j$::jsonb,
   $j${"00000000-0000-4000-8000-000000000421":["00000000-0000-4000-8000-0000000001bb","00000000-0000-4000-8000-0000000001dd"],"00000000-0000-4000-8000-000000000422":["00000000-0000-4000-8000-0000000001aa","00000000-0000-4000-8000-0000000001cc"],"00000000-0000-4000-8000-000000000423":["00000000-0000-4000-8000-0000000001aa","00000000-0000-4000-8000-0000000001bb","00000000-0000-4000-8000-0000000001cc","00000000-0000-4000-8000-0000000001dd"]}$j$::jsonb,
   '[]'::jsonb,
   $j$[{"memberId":"00000000-0000-4000-8000-0000000001aa","displayName":"Demo Traveler A","onWhat":"Accepted a connection on the way."},{"memberId":"00000000-0000-4000-8000-0000000001cc","displayName":"Demo Traveler C","onWhat":"Accepted a longer travel day."}]$j$::jsonb,
   '2026-12-01T11:00:00Z');

insert into public.agent_outputs (id, trip_id, decision_id, round, kind, output, published, model, created_at)
select t.out_id,
       '00000000-0000-4000-8000-000000000001',
       t.decision_id, t.round, 'facilitator_table',
       jsonb_build_object(
         'round', t.round,
         'label', 'Recommendation. Humans decide.',
         'columns', (select jsonb_agg(jsonb_build_object('optionId', o.id, 'label', o.label, 'title', o.title) order by o.label)
                       from public.options o
                      where o.decision_id = t.decision_id and o.round = t.round and not o.filtered),
         'rows', (select jsonb_agg(jsonb_build_object(
                           'memberId', m.id,
                           'displayName', m.display_name,
                           'scores', (select jsonb_object_agg(s.option_id::text, s.score) from _demo_scores s
                                       where s.decision_id = t.decision_id and s.round = t.round and s.member_id = m.id),
                           'reasons', (select jsonb_object_agg(s.option_id::text, jsonb_build_array(s.reason)) from _demo_scores s
                                        where s.decision_id = t.decision_id and s.round = t.round and s.member_id = m.id))
                         order by m.id)
                    from public.trip_members m
                   where m.trip_id = '00000000-0000-4000-8000-000000000001'),
         'totals', t.totals,
         'gaveWay', t.gave_way,
         'filtered', t.filtered,
         'recommendedOptionId', t.recommended,
         'closeCall', t.close_call,
         'recommendationText', t.text_,
         'compromises', t.compromises),
       true, 'seed', t.ts
from _demo_tables t
on conflict (id) do nothing;

drop table if exists _demo_tables;
drop table if exists _demo_scores;

-- ---------------------------------------------------------------------
-- 7. Charter ballots (approval voting) and "I'm in" commitments
-- ---------------------------------------------------------------------
insert into public.shape_votes (trip_id, member_id, shape_ids, updated_at, created_at) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001aa',
   array['00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000202']::uuid[], '2026-11-08T09:00:00Z', '2026-11-08T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001bb',
   array['00000000-0000-4000-8000-000000000201']::uuid[], '2026-11-08T10:00:00Z', '2026-11-08T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001cc',
   array['00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000203']::uuid[], '2026-11-08T11:00:00Z', '2026-11-08T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001dd',
   array['00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000202']::uuid[], '2026-11-08T12:00:00Z', '2026-11-08T12:00:00Z')
on conflict (trip_id, member_id) do nothing;

insert into public.commitments (trip_id, member_id, status, updated_at, created_at) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001aa', 'in', '2026-11-15T09:00:00Z', '2026-11-15T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001bb', 'in', '2026-11-15T10:00:00Z', '2026-11-15T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001cc', 'in', '2026-11-15T11:00:00Z', '2026-11-15T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000001dd', 'in', '2026-11-15T12:00:00Z', '2026-11-15T12:00:00Z')
on conflict (trip_id, member_id) do nothing;

-- ---------------------------------------------------------------------
-- 8. Decision votes: stay round 1 has ONE veto (with a reason); round 2 and the flight pass
-- ---------------------------------------------------------------------
insert into public.decision_votes (decision_id, round, member_id, trip_id, vote, reason, updated_at, created_at) values
  ('00000000-0000-4000-8000-000000000301', 1, '00000000-0000-4000-8000-0000000001aa', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-19T09:00:00Z', '2026-11-19T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 1, '00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-19T10:00:00Z', '2026-11-19T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 1, '00000000-0000-4000-8000-0000000001cc', '00000000-0000-4000-8000-000000000001', 'veto',
   'Too cramped for four people for a whole week, and the sleeping spaces are tight.', '2026-11-19T11:00:00Z', '2026-11-19T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 1, '00000000-0000-4000-8000-0000000001dd', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-19T12:00:00Z', '2026-11-19T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 2, '00000000-0000-4000-8000-0000000001aa', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-26T09:00:00Z', '2026-11-26T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 2, '00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-26T10:00:00Z', '2026-11-26T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 2, '00000000-0000-4000-8000-0000000001cc', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-26T11:00:00Z', '2026-11-26T11:00:00Z'),
  ('00000000-0000-4000-8000-000000000301', 2, '00000000-0000-4000-8000-0000000001dd', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-11-26T12:00:00Z', '2026-11-26T12:00:00Z'),
  ('00000000-0000-4000-8000-000000000302', 1, '00000000-0000-4000-8000-0000000001aa', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-12-02T09:00:00Z', '2026-12-02T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000302', 1, '00000000-0000-4000-8000-0000000001bb', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-12-02T10:00:00Z', '2026-12-02T10:00:00Z'),
  ('00000000-0000-4000-8000-000000000302', 1, '00000000-0000-4000-8000-0000000001cc', '00000000-0000-4000-8000-000000000001', 'approve', null, '2026-12-02T11:00:00Z', '2026-12-02T11:00:00Z')
on conflict (decision_id, round, member_id) do nothing;

-- ---------------------------------------------------------------------
-- 9. Compromises (written when each decision was approved)
-- ---------------------------------------------------------------------
insert into public.compromises (id, trip_id, decision_id, member_id, on_what, created_at) values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-0000000001bb', 'Gave up the old-town location.', '2026-11-27T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000602', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-0000000001dd', 'Gave up the marina and breakfast included.', '2026-11-27T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000603', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-0000000001aa', 'Accepted a connection on the way.', '2026-12-03T17:00:00Z'),
  ('00000000-0000-4000-8000-000000000604', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-0000000001cc', 'Accepted a longer travel day.', '2026-12-03T17:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 10. Decision log (append-only). Display names are snapshotted. No ceilings.
-- ---------------------------------------------------------------------
insert into public.decision_log (id, trip_id, decision_id, kind, entry, created_at)
select '00000000-0000-4000-8000-000000000701', t.id, null, 'charter_locked',
       t.charter || jsonb_build_object('votes', jsonb_build_array(
         jsonb_build_object('shapeId', '00000000-0000-4000-8000-000000000201', 'title', 'One seaside base, relaxed week', 'approvals', 4,
                            'approvedBy', jsonb_build_array('Demo Traveler A','Demo Traveler B','Demo Traveler C','Demo Traveler D')),
         jsonb_build_object('shapeId', '00000000-0000-4000-8000-000000000202', 'title', 'Two towns by the sea', 'approvals', 2,
                            'approvedBy', jsonb_build_array('Demo Traveler A','Demo Traveler D')),
         jsonb_build_object('shapeId', '00000000-0000-4000-8000-000000000203', 'title', 'Active coast, adventure week', 'approvals', 1,
                            'approvedBy', jsonb_build_array('Demo Traveler C')))),
       '2026-11-14T12:00:00Z'
  from public.trips t
 where t.id = '00000000-0000-4000-8000-000000000001'
on conflict (id) do nothing;

insert into public.decision_log (id, trip_id, decision_id, kind, entry, created_at) values
  ('00000000-0000-4000-8000-000000000702', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000301', 'round_vetoed',
   $j${"round":1,"vetoes":[{"displayName":"Demo Traveler C","reason":"Too cramped for four people for a whole week, and the sleeping spaces are tight."}]}$j$::jsonb,
   '2026-11-20T09:00:00Z'),
  ('00000000-0000-4000-8000-000000000703', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000301', 'decision_approved',
   $j${
     "type":"limited_inventory_stay","title":"Place to stay (limited availability)","round":2,"closedRule":"majority",
     "chosenOption":{"id":"00000000-0000-4000-8000-000000000412","label":"B","title":"Step-free Garden Flat","priceAmount":2100,"priceCurrency":"GBP","usdAmount":2658.23,"usdSource":"converted","rateDate":"2026-11-24"},
     "votes":{"approve":4,"veto":0},
     "vetoes":[{"displayName":"Demo Traveler C","reason":"Too cramped for four people for a whole week, and the sleeping spaces are tight.","round":1}],
     "compromises":[{"memberId":"00000000-0000-4000-8000-0000000001bb","displayName":"Demo Traveler B","onWhat":"Gave up the old-town location."},{"memberId":"00000000-0000-4000-8000-0000000001dd","displayName":"Demo Traveler D","onWhat":"Gave up the marina and breakfast included."}],
     "agentOutputIds":["00000000-0000-4000-8000-000000000525"]
   }$j$::jsonb,
   '2026-11-27T18:00:00Z'),
  ('00000000-0000-4000-8000-000000000704', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000302', 'decision_approved',
   $j${
     "type":"international_flight","title":"International flight","round":1,"closedRule":"majority",
     "chosenOption":{"id":"00000000-0000-4000-8000-000000000422","label":"B","title":"One-stop midday flight","priceAmount":480,"priceCurrency":"EUR","usdAmount":515.46,"usdSource":"converted","rateDate":"2026-12-01"},
     "votes":{"approve":3,"veto":0},
     "vetoes":[],
     "compromises":[{"memberId":"00000000-0000-4000-8000-0000000001aa","displayName":"Demo Traveler A","onWhat":"Accepted a connection on the way."},{"memberId":"00000000-0000-4000-8000-0000000001cc","displayName":"Demo Traveler C","onWhat":"Accepted a longer travel day."}],
     "agentOutputIds":["00000000-0000-4000-8000-000000000535"]
   }$j$::jsonb,
   '2026-12-03T17:00:00Z')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 11. Sample exchange rates (invented numbers for sample dates) and weather cache
--     fetched_on is a past sample date, so the live app still refreshes on first use today.
-- ---------------------------------------------------------------------
insert into public.fx_rates (rate_date, base, quote, rate, fetched_on, fetched_at) values
  ('2026-11-17', 'USD', 'EUR', 0.9350, '2026-11-17', '2026-11-17T08:00:00Z'),
  ('2026-11-24', 'USD', 'EUR', 0.9330, '2026-11-24', '2026-11-24T08:00:00Z'),
  ('2026-11-24', 'USD', 'GBP', 0.7900, '2026-11-24', '2026-11-24T08:00:00Z'),
  ('2026-11-24', 'USD', 'CAD', 1.3700, '2026-11-24', '2026-11-24T08:00:00Z'),
  ('2026-12-01', 'USD', 'EUR', 0.9312, '2026-12-01', '2026-12-01T08:00:00Z'),
  ('2026-12-01', 'USD', 'GBP', 0.7880, '2026-12-01', '2026-12-01T08:00:00Z'),
  ('2026-12-01', 'USD', 'CAD', 1.3650, '2026-12-01', '2026-12-01T08:00:00Z'),
  ('2026-12-01', 'USD', 'JPY', 151.20, '2026-12-01', '2026-12-01T08:00:00Z'),
  ('2026-12-01', 'USD', 'AUD', 1.5200, '2026-12-01', '2026-12-01T08:00:00Z')
on conflict (rate_date, base, quote) do nothing;

insert into public.fx_currencies (code, name, fetched_on) values
  ('EUR', 'Euro', '2026-12-01'),
  ('GBP', 'British Pound', '2026-12-01'),
  ('CAD', 'Canadian Dollar', '2026-12-01'),
  ('JPY', 'Japanese Yen', '2026-12-01'),
  ('AUD', 'Australian Dollar', '2026-12-01')
on conflict (code) do nothing;

-- Sample cache entry for the invented place (0.0, 0.0 is open sea, so no real search can collide with it).
insert into public.weather_cache (key, summary)
select '0.0|0.0|07-10|07-17|2016-2025', d.weather - 'place'
  from public.decisions d
 where d.id = '00000000-0000-4000-8000-000000000301' and d.weather is not null
on conflict (key) do nothing;
