---
name: booking-priority
description: "Compute each decision's 'decide by' date and the decision board's priority order from typical booking windows. Use when building the researcher agent, ordering the backlog, or testing deadlines."
---

# Booking priority and decide-by dates

**Used by:** `product-manager`, `ai-agent-engineer`, `backend-developer`, `qa-tester`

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

`decide_by = trip_start − lead_days − 7` (7-day voting buffer). For limited inventory, also no later than `booking_opens + 1 day`.
- If `decide_by` is in the past, flag it **urgent** and shorten voting to 48h.
- Priority order: charter → exact dates → limited-inventory stay → main lodging → long-haul flights → domestic/intercity transport → timed tickets → rental car → restaurants and flexible activities.
- Show the reason and the source ("typical window, not a guarantee").
- Unit-test the date math, including past-due, leap years and time zones (store dates as dates, not timestamps).
