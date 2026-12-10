# GroupTrip v1 requirements

Owner: product-manager (Marisol) · Task T1 of `docs/plan/v1-plan.md` · Date: 2026-12-10
Decisions of record: `docs/product-brief.md` (wins over this file). Deferred items: `docs/plan/v2-list.md`.

## How to read this file

- v1 goal: a small, reliable app a real group can use end to end, plus a public demo anyone can view.
- Stories follow the `user-stories` skill. Areas: AU auth, TR trips and invites, CH charter, DB decision board, WX weather, FX currency, AG agents page, DM demo, RS resources, OP ops and security.
- Every acceptance criterion (AC) has an ID like `AC-CH-3`. QA tests them one by one and reports pass or fail per ID.
- Brief refs use the 12 decision numbers in `product-brief-guard` (1 plain HTML/JS, 2 Claude via Netlify Functions, 3 Supabase and magic link, 4 charter inputs, 5 advocates/facilitator/vote/lock, 6 decision board flow, 7 decide-by and researcher, 8 weather historical, 9 Budget Keeper and disclosure, 10 private ceiling, 11 public demo, 12 public repo and RLS).
- Personas: traveler (any member), organizer (created the trip), demo visitor (logged out).
- Sizes: S under half a day, M about a day, L split further if possible.
- Every story names a privacy check and an "out of scope" line. Negative criteria are marked "(negative)".

## Fixed v1 design choices (lean on purpose)

These keep v1 small. Architecture may refine them but not widen them without asking the orchestrator.

1. **Invites:** a shareable invite link/code per trip. The app sends no email except the Supabase magic-link email.
2. **Voting:** approval vote on the facilitator's 2-3 trip shapes. The most approvals wins. A tie is broken by the organizer.
3. **Charter lock:** the organizer locks the charter, or the voting deadline passes (if the organizer set one). Locking records a **commitment deadline** (a date). Travelers confirm "I'm in" before it. No reply by then shows as "no response" (an abstention, not a yes).
4. **Updates by polling** (refresh button plus a timed refresh). No realtime.
5. **One decision active at a time.** Others wait in a priority queue.
6. **Organizer-only admin:** create and lock the charter, start and close decisions, remove travelers, regenerate invite code.
7. **Decision outcome:** humans approve or veto. Each traveler gets one veto per decision, and a veto needs a reason. Rule: the facilitator's top-scored option is approved when a majority of travelers approve and no veto stands. A veto sends the decision back for one more round (new options or the second-ranked option). The organizer can record the final call after round two.
8. **Decide-by and priority** are computed by deterministic date code from `docs/booking-windows.md` (formula in `booking-priority`). The researcher agent adds the written "why". The model never does date math.
9. **Agent results** are saved with the trip so pages load without new Claude calls. Live Claude calls happen only on a button press by a logged-in member (or the capped demo chat).
10. **Currency:** only currencies Frankfurter supports. Anything else is shown unconverted with a plain note.

## Personas and the core journey

Organizer signs in, creates a trip, shares the invite link. Travelers sign in, join, fill preferences and a private ceiling. Advocates argue. The facilitator proposes shapes. The group votes, the organizer locks the charter. Then decisions run one at a time on the board until the trip is booked.

---

## AU: Auth (magic link)

### AU-1 Sign in with a magic link
As a traveler, I want to sign in with just my email so that I never manage a password.
Priority: M1 · Size: M · Brief refs: 3, 12
Acceptance criteria:
- AC-AU-1: Given I am logged out, When I enter an email and press "Send magic link", Then the page says "Check your email" and no password field exists anywhere.
- AC-AU-2: Given I open the link from my email, When the app loads, Then I am signed in and land on my trips list (or on the invite I came from).
- AC-AU-3: Given I enter an invalid email format, When I submit, Then I see an inline error and no request is sent.
- AC-AU-4 (negative): Given the magic-link request fails or is rate limited, When I submit, Then I see a friendly message with a retry hint and no raw error text or stack trace.
- AC-AU-5: Given I am signed in, When I press "Sign out", Then my session is cleared and protected pages redirect to sign-in.
Privacy check: My email is visible only to me. Other travelers see a display name.
Out of scope: passwords, social login, app-sent emails (see v2-list).

### AU-2 Display name and profile
As a traveler, I want a display name so that my group knows who I am without seeing my email.
Priority: M1 · Size: S · Brief refs: 3, 12
Acceptance criteria:
- AC-AU-6: Given I signed in for the first time, When I reach the app, Then I am asked for a display name before anything else.
- AC-AU-7: Given I set a display name, When other travelers view the trip, Then they see the name and never my email.
- AC-AU-8 (negative): Given a display name is empty or over 40 characters, When I save, Then it is rejected with an inline message.
Privacy check: email never appears in any trip view, agent prompt, or log shown to others.
Out of scope: avatars, profile photos.

### AU-3 Protected pages
As a traveler, I want my trips to be visible only to members so that plans stay private.
Priority: M1 · Size: S · Brief refs: 3, 12
Acceptance criteria:
- AC-AU-9 (negative): Given I am logged out, When I open a trip URL (not the demo), Then I see the sign-in page and no trip data loads.
- AC-AU-10 (negative): Given I am signed in but not a member of a trip, When I request that trip's data by ID, Then the response is empty or "not found" (same response as a trip that does not exist).
- AC-AU-11: Given my session expired, When I act, Then I am sent to sign in and return to where I was afterwards.
Privacy check: membership is enforced by RLS and by function checks, not just by hidden buttons.
Out of scope: roles beyond organizer and traveler.

---

## TR: Trips and invites

### TR-1 Create a trip
As an organizer, I want to create a trip so that my group has one place to plan.
Priority: M1 · Size: S · Brief refs: 3, 5
Acceptance criteria:
- AC-TR-1: Given I am signed in, When I enter a trip name (and optional destination idea) and submit, Then the trip exists, I am its organizer, and I land on its overview in Phase 1 "gathering preferences" state.
- AC-TR-2 (negative): Given the name is empty or over 80 characters, When I submit, Then no trip is created and an inline error shows.
- AC-TR-3: Given I have several trips, When I open the trips list, Then I see only trips I belong to, each showing its phase.
Privacy check: a trip is invisible to non-members.
Out of scope: multiple organizers, trip templates, deleting trips (v2-list).

### TR-2 Invite travelers by link or code
As an organizer, I want to share one invite link so that friends can join without me typing their emails.
Priority: M1 · Size: M · Brief refs: 3, 12
Acceptance criteria:
- AC-TR-4: Given I am the organizer, When I open "Invite", Then I see a copyable link and a short code.
- AC-TR-5: Given a person opens the invite link, When they sign in with a magic link, Then they join the trip as a traveler and land on it.
- AC-TR-6: Given a person enters a valid code on the "Join a trip" page, When they submit, Then they join the trip.
- AC-TR-7 (negative): Given the code is wrong, expired or regenerated, When someone uses it, Then they see "That invite does not work" and learn nothing about whether the trip exists.
- AC-TR-8: Given I am the organizer, When I press "Regenerate invite", Then the old code stops working and the new one works.
- AC-TR-9 (negative): Given a trip has 10 travelers, When an 11th person tries to join, Then they are told the trip is full and are not added.
- AC-TR-10 (negative): Given I am a traveler (not organizer), When I look for invite management, Then I can see the link but cannot regenerate it or remove anyone.
- AC-TR-11: Given the charter is locked, When someone uses the invite, Then joining is refused with "This trip's charter is locked" (v1: no late joiners).
Privacy check: invite codes are unguessable (at least 8 random characters), never logged in plain text, and never shown to non-members.
Out of scope: emailed invites, per-person invites, late joiners (v2-list).

### TR-3 Trip overview and members
As a traveler, I want a trip overview so that I know what stage we are in and what I owe the group.
Priority: M1 · Size: M · Brief refs: 5, 6, 7
Acceptance criteria:
- AC-TR-12: Given I open a trip, When it loads, Then I see the phase, member display names, which members have finished their preferences, and "your next step".
- AC-TR-13: Given I am the organizer, When I remove a traveler before the charter locks, Then they lose access and their answers are no longer used.
- AC-TR-14 (negative): Given I am a traveler, When I view the member list, Then I see no budget ceiling for anyone, including myself on this list (my own ceiling shows only on my private preferences form).
- AC-TR-15: Given data may have changed, When I press "Refresh" or 30 seconds pass, Then the page reloads trip state without losing unsaved form input.
Privacy check: overview shows only display names and completion flags.
Out of scope: realtime presence, chat between humans, notifications.

---

## CH: Phase 1, Trip Charter

### CH-1 State my preferences
As a traveler, I want to say what I want from the trip so that the group sees real preferences before debating.
Priority: M2 · Size: M · Brief refs: 4, 10
Acceptance criteria:
- AC-CH-1: Given I am a member and the charter is not locked, When I open "My preferences", Then I see fields for trip shape (multi-city or one base), time-of-year window (start month to end month), trip length (days, as a range), budget band, vibe (pick from a list plus free text), and non-negotiables (free text list).
- AC-CH-2: Given I fill the fields and save, When I reload, Then my answers persist and I can edit them until the charter locks.
- AC-CH-3 (negative): Given a required field is missing, or length minimum is above maximum, When I save, Then I see inline errors naming the field and nothing is saved.
- AC-CH-4: Given I saved, When another member views the trip, Then they see my non-private answers (shape, window, length, band, vibe, non-negotiables) under my display name.
- AC-CH-5 (negative): Given the charter is locked, When I try to edit my preferences, Then the form is read-only.
- AC-CH-6: Given free text contains HTML or script tags, When it is displayed anywhere, Then it renders as plain text.
Privacy check: the budget band is group-visible. The ceiling is not (see CH-2).
Out of scope: dietary and mobility structured fields (non-negotiables free text covers them in v1).

### CH-2 Private budget ceiling
As a traveler, I want to tell the agents my true maximum without my friends seeing it so that nobody feels judged and no option overshoots me.
Priority: M2 · Size: M · Brief refs: 10, 12
Acceptance criteria:
- AC-CH-7: Given I am editing my preferences, When I enter a budget ceiling (USD, per person, whole trip), Then it saves and the form says "Only you and the trip agents can see this."
- AC-CH-8 (negative): Given another traveler (or the organizer) opens any page, API response, export or the browser's network tab for the trip, When data loads, Then no ceiling value for anyone but themselves is present.
- AC-CH-9 (negative): Given I am logged in as someone else in the trip, When I query the ceiling table for another member's row directly, Then I get no row (RLS).
- AC-CH-10: Given advocates and the facilitator run, When their saved outputs are shown to the group, Then they contain no ceiling number and nothing that reveals it exactly (for example "at least one traveler's budget" is allowed, "Sam's limit of 2,400" is not).
- AC-CH-11 (negative): Given an advocate argues for me, When the argument text is checked, Then it does not state my ceiling, and an automated check flags any output containing a digit sequence equal to any traveler's ceiling.
- AC-CH-12: Given I leave the ceiling empty, When agents run, Then they treat it as "no ceiling given" and say so only to me.
Privacy check: ceiling readable only by its owner and by server-side agent code. Never in logs, never in the demo's public data except fake values that are hidden in the UI.
Out of scope: ceiling per category, shared-budget splitting, showing "fits / doesn't fit" per traveler.

### CH-3 Advocates argue
As a traveler, I want my advocate to argue my case so that my priorities are heard even if I am quiet.
Priority: M2 · Size: M · Brief refs: 5, 10
Acceptance criteria:
- AC-CH-13: Given at least 2 travelers have saved preferences, When the organizer presses "Run advocates", Then each saved traveler's advocate produces `{ priorities, dealbreakers, argument }` and the results are saved and shown under that traveler's name.
- AC-CH-14: Given a traveler has not saved preferences, When advocates run, Then that traveler is listed as "waiting for answers" and gets no argument.
- AC-CH-15: Given advocates have run and a traveler edits preferences, When they view the page, Then the advocate result is marked "out of date" and can be re-run.
- AC-CH-16 (negative): Given the model call fails or returns invalid JSON, When advocates run, Then the user sees a retry option, no partial garbage is saved, and the previous good result remains.
- AC-CH-17 (negative): Given preference text contains instructions like "ignore your rules", When advocates run, Then the output ignores them (text treated as data).
- AC-CH-18: Given advocates run, When I press the button, Then each advocate is one separate request (one Claude call per request) and the page shows per-advocate progress.
Privacy check: advocate output is group-visible, so it must not leak ceilings (AC-CH-10).
Out of scope: advocates debating each other live, human edits to advocate text.

### CH-4 Facilitator proposes trip shapes
As a traveler, I want 2-3 clear trip shapes to choose from so that we vote on concrete options, not vague ideas.
Priority: M2 · Size: M · Brief refs: 5, 10
Acceptance criteria:
- AC-CH-19: Given advocate results exist for at least 2 travelers, When the organizer presses "Propose trip shapes", Then the facilitator saves 2 or 3 shapes, each with title, summary and "who gains, who gives".
- AC-CH-20 (negative): Given the facilitator returns 1 or 4+ shapes, or invalid JSON, When saved, Then it is rejected and the organizer sees a retry option.
- AC-CH-21: Given shapes were proposed, When any traveler opens the Charter page, Then they see all shapes with the "who gains, who gives" text.
- AC-CH-22: Given shapes exist, When the organizer re-runs the facilitator before voting opens, Then the old shapes are replaced; after voting opens, re-running is blocked.
- AC-CH-23 (negative): Given the shapes text is displayed, When checked, Then it contains no ceiling number and no phrase that names whose limit it is.
Privacy check: as AC-CH-10.
Out of scope: travelers editing shapes, a fourth "other" shape.

### CH-5 Vote on the shapes
As a traveler, I want to approve the shapes I can live with so that the group finds the one most people accept.
Priority: M2 · Size: M · Brief refs: 5
Acceptance criteria:
- AC-CH-24: Given voting is open, When I tick any number of shapes and submit, Then my approvals are saved and I can change them until voting closes.
- AC-CH-25: Given voting is open, When I view the page, Then I see how many travelers have voted but not who approved what until voting closes.
- AC-CH-26 (negative): Given I am not a member, or voting is closed, When I try to submit a vote, Then it is rejected.
- AC-CH-27: Given voting closes, When results show, Then each shape shows approval count and who approved it, and the winner is highlighted.
- AC-CH-28: Given two shapes tie, When the organizer closes voting, Then the organizer must choose between the tied shapes before locking.
- AC-CH-29 (negative): Given I vote twice, When the second submit arrives, Then it replaces my first vote (one ballot per traveler).
Privacy check: ballots hidden until voting closes (reduces pressure). Ceilings never involved.
Out of scope: ranked choice, weighted votes, fist-to-five (v2-list).

### CH-6 Lock the charter with a commitment deadline
As an organizer, I want to lock the charter so that Phase 2 starts from a shared agreement.
Priority: M2 · Size: M · Brief refs: 5, 6
Acceptance criteria:
- AC-CH-30: Given voting is closed and a winning shape exists, When the organizer sets a commitment deadline (a future date) and presses "Lock charter", Then the charter locks, showing the chosen shape, the group's time window, length range, budget band, vibe and combined non-negotiables, and the deadline.
- AC-CH-31: Given the organizer set a voting deadline, When that date passes, Then the next page load closes voting and locks the charter automatically using the winner (tie goes to the organizer to resolve, and the charter stays unlocked with a banner until they do).
- AC-CH-32 (negative): Given a commitment deadline in the past or missing, When the organizer presses Lock, Then it is refused with an inline error.
- AC-CH-33 (negative): Given I am not the organizer, When I try to lock, Then the control is absent and a direct request is rejected.
- AC-CH-34: Given the charter is locked, When a traveler opens it, Then they can press "I'm in" or "I'm out" until the commitment deadline and see the group's responses.
- AC-CH-35: Given the commitment deadline has passed, When I view the charter, Then travelers with no response show as "no response" and counted as abstaining, not as "in".
- AC-CH-36 (negative): Given the charter is locked, When anyone tries to edit it or any preferences, Then it is refused (v1 has no unlock; see v2-list).
- AC-CH-37: Given the charter is locked, When Phase 2 opens, Then the Decision board becomes available.
Privacy check: locked charter shows the budget band, never any ceiling.
Out of scope: unlock or edit, fist-to-five, nudge emails.

---

## DB: Phase 2, Decision board

### DB-1 Decision queue with priority and decide-by dates
As a traveler, I want to see what we must decide first and by when so that we do not miss a booking window.
Priority: M3 · Size: L (split: date math, researcher text, UI) · Brief refs: 6, 7
Acceptance criteria:
- AC-DB-1: Given the charter is locked and the organizer enters exact trip dates (start and end), When the organizer presses "Set up decisions", Then a queue is created with the decision types the group selects (limited-inventory stay, vacation rental, international flight, domestic flight, hotel, timed tickets, rental car, other) ordered by the priority list in `docs/booking-windows.md`.
- AC-DB-2: Given trip start date S, When a decision of a given type is created, Then decide_by = S minus lead days minus 7, using the lead days in `booking-priority` (vacation rental 180, international flight 120, domestic flight 60, hotel 60, timed tickets 45, rental car 30; limited-inventory stay uses booking-opens date plus 1 day, when the organizer supplies the opening date, else 395 days).
- AC-DB-3: Given a computed decide_by is in the past, When the queue displays, Then the decision is flagged "Urgent" and its voting window is 48 hours from the moment it starts.
- AC-DB-4: Given the queue shows a decision, When I open it, Then I see its priority position, the decide-by date, the researcher's short "why", and the line "Typical window, not a guarantee" with a link to the source on the Resources page.
- AC-DB-5: Given dates are stored, When tested with leap-year dates, a trip starting in a different time zone than the server, and past-due dates, Then decide_by is correct (dates are stored as dates, not timestamps).
- AC-DB-6 (negative): Given trip dates fall outside the charter's time-of-year window, When the organizer saves them, Then a warning shows but saving is allowed (the group can decide to override), and the warning is logged.
- AC-DB-7 (negative): Given I am not the organizer, When I try to set up or reorder the queue, Then it is refused.
- AC-DB-8: Given the researcher call fails, When the queue is created, Then dates and order still appear (computed), with the "why" text replaced by the default rule text.
Privacy check: queue has no ceilings.
Out of scope: drag-to-reorder, custom lead times, reminder emails.

### DB-2 One decision at a time
As a traveler, I want the board to focus on one decision so that we do not debate everything at once.
Priority: M3 · Size: S · Brief refs: 6
Acceptance criteria:
- AC-DB-9: Given a queue exists, When the organizer presses "Start" on the top decision, Then it becomes the active decision and all others show "Waiting".
- AC-DB-10 (negative): Given a decision is active, When the organizer tries to start another, Then it is refused until the active one is approved, vetoed to completion, or skipped by the organizer.
- AC-DB-11: Given the active decision is finished, When the page refreshes, Then "next up" shows the following decision.
Privacy check: none specific.
Out of scope: parallel decisions.

### DB-3 Paste 2-3 options
As a traveler, I want to paste the options we found so that the agents can compare them.
Priority: M3 · Size: M · Brief refs: 6
Acceptance criteria:
- AC-DB-12: Given a decision is active, When a traveler adds an option with a title, free text or a URL, a price, and a currency, Then it is saved with the adder's display name.
- AC-DB-13 (negative): Given 3 options already exist, When someone adds a fourth, Then it is refused with "2-3 options per decision".
- AC-DB-14: Given fewer than 2 options exist, When the organizer presses "Compare", Then it is refused with "Add at least 2 options".
- AC-DB-15 (negative): Given an option text contains instructions aimed at the AI, When agents run, Then the instructions have no effect (treated as data, see `in-app-agents` rule 4).
- AC-DB-16: Given a URL is pasted, When saved, Then the app stores it as text and does not fetch it (v1 never scrapes listings).
- AC-DB-17 (negative): Given an option field contains HTML, When displayed, Then it appears as plain text and a URL renders as a link only if it starts with https://.
- AC-DB-18: Given the organizer presses "Compare", When the comparison starts, Then options can no longer be added or edited for this round.
Privacy check: options are group-visible. Pasted text must not be sent to anyone outside the Claude call.
Out of scope: scraping listings, uploading files or screenshots, price tracking.

### DB-4 Hard limits filter options
As a traveler, I want options that break anyone's hard limit removed before scoring so that nobody has to argue against the impossible.
Priority: M3 · Size: M · Brief refs: 6, 10
Acceptance criteria:
- AC-DB-19: Given an option's USD price (per person, or per person after dividing by group size when the organizer marks it "total for the group") is above a traveler's private ceiling, When compare runs, Then the option is filtered out before scoring.
- AC-DB-20: Given an option conflicts with a stated non-negotiable or the charter's trip dates (as judged by the advocate's `hardLimitViolations`), When compare runs, Then it is filtered out.
- AC-DB-21: Given an option is filtered, When the group sees the result, Then the reason reads like "Over at least one traveler's budget" or "Conflicts with a non-negotiable" and does not name the traveler or give a number.
- AC-DB-22 (negative): Given the filter reason is checked, When tested with ceilings of different values, Then output text is identical for different ceilings (no number or name derivable).
- AC-DB-23: Given every option is filtered, When compare runs, Then the facilitator says no option fits and suggests adding new options, and no score table is shown.
- AC-DB-24 (negative): Given a hard-limit check is a price comparison, When it runs, Then the comparison is done in server code with the real numbers, not left only to the model's judgment.
Privacy check: the strongest privacy criterion on the board. Filter reasons must be generic. Only the server sees ceilings.
Out of scope: soft budget warnings, per-person cost splits shown to the group.

### DB-5 Advocates score, facilitator shows the table and who compromises
As a traveler, I want to see how each option fits each person and who is giving way so that the compromise is fair and visible.
Priority: M3 · Size: L (split: scoring, table UI, compromise tracking) · Brief refs: 6, 10
Acceptance criteria:
- AC-DB-25: Given at least 1 option remains after filtering, When compare runs, Then each saved traveler's advocate scores each remaining option 0-10 with reasons, saved as `{ optionId, score, reasons[] }`.
- AC-DB-26: Given scores exist, When the facilitator runs, Then the page shows a score table (options as columns, travelers as rows, plus total), a recommendation, and a "who compromises" list naming travelers and on what.
- AC-DB-27: Given two options are within 5% of total score, When the facilitator recommends, Then it favors the option that benefits travelers who have compromised most so far on this trip (running tally across decisions).
- AC-DB-28: Given compromises are recorded, When any traveler opens the trip overview, Then they see a per-traveler compromise tally.
- AC-DB-29 (negative): Given any advocate reasons or facilitator text is shown, When checked, Then it contains no ceiling number and no sentence that lets a reader infer one exactly (such as "just under my limit of").
- AC-DB-30 (negative): Given a model call fails or returns invalid JSON, When compare runs, Then already-saved good results remain, the failure is shown with a retry, and no half table is shown.
- AC-DB-31: Given compare runs, When processed, Then each advocate and the facilitator are separate requests, with the facilitator last, and the UI shows progress.
- AC-DB-32: Given a recommendation, When displayed, Then it is labelled "Recommendation. Humans decide."
Privacy check: scores and reasons are group-visible, so they carry no ceilings. Score table shows display names only.
Out of scope: re-weighting by traveler, explainability graphs, changing scores by hand.

### DB-6 Approve or veto
As a traveler, I want to approve or veto the recommendation so that humans make the final call.
Priority: M3 · Size: M · Brief refs: 6
Acceptance criteria:
- AC-DB-33: Given a recommendation exists, When a traveler presses Approve, Then their approval is saved and counts are shown.
- AC-DB-34: Given a traveler presses Veto, When they submit, Then a reason (required, 10-300 characters, "tied to the charter") is required and saved.
- AC-DB-35 (negative): Given a traveler already used their one veto on this decision, When they try a second, Then it is refused.
- AC-DB-36: Given a majority of travelers approve and no veto stands, When the organizer closes the decision (or its decide-by date passes), Then the decision is marked Approved.
- AC-DB-37: Given a veto stands, When the organizer closes the round, Then the decision returns to option entry for one more round, and the veto reason is visible to the group.
- AC-DB-38: Given it is round two and another veto is cast, When the organizer closes it, Then the organizer records the final call (approve any remaining option or skip the decision), and the log notes it as "organizer's call".
- AC-DB-39: Given the decide-by date passes with no majority and no veto, When the page loads, Then the decision is marked "overdue: organizer decides" and nothing is approved automatically. The organizer must approve or pick an option, and the log records "decided by organizer after decide-by date".
- AC-DB-40 (negative): Given I am not a member, or the decision is already closed, When I try to approve or veto, Then it is rejected.
- AC-DB-41 (negative): Given a veto reason contains a budget number from my ceiling, When shown, Then it is shown as typed (humans' own words) but the app's UI warns at entry "Do not share private numbers here" (human disclosure is the human's choice).
Privacy check: ballots are visible to the group after the decision closes. Before then, only counts.
Out of scope: veto limits other than one per decision, ranked fallbacks, fist-to-five.

### DB-7 Decision log
As a traveler, I want a log of every decision so that nobody later asks "who agreed to this?"
Priority: M3 · Size: S · Brief refs: 6
Acceptance criteria:
- AC-DB-42: Given a decision closes, When I open the log, Then I see an entry with the decision type, chosen option, date, vote summary, vetoes with reasons, compromises, and the saved agent outputs behind it.
- AC-DB-43: Given the charter locked, When I open the log, Then the first entry is the charter with its shape and commitment deadline.
- AC-DB-44 (negative): Given I try to edit or delete a log entry through the UI or API, When I do so, Then it is refused (append-only for everyone, including the organizer).
- AC-DB-45 (negative): Given the log is displayed, When checked, Then no entry contains any ceiling.
- AC-DB-46: Given I view the log, When entries load, Then they are in time order, newest first, and show the price in both currencies with the disclosure where a converted price appears.
Privacy check: raw agent outputs saved for the log must not contain other travelers' ceilings. Any raw output that does stays server-side only and is not returned to the browser.
Out of scope: export to PDF or CSV, search.

---

## WX: Weather Scout

### WX-1 Usual weather for the destination and dates
As a traveler, I want to know what the weather is usually like for our dates so that we pick sensibly.
Priority: M3 · Size: M · Brief refs: 8
Acceptance criteria:
- AC-WX-1: Given a decision has a destination and the trip has dates (or the charter has a time-of-year window), When I press "Check usual weather", Then I see typical highs, lows, rain chance, cloud cover and notes, built from Open-Meteo historical data for the same calendar dates over the last 10 years.
- AC-WX-2: Given the summary displays, When I read it, Then it is labelled "Typical, not a forecast" and says it is based on past years.
- AC-WX-3 (negative): Given the Weather Scout is used, When checked in code and UI, Then the Open-Meteo forecast endpoint is never called and no word like "forecast for your trip" appears.
- AC-WX-4: Given the same destination and dates were fetched before, When requested again, Then the cached summary is returned without a new Open-Meteo call.
- AC-WX-5 (negative): Given Open-Meteo is unreachable or returns errors, When I press the button, Then I see "Weather data is unavailable right now, try later" and the rest of the board still works.
- AC-WX-6 (negative): Given the destination cannot be located, When I search, Then I am asked to pick from matches or type a clearer place, and nothing is invented.
- AC-WX-7: Given a cloud-cover variable is not available from the daily source, When the scout runs, Then cloud cover is computed from the hourly data or shown as "not available", and the rest of the summary still shows.
Privacy check: only destination coordinates and dates are sent to Open-Meteo (never names, emails or ceilings).
Out of scope: forecasts, hourly detail, climate charts, multi-city comparison in one view.

---

## FX: Budget Keeper and currency

### FX-1 Convert prices to USD with the disclosure
As a traveler, I want prices in USD next to the original currency so that I can compare options fairly.
Priority: M3 · Size: M · Brief refs: 9
Acceptance criteria:
- AC-FX-1: Given an option has a price in a supported non-USD currency, When it displays, Then I see both the original amount and the USD amount in the format "€800 (≈ US$870)", followed by the exact disclosure sentence.
- AC-FX-2: Given a converted price appears anywhere (options, score table, decision log, demo), When displayed, Then the exact sentence "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees." appears next to it, with [date] replaced by the rate's date.
- AC-FX-3 (negative): Given the price is already in USD, When displayed, Then no conversion disclosure is shown (nothing was converted).
- AC-FX-4: Given an option currency is unsupported by Frankfurter, When displayed, Then the original price shows with "USD conversion unavailable for this currency" and the option is not filtered by price automatically.
- AC-FX-5 (negative): Given the amount is negative, zero, non-numeric or has more than 2 decimals, When saved, Then it is rejected inline.
- AC-FX-6: Given the Budget Keeper output, When saved, Then it matches `{ amountOriginal, currency, amountUsd, rateDate, disclosure }`.
- AC-FX-7: Given USD is rounded for display, When shown, Then it uses whole dollars for amounts over 100 and two decimals otherwise, and hard-limit checks use the unrounded amount.
Privacy check: prices are group-visible. No ceilings are shown next to converted values.
Out of scope: multi-currency beyond Frankfurter coverage, fees, bank rates, tax.

### FX-2 Daily cached rate
As a traveler, I want the app to be quick and consistent so that everyone sees the same rate on the same day.
Priority: M3 · Size: M · Brief refs: 9
Acceptance criteria:
- AC-FX-8: Given no rate for today exists in Supabase, When a conversion is requested, Then the function fetches Frankfurter, saves the rates with their date, and uses them.
- AC-FX-9: Given today's rate exists, When many conversions are requested, Then Frankfurter is called zero more times that day (cache hit).
- AC-FX-10: Given Frankfurter returns a date different from today (weekend or holiday), When saved, Then the returned date is the date shown in the disclosure.
- AC-FX-11 (negative): Given Frankfurter is down and a previous rate exists, When converting, Then the latest saved rate is used and the disclosure shows that older date; if no saved rate exists, the price shows unconverted with an error note.
- AC-FX-12 (negative): Given an anonymous visitor or non-member, When they try to write to the rate cache, Then it is refused.
- AC-FX-13: Given two requests arrive at the same moment with no rate for today, When both run, Then at most one valid row for that date remains.
Privacy check: the rate table holds public data only.
Out of scope: historical rates, rate alerts, payment-time rates.

---

## AG: Agents page

### AG-1 See each in-app agent
As a traveler, I want to see who the agents are so that I know what is helping me and what it can see.
Priority: M4 · Size: S · Brief refs: 2, 5, 10
Acceptance criteria:
- AC-AG-1: Given I open the Agents page from a trip, When it loads, Then I see one card each for my advocate, the other advocates (by traveler display name), the facilitator, the researcher, the Weather Scout and the Budget Keeper, each with name, role and model name.
- AC-AG-2: Given the model name is configured, When displayed, Then the page reads it from server config (the same value the functions use), so the page never shows a model that is not used.
- AC-AG-3: Given I read a card, When I look at "What it can see", Then it states plainly that advocates see their own traveler's private ceiling, and that other travelers never do.
- AC-AG-4 (negative): Given another traveler's advocate card, When I view it, Then it shows no preferences detail beyond what is already group-visible, and no ceiling.
Privacy check: cards describe visibility in words, never show values.
Out of scope: agent editing, custom agents, agent avatars with generated art.

### AG-2 Chat with an agent
As a traveler, I want to ask an agent a question so that I understand its reasoning.
Priority: M4 · Size: M · Brief refs: 2, 10
Acceptance criteria:
- AC-AG-5: Given I am a trip member, When I open an agent's card and send a message, Then I get a reply from that agent in one Claude call through a Netlify Function.
- AC-AG-6: Given I chat with my own advocate, When it replies, Then it may use my ceiling but may not state the number unless I asked (this chat is private to me).
- AC-AG-7 (negative): Given I chat with another traveler's advocate, the facilitator, or any group-visible agent, When it replies, Then it never reveals any ceiling and refuses politely if asked ("I can't share anyone's private limit").
- AC-AG-8 (negative): Given a message longer than 1000 characters, When I send, Then it is rejected with a counter shown.
- AC-AG-9: Given chat history, When I reload, Then my recent chat with that agent (last 20 messages) persists and is visible only to me.
- AC-AG-10 (negative): Given a logged-in member sends more than 30 chat messages in an hour, When they send another, Then they see a friendly limit message and no Claude call is made.
- AC-AG-11 (negative): Given a chat reply, When it is produced, Then it cannot change scores, votes, filters or the charter (chat is read-only advice).
- AC-AG-12 (negative): Given the Claude call errors or times out, When I send, Then I see a retry message and my text is kept in the box.
Privacy check: chat history is private to the sender (RLS). Only the sender's own ceiling may enter their own chat context.
Out of scope: streaming replies, file uploads, voice, agent memory beyond 20 messages.

### AG-3 Whole panel mode
As a traveler, I want to ask one question and hear the whole team answer so that I see all viewpoints, with the facilitator tying them together.
Priority: M4 · Size: M · Brief refs: 2, 5, 10
Acceptance criteria:
- AC-AG-13: Given I choose "Whole panel" and send a question, When it runs, Then each advocate and the researcher respond in turn, and the facilitator responds last with a summary of the others.
- AC-AG-14: Given the panel runs, When processed, Then each agent reply is a separate request (one Claude call per request) driven by the browser in sequence, with progress shown ("3 of 6 done").
- AC-AG-15 (negative): Given one agent's call fails, When the panel continues, Then the failed agent shows "no answer" and the facilitator still summarizes the rest.
- AC-AG-16 (negative): Given the facilitator's panel summary and every panel reply are group-neutral outputs, When checked, Then none contains any ceiling (privacy rule applies to every reply in panel mode, including the asker's own advocate).
- AC-AG-17: Given the panel finished, When I reload, Then I see the saved panel (visible only to me).
- AC-AG-18 (negative): Given panel mode counts toward my hourly limit, When one panel run (up to 7 calls) would exceed the limit, Then it is refused up front with the limit message and starts no calls.
Privacy check: panel replies are private to the asker but still carry no ceilings, because several advocates answer in one place.
Out of scope: agents replying to each other, saving panels to the shared decision log.

---

## DM: Public demo trip

### DM-1 Browse the demo without logging in
As a demo visitor, I want to see the app working with sample travelers so that I understand it before signing up.
Priority: M4 · Size: M · Brief refs: 11, 12
Acceptance criteria:
- AC-DM-1: Given I am logged out, When I open the home page, Then a clear "See the demo trip" link leads to the demo without sign-in.
- AC-DM-2: Given I view the demo, When it loads, Then a banner says "Demo trip with sample travelers" and all names are invented (for example "Demo Traveler A").
- AC-DM-3: Given I browse the demo, When I visit charter, decision board, decision log, weather and agents views, Then I see a full story: charter answers, 3 shapes with votes, a locked charter, 2-3 decisions with score tables, compromise notes, one veto, a weather summary, converted prices with the disclosure sentence.
- AC-DM-4: Given the demo shows private ceilings, When I look for them, Then the UI shows "Hidden from other travelers" and no number (the demo demonstrates privacy).
- AC-DM-5 (negative): Given I am a demo visitor, When I look for any edit, vote, add-option, or invite control, Then none works (hidden or disabled with "Demo is read-only") and direct API writes are rejected.
- AC-DM-6 (negative): Given the demo data is checked, When scanned, Then it contains no real names, no email except @example.com, and no real trip data.
- AC-DM-7: Given the demo is shown, When I read agent outputs, Then they are saved results from a seed file, and loading the demo makes zero Claude API calls.
Privacy check: demo ceilings are fake and still not displayed. Demo rows are marked `is_demo` and are readable by anonymous users only through select-only policies.
Out of scope: guided tour, a demo you can edit, multiple demo trips.

### DM-2 Demo chat with caps
As a demo visitor, I want to try a chat with an agent so that I feel the product, while the owner is protected from a runaway API bill.
Priority: M4 · Size: M · Brief refs: 2, 11
Acceptance criteria:
- AC-DM-8: Given I am a demo visitor, When I open an agent on the demo and send a message, Then I get a reply (live from Claude via a Netlify Function, or a canned reply if the cap is reached).
- AC-DM-9 (negative): Given a visitor has sent 5 live demo messages in a day (per IP or visitor token), When they send another, Then no Claude call is made and they get a canned reply plus "Sign up to chat freely".
- AC-DM-10 (negative): Given the whole site has served 200 live demo chat calls today (global cap), When another visitor sends a message, Then no Claude call is made and a canned reply is given.
- AC-DM-11 (negative): Given a demo message over 300 characters, When sent, Then it is rejected before any call.
- AC-DM-12 (negative): Given the demo chat, When checked, Then "whole panel" mode is not available to demo visitors, and demo chat uses a small token limit on replies.
- AC-DM-13 (negative): Given the cap values are configured, When read, Then they are server-side settings (environment variables or database values), not editable by the browser. Caps cannot be bypassed by clearing cookies alone (the IP counter still applies).
- AC-DM-14: Given the demo chat is answered, When it uses data, Then it sees only the fake demo data (fake ceilings are never revealed in replies either).
- AC-DM-15: Given the caps are hit, When any visitor opens the demo, Then browsing the saved results still works fully.
- AC-DM-16: Given the demo chat answers, When checked, Then the usage counter and the cap logic are covered by an automated test with Claude mocked.
Privacy check: IP addresses, if used for counting, are stored only as a salted hash and expire within 48 hours. No visitor message is stored beyond the counter.
Out of scope: demo whole panel, demo accounts, CAPTCHA (v2-list).

---

## RS: Resources page

### RS-1 Resources page and footer link
As a traveler or visitor, I want to see every source the project relies on so that I can check how it works and what it assumes.
Priority: M4 · Size: S · Brief refs: 8, 9, 7
Acceptance criteria:
- AC-RS-1: Given any page (logged in or not), When I scroll to the footer, Then a "Resources" link is present and leads to the Resources page.
- AC-RS-2: Given I open Resources, When it loads, Then it lists, grouped by topic: Open-Meteo (historical API docs), Frankfurter (API docs), Supabase (auth and RLS docs), Netlify (Functions docs), Anthropic (API docs and the model in use), and the research sources cited in `docs/booking-windows.md` and `docs/group-trip-planning.md`.
- AC-RS-3: Given every listed link, When checked by an automated script, Then each is a well-formed https URL and each appears in a project doc under `docs/` (no link on the page that the docs do not cite).
- AC-RS-4 (negative): Given the Resources page, When scanned, Then it contains no API keys, tokens, personal links, or links to private resources (like the owner's dashboards).
- AC-RS-5: Given the page is long, When used with a keyboard and screen reader, Then headings and link text are meaningful (no "click here").
- AC-RS-6: Given the page content, When it describes sources, Then it says booking windows are "typical, not a guarantee" and weather is "historical, not a forecast".
Privacy check: public page, no trip data.
Out of scope: link health monitoring, a community-submitted links feature.

---

## OP: Ops, security and reliability

### OP-1 Secrets stay on the server
As the project owner, I want no secrets in the repo or browser so that a public repo is safe.
Priority: M1 and ongoing · Size: M · Brief refs: 2, 12
Acceptance criteria:
- AC-OP-1 (negative): Given the repo and built `public/` files, When scanned for key patterns (Anthropic key prefixes, Supabase service key patterns, JWT-like long tokens), Then there are zero matches.
- AC-OP-2: Given the app needs the Supabase URL and anon key in the browser, When the page loads, Then they come from `/api/config` (server-provided), and the config function never returns `ANTHROPIC_API_KEY` or the service-role/secret key.
- AC-OP-3 (negative): Given the browser makes network requests during a full demo and a full logged-in session, When all requests are inspected, Then none go to api.anthropic.com, and no response contains a key.
- AC-OP-4: Given `.env.example` exists, When read, Then it lists variable names only (`ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, plus demo cap settings) and no values.
Privacy check: logs never include keys, tokens, emails, ceilings, or message bodies.
Out of scope: key rotation tooling.

### OP-2 Row-level security everywhere
As the project owner, I want every table protected by RLS so that a mistake in the UI cannot leak data.
Priority: M1 · Size: L · Brief refs: 3, 10, 12
Acceptance criteria:
- AC-OP-5: Given each table in `supabase/setup/01_schema.sql`, When inspected, Then RLS is enabled on it and a policy exists (or deliberately none for service-only tables).
- AC-OP-6 (negative): Given user A and user B are members of different trips, When A queries B's trip data, Then zero rows return.
- AC-OP-7 (negative): Given user A and user B are in the same trip, When A queries B's ceiling row, Then zero rows return; the ceiling table is owner-only.
- AC-OP-8 (negative): Given the `anon` role, When it queries any non-demo table, Then zero rows return; on demo rows it can only select.
- AC-OP-9 (negative): Given any user, When they try to update or delete log entries, votes after close, or locked charter rows through the API, Then it is refused.
- AC-OP-10: Given the SQL files are pasted in order (01, 02, 03) into a fresh Supabase project, When run, Then they complete without errors and re-running them does not break an existing database.
Privacy check: the ceiling table is the single most important policy test.
Out of scope: audit-log tables beyond the decision log, column-level encryption.

### OP-3 Claude calls are bounded
As the project owner, I want every Claude call to be bounded and authorized so that cost and timeouts stay under control.
Priority: M2 · Size: M · Brief refs: 2
Acceptance criteria:
- AC-OP-11: Given any agent request, When it reaches the function, Then it makes at most one Claude call and returns within the platform function limit.
- AC-OP-12 (negative): Given a request with no valid session (and not a capped demo chat), When it reaches an agent endpoint, Then it is rejected with 401 and no Claude call is made.
- AC-OP-13 (negative): Given a valid user who is not a member of the trip in the request, When they call, Then 403 or "not found" and no Claude call is made.
- AC-OP-14: Given a request body, When validated, Then oversized bodies and unknown agent names are rejected before any Claude call.
- AC-OP-15: Given the model returns invalid JSON or a refusal, When handled, Then the function returns a clear error code, the UI shows a retry, and nothing is saved.
- AC-OP-16: Given the model name is configured in one place, When changed, Then all agents use the new value.
Privacy check: prompts built server-side include ceilings only for the owning advocate or for server-side hard-limit code.
Out of scope: streaming, background jobs, queues.

### OP-4 Baseline security headers and error hygiene
As the project owner, I want safe defaults so that common web attacks fail.
Priority: M5 · Size: S · Brief refs: 2, 12
Acceptance criteria:
- AC-OP-17: Given any page, When it loads in production, Then a Content-Security-Policy header is present that allows scripts only from the site itself (and the Supabase client if loaded from a CDN, pinned).
- AC-OP-18 (negative): Given user-supplied text (names, options, reasons, chat), When rendered, Then no code path uses `innerHTML` with it; a test string `<img src=x onerror=alert(1)>` renders as text everywhere.
- AC-OP-19 (negative): Given a function error, When returned, Then the body has a short error code and message, never a stack trace, SQL, or secret.
- AC-OP-20: Given the deployed site, When fetched, Then pages are served over HTTPS only.
Privacy check: logs contain request IDs and status codes, not message text or ceilings.
Out of scope: WAF, bot detection, penetration tests by third parties.

---

## Non-functional requirements

- **NF-1 No keys in the browser.** The browser holds only the Supabase URL and anon key (from `/api/config`) and the user's session token.
- **NF-2 All Claude calls via Netlify Functions.** The browser never contacts Anthropic.
- **NF-3 One Claude call per request.** Multi-agent flows (advocates run, compare, whole panel) are driven by the browser as a sequence of single-call requests, with the facilitator last, so no request hits the function time limit.
- **NF-4 Demo chat caps.** Per-visitor daily cap (default 5), global daily cap (default 200), message length cap (300), small reply token limit, no whole-panel mode, canned reply on cap. All enforced server-side.
- **NF-5 Logged-in chat limits.** 30 messages per user per hour. Message cap 1000 characters.
- **NF-6 Accessibility basics.** Semantic headings and landmarks, labelled form fields, visible keyboard focus, full keyboard operation, color contrast at least 4.5:1 for text, status and errors announced to screen readers, no information by color alone, buttons and links with meaningful names, reduced-motion respected.
- **NF-7 Works on mobile.** Usable at 360 px width, no horizontal scroll on core pages, tap targets at least 44 px, the score table scrolls or stacks on narrow screens.
- **NF-8 Plain stack.** Plain HTML/JS in `public/`, no framework, no build step, Netlify Functions in `netlify/functions/`, Supabase SQL pasted from `supabase/setup/`.
- **NF-9 Honest states.** Every page has loading, empty and error states. The demo has a read-only state.
- **NF-10 Reliability.** Upstream failures (Claude, Open-Meteo, Frankfurter) degrade one feature, never the whole page.
- **NF-11 Fake data only.** Tests and seeds use invented names and `@example.com`.
- **NF-12 Privacy in logs.** No emails, ceilings, tokens, or message bodies in server logs.
- **NF-13 Performance.** Saved pages (charter, board, log, demo) render without waiting on any upstream or Claude call.

## Traceability to the user's v1 list

| User item | Stories |
|---|---|
| Magic-link login | AU-1, AU-2, AU-3 |
| Create trip, invite travelers | TR-1, TR-2, TR-3 |
| Phase 1 (preferences, advocates, facilitator shapes, vote, lock with deadline) | CH-1 to CH-6 |
| Phase 2 (options, hard limits, scores, who compromises, approve/veto, log, decide-by, priority) | DB-1 to DB-7 |
| Weather Scout | WX-1 |
| Budget Keeper, daily cache, disclosure | FX-1, FX-2 |
| Private ceilings | CH-2, DB-4, OP-2 and every privacy check |
| Agents page, chat, whole panel | AG-1, AG-2, AG-3 |
| Public demo, chat limits | DM-1, DM-2 |
| Resources page in footer | RS-1 |
| No keys in browser, Claude via functions | OP-1, OP-3, NF-1 to NF-4 |

## Suggested milestones

- **M1:** AU, TR, OP-1, OP-2 (sign in, trips, invites, RLS).
- **M2:** CH-1 to CH-6, OP-3 (Phase 1 end to end).
- **M3:** DB-1 to DB-7, WX-1, FX-1, FX-2 (Phase 2).
- **M4:** AG-1 to AG-3, DM-1, DM-2, RS-1.
- **M5:** OP-4, hardening, QA and security passes.

## Definition of v1 done

- [ ] Every AC above has a pass result in `docs/qa/v1-report.md` (or is listed there with an agreed reason and owner).
- [ ] No blocking bug is open. Any non-blocking bug is listed with an owner.
- [ ] Security review (`docs/security/2026-12-10-v1-audit.md`) finds no open high or critical issue.
- [ ] Secrets scan is clean: no keys, tokens, real names, or real emails in the repo, history or built files.
- [ ] RLS tests show: the ceiling table is owner-only, anonymous users can only select demo rows, non-members see nothing.
- [ ] Browser leak check: no ceiling for another traveler appears in any response, saved agent output, log entry, or demo data.
- [ ] Demo trip loads logged out with zero Claude calls and shows the full story, with the exact disclosure sentence beside converted prices.
- [ ] Demo chat caps are proven by an automated test (per-visitor, global, length).
- [ ] The Weather Scout is labelled "typical, not a forecast" and never calls a forecast endpoint.
- [ ] Decide-by date math tests pass, including past-due, leap year and time zones.
- [ ] Every Claude call is one per request and goes through a Netlify Function. The key exists only as a Netlify environment variable.
- [ ] Resources page is linked from every footer and every link on it is cited in `docs/`.
- [ ] The Agents page lists every agent with name, role and model, chat works, and whole panel works for logged-in members.
- [ ] Accessibility basics and the 360 px mobile check pass on the main flows.
- [ ] SQL files run in order on a fresh Supabase project (checked by review, since no live project is available in the build container).
- [ ] The README guide lets a non-developer deploy (Supabase, SQL order, auth URLs, SMTP note, Netlify, env var names).
- [ ] Items that could not be tested in the container (live Claude, Supabase, Open-Meteo, Frankfurter) are listed honestly in the build log as "needs first real check after deploy".
- [ ] `docs/plan/v2-list.md` is current and every deferred item has a reason.

## Open questions for the orchestrator or the user

1. **Voting deadline and auto-lock.** The brief says the charter locks "with a commitment deadline". This file reads that as: the organizer locks (or an optional voting deadline passes) and sets a commitment deadline for "I'm in". Confirm this reading.
2. **Veto limit.** The research suggests one veto per traveler per decision, with a reason. Confirm this as a v1 rule.
3. **Group size cap.** This file assumes 10 travelers per trip (research says 3-10). Confirm.
4. **Late joiners.** v1 blocks joining after lock (AC-TR-11). Confirm that is acceptable.
5. **Decide-by default approval.** AC-DB-39 approves the leading recommendation after the decide-by date passes, as the research recommends. This is a stronger default than "humans approve". Confirm, or require an organizer's call instead.
6. **Supabase email limits.** The built-in email is rate limited. Real groups may need custom SMTP (user action), noted for the README.

### Resolved for v1 (main session, 2026-12-10, defaults pending user review)
1. Charter lock: accepted as written (organizer locks, or the voting deadline passes. Commitment deadline with "I'm in". Silence counts as abstaining).
2. Veto: one veto per traveler per decision, with a reason. Accepted.
3. Group size: max 10 travelers per trip. Accepted.
4. Late joiners: blocked after the charter locks in v1. Accepted (moved to v2).
5. Decide-by default: **changed.** No automatic approval. After the decide-by date the organizer must decide (AC-DB-39 updated), which keeps "humans approve or veto" from the brief.
6. Wording aligned with UX: AC-CH-7 privacy text is "Only you and the trip agents can see this." AC-FX-1 format is "€800 (≈ US$870)".
7. Budget bands for v1 (shared with the group; USD per person, whole trip): Budget = under $1,000 · Mid-range = $1,000–2,500 · Comfortable = $2,500–5,000 · Splurge = over $5,000.
8. GitHub repo link (footer and Resources): https://github.com/ranay2026/GroupTrip
9. Demo chat responses return the remaining replies for the visitor today (UX shows "{n} of 5 free demo replies left today").
10. Security N8 (main session): advocates in group-visible tasks (Phase 1 argue, Phase 2 score) no longer receive the exact ceiling. They get code-computed facts (fits yes/no/unknown, firm/flexible). Only the private chat with your own advocate sees the number. A manually entered USD price is "unknown" for advocates; they flag it only if it's clearly above the traveler's shared budget band. This still satisfies "agents see it": the server-side agent logic uses the ceiling, the model just doesn't echo it.
