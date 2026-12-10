---
name: booking-priority
description: "Compute each decision's 'decide by' date and the decision board's priority order from typical booking windows. Use when building the researcher agent, ordering the backlog, or testing deadlines."
---

# Booking priority and decide-by dates

**Used by:** `product-manager`, `ai-agent-engineer`, `backend-developer`, `qa-tester`; trip panel: `trip-researcher`

Reference: `docs/booking-windows.md`.

Default lead times (days before trip start, conservative):

| Decision type | Lead days |
|---|---|
| limited_inventory_stay | when booking opens (often 395) |
| vacation_rental | 180 |
| international_flight | 120 |
| domestic_flight | 60 |
| hotel | 60 |
| timed_tickets | 45 |
| rental_car | 30 |

`decide_by = trip_start − lead_days − 7` (7-day voting buffer).
- **Limited-inventory stay with a known booking-opens date:** `decide_by = booking_opens + 1 day`. This *replaces* the lead-days rule; it is not `min()` of the two (AC-DB-2, `docs/plan/v1-contracts.md` §13 and §15 C5). Without an opens date, use 395 lead days. `docs/booking-windows.md` shows a `min()` formula as research; the contract wins for code.
- Code: `public/js/lib/booking.js` (`computeDecideBy`, `buildQueue`, `isOverdue`). Don't re-implement the math elsewhere.
- If `decide_by` is in the past, flag it **urgent** and shorten voting to 48h: `voting_ends_at = started_at + 48h`, reset to now + 48h when a new round opens. An urgent decision is overdue only after `voting_ends_at` (never by its decide_by).
- Priority order: charter → exact dates → limited-inventory stay → main lodging → long-haul flights → domestic/intercity transport → timed tickets → rental car → restaurants and flexible activities.
- Show the reason and the source ("typical window, not a guarantee").
- Unit-test the date math, including past-due, leap years and time zones (store dates as dates, not timestamps).
