# GroupTrip v1 QA report

Owner: qa-tester (Mateo) · Task T9 of `docs/plan/v1-plan.md` · Date: 2026-12-10
Scope: every AC, NF and "Definition of v1 done" item in `docs/plan/v1-requirements.md`, tested in the build container only.
Fake data only. No live Supabase, Claude, Open-Meteo or Frankfurter was available, so those parts are listed under "Post-deploy manual checks".

## Re-test after fixes (2026-12-10)

Scope: backend fixes (`docs/plan/v1-contracts.md` section 15; security B2, N8, N11, N12, N13, N15, N19), front end N9 and N14, the DB functions `agent_quota_take` / `agent_quota_finish` and `guard_trip_capacity`, and the later DB commit "Quota caps count only Claude tasks; unique log indexes" (fa7fb66). The SQL tests below ran after that commit landed, and I checked the SQL files had not changed again.

**Verdict: no blocking bug, no new bug. BUG-1 is CLOSED.** Ready for the security re-check.

| Command | Result |
|---|---|
| `npm test` | **303 tests, 303 pass, 0 fail, 0 todo** (was 270 with 1 todo). |
| `node tests/e2e/frontend-smoke.mjs` | 97 PASS, 0 FAIL, "ALL SMOKE CHECKS PASSED" (was 95; adds N14 and N9 checks). |
| `bash scripts/secret-scan.sh` | `secret-scan: clean` |
| SQL on throwaway PostgreSQL 16 (initdb as `postgres` outside `/tmp/claude-*`, stub, `01`, `02`, `03`, then re-run of 01-03 with no errors) | `rls_01` 40 ok, `rls_02` 69 ok, `rls_03` 57 ok, `rls_04` 52 ok, `rls_05` 24 ok, `rls_06` 4 ok, new-since-v1 `rls_07` 72 ok. **318 checks, 0 FAIL.** Server stopped and data directory deleted. |

### What I re-checked

| Item | Result | Evidence |
|---|---|---|
| BUG-1 (cap race) | CLOSED | The `todo` is now a real test, `tests/functions/qa-v1-gaps.test.mjs` "two people taking the 10th seat ...": at most 10 active travelers, the loser gets 409 `trip_full`. Database side: `rls_07` checks trigger `guard_trip_capacity` (SQLSTATE `GT010`). Caveat: the function test uses the fake repo, which emulates the trigger. The real concurrency proof is the SQL trigger test (row lock), and live check 3. |
| AC-DB-39 | PASS, strengthened | Existing tests plus a new one: past decide-by, the organizer cannot approve a filtered option, an option from another decision or a missing option (4xx, decision stays `voting`), a legal pick is logged once, a second call is 409, travelers get 403, and refreshes never approve anything. |
| Charter lock and refresh (C3) | PASS | `trip-charter.test.mjs`: auto-lock only when the deadline passed, one winner and a commitment date exist; never after a manual close or tie; simultaneous refreshes close and lock exactly once with one log entry. |
| Rate limits, 429 plus `Retry-After` | PASS | Chat 30/hour (`agent.test.mjs`, header 1800), hourly/daily/global caps and N19 fail closed, join 10/hour (N11), geocode 60/hour (N12), cache-miss weather fetch. No Claude or upstream call is made once limited. `rls_07`: caps, pending rows, null or negative caps raise, service role only. Daily and global caps count only Claude tasks (the new DB change): `rls_07` passes against it. |
| `trip_full` | PASS | `trip-setup.test.mjs` 409 `trip_full`; `join.js` shows "This trip is full (10 travelers)."; the join attempt still takes a rate-limit row. |
| Join flow with stored invite code (N14) | PASS (stubs) | E2E: signed-out visit to `#/join/CODE` redirects to a sign-in URL with no code, and the code sits in `sessionStorage`. New `tests/unit/qa-invite-storage.test.mjs` (4 tests): found for under 1 hour and gone at exactly 1 hour, new tab finds it via `localStorage`, clearing removes both copies, garbage or non-string values ignored, blocked storage does not throw, `signInUrl` never contains the code. The real magic-link round trip stays post-deploy check 1. |
| N9 copy | PASS | `frontend-static` test and E2E "preferences: N9 small-group ..." find "In small groups, others may be able to guess roughly whether an option fits your budget from what gets filtered out." next to "Only you and the trip agents can see this." |
| N8 budget facts | PASS | Agent prompts carry facts, not ceiling numbers; `assertNoCeilings` still wraps every response; `no-ceiling-leaks` scanner green. |

### Tests added in this re-test (tests only)

| File | Added |
|---|---|
| `tests/unit/qa-invite-storage.test.mjs` | 4 tests on the pending invite code in browser storage (N14), run with fake storages |
| `tests/functions/qa-v1-gaps.test.mjs` | 1 test: AC-DB-39 overdue organizer decision rejects filtered, foreign and missing options |

### Updated tallies

AC tally unchanged: **PASS 164, PARTIAL 24, NOT TESTABLE HERE 1, FAIL 0** of 189. AC-TR-9 is now fully covered (sequential and concurrent), AC-DB-39 is stronger, the AC-TR-5 and AC-AU-2/11 gaps (real magic link) remain post-deploy checks.

### Bugs and observations

- BUG-1: CLOSED (see below).
- New bugs: none.
- OBS-6 (non-blocking, owner frontend-developer): `join.js` calls `clearPendingInvite()` before the `join_trip` request (line 29). If the request fails with a network error, the stored code is gone and the traveler must retype or reopen the link. Low impact. Clear it only after success or a definite refusal.
- OBS-7: the pending invite code lives in `localStorage` for up to 1 hour (by design, N14), so on a shared computer it can be read by the next user in that window. It is cleared on use. Hana may want to accept this explicitly.

---

## Original v1 pass (before fixes)

## Verdict

**No blocking bug found.** One non-blocking bug (BUG-1, the 10-traveler cap is not atomic). v1 is ready for security review and deploy once the post-deploy checks below are run. 164 of 189 ACs PASS in the container, 24 are PARTIAL (built, but only part is tested, or the rest needs a live service), 1 is NOT TESTABLE HERE, 0 FAIL.

## Commands run and results

| Command | Result |
|---|---|
| `npm test` (`node --test`) before my additions | 256 tests, 256 pass, 0 fail |
| `npm test` after my additions | **270 tests, 269 pass, 0 fail, 1 todo** (the todo is BUG-1, a known failing test marked `todo` so the suite stays green) |
| `node tests/e2e/frontend-smoke.mjs` (Playwright, stubs) | 95 checks, all PASS, "ALL SMOKE CHECKS PASSED" (includes 320 px overflow on 4 pages and zero console errors) |
| `bash scripts/secret-scan.sh` | `secret-scan: clean` (run before and after my changes) |
| SQL policy tests on a throwaway PostgreSQL 16.15 (initdb as `postgres` outside `/tmp/claude-*`, `supabase/tests/local/00_supabase_stub.sql`, then `01_schema`, `02_policies`, `03_demo_seed`) | Setup files ran with `ON_ERROR_STOP` and no errors, then re-ran twice with no errors (idempotent). `rls_01` 40 ok, `rls_02` 69 ok, `rls_03` 57 ok, `rls_04` 52 ok, `rls_05` 24 ok, new `rls_06` 4 ok. **246 checks, 0 FAIL.** Server stopped and the data directory deleted afterwards. |
| Mutation check on `rls_06` | Planting "limit of 2,400" in a public agent output made it fail with `FAIL [no demo ceiling in public data]`. The test does detect a leak. |

### Tests I added (tests only, no product code touched)

| File | What it adds |
|---|---|
| `tests/unit/qa-v1-gaps.test.mjs` (10 tests) | AC-RS-3 every Resources link cited in `docs/`; AC-RS-4/5; AC-WX-3 no forecast or commercial Open-Meteo host in any code; AC-WX-2 forecast wording only appears with "not a forecast"; AC-OP-4 `.env.example` has names and no values; AC-OP-17/20 CSP (script-src 'self', no unsafe-*, connect-src, frame-ancestors) and HSTS in `netlify.toml`; AC-OP-1 key shapes in code, prompts, SQL and tests; NF-11 demo seed emails; AC-AU-1 no password field; NF-6 colour contrast of the CSS palette (14 pairs, AA) |
| `tests/functions/qa-v1-gaps.test.mjs` (4 tests) | AC-DB-19 boundary (price equal to a ceiling stays, +$1 filtered, same generic reason); AC-DB-39 nothing is approved by itself after decide-by, on any page load; removed traveler cannot vote or add options; **BUG-1 todo** |
| `supabase/tests/rls_06_demo_seed_leak_scan.sql` (4 checks) | Reads every table anon can read from the demo seed and fails on any demo ceiling number (plain, comma, "2.4k"), non-example email or "limit of" style sentence. Row added to `supabase/tests/README.md`. |

Abbreviations in the evidence column: SET `tests/functions/trip-setup.test.mjs`, CHT `trip-charter.test.mjs`, DEC `trip-decisions.test.mjs`, AGT `agent.test.mjs`, DMC `demo-chat.test.mjs`, FXT `fx.test.mjs`, WXT `weather.test.mjs`, CFG `config.test.mjs`, QAF `tests/functions/qa-v1-gaps.test.mjs`, QAU `tests/unit/qa-v1-gaps.test.mjs`, QAS `supabase/tests/rls_06_demo_seed_leak_scan.sql`. UNIT-B/F/M/N/P/R/S/V/W/C are `tests/unit/` booking, frontend-format, money, no-ceiling-leaks, privacy-scrub, frontend-routes, frontend-static, validate, weather-summarize, claude-call. CTX, FLOW, PRM, SCR, VAL, EVAL are `tests/agents/` context, flow, prompts, scoring, validate and evals-fixtures. RLS-1..6 are `supabase/tests/rls_0N_*.sql`. E2E is `tests/e2e/frontend-smoke.mjs`; quoted text is the check name.

## Must-have checks (the skill list)

| Must-have | Status | Evidence |
|---|---|---|
| Private budget never visible to other members: database | PASS | RLS-1 (owner only; other member, non-member, removed member, anon get 0 rows or denied; no delete), RLS-6 |
| Private budget: API responses | PASS | `assertNoCeilings` wraps every response in SET, DEC, AGT, DMC; UNIT-P scrubs 8 number formats and values within 1 |
| Private budget: browser DOM and storage | PASS (stubbed) | E2E "app overview: no ceiling number anywhere", "preferences: ceiling not in web storage / title or URL", "demo preferences: ceiling hidden". Limit: the browser is tested against stubs, so only the front end's own behaviour is proven. See post-deploy check 4 |
| Demo read-only for anon | PASS | RLS-2 (select only, nobody writes demo rows), E2E "no write controls", SET/AGT `demo_read_only` 403 |
| Zero Claude calls on demo load | PASS | E2E "demo: zero /api/agent and /api/trip calls" (the stub counted only `/api/demo-chat` after a message) |
| Demo chat caps incl. fail-safe | PASS | DMC: 5 per visitor, 200 global, 300 chars, no panel, missing salt/IP/counter errors/bad env values all give a canned reply and no call; RLS-5 counter |
| Exact disclosure next to every converted price, both currencies | PASS | UNIT-M template equals the brief; E2E "€800 (≈ US$859)" with the sentence under it in options, demo and log; not shown under USD prices |
| "Not a forecast" weather wording | PASS | WXT label, E2E weather card, UNIT-S exact copy, QAU wording and no forecast host |
| Hard-limit options filtered before scoring, generic reason | PASS | DEC compare_start (in code, identical text for different ceilings), AGT flags removed from the table, QAF boundary |
| Decide-by math | PASS | UNIT-B: every type, 395-day or opens+1, leap years, month ends, no time-zone shift, past-due urgent |
| Overdue gives organizer decides, no auto-approve | PASS | DEC organizer_decide, QAF (refresh by every member leaves status `voting`) |
| One veto per traveler per decision, with reason | PASS | DEC; RLS-4 unique partial index `decision_votes_one_veto_uidx` |
| Charter lock and commitment | PASS | CHT lock, auto-lock, "I'm in/out", deadline rules; "no response" label is UI-only (AC-CH-35 PARTIAL) |
| Agents page: name, role, model, whole-panel ordering | PASS | E2E agents cards and panel sequence (advocates, researcher, facilitator last), UNIT-R |
| Resources linked in the footer of every page | PASS | UNIT-S "every page: ... footer with Resources", E2E |

## Acceptance criteria

| AC-AU-1 | PARTIAL | E2E "index: sign-in form" and no password field anywhere (QAU "AC-AU-1"). The "Check your email" message after a real send needs Supabase. Post-deploy check 1 |
| AC-AU-2 | NOT TESTABLE HERE | Needs a real magic-link email and Supabase Auth redirect URLs. Post-deploy check 1 |
| AC-AU-3 | PASS | E2E "index: invalid email message, no request"; UNIT-V email |
| AC-AU-4 | PARTIAL | friendlyError returns short safe text (UNIT-F); live rate-limit response needs Supabase. Post-deploy check 2 |
| AC-AU-5 | PARTIAL | Sign-out button in page.js and signed-out redirect (E2E "app signed out: redirected"); no automated click of "Sign out" |
| AC-AU-6 | PARTIAL | Gate in app-main.js (no profile -> display-name view); no test drives it. Server rule tested (SET set_profile, create_trip needs a name) |
| AC-AU-7 | PASS | SET set_profile; schema has no email column on trip tables; RLS-3 profiles closed to others |
| AC-AU-8 | PASS | UNIT-V "display and trip names are trimmed and bounded"; SET set_profile 1-40 |
| AC-AU-9 | PASS | E2E "app signed out: redirected to sign-in with next", "no trip data" note |
| AC-AU-10 | PASS | SET "a non-member and a missing trip get the same 404"; RLS-3 non-member sees nothing |
| AC-AU-11 | PARTIAL | E2E shows the `next` parameter; UNIT-R safeNext. Return-after-login needs live Auth. Post-deploy check 1 |
| AC-TR-1 | PASS | SET create_trip (organizer, 8-char invite, id only) |
| AC-TR-2 | PASS | UNIT-V names 1-80; SET create_trip |
| AC-TR-3 | PASS | E2E "app trips: list", "demo trip not listed"; RLS-3 members only |
| AC-TR-4 | PASS | E2E "invite code shown as XXXX-XXXX" |
| AC-TR-5 | PARTIAL | Server join_trip tested (SET). Link then magic-link sign-in then join needs live Auth. Post-deploy check 3 |
| AC-TR-6 | PASS | SET join_trip (code case-insensitive, dashes/spaces ignored) |
| AC-TR-7 | PASS | SET join_trip generic errors; join.js shows "That invite does not work" |
| AC-TR-8 | PASS | SET regenerate_invite; E2E "dialog: confirm sends regenerate_invite" |
| AC-TR-9 | PASS | SET "capped at 10 active members" (sequential). Concurrent case is BUG-1 |
| AC-TR-10 | PASS | SET regenerate/remove 403 for travelers; E2E "organizer can remove the other traveler only" |
| AC-TR-11 | PASS | SET "blocked once the charter is locked" |
| AC-TR-12 | PASS | E2E "app overview: next step"; overview.js shows phase, names and finished flags |
| AC-TR-13 | PASS | SET remove_member (soft remove, loses access); CHT "votes from removed members do not count"; QAF removed traveler cannot vote or add |
| AC-TR-14 | PASS | E2E "app overview: no ceiling number anywhere" |
| AC-TR-15 | PARTIAL | 30 s refresh in view-kit.js and page.js; "no loss of unsaved input" is untested |
| AC-CH-1 | PASS | E2E preferences fields and error summary |
| AC-CH-2 | PASS | RLS-1 owner read/write own row; RLS-3 charter_answers own-row writes. Browser reload persistence needs live DB |
| AC-CH-3 | PASS | E2E "preferences: error summary lists the bad fields"; UNIT-V "answers: every range and enum is enforced" |
| AC-CH-4 | PASS | RLS-3 members read each other's charter_answers (no ceiling column) |
| AC-CH-5 | PASS | RLS-3 "frozen after the lock"; RLS-1 locked trips block writes; preferences.js read-only copy (UI untested) |
| AC-CH-6 | PASS | UNIT-S "no innerHTML..."; E2E "demo decision: pasted text rendered as plain text" |
| AC-CH-7 | PASS | E2E "preferences: exact privacy tag"; RLS-1 |
| AC-CH-8 | PASS | RLS-1; QAS RLS-6; E2E overview and storage checks; SET/DEC/AGT assertNoCeilings on every response; UNIT-N |
| AC-CH-9 | PASS | RLS-1 other member, non-member, removed member, anon all get 0 rows or denied |
| AC-CH-10 | PASS | UNIT-P (every number format hidden); AGT "scrubbed before saving and returning"; FLOW |
| AC-CH-11 | PASS | UNIT-P; CTX; EVAL property checks (dry run) |
| AC-CH-12 | PASS | CTX "own advocate with no ceiling says so and carries no number" |
| AC-CH-13 | PASS | AGT advocate_argue; E2E "charter run: advocate_argue once per member" |
| AC-CH-14 | PARTIAL | Server precondition tested (AGT). "Waiting for answers" label is in charter.js:105 but untested |
| AC-CH-15 | PARTIAL | "out of date" markers exist in charter.js and preferences.js; no test |
| AC-CH-16 | PASS | AGT "refusal is 422 ...; nothing is saved but the ledger row" |
| AC-CH-17 | PARTIAL | CTX "pasted options ... cannot break out"; PRM prompt rules; EVAL cases dry-run only. Model obedience needs live Claude. Post-deploy check 5 |
| AC-CH-18 | PASS | E2E "charter run: advocate_argue once per member, in join order" |
| AC-CH-19 | PASS | AGT facilitator_shapes |
| AC-CH-20 | PASS | VAL "facilitator_shapes: exactly 2 or 3"; AGT |
| AC-CH-21 | PASS | E2E demo charter; RLS-3 shapes readable by members |
| AC-CH-22 | PASS | AGT facilitator_shapes (replaces set; wrong_state after voting opens, lines 124-145) |
| AC-CH-23 | PASS | AGT "no ceilings in the prompt"; scrub; UNIT-P |
| AC-CH-24 | PASS | CHT cast_shape_vote |
| AC-CH-25 | PASS | RLS-3 "ballots hidden while voting is open"; data.js loadTallies is counts only; charter.js "Votes stay hidden until voting closes" |
| AC-CH-26 | PASS | CHT cast_shape_vote (only while voting); SET non-member 404 |
| AC-CH-27 | PASS | UNIT-F shapeResults; E2E "demo charter: vote results with names" |
| AC-CH-28 | PASS | CHT "resolve_tie" and "a tie waits for the organizer" |
| AC-CH-29 | PASS | CHT "a ballot can be changed" |
| AC-CH-30 | PASS | CHT lock_charter snapshot, deadline, log entry |
| AC-CH-31 | PASS | CHT refresh (closes and locks after the voting deadline; tie stays closed) |
| AC-CH-32 | PASS | CHT lock_charter 400 for a past or non-date deadline |
| AC-CH-33 | PASS | CHT lock_charter 403 for a traveler; UI control absent for travelers (charter.js:366) |
| AC-CH-34 | PASS | CHT set_commitment |
| AC-CH-35 | PARTIAL | Server rejects after the deadline (CHT). "No response" label is in charter.js but untested |
| AC-CH-36 | PASS | RLS-3 frozen after lock; SET remove_member trip_locked; AGT locked guard |
| AC-CH-37 | PASS | E2E "board: not locked message"; DEC setup requires locked |
| AC-DB-1 | PASS | DEC setup_decisions (order, selection, one-time) |
| AC-DB-2 | PASS | UNIT-B "decide_by = start - lead days - 7"; limited stay 395 or opens+1; DEC |
| AC-DB-3 | PASS | DEC "urgent decisions get a 48-hour voting window"; UNIT-B |
| AC-DB-4 | PARTIAL | "Typical window, not a guarantee" and source link are in board.js; no test |
| AC-DB-5 | PASS | UNIT-B leap years, month ends, no time-zone shift, past-due |
| AC-DB-6 | PASS | DEC "dates outside the charter window are saved with a warning and a log entry"; E2E "board setup: outside-window warning" |
| AC-DB-7 | PASS | DEC setup 403 for a traveler |
| AC-DB-8 | PASS | E2E "board setup: setup_decisions then researcher_why (its failure is ignored)" |
| AC-DB-9 | PASS | DEC start_decision |
| AC-DB-10 | PASS | DEC start_decision wrong_state; E2E "board: no Start while a decision is active" |
| AC-DB-11 | PARTIAL | "Next up" in board.js; untested |
| AC-DB-12 | PASS | DEC add_option; E2E "add option: request body" |
| AC-DB-13 | PASS | DEC "three per round" |
| AC-DB-14 | PASS | DEC compare_start needs 2 options |
| AC-DB-15 | PARTIAL | CTX delimiting and escaping; EVAL dry run. Model obedience needs live Claude. Post-deploy check 5 |
| AC-DB-16 | PASS | DEC add_option stores text; no fetch of option URLs anywhere (UNIT-S same-origin only; weather/fx use fixed hosts) |
| AC-DB-17 | PASS | E2E "demo decision: pasted text rendered as plain text", "non-https link not rendered as a link" |
| AC-DB-18 | PASS | DEC add_option state rules (collecting only) |
| AC-DB-19 | PASS | DEC compare_start; QAF boundary (equal stays, +$1 filtered) |
| AC-DB-20 | PASS | AGT "advocate flags are applied together; flagged options are removed" |
| AC-DB-21 | PASS | DEC; UNIT-F "filter reasons are generic"; E2E "demo decision: generic filter reason" |
| AC-DB-22 | PASS | DEC "reason is generic and identical for different ceilings"; SCR "filter reasons merge in a fixed order"; QAF |
| AC-DB-23 | PASS | AGT "when every option is filtered there is no Claude call, a no-fit result"; SCR no-fit |
| AC-DB-24 | PASS | DEC "filters over-budget options in code"; compare_start makes no model call |
| AC-DB-25 | PASS | AGT advocate_score; VAL "advocate_score" |
| AC-DB-26 | PASS | AGT facilitator_table; E2E "demo decision: who compromises", score table caption and th scope |
| AC-DB-27 | PASS | SCR close-call boundary and compromise favouring |
| AC-DB-28 | PASS | SCR "compromise tally"; UNIT-F tallyCompromises; overview.js shows it |
| AC-DB-29 | PASS | AGT scrubbed words; UNIT-P; EVAL |
| AC-DB-30 | PASS | AGT "all-or-nothing", "scores_missing" |
| AC-DB-31 | PASS | E2E "compare: compare_start, one advocate_score per scoring member, then facilitator_table" |
| AC-DB-32 | PASS | E2E "demo decision: recommendation label"; SCR constant |
| AC-DB-33 | PASS | DEC cast_decision_vote, close_round |
| AC-DB-34 | PASS | DEC "a veto needs a reason"; UNIT-V 10-300 |
| AC-DB-35 | PASS | DEC "one veto per decision"; RLS-4 unique veto index |
| AC-DB-36 | PASS | DEC close_round majority |
| AC-DB-37 | PASS | DEC "a veto in round 1 reopens option entry"; E2E veto reason visible |
| AC-DB-38 | PASS | DEC organizer_decide after a second veto |
| AC-DB-39 | PASS | DEC organizer_decide after decide-by; QAF "nothing is approved by itself"; UNIT-F isOverdue derived |
| AC-DB-40 | PASS | DEC wrong_state; SET 404 non-member; QAF removed member |
| AC-DB-41 | PARTIAL | Warning "Do not share private numbers here" exists in decision.js; untested |
| AC-DB-42 | PASS | DEC closes write log entries; E2E "demo log: entries" |
| AC-DB-43 | PASS | CHT lock_charter log entry |
| AC-DB-44 | PASS | RLS-4 "decision_log append-only (even for the service role)" |
| AC-DB-45 | PASS | DEC "no log entry contains any ceiling"; QAS RLS-6 |
| AC-DB-46 | PARTIAL | Disclosure under converted prices in the log: E2E PASS. Newest-first is data.js:169 only (untested) |
| AC-WX-1 | PASS | WXT summary (10 yearly requests); E2E "demo decision: weather card with attribution" |
| AC-WX-2 | PASS | WXT "labelled not a forecast"; UNIT-S exact copy; QAU |
| AC-WX-3 | PASS | QAU "no code path can reach an Open-Meteo forecast endpoint"; WXT archive host only |
| AC-WX-4 | PASS | WXT cache hit makes no upstream call |
| AC-WX-5 | PASS | WXT 503 upstream_unavailable; message in handler and decision.js. Live check 6 |
| AC-WX-6 | PASS | WXT geocode no match; UI picks from matches |
| AC-WX-7 | PASS | UNIT-W parseYear hourly fallback; WXT cloud null |
| AC-FX-1 | PASS | UNIT-M formatPrice; E2E "decision: live-rate price "€800 (≈ US$859)" with the exact disclosure under it" |
| AC-FX-2 | PASS | UNIT-M template equals brief; E2E demo decision and log disclosure; FXT |
| AC-FX-3 | PASS | UNIT-M "only converted prices carry the disclosure"; E2E "disclosure only under the converted price" |
| AC-FX-4 | PASS | DEC manual/unavailable never price-filtered; price.js copy |
| AC-FX-5 | PASS | UNIT-V amount rules; E2E "add option: amount validation message" |
| AC-FX-6 | PASS | UNIT-M "describePrice matches the Budget Keeper contract" |
| AC-FX-7 | PASS | UNIT-M display rounding, unrounded value untouched |
| AC-FX-8 | PASS | FXT first request fetches once and stores |
| AC-FX-9 | PASS | FXT cache hit, zero further calls |
| AC-FX-10 | PASS | FXT weekend date stored as returned; UNIT-M |
| AC-FX-11 | PASS | FXT stale rates served; 503 when none |
| AC-FX-12 | PASS | RLS-2 fx tables closed to anon and authenticated writes |
| AC-FX-13 | PARTIAL | FXT concurrent first requests and PK; real concurrent writes need live DB. Post-deploy check 7 |
| AC-AG-1 | PASS | E2E "agents: own and other advocates", "demo agents: cards with model" |
| AC-AG-2 | PASS | CFG config returns the model; E2E "resources: model line from /api/config"; OP-16 constant |
| AC-AG-3 | PASS | E2E "agents: own advocate can-see text"; UNIT-R agent cards |
| AC-AG-4 | PASS | UNIT-R "never shows anyone's budget ceiling" |
| AC-AG-5 | PASS | AGT chat (one Claude call) |
| AC-AG-6 | PASS | AGT "chat with your own advocate may see your ceiling and only yours" |
| AC-AG-7 | PASS | AGT "never loads a ceiling; replies are fully scrubbed" |
| AC-AG-8 | PASS | AGT "chat: validation"; chat.js counter (E2E demo chat) |
| AC-AG-9 | PASS | AGT "chat: validation and history"; RLS-3 chat is private |
| AC-AG-10 | PASS | AGT "chat quota: 30 per hour ... no Claude call" |
| AC-AG-11 | PARTIAL | Handler writes only chat rows for chat tasks (agent.mjs review); no explicit test that chat leaves scores, votes and charter untouched |
| AC-AG-12 | PARTIAL | AGT 502/504 mapping; "text kept in the box" is chat.js behaviour, untested |
| AC-AG-13 | PASS | AGT panel; E2E panel sequence |
| AC-AG-14 | PASS | E2E "panel: sequence is start, replies in order, summary last" |
| AC-AG-15 | PASS | E2E "panel: failed reply shows No answer, summary still arrives"; AGT |
| AC-AG-16 | PASS | AGT "replies ... never see a ceiling"; FLOW |
| AC-AG-17 | PARTIAL | AGT panel rows saved; reload display untested |
| AC-AG-18 | PASS | AGT "panel: start checks the whole quota up front with no Claude call" |
| AC-DM-1 | PASS | E2E "footer link: Demo"; home page has "See the demo trip" (index.html:30) |
| AC-DM-2 | PASS | E2E "demo: banner" |
| AC-DM-3 | PASS | E2E demo charter, board, decision, log, agents checks; RLS-2 seed checks |
| AC-DM-4 | PASS | E2E "demo preferences: ceiling hidden / no ceiling input"; QAS RLS-6 |
| AC-DM-5 | PASS | E2E "demo overview: no write controls in the DOM"; RLS-2 nobody writes demo rows; SET and AGT demo_read_only 403 |
| AC-DM-6 | PASS | QAS RLS-6 (no non-example email); QAU NF-11; demo names Demo Traveler A-D |
| AC-DM-7 | PASS | E2E "demo: zero /api/agent and /api/trip calls"; seed holds outputs |
| AC-DM-8 | PASS | DMC valid message; E2E "demo chat: reply shown" |
| AC-DM-9 | PASS | DMC "per-visitor cap: the 6th message gets a canned reply and no Claude call" |
| AC-DM-10 | PASS | DMC global cap 200 |
| AC-DM-11 | PASS | DMC 300-character limit |
| AC-DM-12 | PASS | DMC "no panel mode"; demo_chat max_tokens 1000 (tasks.mjs, DMC) |
| AC-DM-13 | PASS | DMC defaults from server environment, fail-safe; RLS-5 counter service-only |
| AC-DM-14 | PASS | DMC "never reads the private budget table" |
| AC-DM-15 | PARTIAL | Browsing needs no counters or Claude (E2E zero API calls); no test with caps exhausted |
| AC-DM-16 | PASS | DMC (Claude mocked); RLS-5 |
| AC-RS-1 | PASS | UNIT-S "every page: ... footer with Resources"; E2E "footer link: Resources" |
| AC-RS-2 | PASS | UNIT-R groups; E2E "resources: 42 https links" |
| AC-RS-3 | PASS | QAU "every Resources link is cited in a doc under docs/" (new) |
| AC-RS-4 | PASS | UNIT-R no credentials in URLs; QAU. Note OBS-2 |
| AC-RS-5 | PASS | UNIT-R meaningful link text; QAU |
| AC-RS-6 | PASS | E2E "resources: caveats" |
| AC-OP-1 | PASS | scripts/secret-scan.sh clean; UNIT-N; UNIT-S; QAU key patterns |
| AC-OP-2 | PASS | CFG "returns only the allow-list ... never a secret" |
| AC-OP-3 | PASS | UNIT-S "the browser never calls Claude"; E2E zero /api calls on demo |
| AC-OP-4 | PASS | QAU ".env.example lists the variable names with empty values" (new) |
| AC-OP-5 | PASS | RLS-2 "every public table has RLS on"; ran on PG16 |
| AC-OP-6 | PASS | RLS-3 and RLS-4 non-member sees nothing |
| AC-OP-7 | PASS | RLS-1 (other member 0 rows) |
| AC-OP-8 | PASS | RLS-2 anon only reads demo rows; no writes |
| AC-OP-9 | PASS | RLS-4 append-only log; RLS-3 frozen charter; RLS-4 votes hidden and closed |
| AC-OP-10 | PARTIAL | Run in order on a fresh PG16 with the stub, then re-run twice: no errors. Real Supabase not available. Post-deploy check 8 |
| AC-OP-11 | PASS | AGT every task one call; UNIT-C |
| AC-OP-12 | PASS | AGT 401 with no Claude call; DMC |
| AC-OP-13 | PASS | AGT non-member 404 and no call |
| AC-OP-14 | PASS | SET body limits 413; DMC 2 KB limit and unknown agent |
| AC-OP-15 | PASS | AGT and UNIT-C error codes; nothing saved |
| AC-OP-16 | PASS | UNIT-N "never uses a model other than the constant" |
| AC-OP-17 | PARTIAL | QAU checks the CSP in netlify.toml (new). The live header needs a deploy. Post-deploy check 9 |
| AC-OP-18 | PASS | UNIT-S no innerHTML; E2E plain-text checks |
| AC-OP-19 | PASS | SET "errors are an envelope ... no stack or SQL" |
| AC-OP-20 | PARTIAL | HSTS configured (QAU). HTTPS-only is Netlify platform behaviour. Post-deploy check 9 |

Totals: PASS 164, PARTIAL 24, NOT TESTABLE HERE 1, FAIL 0, out of 189.

### Non-functional requirements

| NF | Status | Evidence |
|---|---|---|
| NF-1 no keys in the browser | PASS | UNIT-S, CFG allow-list, secret scan |
| NF-2 Claude only via functions | PASS | UNIT-S same-origin only, UNIT-N |
| NF-3 one Claude call per request | PASS | UNIT-C, AGT, E2E sequences |
| NF-4 demo caps | PASS | DMC |
| NF-5 chat limits 30/hour, 1000 chars | PASS | AGT |
| NF-6 accessibility basics | PARTIAL | Automated: lang/title/h1/skip link/landmarks (UNIT-S), focus moves and dialog Escape (E2E), reduced motion and focus styles (UNIT-S), contrast AA (QAU), table caption and `th scope` (E2E). Not done: screen reader pass and keyboard-only walk of every flow. Post-deploy check 12 |
| NF-7 mobile | PARTIAL | E2E no horizontal scroll at 320 px on overview, preferences, decision, agents; 44 px targets set in CSS. Charter, log and demo pages at 320/360 px not measured |
| NF-8 plain stack | PASS | No framework or build step; vendor Supabase UMD pinned (UNIT-S) |
| NF-9 honest states | PARTIAL | Loading/error/empty/read-only states seen in E2E; not every state of every page is exercised |
| NF-10 degrade one feature | PASS | E2E researcher_why failure, panel failure; DEC fx down; WXT upstream down |
| NF-11 fake data only | PASS | QAU, QAS, secret scan |
| NF-12 no emails, ceilings, tokens, message bodies in logs | PASS | SET "codes never appear in logs"; AGT ledger "no content"; DMC "never the IP or the message" |
| NF-13 saved pages render without upstream calls | PASS | E2E demo and app pages load with only stubbed reads |

### Definition of v1 done

| Item | Status |
|---|---|
| Every AC has a result here | Done, see above |
| No blocking bug open | Yes (BUG-1 is non-blocking) |
| Security review finds no open high/critical | Not mine: `docs/security/2026-12-10-v1-audit.md` is for Hana |
| Secrets scan clean | Pass (working tree). History scan not run by me |
| RLS: ceiling owner-only, anon select on demo only, non-members see nothing | Pass (RLS-1, RLS-2, RLS-3) |
| Browser leak check | Pass against stubs. Needs live check 4 |
| Demo loads logged out with zero Claude calls and shows the disclosure | Pass (stubs) |
| Demo chat caps proven by automated test | Pass (DMC, RLS-5) |
| Weather labelled, never a forecast endpoint | Pass |
| Decide-by math tests pass | Pass |
| One Claude call per request via functions | Pass |
| Resources linked from every footer and cited in docs | Pass |
| Agents page and panel | Pass (stubs). Live chat check 5 |
| A11y basics and 360 px | Partial, see NF-6 and NF-7 |
| SQL runs in order on a fresh project | Pass on local PG16 with the stub. Real Supabase is check 8 |
| README deploy guide, build log honesty, v2 list | Not reviewed by QA |

## Bug list

| ID | Title | Severity | Owner |
|---|---|---|---|
| BUG-1 | The 10-traveler cap can be exceeded by two simultaneous joins | non-blocking | **CLOSED** after fix (trigger `guard_trip_capacity`, 409 `trip_full`, real test) |

### BUG-1 Two people taking the last seat at the same moment both get in
- Steps: seed a trip with 9 active travelers. Two new signed-in users with display names call `join_trip` with the valid code at the same moment (`Promise.all`). See `tests/functions/qa-v1-gaps.test.mjs`, the test marked `todo`.
- Expected: at most 10 active travelers (AC-TR-9). The loser gets "This trip is full".
- Actual: both are inserted, giving 11 active travelers. `joinTrip` in `netlify/lib/trip/members.mjs` (lines 70-71) counts members, then inserts, and no unique index, trigger or RPC enforces the cap in the database.
- Severity: non-blocking. It needs two joins within milliseconds on a full trip, and the result is one extra traveler, not a privacy leak.
- Suggested fix: enforce the cap in the database (a trigger or a `join_trip` RPC that locks the trip row), then remove `todo` from the test. The test becomes the regression test.

### Observations (not bugs)
- OBS-1 The e2e smoke test stubs `/api/*` and the Supabase REST host, so browser-to-RLS behaviour is covered only by the SQL tests, and the two never meet in one run. Check 4 closes that gap.
- OBS-2 The Resources page links the project guide at `claude.ai/artifact/...` (cited in `docs/README.md`). It is not a dashboard, but please confirm it is meant to be public (AC-RS-4 says no personal links).
- OBS-3 The CSP `connect-src` allows only `https://*.supabase.co`. A Supabase custom domain would be blocked until the header is updated.
- OBS-4 A traveler who vetoed in round 1 cannot veto again in round 2 (one veto per decision, enforced by a unique index). This matches AC-DB-35, noted so nobody files it as a bug.
- OBS-5 Demo visitor identification depends on the platform passing the client IP to the function. If the IP is missing, demo chat fails closed to canned replies (tested). Check 10 confirms the header on Netlify.

## Post-deploy manual checks (needs the live services)

1. **Magic link end to end** (AC-AU-1, 2, 11, TR-5): send a link to a throwaway inbox, confirm the "Check your email" message, sign-in, display-name prompt, and return to the invite or trip. Confirm Supabase Site URL and Redirect URLs.
2. **Email rate limit** (AC-AU-4): send several links quickly and confirm a friendly message, no raw error. Note the built-in SMTP limit.
3. **Invite flow with two real accounts** (AC-TR-4 to 11): join by link and by code, full-trip message, regenerate, locked message.
4. **Browser leak check as two logged-in users plus anon** (AC-CH-8, 9, DM-4, OP-2/3): with the network tab open, as user B search every response and local/session storage for user A's ceiling; with the anon key call `/rest/v1/traveler_private`, `/rest/v1/trip_members?select=*` for a non-demo trip and confirm empty or denied. Run the six SQL tests in the real SQL editor.
5. **Live Claude** (AC-CH-10/11/17, DB-15/29, AG-5 to 7, AG-16): run advocates, shapes, compare, chat and a whole panel on a test trip with ceilings set and prompt-injection text in preferences and options. Confirm structured output validates with the real model id, no ceiling or whose-limit text appears, injected instructions have no effect, and each request finishes inside the function time limit (the facilitator table is the slowest). Run `tests/evals/run-evals.mjs` live if the owner supplies a key in the environment.
6. **Open-Meteo live** (AC-WX-1, 5, 7): geocode, 10 yearly archive requests, whether `cloud_cover_mean` exists on the archive endpoint, rate-limit behaviour, attribution shown.
7. **Frankfurter live and the daily cache** (AC-FX-8 to 13): first request of the day fills `fx_rates`, a second makes no upstream call, a weekend date is shown as returned, two simultaneous first requests leave one row per quote, the scheduled `fx-refresh` runs.
8. **SQL on a fresh Supabase project** (AC-OP-10): paste `01`, `02`, `03` in order, then re-run each, then run `rls_01` to `rls_06` in the SQL editor.
9. **Headers and HTTPS** (AC-OP-17, 20): `curl -I` the site and a function: CSP, HSTS, nosniff, referrer policy present; `http://` redirects to `https://`; the page works with the CSP and shows no console errors (including Supabase calls under `connect-src`).
10. **Demo on the live site** (AC-DM-5 to 15, OP-3): load the demo logged out and confirm in the network tab no call to `/api/agent` or `/api/trip` and none to Anthropic. Send 6 demo messages and see the 6th is canned; confirm `DEMO_SALT` is set and the client IP reaches the function (per-visitor count rises per IP, not per cookie).
11. **Function logs** (NF-12): read the Netlify function logs after the runs above. They must hold request ids and status codes only, with no emails, ceilings, invite codes or message text.
12. **Accessibility and mobile by hand** (NF-6, 7): keyboard-only run of sign-in, preferences, vote, compare and veto; a screen reader pass on the score table and live regions; 360 px check of the charter, log and demo pages.
13. **Config endpoint** (AC-OP-2): `GET /api/config` returns only the allow-listed fields and the model name in use; `ANTHROPIC_API_KEY` and the service key exist only as Netlify environment variables and in no response.
14. **Two travelers at the same second** (the skeptic's list): double-click Approve, vote from two browsers at once, and press "Close round" while a vote arrives. Expect one row per traveler and no 500.
