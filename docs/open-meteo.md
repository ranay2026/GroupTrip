# Open-Meteo: Historical Weather and Geocoding

The **Weather Scout** agent uses Open-Meteo to describe the *usual* weather for the group's chosen place and dates, based on the past 10 years. These are not forecasts. Both APIs used here are free for non-commercial use and need no API key.

> **Verification note (T4, 2026-12-10):** open-meteo.com can't be reached from the build container, so items were checked through web search results of the official pages (open-meteo.com, github.com/open-meteo). ✅ = confirmed by an official source (cited inline). "⚠️ unverified" = not confirmed; the developer fallback named next to it is **mandatory**. Full table: [plan/v1-verification.md](plan/v1-verification.md).

## 1. Geocoding API: place name → coordinates

```
GET https://geocoding-api.open-meteo.com/v1/search?name=Lisbon&count=5&language=en&format=json
```

| Param | Notes |
|---|---|
| `name` | Required. Place name or postal code. ✅ 2 characters match only exact names; 3 or more use fuzzy/prefix matching ([geocoding docs](https://open-meteo.com/en/docs/geocoding-api)). ⚠️ unverified: empty or 1-character input returns no results. **Fallback:** the UI and the function require at least 2 characters (send nothing shorter) and treat a missing `results` key as "no match". |
| `count` | Number of results, default 10. ⚠️ unverified: max 100 (only third-party wrappers say so). **Fallback:** always send `count=5`; never rely on more than 10. |
| `language` | Language of the result names (default `en`). |
| `format` | `json` (default) or `protobuf`. |
| `countryCode` | ⚠️ unverified: an ISO-3166-1 alpha-2 filter was not found in the official parameter table. **Fallback:** don't send it. If a country filter is needed, filter the returned `results` by `country_code` in the function and let the traveler pick from `name, admin1, country`. |

Response: `{"results": [ { "id", "name", "latitude", "longitude", "elevation", "timezone", "country", "country_code", "admin1", "admin2", "population", "feature_code", ... } ]}`. If nothing matches, `results` is missing, so handle that case.

**App use:** show the top 3–5 matches with `name, admin1, country` so the traveler picks the right "Springfield". Store `latitude`, `longitude`, and `timezone` on the trip's destination row.

## 2. Historical Weather API: past observations

```
GET https://archive-api.open-meteo.com/v1/archive
    ?latitude=38.72&longitude=-9.14
    &start_date=2016-06-10&end_date=2016-06-20
    &daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,rain_sum,precipitation_hours,cloud_cover_mean,sunshine_duration
    &timezone=auto
    &temperature_unit=fahrenheit&precipitation_unit=inch
```

- **Data source:** reanalysis (ERA5 / ERA5-Land, and ECMWF IFS for recent high-resolution years). It blends station, satellite, radar, aircraft and buoy observations into a gridded record. ✅ ERA5 (0.25°, ~25 km) covers **1940** to present; ERA5-Land (finer, ~11 km) starts in **1950** ([historical docs](https://open-meteo.com/en/docs/historical-weather-api)). ✅ Daily data arrive with a **5-day delay** (same page), which doesn't matter for 10-year norms. GroupTrip only needs the last 10 complete years, so both datasets cover it.
- **Required:** `latitude`, `longitude`, `start_date`, `end_date` (ISO `YYYY-MM-DD`).
- **Daily variables** (the docs list these, including "Mean Cloud Cover" and "Precipitation Hours"):
  - `temperature_2m_max`, `temperature_2m_min`, `temperature_2m_mean` (°C by default)
  - `apparent_temperature_max` / `_min`
  - `precipitation_sum`, `rain_sum`, `snowfall_sum` (mm / cm)
  - `precipitation_hours`
  - `cloud_cover_mean` (%) ⚠️ unverified on the historical endpoint. The name is confirmed as a daily variable in the [Climate API docs](https://open-meteo.com/en/docs/climate-api) ("Mean cloud cover on a given day"), but search results of the historical variable table only showed hourly `cloud_cover`. **Fallback (mandatory):** if the response has no `daily.cloud_cover_mean` (or the API returns HTTP 400 for it), request `hourly=cloud_cover` for the same window and average it per local day. Safest: request daily *without* `cloud_cover_mean` plus `hourly=cloud_cover`, so one code path always works.
  - `sunshine_duration` (seconds), `daylight_duration`
  - `wind_speed_10m_max`, `wind_gusts_10m_max`
- **Hourly** `cloud_cover` is available if a daily mean is missing. Average it yourself.
- `timezone=auto` aligns days to the location's local midnight. This is needed when `daily` is used.
- Units: `temperature_unit=fahrenheit`, `precipitation_unit=inch`, `wind_speed_unit=mph`.

## 3. Summarizing "usual weather" for a date window

Goal: for a window like **June 10–20**, describe the typical conditions over the last 10 full years.

**Fetch strategy (corrected after T4):** use **one request per year** (10 requests, each covering only the padded month-day window, at most 10 daily variables). Don't request all 10 years in one call: Open-Meteo weights calls by data volume (more than 7 days or more than 10 variables counts as more than one call, see §4), so a 3,650-day request costs hundreds of call-equivalents and could hit the 600/minute cap on its own. Do it in the Netlify Function and cache the result in Supabase, keyed by `(lat rounded to 0.1, lon rounded to 0.1, month-day window)`. It never changes.

**Per day-of-window pooled stats (all 10 years × N days):**

| Metric | Computation | Display |
|---|---|---|
| Typical high / low | median of `temperature_2m_max` / `_min` | "Highs usually 24–28 °C (75–82 °F)" using the 25th–75th percentile |
| Extremes | 10th percentile of lows, 90th percentile of highs | "Cool nights can dip to 14 °C. Hot days reach 33 °C." |
| Rain chance | share of days with `precipitation_sum ≥ 1 mm` (0.04 in) | "Rain on about 2 of every 10 days" |
| Rain amount | median `precipitation_sum` on wet days | "Usually light showers (~3 mm)" |
| Cloud cover | mean of `cloud_cover_mean`. Bucket: <30% mostly sunny, 30–60% partly cloudy, 60–80% mostly cloudy, >80% overcast | "Mostly sunny (avg 28% cloud)" |
| Sunshine | median `sunshine_duration` / 3600 | "~10 h of sun per day" |
| Year-to-year spread | per-year mean high. Report the warmest and coolest year | "Warmest recent year: 2022" (shows variability) |

**Rules for the agent:**
- Always say "Based on 2016–2025 historical data. This is what's typical, not a forecast."
- Use the 10 most recent *complete* years. Exclude the current year.
- Pad short windows (fewer than 5 days) to ±3 days so there are enough samples.
- Show both °C and °F for international groups.
- Flag notable risks: rain chance >40%, highs >32 °C / 90 °F, lows <5 °C / 41 °F.

## 4. Limits and attribution

- ✅ Free tier: **non-commercial** use only, no key. Limits: **fewer than 10,000 calls/day, 5,000/hour, 600/minute** ([terms](https://open-meteo.com/en/terms)).
- ✅ (corrected) Calls are **weighted**: a request with more than 10 weather variables or more than 7 days of data counts as more than one call, fractionally (the [pricing page](https://open-meteo.com/en/pricing) gives 15 variables = 1.5 calls and 4 weeks = 3.0 calls). The exact formula for long ranges isn't stated, so keep each request to ≤ 14 days and ≤ 10 variables. Caching keeps usage tiny.
- Data is licensed **CC BY 4.0**. Show "Weather data by Open-Meteo.com" with a link wherever weather appears.
- A class project counts as non-commercial. A commercial launch would need a paid plan.

## Sources

- Open-Meteo terms (free-tier limits): https://open-meteo.com/en/terms
- Open-Meteo pricing (weighted API calls): https://open-meteo.com/en/pricing
- Open-Meteo geocoding source: https://github.com/open-meteo/geocoding-api

- Historical Weather API docs: https://open-meteo.com/en/docs/historical-weather-api
- Geocoding API docs: https://open-meteo.com/en/docs/geocoding-api
- Open-Meteo OpenAPI spec (historical): https://github.com/open-meteo/open-meteo/blob/main/openapi_historical_weather_api.yml
- Climate API docs (variable definitions such as `precipitation_sum`, `cloud_cover_mean`): https://open-meteo.com/en/docs/climate-api
- Terms / pricing: https://open-meteo.com/en/terms, https://open-meteo.com/en/pricing
- R `openmeteo` package reference (variable notes): https://search.r-project.org/CRAN/refmans/openmeteo/html/weather_history.html
