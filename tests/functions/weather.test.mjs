import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWeatherHandler } from '../../netlify/lib/handlers/weather.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { createFakeFetch, archiveResponse, geocodeResponse } from '../helpers/fake-fetch.mjs';
import { post } from '../helpers/request.mjs';

const PLACE = { name: 'Lisbon', admin1: 'Lisbon', country: 'Portugal', latitude: 38.72, longitude: -9.14, timezone: 'Europe/Lisbon' };

async function setup({ archive = (u) => archiveResponse(u), place = PLACE } = {}) {
  const h = createHarness();
  const w = await h.seedTrip({ travelers: 1, charterStatus: 'locked' });
  await h.repo.updateTrip(w.tripId, { start_date: '2027-06-10', end_date: '2027-06-20' });
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'Hotel', priority: 1, decide_by: '2027-04-04', urgent: false, status: 'collecting', round: 1, place }]);
  const f = createFakeFetch();
  f.on('archive-api.open-meteo.com', archive);
  f.on('geocoding-api.open-meteo.com', () => geocodeResponse([{ ...PLACE, country_code: 'PT', id: 1 }]));
  return { h, w, d, f, handler: createWeatherHandler(h.deps({ fetch: f.fetch })) };
}

test('weather requires a token and membership (401, then identical 404 for non-members and missing trips)', async () => {
  const { h, w, d, f, handler } = await setup();
  assert.equal((await post(handler, '/api/weather', null, { action: 'geocode', tripId: w.tripId, query: 'Lisbon' })).status, 401);
  const outsider = await h.user();
  const a = await post(handler, '/api/weather', outsider.token, { action: 'geocode', tripId: w.tripId, query: 'Lisbon' });
  const b = await post(handler, '/api/weather', outsider.token, { action: 'geocode', tripId: '30000000-0000-4000-8000-000000000001', query: 'Lisbon' });
  assert.equal(a.status, 404); assert.deepEqual(a.body, b.body);
  assert.equal(f.calls.length, 0, 'no upstream call before auth and membership');
  assert.equal((await post(handler, '/api/weather', w.organizer.token, { action: 'summary', tripId: w.tripId, decisionId: d.id })).status, 200);
});

test('geocode: count=5, no countryCode, language and format set; shapes the matches', async () => {
  const { w, f, handler } = await setup();
  const res = await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: w.tripId, query: ' Lisbon ' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.matches[0], { name: 'Lisbon', admin1: 'Lisbon', country: 'Portugal', countryCode: 'PT', latitude: 38.72, longitude: -9.14, timezone: 'Europe/Lisbon' });
  const u = new URL(f.calls[0].url);
  assert.equal(u.host, 'geocoding-api.open-meteo.com');
  assert.equal(u.searchParams.get('name'), 'Lisbon');
  assert.equal(u.searchParams.get('count'), '5');
  assert.equal(u.searchParams.get('language'), 'en');
  assert.equal(u.searchParams.get('format'), 'json');
  assert.ok(![...u.searchParams.keys()].some((k) => /country/i.test(k)));
});

test('geocode: a missing `results` key means no match, not an error', async () => {
  const { w, f, handler } = await setup();
  f.on('geocoding-api.open-meteo.com', () => geocodeResponse(null));
  const res = await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: w.tripId, query: 'Zzzzzz' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.matches, []);
});

test('geocode: query needs 2 to 100 characters; at most 5 matches; upstream failure is 503', async () => {
  const { w, f, handler } = await setup();
  for (const q of ['', 'a', ' a ', 'x'.repeat(101), 42, null]) {
    const res = await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: w.tripId, query: q });
    assert.equal(res.status, 400, String(q));
    assert.equal(res.body.error.field, 'query');
  }
  assert.equal(f.calls.length, 0);
  f.on('geocoding-api.open-meteo.com', () => geocodeResponse(Array.from({ length: 9 }, (_, i) => ({ ...PLACE, name: `P${i}` }))));
  assert.equal((await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: w.tripId, query: 'Pp' })).body.matches.length, 5);
  f.on('geocoding-api.open-meteo.com', () => { throw new Error('down'); });
  const down = await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: w.tripId, query: 'Lisbon' });
  assert.equal(down.status, 503);
  assert.equal(down.body.error.code, 'upstream_unavailable');
});

test('summary: 10 per-year archive requests, archive host only, saved on the decision, labelled not a forecast', async () => {
  const { h, w, d, f, handler } = await setup();
  const res = await post(handler, '/api/weather', w.organizer.token, { action: 'summary', tripId: w.tripId, decisionId: d.id });
  assert.equal(res.status, 200);
  const wx = res.body.weather;
  assert.match(wx.label, /^Typical for these dates, based on 2016–2025\. Not a forecast\.$/);
  assert.deepEqual(wx.place, { name: 'Lisbon', country: 'Portugal' });
  assert.equal(wx.years.count, 10);
  assert.equal(wx.attribution, 'Weather data by Open-Meteo.com');
  assert.ok(wx.cloud && wx.cloud.meanPct === 30, 'hourly cloud_cover averaged per day');
  assert.equal(f.calls.length, 10);
  const years = f.calls.map((c) => new URL(c.url).searchParams.get('start_date').slice(0, 4)).sort();
  assert.deepEqual(years, ['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025']);
  for (const c of f.calls) {
    assert.equal(c.host, 'archive-api.open-meteo.com', 'never a forecast host');
    const u = new URL(c.url);
    assert.equal(u.searchParams.get('start_date').slice(5), '06-10');
    assert.equal(u.searchParams.get('end_date').slice(5), '06-20');
    assert.ok(c.hasSignal, 'each request has a timeout');
  }
  assert.deepEqual((await h.repo.getDecision(d.id)).weather.place, { name: 'Lisbon', country: 'Portugal' });
  assert.equal(h.table('weather_cache').length, 1);
  assert.equal(h.table('weather_cache')[0].key, '38.7|-9.1|06-10|06-20|2016-2025');
});

test('summary: a cache hit makes no upstream call', async () => {
  const { w, d, f, handler } = await setup();
  await post(handler, '/api/weather', w.organizer.token, { action: 'summary', tripId: w.tripId, decisionId: d.id });
  f.calls.length = 0;
  const again = await post(handler, '/api/weather', w.members[1].token, { action: 'summary', tripId: w.tripId, decisionId: d.id });
  assert.equal(again.status, 200);
  assert.equal(f.calls.length, 0);
});

test('summary: daily cloud_cover_mean is used when present; no cloud data gives cloud: null', async () => {
  let s = await setup({ archive: (u) => archiveResponse(u, { dailyCloud: true }) });
  assert.equal((await post(s.handler, '/api/weather', s.w.organizer.token, { action: 'summary', tripId: s.w.tripId, decisionId: s.d.id })).body.weather.cloud.meanPct, 40);
  s = await setup({ archive: (u) => archiveResponse(u, { noCloud: true }) });
  assert.equal((await post(s.handler, '/api/weather', s.w.organizer.token, { action: 'summary', tripId: s.w.tripId, decisionId: s.d.id })).body.weather.cloud, null);
});

test('summary: 7 good years are enough (label uses the actual years); 6 is 503 and nothing is cached', async () => {
  const failing = (idx) => { let i = 0; return (u) => { const mine = i; i += 1; if (idx.includes(mine)) return { status: 500, json: {} }; return archiveResponse(u); }; };
  let s = await setup({ archive: failing([1, 3, 5]) });
  const ok = await post(s.handler, '/api/weather', s.w.organizer.token, { action: 'summary', tripId: s.w.tripId, decisionId: s.d.id });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.weather.years.count, 7);
  assert.match(ok.body.weather.label, /based on 7 years between/);
  s = await setup({ archive: failing([0, 1, 2, 3]) });
  const bad = await post(s.handler, '/api/weather', s.w.organizer.token, { action: 'summary', tripId: s.w.tripId, decisionId: s.d.id });
  assert.equal(bad.status, 503);
  assert.equal(bad.body.error.code, 'upstream_unavailable');
  assert.equal(s.h.table('weather_cache').length, 0);
});

test('summary: a thrown fetch and a malformed body count as a failed year', async () => {
  let i = 0;
  const s = await setup({ archive: (u) => { i += 1; if (i % 2 === 0) throw new Error('timeout'); return archiveResponse(u); } });
  assert.equal((await post(s.handler, '/api/weather', s.w.organizer.token, { action: 'summary', tripId: s.w.tripId, decisionId: s.d.id })).status, 503);
  const m = await setup({ archive: () => ({ daily: {} }) });
  assert.equal((await post(m.handler, '/api/weather', m.w.organizer.token, { action: 'summary', tripId: m.w.tripId, decisionId: m.d.id })).status, 503);
});

test('summary: needs a place and trip dates; the decision must belong to the trip', async () => {
  const noPlace = await setup({ place: null });
  const r = await post(noPlace.handler, '/api/weather', noPlace.w.organizer.token, { action: 'summary', tripId: noPlace.w.tripId, decisionId: noPlace.d.id });
  assert.equal(r.status, 409);
  assert.equal(noPlace.f.calls.length, 0);
  const s = await setup();
  const other = await s.h.seedTrip({ travelers: 0 });
  const wrong = await post(s.handler, '/api/weather', other.organizer.token, { action: 'summary', tripId: other.tripId, decisionId: s.d.id });
  assert.equal(wrong.status, 404);
});

test('weather input validation: unknown action, bad ids, demo trip', async () => {
  const { h, w, handler } = await setup();
  assert.equal((await post(handler, '/api/weather', w.organizer.token, { action: 'forecast', tripId: w.tripId })).status, 400);
  assert.equal((await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: 'nope', query: 'Lisbon' })).body.error.field, 'tripId');
  const demo = await h.repo.insertTrip({ name: 'Demo', is_demo: true });
  assert.equal((await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: demo.id, query: 'Lisbon' })).body.error.code, 'demo_read_only');
});

test('N12: geocode is limited to 60 per user per hour (429 + Retry-After, no upstream call); other users and later hours are fine', async () => {
  const { h, w, f, handler } = await setup();
  const go = (who) => post(handler, '/api/weather', who.token, { action: 'geocode', tripId: w.tripId, query: 'Lisbon' });
  for (let i = 0; i < 60; i++) assert.equal((await go(w.organizer)).status, 200);
  const calls = f.calls.length;
  const over = await go(w.organizer);
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, 'rate_limited');
  assert.ok(Number(over.headers.get('retry-after')) >= 1);
  assert.equal(f.calls.length, calls, 'no upstream call when limited');
  assert.equal((await go(w.members[1])).status, 200, 'the limit is per user');
  h.setNow(Date.parse('2026-12-10T12:00:00Z') + 3_700_000);
  assert.equal((await go(w.organizer)).status, 200);
});

test('N12: only cache misses count toward the 10 per hour fetch limit; cached summaries are free', async () => {
  const { h, w, d, f, handler } = await setup();
  const sum = () => post(handler, '/api/weather', w.organizer.token, { action: 'summary', tripId: w.tripId, decisionId: d.id });
  for (let i = 0; i < 10; i++) {
    await h.repo.updateDecision(d.id, { place: { ...PLACE, latitude: 10 + i } });
    assert.equal((await sum()).status, 200, `miss ${i + 1}`);
  }
  await h.repo.updateDecision(d.id, { place: { ...PLACE, latitude: 10 } }); // cached again
  const before = f.calls.length;
  assert.equal((await sum()).status, 200, 'a cache hit is not limited');
  assert.equal(f.calls.length, before);
  await h.repo.updateDecision(d.id, { place: { ...PLACE, latitude: 40 } }); // an 11th new place
  const over = await sum();
  assert.equal(over.status, 429);
  assert.equal(f.calls.length, before, 'no archive request when limited');
});

test('N13: a client-supplied action text is never logged; unknown actions log as "unknown"', async () => {
  const { h, w, handler } = await setup();
  const res = await post(handler, '/api/weather', w.organizer.token, { action: 'SECRET-CLIENT-TEXT-123', tripId: w.tripId });
  assert.equal(res.status, 400);
  assert.ok(!JSON.stringify(h.logs).includes('SECRET-CLIENT-TEXT'));
  assert.equal(h.logs.info.at(-1).action, 'unknown');
  await post(handler, '/api/weather', w.organizer.token, { action: 'geocode', tripId: w.tripId, query: 'Lisbon' });
  assert.equal(h.logs.info.at(-1).action, 'geocode');
});
