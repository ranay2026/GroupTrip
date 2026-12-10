---
name: demo-trip-data
description: "Rules for GroupTrip's public, read-only demo trip: invented travelers and data only, how it is seeded, and how it is served without login. Use when creating, changing or testing the demo."
---

# Demo trip data

**Used by:** `database-engineer`, `product-manager`, `qa-tester`, `frontend-developer`

- Everything is **invented**: traveler names (clearly fictional first names, for example "Demo Traveler A" or playful names), emails (none, or `@example.com` only), budgets, and options. Never copy real people, real bookings or real messages.
- Seeded from `supabase/seed/demo.sql`. Rows are marked `is_demo = true`.
- Readable by `anon` through select-only policies. No insert, update or delete for anyone through the API.
- Shows the full story: charter answers, 3 proposed shapes, votes, a locked charter, 2–3 decisions with score tables, compromises, one veto, the decision log, a weather summary, and converted prices with the disclosure.
- Agent outputs for the demo are **pre-generated and stored**, so anonymous visitors never trigger Claude API calls.
- Demo travelers' private ceilings are fake, and the demo still demonstrates privacy (shown as "hidden from other travelers").
- The page is clearly labelled "Demo trip with sample travelers".
