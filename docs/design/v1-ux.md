# GroupTrip v1 UX spec

Owner: ux-designer (Theo) · Task T2 of `docs/plan/v1-plan.md` · Date: 2026-12-10
Inputs: `docs/product-brief.md` (wins), `docs/plan/v1-requirements.md` (AC IDs, "Resolved for v1").
Build target: plain HTML/CSS/JS in `public/` (`index.html`, `app.html`, `demo.html`, `resources.html`). No framework.

## 0. How to read this

- Mobile first (360 px). Desktop notes are short, at the end of each screen where they differ.
- `[ ]` = button or control, `( )` = radio, `[x]` = checkbox, `___` = text input. `{...}` = data filled in at runtime.
- Copy in quotes is **exact**. The disclosure sentence is fixed and never edited.
- Every screen has: loading (skeleton lines, `aria-busy`), empty, error (message plus "Try again"), and in the demo a read-only state. These are specified once in section 1.4 and only the screen-specific ones are repeated.
- All user and agent text is rendered as plain text (`textContent`). URLs become links only when they start with `https://` (AC-DB-17, AC-OP-18).

## 1. Global

### 1.1 Routes (hash routing inside the shell, so Netlify needs no rewrites)

| Route | Page | Needs sign-in |
|---|---|---|
| `/index.html` | S1 Landing and sign-in | no |
| `/app.html#/trips` | S2 My trips | yes |
| `/app.html#/trips/new` | S3 Create trip | yes |
| `/app.html#/join` and `#/join/{code}` | S4 Join | yes (sign-in first, then returns) |
| `/app.html#/trip/{id}` | S5 Trip overview | yes, member |
| `#/trip/{id}/preferences` | S6 My preferences (charter form) | yes, member |
| `#/trip/{id}/charter` | S7 Charter: proposals, vote, lock, "I'm in" | yes, member |
| `#/trip/{id}/board` | S8 Decision board (incl. weather and price components) | yes, member |
| `#/trip/{id}/log` | S9 Decision log | yes, member |
| `#/trip/{id}/agents` | S10 Agents | yes, member |
| `/demo.html#/...` | S11 Demo trip, same sub-routes, read-only | no |
| `/resources.html` | S12 Resources | no |

If the session expires, store the current hash, show S1, and return to it after sign-in (AC-AU-11).

### 1.2 Header and footer (every page)

```
+--------------------------------------+
| GroupTrip          [Menu]            |  header, sticky, 56 px
+--------------------------------------+
```
Open menu (mobile) or inline (desktop >= 720 px):
```
 My trips | Join a trip | Demo | {Display name} | Sign out        (signed in)
 See the demo | Sign in                                          (signed out)
```
- Header is a `<header>` with `<nav aria-label="Main">`. The menu button has `aria-expanded` and `aria-controls`. Logo is a link to `/`.
- Inside a trip, a second `<nav aria-label="Trip">` sits under the header as scrollable tabs: "Overview", "My preferences", "Charter", "Decision board", "Decision log", "Agents". The current tab has `aria-current="page"`. Tabs are plain links (not ARIA tabs).
- Footer (`<footer>`), always last, links in this order: **Resources**, **Demo**, **GitHub**. GitHub opens in the same tab, link text "GitHub (source code)". Under them, one muted line: "GroupTrip helps friends agree on a trip. Agents advise. People decide."
- Skip link as the first focusable element: "Skip to main content".
- Satisfies: AC-RS-1, AC-AU-5, AC-DM-1.

### 1.3 Shared components (CSS suggestions in section 14)

- **Page title block:** one `h1`, optional muted line under it.
- **Card:** white box, 1 px border, 12 px radius, 16 px padding, optional `h2` and footer actions.
- **Banner:** full width strip under the header. Variants: info (demo), warning (overdue, past deadline), error. Icon plus text, never colour alone.
- **Toast:** bottom centre, `role="status"`, auto-dismiss 6 s but pause on hover or focus, with a "Dismiss" button. Errors are not toasts: they stay inline.
- **Badge:** text pill with an icon character: "Waiting", "Active", "Urgent", "Approved", "Vetoed", "Overdue", "Out of date", "No response".
- **Privacy tag:** lock glyph plus text, used only for the ceiling: "Only you and the trip agents can see this."
- **Refresh bar:** on S5, S7, S8: "Updated {time}" and a `[Refresh]` button. Auto-refresh every 30 s (AC-TR-15). It never wipes form fields: if a form has unsaved input, refresh only the read-only regions.
- **Live region:** one `<div aria-live="polite" id="status">` per page for "Saved", "3 of 6 agents done", "Vote saved".

### 1.4 State patterns used by every screen

| State | What the user sees | Notes |
|---|---|---|
| Loading | Grey skeleton blocks in the card shapes, plus visually hidden text "Loading". Container has `aria-busy="true"`. | Saved pages must not wait on Claude (NF-13). |
| Empty | Short sentence, one next action button. | Each screen lists its own copy. |
| Error (load) | Card: "We couldn't load this." / "Check your connection and try again." `[Try again]`. | No raw error text, no codes (AC-OP-19). |
| Error (action) | Inline under the control, linked with `aria-describedby`, also announced. Entered text is kept. | AC-AG-12, AC-CH-16. |
| Not found / no access | "We can't find that trip." Same text for "not a member" and "doesn't exist". Link: `[Back to my trips]`. | AC-AU-10. |
| Signed out | Redirect to S1 with note "Sign in to see your trips." | AC-AU-9. |
| Demo (read-only) | Demo banner, all write controls hidden. Where a control would be, show muted text "Demo is read-only." | AC-DM-5. |

### 1.5 Generic copy

- Retry label everywhere: "Try again".
- Saved: "Saved."
- Agent failure (group runs): "{Agent name} didn't answer. Try again."
- Offline or fetch failure: "Can't reach GroupTrip right now. Try again in a moment."

---

## 2. S1 Landing and sign-in (magic link)

Satisfies: AC-AU-1, AC-AU-3, AC-AU-4, AC-DM-1, AC-RS-1.

### Flow
1. Visitor lands on `/`. Sees what the app does, "See the demo trip" and the sign-in form.
2. Enters email, presses "Send magic link". Client checks format first (no request if invalid).
3. Page swaps to "Check your email". Link in email returns to the app; session is set; go to S2 (or back to the invite or saved hash).
4. First time only: ask for display name (S1b) before anything else (AC-AU-6).

### Wireframe (mobile)
```
+--------------------------------------+
| GroupTrip                  [Menu]    |
+--------------------------------------+
| h1 Plan a trip your whole group      |
|    can agree on                      |
| Friends share what they want. AI     |
| agents help find a fair plan. You    |
| make the final call.                 |
|                                      |
| +----------------------------------+ |
| | h2 Sign in                       | |
| | Email                            | |
| | [ you@example.com             ]  | |
| | We'll email you a link. No       | |
| | password.                        | |
| | [ Send magic link ]              | |
| +----------------------------------+ |
|                                      |
| [ See the demo trip ]  (secondary)   |
|                                      |
| h2 How it works                      |
| 1 Say what you want (budget stays    |
|   private)                           |
| 2 Agents propose 2-3 trip shapes     |
|   and the group votes                |
| 3 Decide flights, stays and more,    |
|   one at a time                      |
+--------------------------------------+
| Resources · Demo · GitHub            |
+--------------------------------------+
```
Desktop: two columns, intro left, sign-in card right.

### Copy
- Field label: "Email". Helper: "We'll email you a link. No password."
- Button: "Send magic link" (while sending: "Sending..." disabled, `aria-busy`).
- Invalid email (inline): "Enter a valid email address, like name@example.com."
- Sent state (replaces form, focus moves to its `h2`): h2 "Check your email" / "We sent a sign-in link to {email}. Open it on this device." / `[Use a different email]` / `[Send again]` (enabled after 30 s; label "Send again in {n}s" before).
- Rate limited or failure: "We couldn't send the link just now. Wait a minute and try again."
- Invite context: if the URL carried an invite code, show above the form: "You've been invited to a trip. Sign in to join." (never name the trip before sign-in, AC-TR-7).
- Expired or used link (on return): "That sign-in link has expired. Send a new one."

### S1b Display name (first sign-in)
```
| h1 What should your group call you?  |
| Display name                         |
| [ ______________ ]  0/40             |
| Your email is never shown to others. |
| [ Save and continue ]                |
```
Errors: "Enter a name between 1 and 40 characters." (AC-AU-8).

### States
- Loading while verifying the link: "Signing you in..." (`role="status"`).
- Demo and signed-out only. No empty state.

### A11y
Email input `type="email"`, `autocomplete="email"`, `inputmode="email"`. Error via `aria-describedby`, `aria-invalid`. Move focus to the new heading after the swap. No CAPTCHA.

---

## 3. S2 My trips

Satisfies: AC-TR-3, AC-AU-5.

### Wireframe
```
| h1 My trips                          |
| [ + Create a trip ] [ Join a trip ]  |
| +----------------------------------+ |
| | h2 {Trip name}                   | |
| | Badge: Gathering preferences     | |
| | {n} travelers · Your next step:  | |
| | Fill in your preferences         | |
| | [ Open trip ]                    | |
| +----------------------------------+ |
| (more cards)                         |
```
Phase badges: "Gathering preferences", "Voting on trip shapes", "Charter locked", "Decision board".

### States
- Empty: "No trips yet." / "Create one for your group, or join with an invite." `[Create a trip]` `[Join a trip]`.
- Loading: 2 skeleton cards. Error: standard load error.
- Demo: n/a (demo has its own link: a card at the bottom "Want to look around first? See the demo trip").

### A11y
Each card's `h2` is a link; the button text includes the name via `aria-label="Open {Trip name}"`.

---

## 4. S3 Create trip

Satisfies: AC-TR-1, AC-TR-2.

```
| h1 Create a trip                     |
| Trip name *                          |
| [ ______________________ ] 0/80      |
| Destination idea (optional)          |
| [ ______________________ ]           |
| Helper: "A rough idea is fine. The   |
| group decides later."                |
| [ Create trip ]   [ Cancel ]         |
```
- Errors: "Give your trip a name (up to 80 characters)."
- Success: land on S5 with toast "Trip created. Invite your friends."
- Loading: button disabled "Creating...". Error: "We couldn't create the trip. Try again." Entered text kept.
- Mark required with the word "required" in the label text, not only an asterisk.

---

## 5. S4 Join via invite link or code

Satisfies: AC-TR-5, AC-TR-6, AC-TR-7, AC-TR-9, AC-TR-11.

### Flow
Link `app.html#/join/{code}`: signed out goes to S1 (with the invite note), then returns and joins automatically after a confirm screen. Code path: "Join a trip" form.

```
| h1 Join a trip                       |
| Invite code                          |
| [ ABCD-EFGH ]  (letters and numbers) |
| [ Join trip ]                        |
```
Confirm screen for links (shown after sign-in, before joining): "You're about to join a trip. `[Join trip]` `[Not now]`". The trip name appears only after joining.

### Copy and errors
- Wrong, expired or regenerated: "That invite does not work. Ask your organizer for a new one." (identical for all causes).
- Full: "This trip is full (10 travelers)."
- Locked: "This trip's charter is locked, so no one new can join."
- Success: land on S5, toast "You're in. Next: fill in your preferences."
- Already a member: go straight to S5.
- States: loading ("Checking invite..."), error (generic).

### A11y
Code input `autocapitalize="characters"`, `autocomplete="off"`, `spellcheck="false"`. Errors announced.

---

## 6. S5 Trip overview

Satisfies: AC-TR-4, AC-TR-8, AC-TR-10, AC-TR-12 to AC-TR-15, AC-DB-28.

### Flow
Open trip, read phase and "your next step", see who has finished, share invite (organizer and members see the link, only the organizer regenerates or removes).

### Wireframe
```
| Trip nav: Overview | My preferences | ... |
| h1 {Trip name}          [Refresh] Updated 10:42 |
| Banner (if any): e.g. "Voting closes 14 Jan" |
| +----------------------------------+ |
| | h2 Your next step                | |
| | Fill in your preferences         | |
| | [ Go to my preferences ]         | |
| +----------------------------------+ |
| +----------------------------------+ |
| | h2 Where we are                  | |
| | ol (phase list, current marked)  | |
| |  1 Gather preferences  (current) | |
| |  2 Agents argue + propose shapes | |
| |  3 Vote                          | |
| |  4 Lock charter + "I'm in"       | |
| |  5 Decision board                | |
| +----------------------------------+ |
| +----------------------------------+ |
| | h2 Travelers (4 of 10)           | |
| | Table: Name | Preferences | Comp.| |
| | Demo Traveler A (organizer)      | |
| |   Done      | 1 time             | |
| | Demo Traveler B  Waiting         | |
| |   Not yet   | 0                  | |
| | [ Remove ] (organizer only)      | |
| +----------------------------------+ |
| +----------------------------------+ |
| | h2 Invite                        | |
| | Link: https://.../join/XXXX      | |
| | Code: ABCD-EFGH  [Copy link]     | |
| | [ Regenerate invite ] (org only) | |
| +----------------------------------+ |
```
- Compromise tally column ("Compromises so far") shows a small count per traveler and a one-line explainer: "How often each person has given way on a decision so far. Fairness check, not a score." Shown only after the first decision closes (AC-DB-28).
- Ceilings appear nowhere in this list (AC-TR-14). Not even for yourself.

### Copy
- Next-step text by state: "Fill in your preferences" · "Waiting for {n} traveler(s) to finish preferences" · "Run the advocates" (organizer) / "Waiting for the organizer to run the advocates" · "Vote on trip shapes" · "Say if you're in" · "Open the Decision board" · "Everything is decided".
- Regenerate confirm (dialog): "Make a new invite? The old link and code will stop working." `[Make new invite]` `[Keep current]`.
- Remove confirm: "Remove {name}? They lose access and their answers won't be used." Only before lock. After lock the Remove button is absent.
- Copy link toast: "Invite link copied."
- Non-organizer: sees link and code but no Regenerate or Remove (AC-TR-10).

### States
- Loading skeletons. Error standard. Not found per 1.4.
- Empty travelers: never empty (you are in it). Only-me state: "You're the only traveler so far. Share the invite." with the Invite card highlighted.
- Partial/waiting: member rows show "Not yet" with a clock glyph.
- Locked: phase list shows steps 1-4 done, banner "Charter locked. Commitment deadline: {date}." Invite card replaced by "Invites are closed because the charter is locked."
- Past deadline: shown in S7.

### A11y
Travelers table has `<caption>` "Travelers and progress" and `th scope`. Phase list is an `<ol>` with `aria-current="step"` on the current item. Dialogs use `<dialog>` with focus trap, Escape closes, focus returns to the trigger.

---

## 7. S6 Charter form (My preferences)

Satisfies: AC-CH-1 to AC-CH-7, AC-CH-12, AC-CH-6.

### Flow
Open "My preferences", fill six fields plus the private ceiling, Save. Edit until the charter locks. After locking the form is read-only.

### Wireframe
```
| h1 My preferences                    |
| Your answers (except the budget      |
| ceiling) are shared with the group.  |
|                                      |
| +- fieldset: Trip shape ---------+   |
| | ( ) One base                   |   |
| | ( ) Several cities             |   |
| +--------------------------------+   |
| +- fieldset: When could you go? -+   |
| | From month [select v]          |   |
| | To month   [select v]          |   |
| +--------------------------------+   |
| +- fieldset: How long? ---------+    |
| | Shortest [ 5 ] days            |   |
| | Longest  [ 10 ] days           |   |
| +--------------------------------+   |
| +- fieldset: Budget band --------+   |
| | ( ) Budget  ( ) Mid-range      |   |
| | ( ) Comfortable ( ) Splurge    |   |
| | Helper: The group sees this    |   |
| | band.                          |   |
| +--------------------------------+   |
| +- fieldset: Vibe ---------------+   |
| | [x] Relaxed [ ] Adventure      |   |
| | [ ] Culture [ ] Food           |   |
| | [ ] Nightlife [ ] Nature       |   |
| | Anything else? [____________]  |   |
| +--------------------------------+   |
| Non-negotiables                      |
| [ textarea, one per line ]           |
| +-- private card (lock glyph) -----+ |
| | h2 Your budget ceiling           | |
| | Most you'd spend, per person,    | |
| | whole trip, in US dollars        | |
| | US$ [ ________ ]                 | |
| | Only you and the trip agents can | |
| | see this.                        | |
| | Optional. Leave it empty and the | |
| | agents will assume no limit.     | |
| +----------------------------------+ |
| [ Save my preferences ]              |
```
Budget band option labels (and the ranges shown beside them, USD per person for the whole trip): "Budget (under US$1,000)", "Mid-range (US$1,000 to 2,500)", "Comfortable (US$2,500 to 5,000)", "Splurge (over US$5,000)". If the PM/architect sets other bands, keep the wording pattern. The band is a coarse, shared range. The ceiling is an exact number and is not.

### Copy
- Page intro: "Tell the group what you want. Your answers, except the budget ceiling, are shared with everyone on the trip."
- Ceiling label: "Your budget ceiling (US$, per person, whole trip)".
- Privacy tag directly under the input, always visible, not a tooltip: "Only you and the trip agents can see this."
- Second helper: "Other travelers will never see this number. The agents use it to drop options that cost too much for anyone. The group only hears 'over at least one traveler's budget'."
- Empty ceiling: "No ceiling given. The agents will assume you have no limit. Only you see this note."
- Non-negotiables helper: "Things that must be true for you to go. One per line. Example: Needs step-free access."
- Save success: "Saved." Stale advocate warning if advocates already ran: "Your advocate's argument is now out of date. The organizer can re-run it."
- Errors (inline, name the field): "Choose a trip shape." · "Choose a start and end month." · "Shortest trip can't be longer than the longest." · "Enter whole days, 1 to 60." · "Choose a budget band." · "Pick at least one vibe or write your own." · "Add at least one non-negotiable, or write 'None'." · "Budget ceiling must be a whole number above 0." Summary at the top: "Fix {n} things to save:" with links to each field; focus goes to this summary on failed save.

### States
- Loading: skeleton form. Error load: standard. Error save: "We couldn't save. Your answers are still here. Try again."
- Empty (first visit): blank form.
- Locked: all inputs `disabled` shown as plain text list plus banner "The charter is locked. Preferences can't be changed." The ceiling card still shows the owner's own ceiling to the owner, with the tag.
- Past deadline: n/a.
- Demo: demo has no form for visitors. The Preferences tab in the demo shows a read-only summary of each demo traveler's shared answers and, for the ceiling row, "Hidden from other travelers" (AC-DM-4). No number, not even fake.
- Partial: a traveler's page for other people's answers is S5/S7 (shared answers only).

### A11y
Radio groups and checkbox groups are `<fieldset><legend>`. Ceiling input `type="text" inputmode="numeric"`, `autocomplete="off"`, the privacy tag is part of `aria-describedby` so screen readers say it with the field. Never put the ceiling value in the page title, URL, `localStorage` or a toast. Do not autofill/save in browser history (`autocomplete="off"`). Do not echo the ceiling in any shared "Saved" message.

---

## 8. S7 Charter: advocates, proposed shapes, vote, lock, "I'm in"

Satisfies: AC-CH-13 to AC-CH-37, AC-TR-11 (via status), AC-DB-43.

### Flow
1. Organizer presses "Run advocates" (one request per advocate, progress shown).
2. Organizer presses "Propose trip shapes". Facilitator saves 2-3 shapes.
3. Organizer opens voting (optionally sets a voting deadline). Travelers tick shapes they can live with and submit. Only the count of voters shows until close.
4. Organizer closes voting. Results show who approved what. Tie: organizer picks.
5. Organizer sets a commitment deadline (future date) and presses "Lock charter".
6. Travelers press "I'm in" or "I'm out" before the commitment deadline. After the deadline: "No response" counts as abstaining.
7. Decision board unlocks.

### Wireframe (one page, sections appear in order; current section is expanded, earlier ones collapse into `<details>`)
```
| h1 Trip charter                      |
| Stepper: Advocates > Shapes > Vote > |
|          Lock > I'm in               |
|                                      |
| h2 1. What each advocate argues      |
| [ Run advocates ] (organizer)        |
| Progress: Demo Traveler A  Done      |
|           Demo Traveler B  Running.. |
|           Demo Traveler C  Waiting   |
|              for answers             |
| +----------------------------------+ |
| | h3 Demo Traveler A's advocate    | |
| | Badge Out of date (if edited)    | |
| | Priorities: ...                  | |
| | Dealbreakers: ...                | |
| | Argument: ...                    | |
| +----------------------------------+ |
|                                      |
| h2 2. Trip shapes                    |
| [ Propose trip shapes ] (organizer)  |
| +----------------------------------+ |
| | h3 A. {Title}        (x) approve | |
| | {summary}                        | |
| | Who gains: ...                   | |
| | Who gives: ...                   | |
| +----------------------------------+ |
| (2-3 cards)                          |
|                                      |
| h2 3. Vote                           |
| "Tick every shape you could live    |
|  with."                              |
| [ Submit my vote ]                   |
| 3 of 4 have voted. (names hidden)    |
| [ Close voting ] (organizer)         |
|                                      |
| h2 4. Lock the charter (organizer)   |
| Commitment deadline  [date input]    |
| [ Lock charter ]                     |
|                                      |
| h2 5. Are you in?                    |
| ( ) I'm in  ( ) I'm out  [ Save ]    |
| Table: Name | Answer                 |
```

### Copy
Section 1
- Run: `[Run advocates]`. Progress line (live region): "{n} of {total} advocates done".
- Row states: "Waiting for answers" (no saved preferences, AC-CH-14), "Running...", "Done", "Didn't answer. Try again." with `[Try again]`.
- Badge: "Out of date" with `[Run again]` (AC-CH-15). Existing good result stays visible when a rerun fails (AC-CH-16).
- Needs-2 guard: "At least 2 travelers need to finish their preferences first."
- Section note: "Advocates argue for each traveler. They never reveal anyone's budget ceiling." (AC-CH-10)

Section 2
- Run: `[Propose trip shapes]`; label disabled until >= 2 advocate results: "Run at least 2 advocates first."
- Each card has two lines with fixed labels: "Who gains:" and "Who gives:".
- Note: "The facilitator suggests. The group decides."
- Invalid result: "The facilitator's answer wasn't usable. Try again."
- Re-run replaces old shapes before voting opens. After voting opens the button is hidden with "Shapes are fixed once voting opens."

Section 3 (voting)
- Open voting (organizer): `[Open voting]` plus optional "Voting closes on" date. Banner when set: "Voting closes {date}."
- Traveler instruction: "Tick every shape you could live with." Button `[Submit my vote]`; after: "Your vote is saved. You can change it until voting closes."
- Counter: "{n} of {total} travelers have voted." Ballots hidden: "Votes stay hidden until voting closes."
- Close: `[Close voting]` with confirm "Close voting now? Votes can't be changed after this."
- Results: each shape shows "{n} approvals" and "Approved by: {names}", winner badge "Most approved". 
- Tie (organizer): "Tie between {A} and {B}. Choose one to continue." radios plus `[Choose]`. Others see: "Tie. Waiting for the organizer to choose."
- Not allowed (non-member or closed): "Voting is closed."
- Auto-close banner on voting deadline: "Voting closed on {date}. The most approved shape won." With a tie: banner "Voting closed in a tie. The organizer needs to choose before the charter can lock."

Section 4 (lock, organizer)
- Label: "Commitment deadline" helper: "Everyone says 'I'm in' or 'I'm out' by this date."
- Error: "Pick a date in the future." (AC-CH-32)
- Confirm dialog: "Lock the charter? Preferences and shapes can't be changed after this, and no new travelers can join." `[Lock charter]` `[Not yet]`.
- Locked summary card: "Our charter": chosen shape, "Time window", "Trip length", "Budget band", "Vibe", "Non-negotiables (combined)", "Commitment deadline". The card shows the band, never any ceiling (AC-CH-30).
- Non-organizers: no Lock control and no mention of it except "Waiting for the organizer to lock the charter."

Section 5 ("I'm in")
- Buttons as radio pair: "I'm in" / "I'm out". Saved: "Thanks. You can change this until {date}."
- Table caption "Who is in". Answers: "In", "Out", "No response yet". After deadline: "No response" with a note "No response counts as not confirmed, not as a yes." (AC-CH-35)
- Past deadline state: banner "The commitment deadline has passed ({date}). Answers are closed." Buttons removed.
- When all in: "Everyone is in. Open the Decision board." `[Open decision board]`.

### States
- Empty (no preferences yet): "Nothing to argue yet. Travelers need to finish their preferences first." with link to S5.
- Loading, error: standard.
- Partial/waiting on others: section 1 rows "Waiting for answers"; section 3 counter; section 5 "No response yet".
- Locked: sections 1-4 collapse into `<details>` with their results, summary card on top. Edits refused, no edit controls.
- Past deadline: see section 5 and the voting auto-close banner.
- Demo: all run, propose, vote, lock, "I'm in" buttons hidden, replaced by "Demo is read-only." The demo shows the whole story already completed: 3 saved shapes, vote results with names, locked charter, "In" answers (AC-DM-3).

### A11y
Shape vote is a group of checkboxes inside `fieldset` with a `legend`. Results use a table with `caption` and a text column "Approved" ("Yes"/"No") per person, not colour. Progress updates go to the live region. The stepper is an `<ol>`. Confirm dialogs are `<dialog>`.

---

## 9. S8 Decision board

Satisfies: AC-DB-1 to AC-DB-41, AC-WX-1 to AC-WX-7, AC-FX-1 to AC-FX-7, AC-DB-24 (display side).

### Flow
1. Organizer enters exact trip dates and picks decision types: "Set up decisions". Queue appears, ordered by priority, each with decide-by.
2. Organizer presses "Start" on the top decision. It becomes the current decision; the rest show "Waiting".
3. Travelers paste 2-3 options (title, text or https link, price, currency). Optional "Check usual weather" on options with a destination.
4. Organizer presses "Compare". Server filters options that break a hard limit (generic reason). Advocates score the rest (one request per advocate), then the facilitator builds the score table, recommendation and "who compromises".
5. Each traveler approves or vetoes (one veto, reason required).
6. Organizer closes the round. Majority approves and no veto: Approved. Veto: one more round, then the organizer's call. Past decide-by with no outcome: "Overdue: organizer decides".
7. Decision lands in the log; the next decision becomes "next up".

### Wireframe: board home (mobile)
```
| h1 Decision board          [Refresh] |
| Banner (if overdue/urgent)           |
|                                      |
| h2 Current decision                  |
| +----------------------------------+ |
| | h3 International flights         | |
| | Badge Active  Decide by 3 Mar    | |
| | Why now: Flights usually book    | |
| | well ahead...                    | |
| | Typical window, not a guarantee. | |
| | See sources (-> Resources)       | |
| | [ Open decision ]                | |
| +----------------------------------+ |
|                                      |
| h2 Queue (priority order)            |
| table: # | Decision | Decide by |    |
|        Status                        |
| 1 International flights 3 Mar Active |
| 2 Vacation rental  14 Jan  Urgent    |
|   Waiting                            |
| 3 Rental car 12 Apr Waiting          |
| [ Skip decision ] [ Start ] (org)    |
```

### Wireframe: setup (organizer, before a queue exists)
```
| h2 Set up decisions                  |
| Trip start date [date] end [date]    |
| Which decisions do we need?          |
| [x] International flight  [ ] Hotel  |
| [ ] Vacation rental [ ] Rental car   |
| [ ] Domestic flight [ ] Timed tix    |
| [ ] Limited-inventory stay           |
|     Booking opens on [date] (opt.)   |
| [ ] Other                            |
| [ Set up decisions ]                 |
```

### Wireframe: one decision (mobile, sections stack)
```
| < Back to board                      |
| h1 International flights             |
| Badge Active · Round 1 · Decide by   |
|  3 Mar                               |
| Weather card (if destination)        |
|                                      |
| h2 Options (2 of 3)                  |
| +----------------------------------+ |
| | h3 Option A: {title}             | |
| | Added by Demo Traveler B         | |
| | EUR 800 (about US$870)           | |
| | {pasted text, plain}  {link}     | |
| +----------------------------------+ |
| (more cards)                         |
| [ + Add an option ]                  |
| [ Compare options ]  (organizer)     |
|                                      |
| h2 Filtered out                      |
| Option C: Over at least one          |
|   traveler's budget                  |
|                                      |
| h2 Score table   "Recommendation.    |
|                   Humans decide."    |
| (wide table, scrolls sideways;       |
|  or stacked per option on < 480 px)  |
|                                      |
| h2 Who compromises                   |
| h2 Your decision (approve / veto)    |
| h2 How the group voted               |
```

#### Add-option dialog
```
| h2 Add an option                     |
| Title *   [__________]               |
| Details or link (https://...)        |
| [ textarea ]                         |
| Price *   [ 800 ]  Currency [EUR v]  |
| ( ) per person  ( ) total for group  |
| [ Add option ]  [ Cancel ]           |
```
Currency select lists Frankfurter-supported codes plus "Other (enter US$ manually)".

#### Score table (the core fairness screen)
Options are columns, travelers are rows, then a Total row, a "Gave way" row and a Fit note.
```
Caption: Scores out of 10 (higher = better fit)
+----------------+----------+----------+----------+
| Traveler       | A: Nonst.| B: 1 stop| (C)      |
+----------------+----------+----------+----------+
| Demo Trav. A   | 9        | 6        |          |
| Demo Trav. B   | 5        | 8        |          |
| Demo Trav. C   | 7        | 7        |          |
+----------------+----------+----------+----------+
| Total          | 21       | 21       |          |
| Gave way       | B        | A        |          |
| Price (US$)    | 870      | 720      |          |
| Fits everyone  | Yes      | Yes      |          |
+----------------+----------+----------+----------+
| Recommended    | [badge Recommended]            |
```
- "Gave way" row names the travelers whose score for that option is lowest versus their favourite ("Demo Traveler B gives way most here"). Written as text names, not only colour.
- Cell shows the number; a short reason sits in a `<details>` under each row ("Why") to keep the table compact.
- The word "Recommended" is a text badge on the chosen column header, with a star glyph.
- "Fits everyone" row: "Yes" for all remaining options (filtered ones never reach the table). This is the aggregate-only budget cue. Never show "headroom" or "max price". (private-budget-guard: no inference leak.)
- Mobile < 480 px: render one card per option with a small two-column list "Traveler | Score", plus Total and Gave way. Desktop: real `<table>`.

#### Who compromises (card under the table)
```
| h2 Who compromises                   |
| This round                           |
|  - Demo Traveler B gives way on      |
|    flight times.                     |
|  - Demo Traveler A gives way on      |
|    price.                            |
| Across the trip so far               |
|  Demo Traveler A  1 time             |
|  Demo Traveler B  2 times            |
| "When scores are close, the          |
|  recommendation favors the person    |
|  who has given way most."            |
```
(AC-DB-26, AC-DB-27, AC-DB-28.)

#### Approve or veto
```
| h2 Your decision                     |
| ( ) Approve  ( ) Veto  [ Submit ]    |
| If veto: "Why? Tie it to the charter"|
| [ textarea 10-300 ] 0/300            |
| "Do not share private numbers here." |
| Counts: Approve 2 · Veto 0 · Not     |
|   yet 1 (names after it closes)     |
| [ Close round ] (organizer)          |
```

### Weather card (component, inside a decision with a destination)
```
+--------------------------------------+
| h3 Usual weather in {Place},         |
|    {dates}                           |
| Typical for these dates, based on    |
| the last 10 years. Not a forecast.   |
| High  24°C / 75°F  Low  16°C / 61°F  |
| Rain chance 20%   Cloud cover 40%    |
| Notes: "Mostly dry and mild..."      |
| [ °C ] [ °F ]  (toggle, pressed)     |
| Weather data by Open-Meteo.com       |
+--------------------------------------+
```
- Both units are always shown in the figures as in the example; the toggle controls which is bold and first (default: user's locale, °F for US, else °C). Simpler build option: show both always and skip the toggle.
- Attribution line is required, visible, a real link: "Weather data by Open-Meteo.com" linking to `https://open-meteo.com/`. Also "Open-Meteo data is licensed CC BY 4.0." (see `docs/open-meteo.md` for the exact licence wording; keep it consistent with that doc).
- Button: `[Check usual weather]`, loading "Looking up past weather...". Cached results show immediately with "Saved {date}".
- Cloud cover missing: "Cloud cover: not available".
- Errors: "Weather data is unavailable right now, try later." Place not found: "We couldn't find that place. Pick one of these or type a clearer name." with a list of radio matches.
- Never use the words "forecast for your trip" (AC-WX-3). Allowed: "Typical", "usually", "based on past years".
- Demo: shows saved weather, button hidden ("Demo is read-only").

### Price display (component, used in options, score table, log)
```
EUR 800  (about US$870)
Converted using the 6 Mar 2026 reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.
```
- Exact format: original amount first, then `(about US$X)` in parentheses, e.g. "€1,240 (≈ US$1,328)" following `currency-conversion`. Use `Intl.NumberFormat` with the currency code. USD over 100: whole dollars, else 2 decimals (AC-FX-7).
- The disclosure sentence is exactly: "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees." with `[date]` replaced by `rateDate` formatted by `Intl.DateTimeFormat` (long date). It is plain text visible in the page, never only a tooltip. Show it once per card or per table group, directly beneath the converted prices it covers, using the smaller muted text style (still 4.5:1).
- USD price: no disclosure, no "converted" label (AC-FX-3).
- Unsupported currency: "{amount} {code}. USD conversion unavailable for this currency." No disclosure line for it. Not filtered by price automatically.
- Frankfurter down, older rate used: the date in the sentence is the older date. No saved rate at all: "Price shown unconverted. We couldn't get an exchange rate."
- Input validation text: "Enter an amount above 0 with up to 2 decimals." (AC-FX-5)

### Copy: board
- Queue statuses: "Waiting", "Active", "Approved", "Vetoed, round 2", "Skipped", "Overdue: organizer decides", plus the extra badge "Urgent" (past due when queued: "Urgent. Decide within 48 hours of starting.").
- Decision type labels: "Limited-inventory stay", "Vacation rental", "International flight", "Domestic flight", "Hotel", "Timed tickets", "Rental car", "Other".
- Decide-by line: "Decide by {date}". Window line: "Typical window, not a guarantee." with link "See sources" to Resources.
- Default "why" if the researcher failed: "Ordered by how early this kind of booking usually fills up." (AC-DB-8)
- Dates warning on save (outside the charter window): "These dates are outside the time-of-year window the group chose. You can still save." `[Save anyway]` (AC-DB-6).
- Add option errors: "Add a title." · "2-3 options per decision" (when a 4th is attempted; the button is also disabled with this text) · `[Compare options]` refusal: "Add at least 2 options." · after compare starts: "Options are locked for this round."
- Link rendering: "Link" opens `https://` only; if the field isn't https, show as plain text.
- Compare progress (live region and visible list): "Checking limits...", then per advocate "{name}: scoring... / done", last "Facilitator: building the table...". Text "{n} of {total} done".
- Filtered section heading: "Filtered out". Reasons exactly: "Over at least one traveler's budget" · "Conflicts with a non-negotiable" · "Conflicts with the trip dates". Never name a person or give a number (AC-DB-21).
- All filtered: "No option fits everyone's limits. Add new options to try again." and no score table (AC-DB-23).
- Recommendation label: "Recommendation. Humans decide."
- Approve success: "Your approval is saved." Veto: reason label "Why are you vetoing? Tie it to something in our charter." Hint: "Do not share private numbers here." Errors: "Write 10 to 300 characters." · "You've already used your veto on this decision."
- Veto results (after round closes): "Vetoed by {name}: {reason}" visible to the group (AC-DB-37).
- Round two banner: "Round 2. One veto stood. Add new options or pick the second-ranked option."
- Organizer's call (round two veto, or overdue): heading "Organizer's call", radios of the remaining options plus "Skip this decision", button `[Record decision]`. Banner for others: "The organizer will make the final call."
- Overdue banner (past decide-by, nothing settled): "Overdue: organizer decides. The decide-by date ({date}) has passed. Nothing is approved automatically." Organizer sees the Record decision control. (AC-DB-39 as revised)
- Closed decision card: "Approved: {option}" + vote summary + `[View in log]`.
- Board complete: "Every decision is made. Time to book!"

### States
- Empty (locked charter, no queue): "No decisions set up yet." Organizer: `[Set up decisions]`. Others: "The organizer will set up the decisions."
- Empty (charter not locked): "The board opens when the charter is locked." with link to S7. (AC-CH-37)
- Loading: skeletons for queue and table. Error load: standard. Compare failure: "Something didn't finish. Your earlier results are safe. Try again." with `[Try again]`, and no half table (AC-DB-30). Failed advocates listed by name.
- Partial / waiting on others: approval counts "Approve 2 · Veto 0 · Waiting 1"; scoring row for a traveler with no preferences: "No answers from {name}, so no score."
- Locked (closed decision): option add, compare, approve, veto all removed. Everything visible read-only.
- Past deadline: overdue banner above. Urgent decisions show the 48 hour line.
- Demo: whole board shows the saved story (one approved, one with a veto then resolved, one waiting). Controls hidden. Score table, who-compromises, converted prices with the disclosure, and weather card are all visible (AC-DM-3).

### A11y
- Score table: `<table>` with `<caption>`, `<th scope="col">` per option, `<th scope="row">` per traveler. Recommended column header contains the word "Recommended". The "Gave way" row uses text names.
- Status badges contain text. Overdue and Urgent use a warning glyph plus the word.
- Compare progress and vote counts update through the polite live region. Don't steal focus.
- Wide table lives in a container with `tabindex="0"`, `role="region"`, `aria-label="Score table, scrolls sideways"`.
- Veto textarea has visible counter text "{n}/300" plus error message tied via `aria-describedby`.
- Add option dialog traps focus, restores it on close.

---

## 10. S9 Decision log

Satisfies: AC-DB-42 to AC-DB-46, AC-DB-43, AC-FX-2.

### Wireframe
```
| h1 Decision log                      |
| Newest first. Entries can't be       |
| edited or deleted.                   |
| +----------------------------------+ |
| | h2 International flights         | |
| | Approved · 12 Feb 2026           | |
| | Chosen: Option A, nonstop        | |
| | EUR 800 (about US$870)           | |
| | Converted using ... (disclosure) | |
| | Votes: 3 approve, 0 veto         | |
| | Compromises: B gave way on times | |
| | <details> Saved agent notes      | |
| +----------------------------------+ |
| | h2 Charter                       | |
| | Locked · 20 Jan 2026             | |
| | Shape: ...  Commitment deadline  | |
| +----------------------------------+ |
```
- Entries show: type, chosen option, date, vote summary, vetoes with reasons, compromises, and the saved agent outputs behind it (inside `<details>` "What the agents said").
- Decided-by labels when relevant: "Organizer's call" or "Decided by organizer after decide-by date".
- Charter is the oldest entry, at the bottom.
- No edit or delete controls anywhere (AC-DB-44).
- States: empty "Nothing decided yet. Entries appear here as the group decides." (the charter entry exists after lock, so empty only before lock). Loading, error standard. Demo: same, read-only by nature.

### A11y
Use `<article>` per entry with an `h2`. Dates in `<time datetime>`.

---

## 11. S10 Agents page

Satisfies: AC-AG-1 to AC-AG-18.

### Flow
Open Agents, read cards. Press "Chat" on a card for a one-to-one chat. Or switch to "Whole panel" and ask one question: each advocate and the researcher answer in turn, the facilitator summarizes last, progress shown.

### Wireframe
```
| h1 Agents                            |
| Mode: (x) Chat with one  ( ) Whole   |
|        panel                         |
|                                      |
| +----------------------------------+ |
| | h2 Your advocate                 | |
| | Role: Argues for you             | |
| | Model: {model-name}              | |
| | What it can see: your answers    | |
| | and your private budget ceiling. | |
| | Other travelers never see it.    | |
| | [ Chat ]                         | |
| +----------------------------------+ |
| | h2 Demo Traveler B's advocate    | |
| | Role: Argues for Demo Traveler B | |
| | Model: ...                       | |
| | What it can see: B's shared      | |
| | answers. Never shows anyone's    | |
| | budget ceiling.                  | |
| | [ Chat ]                         | |
| | (one per traveler)               | |
| | h2 Facilitator  h2 Researcher    | |
| | h2 Weather Scout h2 Budget Keeper| |
+--------------------------------------+
```
Chat panel (opens below the card on mobile as full-width sheet, to the right on desktop):
```
| h2 Chat with {Agent}      [Close]    |
| (history: last 20, plain text)       |
| You: ...                             |
| {Agent}: ...                         |
| Message  [ textarea ]  120/1000      |
| [ Send ]                             |
```
Whole panel:
```
| h2 Ask the whole panel               |
| Question [ textarea ] 0/1000         |
| [ Ask the panel ]                    |
| Progress: 3 of 6 done                |
|  Demo Traveler A's advocate  Done    |
|  Demo Traveler B's advocate  Running |
|  Researcher                  Waiting |
|  Facilitator (last)          Waiting |
| Replies stack below, facilitator     |
| summary at the bottom.               |
```

### Card contents (fixed)
| Agent | Role line | Can see |
|---|---|---|
| Your advocate | "Argues for you." | "Your answers and your private budget ceiling. Other travelers never see it." |
| Another traveler's advocate | "Argues for {name}." | "{name}'s shared answers. It never shows anyone's budget ceiling." |
| Facilitator | "Proposes trip shapes, builds score tables, names who compromises." | "Everyone's shared answers and agent results. It never reveals anyone's budget ceiling." |
| Researcher | "Sets the order and deadlines for bookings and explains why." | "The charter, trip dates and typical booking windows." |
| Weather Scout | "Describes the usual weather for your dates. Not a forecast." | "Place and dates only." |
| Budget Keeper | "Converts prices to US dollars and shows both." | "Prices and the daily reference rate." |

Model line: "Model: {model name from /api/config}" (AC-AG-2). Each card also has the plain line "AI agents can make mistakes. People decide." once at the top of the page.

### Copy
- Chat placeholder: "Ask {Agent} a question". Send: "Send". Sending: "{Agent} is thinking..." (live region).
- Length: counter "{n}/1000"; over: "Messages can be up to 1000 characters." Send disabled. On failure: "{Agent} couldn't answer. Your message is still here. Try again." (AC-AG-12)
- Limit: "You've reached the chat limit for this hour (30 messages). Try again later." Whole panel up front refusal: "A panel question uses up to 7 messages and would go over this hour's limit. Try again later." (AC-AG-18)
- Chat privacy note under the box for your own advocate: "This chat is private to you." For others: "This chat is private to you. {Agent} won't share anyone's budget ceiling."
- Panel failed agent: "No answer" on that row; facilitator still summarizes (AC-AG-15). Panel saved note: "Saved for you only."
- Panel empty: "Ask a question and every agent will answer in turn." Chat empty: "No messages yet. Ask something."
- Facilitator panel summary heading: "Summary from the facilitator".

### States
- Loading: card skeletons. Error: standard.
- Empty: n/a for cards. Trip with 1 traveler: only your advocate plus the 5 group agents.
- Locked charter: chat and panel still work (advice only). Note under mode switch: "Chat gives advice only. It can't change scores, votes or the charter." (AC-AG-11)
- Demo (read-only):
  - Same cards, with model name and "What it can see" text, describing the fake travelers.
  - Banner: "Demo trip with sample travelers" (global).
  - Chat is enabled in a capped form. "Whole panel" mode option is hidden or disabled: "Whole panel is for signed-in trips." (AC-DM-12)
  - Message limit text: "Up to 300 characters." (AC-DM-11)
  - Remaining count notice under the box: "{n} of 5 free demo replies left today." Updates after each send from the server's response (never trust a client counter alone).
  - Cap reached (per visitor or site-wide): reply shown in the chat as an agent bubble tagged "Sample reply" with canned text such as "This is a sample answer. In a real trip, I'd weigh what each traveler told me and explain who gives way." plus line "Sign up to chat freely." with `[Sign in]` (AC-DM-9, AC-DM-10). Browsing still works (AC-DM-15).
  - Demo chat history is not stored beyond the page session.
  - Demo agents never reveal the fake ceilings (AC-DM-14).

### A11y
New chat replies append into `aria-live="polite"`. Mode switch is a radio group with `legend` "How do you want to ask?". Progress list is an `<ol>` with each status as text. Chat sheet on mobile is a `<dialog>` or an in-page section with focus moved to its heading and Escape to close. Reduced motion: no typing animation.

---

## 12. S11 Public demo trip

Satisfies: AC-DM-1 to AC-DM-16, AC-FX-2, AC-WX-2, AC-CH-6, AC-OP-3 (demo makes no Claude calls on load).

### Flow
Home "See the demo trip" opens `demo.html`. Visitor browses the same tab set as a real trip, read-only, with saved agent results. They may try the capped chat on the Agents tab. CTA to sign in.

### Wireframe
```
+--------------------------------------+
| GroupTrip        See the demo | Sign in |
+--------------------------------------+
| (i) Demo trip with sample travelers. |
|     Read-only. Nothing here is real. |
|     [ Sign in to plan your own trip ]|
+--------------------------------------+
| Trip nav: Overview | Preferences |    |
|  Charter | Decision board | Log |    |
|  Agents                              |
| h1 Demo: Seaside week (sample)       |
| Travelers: Demo Traveler A (organizer)|
|   B, C, D ... all fictional          |
| ...same screens as S5-S10, read-only |
+--------------------------------------+
```
- The banner is sticky below the header on every demo page, role `region` with `aria-label="Demo notice"` (not an alert).
- Ceilings: preferences tab shows each traveler's row "Budget ceiling: Hidden from other travelers" and no number (AC-DM-4). A short explainer card: "In a real trip, each traveler's ceiling is private. Agents use it to filter options. The group only sees 'fits everyone' or 'over at least one traveler's budget'."
- Read-only: write controls are hidden. Where one would be: "Demo is read-only." (AC-DM-5)
- Links to the real flow: "Create your own trip" goes to S1.
- All names fictional: "Demo Traveler A" etc. No emails shown anywhere (AC-DM-6).

### States
- Loading and error: standard. Error: "The demo isn't available right now. Try again in a moment." (still no sign-in wall).
- Empty: n/a (seeded). If seed missing, error state above.
- Cap states: see S10.
- Past deadline: the demo's seeded dates may be in the past; label them as sample dates and never show "overdue" banners in the demo, because it would alarm visitors. Show "Sample dates" text next to deadlines.

### A11y
Hidden controls are removed from the DOM (not just `display:none` plus focusable). Where the muted "Demo is read-only." text replaces a control, it is plain text. Banner text contrast per palette.

---

## 13. S12 Resources page

Satisfies: AC-RS-1 to AC-RS-6.

### Wireframe
```
| h1 Resources                         |
| Where our information comes from.    |
| Booking windows are typical, not a   |
| guarantee. Weather is historical,    |
| not a forecast.                      |
|                                      |
| h2 Weather                           |
| ul: Open-Meteo historical weather    |
|     API documentation (link)         |
| h2 Currency                          |
| ul: Frankfurter API documentation    |
| h2 Login and data                    |
| ul: Supabase authentication docs     |
|     Supabase row-level security docs |
| h2 Hosting and functions             |
| ul: Netlify Functions documentation  |
| h2 AI                                |
| ul: Anthropic API documentation      |
|     "Model in use: {model name}"    |
| h2 Research behind the planning rules|
| ul: sources cited in booking-windows |
|     and group-trip-planning docs     |
```
- Link text names the destination ("Frankfurter API documentation"), never "click here" (AC-RS-5). External links add visually hidden text " (opens in a new tab)" and `rel="noopener noreferrer"` if `target="_blank"`. Prefer same tab.
- The list is generated from one array in `js/lib/resources.js` that the docs also cite (AC-RS-3). Only https links.
- States: loading n/a (static). Model name line falls back to omitting the line if config fails: do not show an error.
- Same page for signed in and signed out; footer shows. Demo and real trips link to it.

### A11y
Single `h1`, `h2` per group, lists as `<ul>`. Fully static, works without the config call.

---

## 14. Suggested CSS design (plain CSS, `css/main.css`)

### Tokens
```css
:root {
  --bg: #f6f7f9;
  --surface: #ffffff;
  --text: #1f2933;        /* on white: about 14:1 */
  --muted: #52606d;       /* on white: about 6.5:1 */
  --border: #7b8794;      /* UI borders on white: about 3.6:1 */
  --line: #d9dee3;        /* decorative dividers only */
  --primary: #1d4ed8;     /* on white: about 6.7:1 ; white text on it: same */
  --primary-dark: #1e3a8a;
  --success: #0b6b3a;     /* on white: about 6.6:1 */
  --success-bg: #e4f5ea;
  --warning-text: #5c3d00; /* on --warning-bg: about 8:1 */
  --warning-bg: #fff4d6;
  --danger: #b42318;      /* on white: about 6.5:1 */
  --danger-bg: #fdeceb;
  --info-bg: #e8effd;
  --focus: #1d4ed8;
  --radius: 12px;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px;
  --font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
```
These contrast ratios are estimates from standard formulas. Frontend and QA should confirm with a checker before shipping.

### Base
- `html { font-size: 100%; }` body `font: 1rem/1.5 var(--font)`, `color: var(--text)`, `background: var(--bg)`. Headings: h1 1.5rem, h2 1.25rem, h3 1.1rem, scaling up at 720 px (h1 1.875rem). Max content width 40rem (single column), 64rem for the board with two columns on wide screens. Padding 16 px sides.
- Spacing scale in the tokens above. Gap between cards: 16 px.
- `:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }` plus white inner ring for dark backgrounds. Never `outline: none` without replacement.
- `@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }`

### Components
- **Button:** `min-height: 44px; padding: 0 16px; border-radius: 8px; font-weight: 600`. Primary: `--primary` background, white text. Secondary: white background, `--primary` text, 2 px `--primary` border. Danger: `--danger` background, white text. Disabled: `--line` background, `--muted` text, `cursor: not-allowed` plus the reason in text nearby. Links styled as buttons keep `<a>`.
- **Card:** `background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: var(--space-4)`. Privacy card (ceiling) adds a 2 px `--primary` left border and lock glyph; the glyph has `aria-hidden="true"`, meaning comes from the text.
- **Badge:** inline-flex, `padding: 2px 10px; border-radius: 999px; font-size: .875rem; font-weight: 600`, always glyph plus word: Approved (success colours, check), Vetoed (danger, cross), Urgent/Overdue (warning, triangle), Active (info, dot), Waiting (grey, clock), Out of date (warning).
- **Table:** full width, collapsed borders, `th` background `#eef1f4` with bold text, 1 px `--line` row borders, cell padding 8 px 12 px. Wrap in `.table-scroll { overflow-x: auto }`. Recommended column: 2 px `--primary` top border plus the word "Recommended" in the header. Under 480 px, the score table becomes stacked cards (JS renders both layouts and CSS shows one, or one `dl` per option).
- **Form field:** label above input, 16 px minimum font size (prevents iOS zoom), input `min-height: 44px`, 2 px `--border` border, 8 px radius. Helper text below in `--muted` linked by `aria-describedby`. Error: border `--danger`, message in `--danger` with a leading "Error:" word and an icon, never colour alone. Fieldset borders 1 px `--line`, legend bold.
- **Banner:** full width, 12 px 16 px padding, glyph plus text, bg and border per variant (info `--info-bg`, warning `--warning-bg` with `--warning-text`, error `--danger-bg`). Demo banner is info variant, sticky.
- **Toast:** `position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%)`, dark `#1f2933` background, white text (about 14:1), `role="status"`, 6 s timeout, "Dismiss" button.
- **Skeleton:** `--line` blocks with a gentle pulse that stops under reduced motion.
- **Dialog:** native `<dialog>`, max width 28rem, 16 px padding, backdrop 50% dark.
- **Nav tabs (trip):** horizontal scroll, each link min 44 px tall, current link has a 3 px bottom border and bold text.
- Breakpoints: mobile default, `min-width: 720px` for two-column layouts and inline nav.
- Targets: all interactive controls at least 44 px tall (exceeds the 24 px WCAG minimum, meets NF-7).

---

## 15. Accessibility summary (checklist for build and QA)

Checked against `accessibility-check`:

- [ ] One `h1` per page, ordered headings, landmarks `header`, `nav`, `main`, `footer`. Skip link. `lang="en"`, unique descriptive `<title>` per route (update `document.title` on route change, for example "Decision board - {Trip name} - GroupTrip") and move focus to the `h1` on route change.
- [ ] Every input has a visible `<label>` (no placeholder-only). Errors use `aria-invalid`, `aria-describedby`, and a form-level summary that receives focus on failed submit.
- [ ] Full keyboard use. Dialogs trap and restore focus. Visible focus on every control. Logical tab order equals visual order.
- [ ] Text contrast 4.5:1, UI components 3:1 (palette above).
- [ ] No colour-only meaning: score table, vetoes, badges, overdue, "Out of date" always carry a word and glyph.
- [ ] Tables: `caption`, `th scope`. The wide score table region is focusable and labelled.
- [ ] One polite live region per page for saved, progress ("3 of 6 done"), vote counts, chat replies. Errors in forms use `role="alert"` only for the summary.
- [ ] Targets at least 44 px. Works at 320 px and 200% zoom with no horizontal page scroll (only inside `.table-scroll`).
- [ ] `prefers-reduced-motion` respected.
- [ ] Auto refresh every 30 s must not move focus, reset scroll, or clear form fields. Provide the manual `[Refresh]`.
- [ ] Demo read-only controls removed from the DOM, not only hidden.
- [ ] Icons are decorative (`aria-hidden`) and always paired with text.

## 16. Privacy cues checklist (UX side)

- Ceiling field only on S6, only for its owner, always with "Only you and the trip agents can see this." in view, not a tooltip.
- Everywhere else the group sees only: "Fits everyone", "Over at least one traveler's budget", the shared budget band.
- No screen shows "who is over budget", headroom, "max affordable", or per-person price caps.
- Ceiling is never in URLs, titles, toasts, logs, `localStorage`, or error text.
- Voting: ballots hidden until close (counts only). Board approvals: counts only until the round closes.
- Demo shows "Hidden from other travelers" and no number, real or fake.
- Chat and panel history is visible only to the sender.

## 17. AC coverage map

| Screen | AC IDs satisfied |
|---|---|
| Global header/footer | AC-RS-1, AC-AU-5, AC-DM-1 |
| S1 Landing and sign-in | AC-AU-1, AC-AU-3, AC-AU-4, AC-AU-6 to AC-AU-8, AC-AU-9, AC-AU-11, AC-DM-1 |
| S2 My trips | AC-TR-3 |
| S3 Create trip | AC-TR-1, AC-TR-2 |
| S4 Join | AC-TR-5, AC-TR-6, AC-TR-7, AC-TR-9, AC-TR-11 |
| S5 Trip overview | AC-TR-4, AC-TR-8, AC-TR-10, AC-TR-12 to AC-TR-15, AC-DB-28 |
| S6 Charter form | AC-CH-1 to AC-CH-7, AC-CH-12, AC-CH-6 |
| S7 Charter, vote, lock, "I'm in" | AC-CH-13 to AC-CH-37 (display and controls), AC-DB-43 |
| S8 Decision board | AC-DB-1 to AC-DB-27, AC-DB-29 to AC-DB-41 (display), AC-DB-32 label |
| Weather card | AC-WX-1, AC-WX-2, AC-WX-3, AC-WX-5, AC-WX-6, AC-WX-7 |
| Price component | AC-FX-1 to AC-FX-5, AC-FX-7, AC-FX-11 (display) |
| S9 Decision log | AC-DB-42 to AC-DB-46, AC-FX-2 |
| S10 Agents | AC-AG-1 to AC-AG-18 |
| S11 Demo | AC-DM-1 to AC-DM-5, AC-DM-8 to AC-DM-12, AC-DM-14, AC-DM-15, AC-DM-4 |
| S12 Resources | AC-RS-1 to AC-RS-6 |
| Not UX, no screen | AC-AU-10 (server), AC-CH-8 to AC-CH-11, AC-DB-5, AC-DB-22, AC-DB-24, AC-FX-6, AC-FX-8 to AC-FX-10, AC-FX-12, AC-FX-13, AC-WX-4, AC-DM-6, AC-DM-7, AC-DM-13, AC-DM-16, AC-OP-* (backend, DB, QA) |

## 18. Open questions for the orchestrator

1. **Ceiling helper wording.** AC-CH-7 says "Only you and the agents see this". The brief-side knowledge and your task use "Only you and the trip agents can see this." This spec uses the latter everywhere. Please update AC-CH-7 to match so QA tests the same string.
2. **Price display format.** AC-FX-1's example "EUR 800 / USD 870" differs from the `currency-conversion` skill ("€1,240 (≈ US$1,328)"). This spec follows the skill. Confirm and align AC-FX-1.
3. **Budget bands.** The four bands and their ranges in S6 are a placeholder. PM or architect should confirm the values (they are stored and shown to the group).
4. **Open-Meteo licence line.** S8's attribution wording must match `docs/open-meteo.md` after T4's verification. Front end should take the final text from there.
5. **Demo cap counter.** The "{n} of 5 free demo replies left today" notice needs the server to return the remaining count in each chat response. Add to the contract (T3).
6. **Demo chat history.** Spec says it is not stored beyond the page session; confirm with the architect.
7. **Panel and compare progress.** Needs per-agent request ordering from the client (T3 contract). The UI assumes the browser knows the list of agents to call up front.
8. **GitHub link target.** Footer needs the repo URL as configuration, since it is not in the docs I read.
