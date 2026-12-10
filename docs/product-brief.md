# GroupTrip Product Brief

GroupTrip is a group trip planning web app. A team of AI agents lives inside the product and helps a group of friends agree on a trip: first the big picture, then the particulars.

This document records decisions that have been made. Change it only when a decision changes, and note the change in [build-log.md](build-log.md).

## Stack

- **Front end:** plain HTML/JS (no framework).
- **Server:** **Netlify Functions** handle all Claude API calls. `ANTHROPIC_API_KEY` exists **only in Netlify environment variables**, never in the repo or the browser.
- **Data and login:** **Supabase** for data and **magic-link** login.

## Phase 1: Trip Charter

1. Each traveler states:
   - **Trip shape:** multi-city vs. one base
   - **Time-of-year window**
   - **Trip length**
   - **Budget band**
   - **Vibe**
   - **Non-negotiables**
2. Each traveler's **advocate agent** argues for them.
3. The **facilitator** proposes **2–3 trip shapes**.
4. The group **votes**.
5. The **charter locks** with a **commitment deadline**.

## Phase 2: Decision board

1. **One decision at a time**, each checked against the charter.
2. Travelers paste **2–3 candidate options**.
3. Options that **break a hard limit are filtered out**.
4. **Advocates score** the remaining options.
5. The **facilitator** shows a **score table** and **who compromises**.
6. **Humans approve or veto.**
7. **Decisions are logged.**
8. Each decision has a **"decide by" date**. The **researcher** sets **priority order** from typical booking windows (see [booking-windows.md](booking-windows.md)).

## Agents and data sources

### Weather Scout
Uses **Open-Meteo historical data** to describe **usual expectations for the chosen dates, not forecasts**. See [open-meteo.md](open-meteo.md).

### Budget Keeper
- Uses **Frankfurter** to **convert prices to USD**.
- **Shows both currencies.**
- **Caches the rate once a day in Supabase.**
- Shows this disclosure **wherever converted prices appear**:

  > Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.

See [frankfurter.md](frankfurter.md).

### Private budgets
**Each traveler's budget ceiling is private: agents see it, other travelers do not.** See [supabase-auth-rls.md](supabase-auth-rls.md) §4.

## Public demo trip

A **public, read-only demo trip** with **fake sample travelers**, so anyone can see the app working **without logging in**.

## Privacy

- **The repo is public.**
- **No real personal data in the repo.**
- **Real trip data lives only in Supabase behind row-level security.**
