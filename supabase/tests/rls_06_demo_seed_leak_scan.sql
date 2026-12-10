-- =====================================================================
-- GroupTrip RLS test rls_06_demo_seed_leak_scan.sql  (QA, Mateo)
-- Tests: everything an anonymous visitor can read from the demo seed contains no
-- budget ceiling number, no real-looking email and no "limit of" style sentence.
-- Run AFTER 01_schema.sql, 02_policies.sql and 03_demo_seed.sql, as the default
-- postgres role. One transaction, ends with ROLLBACK. If the seed is not loaded the
-- test says so and passes nothing silently.
-- PASS: notices say "ok ...". FAIL: stops with an error starting "FAIL [label]".
-- =====================================================================
begin;

do $t$
declare
  ceilings numeric[];
  c numeric;
  pat text;
  n int;
  tbl text;
  anon_tables text[] := array['agent_outputs','charter_answers','charter_shapes','commitments','compromises',
    'decision_log','decision_votes','decisions','options','shape_votes','trip_members','trips'];
  blob text := '';
  piece text;
begin
  select array_agg(budget_ceiling_usd) into ceilings
  from public.traveler_private p join public.trips t on t.id = p.trip_id where t.is_demo;
  if ceilings is null then
    raise notice 'skip  demo seed not loaded, nothing to scan';
    return;
  end if;

  set local role anon;
  foreach tbl in array anon_tables loop
    execute format('select coalesce(string_agg(row_to_json(x)::text, E''\n''), '''') from public.%I x', tbl) into piece;
    blob := blob || E'\n' || piece;
  end loop;
  reset role;

  if length(blob) < 500 then raise exception 'FAIL [anon sees the demo story]: only % characters readable', length(blob); end if;
  raise notice 'ok   anon can read the demo story (% characters)', length(blob);

  foreach c in array ceilings loop
    -- plain, comma-grouped and "2.4k" forms, not part of a longer number
    foreach pat in array array[c::bigint::text, to_char(c, 'FM999,999,999'), to_char(c / 1000, 'FM999.9') || 'k'] loop
      select count(*) into n from regexp_matches(blob, '(^|[^0-9.,])' || replace(pat, '.', '\.') || '([^0-9]|$)', 'g');
      if n > 0 then raise exception 'FAIL [no demo ceiling in public data]: a ceiling appears % time(s) as "%"', n, pat; end if;
    end loop;
  end loop;
  raise notice 'ok   no demo ceiling appears in anything anon can read';

  select count(*) into n from (select (regexp_matches(blob, '([A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'g'))[1] e) q
  where e !~* '@example\.(com|org|net)$';
  if n > 0 then raise exception 'FAIL [demo emails]: % non-example email(s) in public demo data', n; end if;
  raise notice 'ok   no real-looking email in public demo data';

  select count(*) into n from regexp_matches(blob, '(limit of|ceiling of|my ceiling|their ceiling|max(imum)? budget (is|of))', 'gi');
  if n > 0 then raise exception 'FAIL [no whose-limit sentences]: % match(es)', n; end if;
  raise notice 'ok   no sentence reveals whose limit it is';
end
$t$;

rollback;
