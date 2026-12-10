# Build Log

A record of each prompt given to the AI coding agent and what it produced.

---

## Entry 1: Research docs and product brief (2026-12-10)

### Prompt

> This repo is a class project: a group trip planning web app where a team of AI agents lives inside the product and helps a group of friends agree on a trip, first the big picture, then the particulars.
>
> Step 1: Research these topics and save them in a docs/ folder, one markdown file per topic plus a README index with sources:
> - How groups plan trips together: common conflicts (budget, pace, interests), consensus and voting methods that work for small groups, and how to keep planning from stalling
> - Typical booking windows for flights, hotels, car rentals, and limited-inventory stays (unique or historic lodging), so the app can set "decide by" dates and priority order
> - Open-Meteo: the Historical Weather API and the Geocoding API (free, no key), and how to summarize "usual weather" for a date window from the past 10 years, including temperature, rain and cloud cover
> - Frankfurter (https://frankfurter.dev, free, no key): latest and historical exchange rates
> - Supabase: magic-link login and row-level security, including how to keep one column (a private budget) visible only to its owner and the server
> - Netlify Functions calling the Claude API with the key kept in environment variables
>
> Step 2: Create docs/product-brief.md that records these decisions exactly:
> - Stack: plain HTML/JS front end, Netlify Functions for all Claude API calls (ANTHROPIC_API_KEY only in Netlify environment variables), Supabase for data and magic-link login.
> - Phase 1, Trip Charter: each traveler states trip shape (multi-city vs one base), time-of-year window, trip length, budget band, vibe, and non-negotiables. Each traveler's advocate agent argues for them, the facilitator proposes 2–3 trip shapes, the group votes, and the charter locks with a commitment deadline.
> - Phase 2, Decision board: one decision at a time, checked against the charter. Travelers paste 2–3 candidate options. Options that break a hard limit are filtered out, advocates score the rest, the facilitator shows a score table and who compromises, humans approve or veto, and decisions are logged. Each decision has a "decide by" date; the researcher sets priority order from typical booking windows.
> - Weather Scout uses Open-Meteo historical data for usual expectations for the chosen dates, not forecasts.
> - Budget Keeper uses Frankfurter to convert prices to USD, shows both currencies, caches the rate once a day in Supabase, and shows this disclosure wherever converted prices appear: "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees."
> - Each traveler's budget ceiling is private: agents see it, other travelers do not.
> - A public, read-only demo trip with fake sample travelers so anyone can see the app working without logging in.
> - Privacy: the repo is public. No real personal data in the repo; real trip data lives only in Supabase behind row-level security.
>
> Step 3: Create docs/build-log.md and log this prompt and what you produced.
>
> Push everything to the main branch.

### What was produced

| File | Contents |
|---|---|
| `docs/README.md` | Index of all docs, research caveats, and the full source list grouped by topic |
| `docs/group-trip-planning.md` | Table of conflicts (budget, pace, interests, dates, workload, silent members). Practices that reduce conflict. Comparison of approval, score, ranked-choice, dot, fist-to-five and consensus methods. Recommended combination: approval vote plus fist-to-five for the charter, filter, score, then approve/veto for decisions. Anti-stall tactics (one decision at a time, decide-by defaults, commitment deadline, small option sets). |
| `docs/booking-windows.md` | Booking-window table (limited-inventory stays, vacation rentals, international and domestic flights, hotels, rental cars, timed tickets, campsites), the decision priority order, and a "decide by" formula with default lead times |
| `docs/open-meteo.md` | Geocoding API (`/v1/search`) and Historical Weather API (`/v1/archive`) parameters and daily variables. Method for pooling 10 years of data into typical highs and lows, rain chance, cloud-cover buckets and sunshine. Caching, limits, and CC BY 4.0 attribution. |
| `docs/frankfurter.md` | v1 endpoints (latest, historical, time series, currencies), v1 vs. v2, weekend/holiday behavior, unsupported currencies, a daily `fx_rates` cache table design, and the exact disclosure text |
| `docs/supabase-auth-rls.md` | Publishable vs. secret keys, `signInWithOtp` magic-link setup (60 s rate limit, 1 h expiry, redirect allow-list, SMTP), RLS patterns and pitfalls (definer functions, views). **Private budget design:** a separate owner-only `traveler_private` table that the server reads with the service key, plus why column privileges are a poor fit. Demo-trip policies. |
| `docs/netlify-functions-claude.md` | Env-var setup, a modern Function example calling the Claude Messages API, timeout limits and the one-agent-turn-per-request pattern, background and scheduled functions, and a security checklist |
| `docs/product-brief.md` | The decisions above, recorded as stated |
| `docs/build-log.md` | This log |

### Notes

- This session's network policy blocked direct requests to open-meteo.com, frankfurter.dev, supabase.com and docs.netlify.com, so API details come from web-search excerpts of the official docs plus prior knowledge. Unconfirmed details are marked ⚠️ in each file and should be checked before implementation.
- No application code was written in this step.
