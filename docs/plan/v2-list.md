# GroupTrip v2 list

Owner: product-manager (Marisol) · Date: 2026-12-10
Rule from the user: keep v1 small and reliable. Anything that risks that goes here, with a one-line reason. Moving an item into v1 needs the orchestrator and, where it touches the brief, the user.

## Realtime and notifications

| Item | Reason deferred |
|---|---|
| Realtime updates (live votes, live presence) | Adds a moving part and failure modes. Polling is enough for a group deciding over days. |
| Email, SMS or push reminders (48h and 24h before decide-by) | Needs an email service and sender setup. v1 sends only the Supabase magic-link email. |
| Emailed invitations to specific addresses | Needs email sending beyond the magic link. v1 uses a shareable link or code. |
| Nudges to travelers who have not voted | Depends on notifications. v1 shows "waiting on" lists instead. |

## Voting and charter

| Item | Reason deferred |
|---|---|
| Fist-to-five confirmation before locking the charter | Extra step and rules. v1 uses approval vote plus "I'm in" confirmation. |
| One revision round when a "fist" is shown | Depends on fist-to-five. |
| Unlock or edit a locked charter (amendments) | Needs versioning and re-voting rules. v1 locks for good. |
| Late joiners after the charter locks | Needs re-agreement rules. v1 blocks joining after lock. |
| Ranked-choice, dot or weighted voting | More to explain and test. Approval vote is simple and reliable. |
| More than one organizer, or transferring organizer | Needs role management. v1 has one organizer. |
| Silence counts as acceptance with automatic nudges | Complex edge cases. v1 shows "no response" and treats it as abstaining. |
| Trip groups larger than 10 | Slows agent runs and raises cost. |

## Decision board

| Item | Reason deferred |
|---|---|
| Several decisions active at once | Brief says one at a time, and parallel work adds state bugs. |
| Drag-and-drop queue reordering and custom lead times | UI risk. v1 uses the booking-window defaults. |
| Scraping or auto-importing listings from URLs | Fragile, legal and security risk, and prompt-injection surface. v1 stores pasted text and URLs as plain data. |
| Uploading screenshots or files as options | Needs storage, scanning and image handling. |
| Price tracking and alerts | Needs scheduled jobs and more upstream calls. |
| Editing an option after compare has started | Invalidates saved scores. |
| Veto limits beyond one per decision, appeal rounds | More rules than a first release needs. |
| Export of the decision log (PDF or CSV) | Nice to have. |
| Search across decisions | Nice to have. |
| Splitting costs and who owes whom | Money handling, reconciliation and trust issues. |
| Soft budget warnings or "fits / doesn't fit" per traveler | Risks leaking ceilings by inference. |
| Per-category ceilings (flights, lodging, food) | Complicates the private-budget model. |

## Money and booking

| Item | Reason deferred |
|---|---|
| Payments, deposits, booking or reserving anything | Money movement and liability. Not in the brief. |
| Affiliate links or live inventory and price lookups | Needs partner APIs and terms. |
| Multi-currency beyond Frankfurter coverage | Needs another data source. v1 shows those prices unconverted with a note. |
| Historical or payment-time rates, card fees, taxes | Beyond the "reference rate" promise. |
| Rate alerts | Needs scheduled jobs. |

## Agents and AI

| Item | Reason deferred |
|---|---|
| Streaming replies | More client complexity. |
| Agents debating each other live | More calls per request, timeout and cost risk. |
| Agent long-term memory beyond the last 20 chat messages | Privacy and cost risks. |
| Whole panel for demo visitors | Multiplies cost for anonymous users. |
| CAPTCHA or bot challenge for demo chat | Needs a third-party service. v1 uses server-side caps and canned replies. |
| Custom agents or editing agent prompts in the UI | Prompt-injection and safety risk. |
| Human edits to advocate or facilitator text | Breaks the audit trail. |
| Background jobs and queues for long agent runs | New infrastructure. v1 runs one call per request instead. |
| Live forecast weather close to the trip | Brief says historical only. A forecast would be a separate decision for the user. |
| Weather charts, hourly views, multi-city comparison | UI scope. |
| Multiple demo trips or a guided demo tour | Nice to have. |
| An editable demo for visitors | Breaks "read-only" and the public-data safety rule. |

## Platform and product

| Item | Reason deferred |
|---|---|
| Mobile app (iOS or Android) | v1 is a responsive web app. |
| Passwords or social login | Brief says magic link. |
| Avatars and profile photos | Needs storage and moderation. |
| Human chat between travelers | Moderation, notifications and realtime. |
| Delete trip, delete account, data export | Needs careful data handling. Plan it after the first real use. |
| Calendar (ICS) export | Nice to have. |
| Localization and non-English UI | Content and test cost. |
| Dark mode and theming | Nice to have. Contrast basics are in v1. |
| Analytics and usage tracking | Privacy review needed. |
| Custom SMTP integration inside the app | A user setup step documented in the README instead. |
| Offline mode and installable app (PWA) | Caching and auth edge cases. |
| Third-party security audit | After real users exist. |

## Questions that need the user before any of this moves into v1

1. Should the facilitator's default approval after a decide-by date stay, or should it need an organizer's call? (Affects trust. See v1-requirements open question 5.)
2. Is a forecast ever wanted close to the trip? The brief says historical only.
3. Are payments or booking links ever in scope? The brief does not mention them.

## Added by the architect (T3, 2026-12-10)

| Item | Reason deferred |
|---|---|
| Background functions + Realtime for agent runs (server-driven compare and panel) | New moving parts. v1 runs one request per agent from the browser, within the 60 s limit. |
| Streaming Claude replies to the browser | Client complexity. v1 returns whole JSON replies. |
| Prompt caching for long system prompts | Prompts are short in v1, so the saving is small. Revisit when prompts grow. |
| SDK automatic retries inside functions | They could push a request past Netlify's 60 s wall. v1 uses `maxRetries: 0` and a user "Try again". |
| A cheaper model for advocate scoring | Needs the user's approval and an ADR (`claude-api` skill). |
| Weather for months-only windows, more than 14 sampled days, or several places per decision | Extra Open-Meteo calls and UI. v1 samples the first 14 trip days for one place per decision. |
| Adding decision types after the queue is set up, or editing trip dates | Re-computing decide-by dates and the queue mid-flight. v1 sets them up once. |
| Price filtering on manually entered USD amounts | Human-entered numbers are unverified. v1 leaves it to advocates' flags (AC-FX-4). |
| Loading supabase-js from a CDN instead of the vendored file | Needs a CSP exception and a runtime third-party host. |
| Visitor-token (cookie) based demo caps in addition to IP hash | IP-hash caps cover v1. Shared networks share a cap. |

## Added during the v1 build (main session)
- **Server-side refusal fallbacks for Claude calls.** Deferred. v1 shows a friendly "the agent declined" message instead. A fallback would answer with a different model than the one shown on the Agents page.
- **Live eval runs and latency tuning.** Run `tests/evals/run-evals.mjs` against the real model after the first deploy, and tune `effort` in `netlify/lib/agents/tasks.mjs` if calls get close to Netlify's 60 s limit.
- **Stronger budget privacy against "probing".** (Security finding N3, accepted risk for v1.) Brief decision 6 requires hard-limit filtering. Someone who pastes many options at different prices could narrow down another traveler's ceiling from which options get filtered out, mainly in a two-person trip. v1 limits this with the 2–3 options per round rule. v2 could add noise or minimum group sizes, but that would change the brief.
- **Supabase settings to keep off** (finding N5): no tables in the Realtime publication, and PostgREST query plans disabled. These are listed in the deploy guide.

## Added by the architect (T11 prep, 2026-12-10)

| Item | Reason deferred |
|---|---|
| Real database transactions for multi-write actions (one Postgres RPC per action: facilitator_table, close_round, approve, lock) | Adds SQL functions to maintain and test. v1 writes in a fixed order, flips the status last with compare-and-set, and lets "Try again" converge (contracts §6.1, §15 C6). |
| Stronger ceiling scrub: spelled-out and approximate numbers, or a second checking pass | Hard to do without false positives, and a second pass costs another call. v1 relies on prompts, digit scrubbing and eval probes (contracts §8.2, §15 C7). |
| Magic link that works across devices (OTP code entry or token-hash email template) | v1 uses PKCE, so the link opens only in the browser that asked for it. A typed 6-digit code would fix this but adds a screen and template changes. |
- **Security follow-ups (non-blocking, from the final security re-review):** N20, a per-user hourly limit on starting "whole panel" runs (costs storage only, not Claude calls). N21, a retention job that deletes old quota ledger rows. Clear the stored invite code on sign-out. N18, run the smoke test with the CSP header applied.
- **Live checks after the first deploy:** the post-deploy list in `docs/qa/v1-report.md` and `docs/deploy.md` §6. This includes running the in-app agent evals (`tests/evals/run-evals.mjs --repeat 5`, costs API credit) and checking the unverified Open-Meteo and Frankfurter details.
- **Trip panel follow-ups (security review N5):** when the v2 `logistics_review` / `devils_review` tasks are built, move pasted option text out of Otto's and Quinn's trip-context block into the untrusted-data block. Also run the live evals on Sonnet 5.5 / Haiku 5.5 (ADR 0002) and tune effort or `max_tokens` (`demo_chat` at 1000 is the tightest).
