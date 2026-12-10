---
name: currency-conversion
description: "How Budget Keeper converts prices to USD with Frankfurter, caches the rate once a day in Supabase, shows both currencies, and displays the exact required disclosure. Use for any price display or conversion code."
---

# Currency conversion (Budget Keeper)

**Used by:** `backend-developer`, `frontend-developer`, `qa-tester`, `ai-agent-engineer`, `ux-designer`; trip panel: `trip-budget-keeper`

Reference: `docs/frankfurter.md`.

- Source: `https://api.frankfurter.dev/v1/latest?base=USD` (ECB reference rates, no key). Supported list: `/v1/currencies`.
- **Cache once a day** in `fx_rates(rate_date, base, quote, rate)`. A scheduled function (`@daily`) or the first request of the day fills it. Never call Frankfurter per page view.
- Convert X → USD as `amount / rate[X]` (base USD). Keep full precision. Display rounded.
- `rate_date` is the `date` field returned by the API (it may be the previous working day), not the fetch date.
- Unsupported currency: ask for a manual USD amount and label it "not converted".
- **Display both:** `€1,240 (≈ US$1,328)`.
- **Disclosure, exactly, wherever converted prices appear:**

  > Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.

  Replace `[date]` with `rate_date`, formatted for the user's locale. Don't paraphrase it, drop it, or hide it behind a tooltip only.
- Tests: the disclosure string is present on every view with a converted price, both currencies render, and the weekend rate date is correct.
