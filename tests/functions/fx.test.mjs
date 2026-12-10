import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFxHandler } from '../../netlify/lib/handlers/fx.mjs';
import { createFxRefreshHandler } from '../../netlify/lib/handlers/fx-refresh.mjs';
import { ensureTodayRates } from '../../netlify/lib/fx.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { createFakeFetch, frankfurterLatest, frankfurterCurrencies } from '../helpers/fake-fetch.mjs';
import { get, call, makeRequest } from '../helpers/request.mjs';

const RATES = { EUR: 0.92, JPY: 151.2, GBP: 0.79 };
function setup({ date = '2026-12-09', down = false } = {}) {
  const h = createHarness();
  const f = createFakeFetch();
  f.on('/v1/latest', () => { if (down) throw new Error('network'); return frankfurterLatest(date, RATES); });
  f.on('/v1/currencies', () => { if (down) throw new Error('network'); return frankfurterCurrencies(['EUR', 'JPY', 'GBP', 'USD']); });
  return { h, f, deps: h.deps({ fetch: f.fetch }) };
}

test('fx requires a signed-in user', async () => {
  const { deps, f } = setup();
  const handler = createFxHandler(deps);
  assert.equal((await get(handler, '/api/fx?currencies=EUR', null)).status, 401);
  assert.equal((await get(handler, '/api/fx?currencies=EUR', 'bad-token-value-123')).status, 401);
  assert.equal(f.calls.length, 0, 'no upstream call for unauthenticated requests');
});

test('first request of the day fetches once (base/symbols only) and stores the response date as-is', async () => {
  const { h, f, deps } = setup({ date: '2026-12-09' });
  const u = await h.user();
  const handler = createFxHandler(deps);
  const res = await get(handler, '/api/fx?currencies=EUR,JPY,VND', u.token);
  assert.equal(res.status, 200);
  assert.equal(res.body.base, 'USD');
  assert.equal(res.body.rateDate, '2026-12-09');
  assert.deepEqual(res.body.rates, { EUR: 0.92, JPY: 151.2 });
  assert.deepEqual(res.body.unsupported, ['VND']);
  assert.ok(res.body.supported.includes('USD') && res.body.supported.includes('EUR'));
  assert.equal(res.body.stale, false);
  assert.equal(f.calls.length, 2);
  for (const c of f.calls) { assert.equal(c.host, 'api.frankfurter.dev'); assert.doesNotMatch(c.url, /[?&](from|to|amount)=/); }
  assert.match(f.calls[0].url, /\/v1\/latest\?base=USD$/);
  const rows = h.table('fx_rates');
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.rate_date === '2026-12-09' && r.base === 'USD' && r.fetched_on === '2026-12-10'));
});

test('cache hit: many conversions, zero further upstream calls (AC-FX-9)', async () => {
  const { h, f, deps } = setup();
  const u = await h.user();
  const handler = createFxHandler(deps);
  await get(handler, '/api/fx?currencies=EUR', u.token);
  const before = f.calls.length;
  for (let i = 0; i < 5; i++) assert.equal((await get(handler, '/api/fx?currencies=JPY', u.token)).status, 200);
  assert.equal(f.calls.length, before);
});

test('a weekend response date is stored and shown as returned, never computed (AC-FX-10)', async () => {
  const { h, deps } = setup({ date: '2026-12-04' }); // a Friday, fetched on a later day
  const u = await h.user();
  const res = await get(createFxHandler(deps), '/api/fx?currencies=EUR', u.token);
  assert.equal(res.body.rateDate, '2026-12-04');
  assert.equal(h.table('fx_rates')[0].rate_date, '2026-12-04');
  assert.equal(h.table('fx_rates')[0].fetched_on, '2026-12-10');
});

test('a new day triggers one new fetch; the PK keeps one row per date and quote (AC-FX-13)', async () => {
  const { h, f, deps } = setup({ date: '2026-12-09' });
  await ensureTodayRates(deps);
  h.setNow(Date.parse('2026-12-11T09:00:00Z'));
  await ensureTodayRates(deps); // same Frankfurter date again (ECB did not publish): upsert, no duplicate rows
  assert.equal(f.calls.length, 4);
  assert.equal(h.table('fx_rates').length, 3);
  assert.equal(h.table('fx_rates')[0].fetched_on, '2026-12-11');
});

test('concurrent first requests leave one valid row per quote', async () => {
  const { h, deps } = setup();
  await Promise.all([ensureTodayRates(deps), ensureTodayRates(deps)]);
  assert.equal(h.table('fx_rates').length, 3);
  assert.equal(new Set(h.table('fx_rates').map((r) => `${r.rate_date}|${r.quote}`)).size, 3);
});

test('upstream down: latest stored rates are served and marked stale (AC-FX-11)', async () => {
  const { h, deps, f } = setup({ date: '2026-12-09' });
  await ensureTodayRates(deps);
  h.setNow(Date.parse('2026-12-12T09:00:00Z'));
  f.on('/v1/', () => { throw new Error('down'); });
  const u = await h.user();
  const res = await get(createFxHandler(deps), '/api/fx?currencies=EUR', u.token);
  assert.equal(res.status, 200);
  assert.equal(res.body.stale, true);
  assert.equal(res.body.rateDate, '2026-12-09');
  assert.equal(res.body.rates.EUR, 0.92);
});

test('upstream down with no stored rates: 503 upstream_unavailable with a generic message', async () => {
  const { h, deps } = setup({ down: true });
  const u = await h.user();
  const res = await get(createFxHandler(deps), '/api/fx', u.token);
  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'upstream_unavailable');
  assert.doesNotMatch(res.text, /network|frankfurter/i);
});

test('a malformed upstream body is treated as down, not stored', async () => {
  const h = createHarness();
  const f = createFakeFetch();
  f.on('/v1/latest', () => ({ date: 'yesterday', rates: { EUR: 'x' } }));
  f.on('/v1/currencies', () => ({}));
  const u = await h.user();
  const res = await get(createFxHandler(h.deps({ fetch: f.fetch })), '/api/fx', u.token);
  assert.equal(res.status, 503);
  assert.equal(h.table('fx_rates').length, 0);
});

test('without ?currencies every quote is returned; the currency list is the source of truth for unsupported codes', async () => {
  const { h, deps } = setup();
  const u = await h.user();
  const all = await get(createFxHandler(deps), '/api/fx', u.token);
  assert.deepEqual(Object.keys(all.body.rates).sort(), ['EUR', 'GBP', 'JPY']);
  const usd = await get(createFxHandler(deps), '/api/fx?currencies=USD,EUR', u.token);
  assert.deepEqual(Object.keys(usd.body.rates), ['EUR']);
  assert.deepEqual(usd.body.unsupported, []);
});

test('currency parameter is validated (max 10, three letters)', async () => {
  const { h, deps } = setup();
  const u = await h.user();
  const handler = createFxHandler(deps);
  assert.equal((await get(handler, '/api/fx?currencies=EURO', u.token)).status, 400);
  assert.equal((await get(handler, '/api/fx?currencies=' + 'AAA,BBB,CCC,DDD,EEE,FFF,GGG,HHH,III,JJJ,KKK', u.token)).status, 400);
  assert.equal((await get(handler, '/api/fx?currencies=E1R', u.token)).body.error.code, 'invalid_input');
  assert.equal((await call(handler, makeRequest({ method: 'POST', path: '/api/fx', token: u.token, body: {} }))).status, 405);
});

test('the scheduled refresh only pre-warms the cache', async () => {
  const { h, f, deps } = setup();
  const refresh = createFxRefreshHandler(deps);
  const res = await call(refresh, makeRequest({ method: 'POST', path: '/x' }));
  assert.equal(res.status, 200);
  assert.equal(h.table('fx_rates').length, 3);
  const n = f.calls.length;
  await call(refresh, makeRequest({ method: 'POST', path: '/x' }));
  assert.equal(f.calls.length, n, 'second run the same day makes no upstream call');
});

test('fx-refresh and the fx endpoint are configured correctly', async () => {
  const sched = await import('../../netlify/functions/fx-refresh.mjs');
  assert.deepEqual(sched.config, { schedule: '@daily' });
  const fx = await import('../../netlify/functions/fx.mjs');
  assert.deepEqual(fx.config, { path: '/api/fx' });
});
