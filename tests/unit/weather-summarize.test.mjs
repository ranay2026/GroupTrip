import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, percentile, cloudBucket, sampleWindow, sampleYears, windowInYear, cacheKey, parseYear, archiveUrl, ATTRIBUTION } from '../../netlify/lib/weather.mjs';
import { archiveResponse } from '../helpers/fake-fetch.mjs';

const NOW = Date.parse('2026-12-10T00:00:00Z');
const win = { startMd: '06-10', endMd: '06-20', days: 11, startDate: '2026-06-10', endDate: '2026-06-20' };
const mkYears = (n, day) => Array.from({ length: n }, (_, i) => ({ year: 2016 + i, days: Array.from({ length: 11 }, (_, d) => day(i, d)) }));

test('percentile interpolates linearly', () => {
  assert.equal(percentile([1, 2, 3, 4], 50), 2.5);
  assert.equal(percentile([5], 90), 5);
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([10, 20, 30, 40, 50], 25), 20);
});

test('summary stats, units and labels', () => {
  const years = mkYears(10, (i, d) => ({ tmax: 24 + (d % 5), tmin: 14 + (d % 3), precip: d % 5 === 0 ? 3 : 0, sunSec: 36000, cloud: 28 }));
  const s = summarize(years, win, NOW);
  assert.equal(s.label, 'Typical for these dates, based on 2016–2025. Not a forecast.');
  assert.deepEqual(s.years, { from: 2016, to: 2025, count: 10 });
  assert.deepEqual(s.window, { start: '06-10', end: '06-20' });
  assert.equal(s.highs.c.median, 26);
  assert.equal(s.highs.f.median, 79); // 26 C = 78.8 F
  assert.ok(s.highs.c.p25 <= s.highs.c.median && s.highs.c.median <= s.highs.c.p75);
  assert.equal(s.rainChance, 0.27); // days 0, 5, 10 of 11 are wet
  assert.equal(s.wetDayMedianMm, 3);
  assert.deepEqual(s.cloud, { meanPct: 28, bucket: 'mostly_sunny' });
  assert.equal(s.sunshineHoursMedian, 10);
  assert.equal(s.attribution, ATTRIBUTION);
  assert.equal(s.computedAt, '2026-12-10T00:00:00.000Z');
  assert.ok(s.extremes.hotDayC >= s.highs.c.median && s.extremes.coldNightC <= s.lows.c.median);
  assert.deepEqual(s.notes, []);
  assert.doesNotMatch(JSON.stringify(s), /forecast for your trip/i);
  assert.match(s.summary, /Highs are usually/);
});

test('warmest and coolest years', () => {
  const years = mkYears(8, (i) => ({ tmax: 20 + i, tmin: 10, precip: 0, sunSec: null, cloud: null }));
  const s = summarize(years, win, NOW);
  assert.equal(s.warmestYear, 2023);
  assert.equal(s.coolestYear, 2016);
  assert.equal(s.cloud, null);
  assert.equal(s.sunshineHoursMedian, null);
  assert.equal(s.wetDayMedianMm, null);
});

test('risk notes: rain, heat, cold', () => {
  assert.deepEqual(summarize(mkYears(8, () => ({ tmax: 20, tmin: 10, precip: 5, sunSec: 0, cloud: 90 })), win, NOW).notes, ['rain_risk']);
  assert.deepEqual(summarize(mkYears(8, () => ({ tmax: 36, tmin: 22, precip: 0, sunSec: 0, cloud: 10 })), win, NOW).notes, ['heat_risk']);
  assert.deepEqual(summarize(mkYears(8, () => ({ tmax: 12, tmin: 2, precip: 0, sunSec: 0, cloud: 50 })), win, NOW).notes, ['cold_risk']);
});

test('cloud buckets: <30, 30-60, 60-80, >80', () => {
  assert.equal(cloudBucket(29.9), 'mostly_sunny');
  assert.equal(cloudBucket(30), 'partly_cloudy');
  assert.equal(cloudBucket(60), 'mostly_cloudy');
  assert.equal(cloudBucket(80), 'overcast');
});

test('label reflects the actual years when some are missing', () => {
  const years = mkYears(10, () => ({ tmax: 20, tmin: 10, precip: 0, sunSec: 0, cloud: 10 })).filter((y) => y.year !== 2020);
  const s = summarize(years, win, NOW);
  assert.match(s.label, /based on 9 years between 2016 and 2025\. Not a forecast\.$/);
  assert.equal(s.years.count, 9);
});

test('no temperature data cannot be summarized', () => {
  assert.throws(() => summarize([{ year: 2020, days: [{ tmax: null, tmin: null, precip: null, sunSec: null, cloud: null }] }], win, NOW));
});

test('window: first 14 days, padded when under 5 days', () => {
  assert.deepEqual(sampleWindow('2027-06-10', '2027-06-30'), { startDate: '2027-06-10', endDate: '2027-06-23', days: 14, startMd: '06-10', endMd: '06-23' });
  const short = sampleWindow('2027-06-10', '2027-06-12');
  assert.equal(short.startMd, '06-07'); assert.equal(short.endMd, '06-15'); assert.equal(short.days, 9);
  assert.equal(sampleWindow('2027-06-10', '2027-06-14').days, 5); // exactly 5 is not padded
});

test('years: the 10 most recent complete years', () => {
  assert.deepEqual(sampleYears(NOW), [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  assert.equal(sampleYears(Date.parse('2027-01-01T00:00:00Z'))[9], 2026);
});

test('window in a year: leap day falls back, year-end windows cross the boundary', () => {
  assert.deepEqual(windowInYear({ startMd: '02-27', days: 4 }, 2023), { start: '2023-02-27', end: '2023-03-02' });
  assert.deepEqual(windowInYear({ startMd: '02-27', days: 4 }, 2024), { start: '2024-02-27', end: '2024-03-01' });
  assert.deepEqual(windowInYear({ startMd: '02-29', days: 3 }, 2023), { start: '2023-02-28', end: '2023-03-02' });
  assert.deepEqual(windowInYear({ startMd: '12-28', days: 8 }, 2020), { start: '2020-12-28', end: '2021-01-04' });
});

test('cache key rounds lat/lon to 0.1 degrees', () => {
  const k = cacheKey(38.7223, -9.1393, win, [2016, 2025]);
  assert.equal(k, '38.7|-9.1|06-10|06-20|2016-2025');
  assert.equal(cacheKey(38.7499, -9.1401, win, [2016, 2025]), '38.7|-9.1|06-10|06-20|2016-2025');
});

test('archive URL uses only the archive host, 4 daily variables and hourly cloud_cover', () => {
  const u = new URL(archiveUrl(38.7, -9.1, '2016-06-10', '2016-06-20'));
  assert.equal(u.host, 'archive-api.open-meteo.com');
  assert.equal(u.searchParams.get('timezone'), 'auto');
  assert.equal(u.searchParams.get('daily'), 'temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration');
  assert.equal(u.searchParams.get('hourly'), 'cloud_cover');
});

test('parseYear: hourly cloud is averaged per local day, daily cloud_cover_mean wins when present', () => {
  const hourly = parseYear(archiveResponse(archiveUrl(1, 2, '2016-06-10', '2016-06-12')));
  assert.equal(hourly.length, 3);
  assert.equal(hourly[0].cloud, 30); // 12 h at 20 and 12 h at 40
  const daily = parseYear(archiveResponse(archiveUrl(1, 2, '2016-06-10', '2016-06-12'), { dailyCloud: true }));
  assert.equal(daily[0].cloud, 40);
  const none = parseYear(archiveResponse(archiveUrl(1, 2, '2016-06-10', '2016-06-12'), { noCloud: true }));
  assert.equal(none[0].cloud, null);
  assert.throws(() => parseYear({ daily: { time: [] } }));
  assert.throws(() => parseYear({}));
});
