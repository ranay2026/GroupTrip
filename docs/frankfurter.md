# Frankfurter: Exchange Rates

The **Budget Keeper** agent uses Frankfurter (https://frankfurter.dev) to convert option prices to USD. It's free, open source, needs no API key, and serves the **European Central Bank (ECB) reference rates**.

> **Verification note (T4, 2026-12-10):** frankfurter.dev can't be reached from the build container, so items were checked through web search results of the official site (frankfurter.dev) and its GitHub repo. ✅ = confirmed by an official source. "⚠️ unverified" = not confirmed; the developer fallback next to it is **mandatory**. Full table: [plan/v1-verification.md](plan/v1-verification.md).

## Base URL and versions

- API host: `https://api.frankfurter.dev`
- ✅ **v1** (`/v1/...`) is the original API. It's superseded by v2 but "will continue to work" ([v1 docs](https://frankfurter.dev/v1/)); the home page recommends v2 for new work. Most examples online use v1.
- **v2** adds multiple providers and new paths, for example `/v2/rates?date=...` and `/v2/providers/ecb/rates?date=2024-05-15`. It also offers research data back to 1948.
- Recommendation: build on **v1** (simple, stable, well documented). Keep the URL in one constant so switching to v2 later is a one-line change.

## v1 endpoints

| Purpose | Request | Notes |
|---|---|---|
| Latest rates | `GET /v1/latest?base=EUR&symbols=USD` | Latest working day. Updated around **16:00 CET**. Default base is EUR. |
| Convert from a currency | `GET /v1/latest?base=JPY&symbols=USD` | ✅ `base` (default EUR) and `symbols` are the documented parameters ([v1 docs](https://frankfurter.dev/v1/)). ⚠️ unverified: `from`/`to` as currency aliases and an `amount=` parameter (not in the official docs; in v2 `from`/`to` are *dates*). **Fallback:** use only `base` and `symbols`, and multiply in our code (`amountUsd = amount / rate[X]` with base USD), as the official docs' own conversion example does. |
| Historical day | `GET /v1/2024-06-10?base=EUR&symbols=USD` | Data from 1999-01-04 (start of the euro). |
| Time series | `GET /v1/2024-01-01..2024-01-31?base=EUR&symbols=USD` | Open end (`2024-01-01..`) runs to the present. |
| Currency list | `GET /v1/currencies` | `{ "USD": "United States Dollar", ... }`. The authoritative list; count not confirmed (see Coverage gaps). |

Response shape (latest/historical):

```json
{ "amount": 1.0, "base": "EUR", "date": "2026-12-09", "rates": { "USD": 1.0712 } }
```

**Always use the `date` field in the response** as the rate date. ✅ `/v1/latest` returns the **most recent working day's** rates, updated around 16:00 CET ([v1 docs](https://frankfurter.dev/v1/)). ⚠️ unverified: exactly what `date` holds when a weekend or holiday date is requested (only third-party sources say "the last available date"). **Fallback (mandatory):** never compute or assume the rate date. Store and show the response `date` as-is in `fx_rates.rate_date` and in the disclosure, and key the once-a-day cache on the fetch day, not on `date`.

## Coverage gaps

The ECB publishes about 30 currencies (major currencies plus some others, such as THB, MXN, INR, BRL, ZAR, KRW, TRY). Many destination currencies are likely **not** covered, for example VND, PEN, MAD, EGP, CRC, ARS, KES, and COP. ⚠️ unverified per currency: sources disagree on the count (a [GitHub issue](https://github.com/lineofflight/frankfurter/issues/144) says 31 ECB currencies; the [ECB provider page](https://frankfurter.dev/providers/ecb/) on frankfurter.dev shows 47), and no source confirmed this specific list. **Do not hard-code a list.** Budget Keeper must:
1. Check `/v1/currencies` (cached once a day with the rates) as the only source of truth.
2. If a currency is unsupported, ask the traveler to enter a USD price manually and mark it "not converted".

## Budget Keeper design

- **Daily cache in Supabase:** table `fx_rates(rate_date date, base text, quote text, rate numeric, fetched_at timestamptz, primary key (rate_date, base, quote))`. A Netlify Function (scheduled, or lazily on first request of the day) fetches `/v1/latest?base=USD` **once per day**, stores every quote, and serves conversions from the cache. Converting X→USD uses `1 / rate[X]` with base USD.
- **Display both currencies:** `€1,240 (≈ US$1,328)`.
- **Disclosure** wherever converted prices appear (exact text):
  > Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.
  `[date]` = the `date` returned by the API, not the fetch date.
- Round displayed USD to whole dollars for big-ticket items. Keep full precision in the database.

## Limits and etiquette

- No key and no published hard rate limit. The project asks clients to be reasonable. Caching once a day is well within that.
- Reference rates are mid-market and informational, not what banks charge, which is why the disclosure is required.

## Sources

- Frankfurter ECB provider page (currency count): https://frankfurter.dev/providers/ecb/
- Frankfurter GitHub issue #144 (ECB as sole v1 source): https://github.com/lineofflight/frankfurter/issues/144

- Frankfurter home and docs: https://frankfurter.dev/
- Frankfurter v1 docs: https://frankfurter.dev/v1/
- Frankfurter source (GitHub): https://github.com/lineofflight/frankfurter
- ECB euro foreign exchange reference rates: https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
- Third-party write-up on Frankfurter / ECB timing: https://orthogonal.info/the-frankfurter-api-pull-ecb-exchange-rates-as-json-no-key-no-rate-limits/
