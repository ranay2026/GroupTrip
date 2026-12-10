# v1 verification of ⚠️ items (task T4)

Date: 2026-12-10 · Owner: software-architect

**Method.** The build container blocks open-meteo.com, frankfurter.dev, supabase.com and docs.netlify.com, so each item was checked through web search results that quote the official pages (or the projects' own GitHub repos). No mirrors or other hosts were used. Third-party pages were used only as hints and never count as verification.

**Status key.** *verified*: an official source confirms the doc. *corrected*: an official source contradicts the doc, and the doc is fixed. *unverified*: no official confirmation found, so the developer note is a **mandatory fallback** (T6 and T7 must implement it, T9 must test it).

| # | Item | Doc | Status | Source | Developer note |
|---|---|---|---|---|---|
| 1 | Geocoding `name`: 2 chars match exact names only, 3+ use normalized prefix matching | open-meteo.md §1 | verified | https://open-meteo.com/en/docs/geocoding-api | None. |
| 2 | Geocoding `name`: empty or 1 char returns no results | open-meteo.md §1 | unverified | (no official snippet found) | Require at least 2 characters in the UI and the function. Treat a missing `results` key as "no match". |
| 3 | Geocoding `count` max 100 | open-meteo.md §1 | unverified | Third-party wrappers only | Always send `count=5`. Never rely on more than 10. |
| 4 | Geocoding `countryCode` filter | open-meteo.md §1 | unverified | Not in the official parameter table shown in search results. A [feature request](https://github.com/open-meteo/open-meteo/issues/791) exists | Don't send it. Filter `results` by `country_code` in the function if needed. The traveler picks from `name, admin1, country`. |
| 5 | Archive data from 1940 | open-meteo.md §2 | verified (clarified) | https://open-meteo.com/en/docs/historical-weather-api | ERA5 starts in 1940. ERA5-Land starts in 1950. Both cover the last 10 years. |
| 6 | About 5-day delay | open-meteo.md §2 | verified | https://open-meteo.com/en/docs/historical-weather-api | None. Use complete past years only. |
| 7 | `cloud_cover_mean` daily variable on the historical endpoint | open-meteo.md §2, weather-scout-data skill | unverified | The name is confirmed only in the Climate API docs: https://open-meteo.com/en/docs/climate-api | Request `hourly=cloud_cover` and average it per local day. Use `daily.cloud_cover_mean` only if present. Simplest: never request it and always use the hourly average. Test both shapes with mocks. |
| 8 | Free tier is non-commercial, with limits under 10,000/day, 5,000/hour and 600/minute | open-meteo.md §4 | verified | https://open-meteo.com/en/terms | Cache in Supabase. One summary per (lat, lon, window), computed once. |
| 9 | Weighted calls | open-meteo.md §3–4 | corrected | https://open-meteo.com/en/pricing | More than 10 variables or more than 7 days counts as more than 1 call (15 variables = 1.5, 4 weeks = 3.0). **Changed the fetch strategy:** use 10 per-year requests (≤ 14 days, ≤ 10 variables each), not one 10-year request. |
| 10 | Frankfurter `from`/`to` as currency aliases | frankfurter.md | unverified | v1 docs document only `base`/`symbols`: https://frankfurter.dev/v1/ (in v2, `from`/`to` are dates) | Use only `base` and `symbols`. |
| 11 | Frankfurter `amount=` | frankfurter.md | unverified | Not in the official v1/v2 docs. The official example multiplies in client code | Do the conversion in our code: `amountUsd = amount / rate[X]` with base USD. Store full precision. |
| 12 | Weekend/holiday returns the previous working day, shown in the `date` field | frankfurter.md | partly verified | https://frankfurter.dev/v1/ (`latest` = most recent working day, about 16:00 CET). Weekend `date` behavior is confirmed only by third parties | Always store and show the response `date` as-is (in `fx_rates.rate_date` and in the disclosure). Never compute it. Key the daily cache on the fetch day. |
| 13 | Unsupported currency list (VND, PEN, MAD, EGP, CRC, ARS, KES, COP) | frankfurter.md | unverified | Count conflict: https://github.com/lineofflight/frankfurter/issues/144 (31) vs https://frankfurter.dev/providers/ecb/ (47) | Don't hard-code a list. `/v1/currencies`, cached daily, is the source of truth. If the currency is missing, the traveler enters the USD price manually, marked "not converted" (no disclosure, no rate date). |
| 14 | Frankfurter v1 status | frankfurter.md | verified | https://frankfurter.dev/v1/ | v1 "will continue to work". v2 is recommended for new work. Keep the base URL in one constant. |
| 15 | Supabase built-in email limits | supabase-auth-rls.md §2 | corrected | https://supabase.com/docs/guides/auth/rate-limits, https://supabase.com/docs/guides/auth/auth-smtp, https://github.com/orgs/supabase/discussions/29370 | Built-in email allows **2/hour** and sends **only to project team members**. Real travelers can't get magic links without custom SMTP (default limit 30/hour, adjustable). See risk R1. |
| 16 | Netlify `Netlify.env.get` | netlify-functions-claude.md §2 | verified | https://docs.netlify.com/build/functions/api, https://answers.netlify.com/t/netlify-global-in-functions-v2/104887 | Exists only in Functions 2.0. Use `process.env` everywhere (matches the T6 acceptance criteria). |
| 17 | Synchronous function timeout (10/26/60 s) | netlify-functions-claude.md §3 | corrected | https://docs.netlify.com/build/functions/optional-configuration/ | **60 s, not configurable.** Still make one Claude call per request. Set the Anthropic SDK timeout under 60 s (for example 50 s) and return a clean error. |
| 18 | Payload about 6 MB | netlify-functions-claude.md §3 | verified (extended) | https://docs.netlify.com/build/functions/optional-configuration/ | 6 MB buffered for sync functions (about 4.5 MB for binary). **256 KB for background functions**, so pass IDs, not documents. |

## Risks for the orchestrator

- **R1 (blocking for a real-user launch, not for the demo):** magic-link login for anyone outside the Supabase project team needs a custom SMTP provider. That is a new external service, so it needs an ADR the user approves before devops-engineer configures it. The demo trip needs no login and is unaffected. Also, on new free-tier projects that use the default provider, auth email templates can't be edited (https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier), so the "6-digit code" template option also depends on custom SMTP.
- **R2:** `docs/plan/v1-plan.md` risk line "Netlify sync function timeout (⚠️)" can now cite 60 s (owned by the orchestrator).
- **R3:** The unverified items (2, 3, 4, 7, 10, 11, 12, 13) should be smoke-tested once against the live APIs from a machine that can reach them, such as a Netlify deploy preview. Then update this table.
