---
name: weather-scout-data
description: "How Weather Scout gets and summarizes 'usual weather' for a place and date window from 10 years of Open-Meteo historical data (geocoding, archive API, stats, caching, attribution). Use when building or testing weather features."
---

# Weather Scout data

**Used by:** `backend-developer`, `ai-agent-engineer`, `qa-tester`; trip panel: `trip-weather-scout`

Reference: `docs/open-meteo.md`. Verification status: `docs/plan/v1-verification.md`. Implement the named fallback for every item still marked "⚠️ unverified".

1. **Geocode:** `https://geocoding-api.open-meteo.com/v1/search?name=<q>&count=5&language=en&format=json`. The user picks a match. Store lat, lon and timezone.
2. **Fetch:** `https://archive-api.open-meteo.com/v1/archive` with `latitude, longitude, start_date, end_date, timezone=auto` and `daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_hours,cloud_cover_mean,sunshine_duration`. Use the 10 most recent complete years: **one request per year** for the same month-day window (≤ 14 days, ≤ 10 variables each), because Open-Meteo weights long or wide requests as multiple calls. `cloud_cover_mean` is unverified on this endpoint: also request `hourly=cloud_cover` and average it per local day when the daily value is missing.
3. **Summarize:** median and 25–75th percentile highs and lows, the share of days with ≥ 1 mm rain, median wet-day amount, mean cloud cover bucketed (sunny <30%, partly 30–60%, mostly cloudy 60–80%, overcast >80%), and median sunshine hours.
4. **Cache** in `weather_cache` keyed by (lat 0.1°, lon 0.1°, window). Historical data doesn't change.
5. **Wording:** always "Typical for these dates, based on <years>. Not a forecast." Show °C and °F.
6. **Attribution:** "Weather data by Open-Meteo.com" (CC BY 4.0). Free tier is non-commercial.
7. Calls happen server-side (function), so the browser never hits rate limits directly.
