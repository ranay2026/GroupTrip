// Weather Scout data pipeline (Open-Meteo, historical only). No Claude call. Never calls a forecast host.
// Fallbacks implemented from docs/plan/v1-verification.md: count=5, no countryCode, missing `results` = no match,
// one archive request per year, hourly cloud_cover averaged per local day when daily cloud_cover_mean is absent.
import { addDays, daysBetween, parseIsoDate } from '../../public/js/lib/booking.js';
import { LIMITS } from '../../public/js/lib/limits.js';

export const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
export const ATTRIBUTION = 'Weather data by Open-Meteo.com';
export const MIN_YEARS = 7;
const TIMEOUT_MS = 10_000;

const mdOf = (iso) => iso.slice(5);

// ---------- geocoding ----------

export async function geocode(fetchFn, query) {
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(query)}&count=5&language=en&format=json`;
  const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
  if (!res || !res.ok) throw new Error('upstream_status');
  const body = await res.json();
  const results = body && Array.isArray(body.results) ? body.results : []; // missing `results` = no match
  return results.slice(0, 5).map((r) => ({
    name: String(r.name ?? '').slice(0, 100),
    admin1: r.admin1 ? String(r.admin1).slice(0, 100) : null,
    country: String(r.country ?? '').slice(0, 100),
    countryCode: r.country_code ? String(r.country_code).slice(0, 2) : null,
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    timezone: String(r.timezone ?? '').slice(0, 64)
  })).filter((m) => m.name && m.country && m.timezone && Number.isFinite(m.latitude) && Number.isFinite(m.longitude));
}

// ---------- window, years, cache key ----------

/**
 * The sampled window: the trip dates clipped to the first 14 days; under 5 days is padded by 3 days each side.
 * Returns { startDate, endDate, days, startMd, endMd } (dates in the trip's own year).
 */
export function sampleWindow(startDate, endDate) {
  let end = endDate;
  const maxEnd = addDays(startDate, LIMITS.weatherMaxDays - 1);
  if (end > maxEnd) end = maxEnd;
  let start = startDate;
  if (daysBetween(start, end) + 1 < 5) { start = addDays(start, -3); end = addDays(end, 3); }
  return { startDate: start, endDate: end, days: daysBetween(start, end) + 1, startMd: mdOf(start), endMd: mdOf(end) };
}

/** The 10 most recent complete years: current UTC year - 10 ... - 1. */
export function sampleYears(nowMs) {
  const y = new Date(nowMs).getUTCFullYear();
  return Array.from({ length: 10 }, (_, i) => y - 10 + i);
}

/** The same month-day window in year `year`. Feb 29 falls back to Feb 28 in non-leap years. */
export function windowInYear(win, year) {
  let md = win.startMd;
  if (md === '02-29' && !parseIsoDate(`${year}-02-29`)) md = '02-28';
  const start = `${year}-${md}`;
  return { start, end: addDays(start, win.days - 1) };
}

/** `lat1|lon1|MM-DD|MM-DD|YYYY-YYYY` with lat/lon rounded to 0.1 degree. */
export function cacheKey(lat, lon, win, years) {
  return `${(Math.round(lat * 10) / 10).toFixed(1)}|${(Math.round(lon * 10) / 10).toFixed(1)}|${win.startMd}|${win.endMd}|${years[0]}-${years[years.length - 1]}`;
}

// ---------- archive fetch ----------

export function archiveUrl(lat, lon, start, end) {
  return `${ARCHIVE_URL}?latitude=${lat}&longitude=${lon}&start_date=${start}&end_date=${end}&timezone=auto`
    + '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration&hourly=cloud_cover';
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Turns one archive response into per-day records. Throws on a broken shape. */
export function parseYear(body) {
  const d = body && body.daily;
  if (!d || !Array.isArray(d.time) || !d.time.length) throw new Error('shape');
  const n = d.time.length;
  for (const k of ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum']) {
    if (!Array.isArray(d[k]) || d[k].length !== n) throw new Error('shape');
  }
  // Cloud: prefer daily cloud_cover_mean when present, else average hourly cloud_cover per local day.
  let cloud = new Array(n).fill(null);
  if (Array.isArray(d.cloud_cover_mean) && d.cloud_cover_mean.length === n) {
    cloud = d.cloud_cover_mean.map(num);
  } else if (body.hourly && Array.isArray(body.hourly.time) && Array.isArray(body.hourly.cloud_cover)) {
    const sums = new Map();
    body.hourly.time.forEach((t, i) => {
      const v = num(body.hourly.cloud_cover[i]);
      if (v == null || typeof t !== 'string') return;
      const day = t.slice(0, 10);
      const s = sums.get(day) || { sum: 0, n: 0 };
      s.sum += v; s.n += 1; sums.set(day, s);
    });
    cloud = d.time.map((day) => { const s = sums.get(day); return s && s.n ? s.sum / s.n : null; });
  }
  const sun = Array.isArray(d.sunshine_duration) && d.sunshine_duration.length === n ? d.sunshine_duration.map(num) : new Array(n).fill(null);
  return d.time.map((date, i) => ({ date, tmax: num(d.temperature_2m_max[i]), tmin: num(d.temperature_2m_min[i]),
    precip: num(d.precipitation_sum[i]), sunSec: sun[i], cloud: cloud[i] }));
}

/** One request per year, in parallel. Returns [{ year, days }] for the years that worked (others are dropped). */
export async function fetchYears(fetchFn, { latitude, longitude, win, years }) {
  const settled = await Promise.all(years.map(async (year) => {
    try {
      const { start, end } = windowInYear(win, year);
      const res = await fetchFn(archiveUrl(latitude, longitude, start, end), { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
      if (!res || !res.ok) return null;
      return { year, days: parseYear(await res.json()) };
    } catch {
      return null;
    }
  }));
  return settled.filter(Boolean);
}

// ---------- pure statistics ----------

/** Percentile with linear interpolation. p in 0..100. Returns null for an empty list. */
export function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const idx = (p / 100) * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const c2f = (c) => (c * 9) / 5 + 32;
const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;
const band = (vals) => ({
  c: { p25: r0(percentile(vals, 25)), median: r0(percentile(vals, 50)), p75: r0(percentile(vals, 75)) },
  f: { p25: r0(c2f(percentile(vals, 25))), median: r0(c2f(percentile(vals, 50))), p75: r0(c2f(percentile(vals, 75))) }
});

export function cloudBucket(pct) {
  if (pct < 30) return 'mostly_sunny';
  if (pct < 60) return 'partly_cloudy';
  if (pct < 80) return 'mostly_cloudy';
  return 'overcast';
}
const CLOUD_TEXT = { mostly_sunny: 'mostly sunny', partly_cloudy: 'partly cloudy', mostly_cloudy: 'mostly cloudy', overcast: 'overcast' };

/**
 * Pure. yearData = [{ year, days: [{ tmax, tmin, precip, sunSec, cloud }] }]. Returns the contract 7.7 object
 * without `place`. Wet day = at least 1 mm. Notes: rain_risk when rain chance > 40%, heat_risk when the upper
 * typical high (p75) > 32 C, cold_risk when the lower typical low (p25) < 5 C.
 */
export function summarize(yearData, win, nowMs) {
  const years = yearData.map((y) => y.year).sort((a, b) => a - b);
  const all = yearData.flatMap((y) => y.days);
  const highs = all.map((d) => d.tmax).filter((v) => v != null);
  const lows = all.map((d) => d.tmin).filter((v) => v != null);
  if (!highs.length || !lows.length) throw new Error('no_temperature_data');
  const precip = all.map((d) => d.precip).filter((v) => v != null);
  const wet = precip.filter((v) => v >= 1);
  const rainChance = precip.length ? Math.round((wet.length / precip.length) * 100) / 100 : null;
  const clouds = all.map((d) => d.cloud).filter((v) => v != null);
  const cloudMean = clouds.length ? mean(clouds) : null;
  const sun = all.map((d) => d.sunSec).filter((v) => v != null);
  const yearMeans = yearData.map((y) => ({ year: y.year, m: mean(y.days.map((d) => d.tmax).filter((v) => v != null)) })).filter((y) => y.m != null);
  const warmest = yearMeans.reduce((a, b) => (b.m > a.m ? b : a));
  const coolest = yearMeans.reduce((a, b) => (b.m < a.m ? b : a));
  const hb = band(highs);
  const lb = band(lows);
  const hot = percentile(highs, 90);
  const cold = percentile(lows, 10);
  const notes = [];
  if (rainChance != null && rainChance > 0.4) notes.push('rain_risk');
  if (percentile(highs, 75) > 32) notes.push('heat_risk');
  if (percentile(lows, 25) < 5) notes.push('cold_risk');
  const from = years[0];
  const to = years[years.length - 1];
  const contiguous = to - from + 1 === years.length;
  const basedOn = contiguous ? `${from}–${to}` : `${years.length} years between ${from} and ${to}`;
  const cloud = cloudMean == null ? null : { meanPct: r0(cloudMean), bucket: cloudBucket(cloudMean) };
  const rainText = rainChance == null ? '' : ` Rain on about ${r0(rainChance * 10)} of every 10 days.`;
  const cloudText = cloud ? ` Usually ${CLOUD_TEXT[cloud.bucket]}.` : '';
  return {
    label: `Typical for these dates, based on ${basedOn}. Not a forecast.`,
    window: { start: win.startMd, end: win.endMd },
    years: { from, to, count: years.length },
    highs: hb,
    lows: lb,
    extremes: { hotDayC: r0(hot), hotDayF: r0(c2f(hot)), coldNightC: r0(cold), coldNightF: r0(c2f(cold)) },
    rainChance,
    wetDayMedianMm: wet.length ? r1(percentile(wet, 50)) : null,
    cloud,
    sunshineHoursMedian: sun.length ? r1(percentile(sun, 50) / 3600) : null,
    warmestYear: warmest.year,
    coolestYear: coolest.year,
    notes,
    summary: `Highs are usually ${hb.c.p25}–${hb.c.p75} °C (${hb.f.p25}–${hb.f.p75} °F) and lows ${lb.c.p25}–${lb.c.p75} °C (${lb.f.p25}–${lb.f.p75} °F).${rainText}${cloudText}`,
    attribution: ATTRIBUTION,
    computedAt: new Date(nowMs).toISOString()
  };
}
