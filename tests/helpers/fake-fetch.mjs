// Fake fetch for Open-Meteo and Frankfurter. Never touches the network. Records every URL.
//
// USAGE
//   const f = createFakeFetch();
//   f.on(/frankfurter\.dev\/v1\/latest/, () => frankfurterLatest('2026-12-09', { EUR: 0.92 }));
//   f.on(/archive-api/, (url) => archiveResponse(url));            // deterministic archive data for the URL's dates
//   f.on('geocoding-api.open-meteo.com', () => geocodeResponse([{ name: 'Lisbon', ... }]));
//   f.on(matcher, () => { throw new Error('down'); });              // simulate a network failure
//   f.on(matcher, () => ({ status: 500 }));                          // simulate an HTTP error
//   deps.fetch = f.fetch;
//   f.calls              [{ url, host }]    f.hosts()  unique hosts called     f.count(matcher)
// Handlers return a plain JSON-able value (served as 200), or { status, json } for an explicit status.
// Unmatched URLs throw, so a test never silently reaches a real host.

export function createFakeFetch() {
  const routes = [];
  const calls = [];
  const f = {
    calls,
    on(matcher, handler) { routes.unshift({ matcher, handler }); return f; },
    hosts: () => [...new Set(calls.map((c) => c.host))],
    count: (matcher) => calls.filter((c) => (matcher instanceof RegExp ? matcher.test(c.url) : c.url.includes(matcher))).length,
    async fetch(url, init) {
      const u = String(url);
      calls.push({ url: u, host: new URL(u).host, hasSignal: Boolean(init && init.signal) });
      const route = routes.find((r) => (r.matcher instanceof RegExp ? r.matcher.test(u) : typeof r.matcher === 'function' ? r.matcher(u) : u.includes(r.matcher)));
      if (!route) throw new Error(`fake fetch: no route for ${new URL(u).host}`);
      const out = await route.handler(u, init);
      const status = out && typeof out === 'object' && 'status' in out ? out.status : 200;
      const body = out && typeof out === 'object' && 'status' in out ? out.json : out;
      return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(body), text: async () => JSON.stringify(body) };
    }
  };
  f.fetch = f.fetch.bind(f);
  return f;
}

export const frankfurterLatest = (date, rates, base = 'USD') => ({ amount: 1, base, date, rates });
export const frankfurterCurrencies = (codes) => Object.fromEntries(codes.map((c) => [c, `Test ${c}`]));
export const geocodeResponse = (results) => (results ? { results } : { generationtime_ms: 0.5 });

const addDay = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Deterministic Open-Meteo archive body for the start_date..end_date in the URL.
 * options: { dailyCloud: bool (include daily.cloud_cover_mean instead of hourly), noCloud: bool, tmax, tmin, wetEvery (every Nth day wet) }
 */
export function archiveResponse(url, options = {}) {
  const q = new URL(url).searchParams;
  const start = q.get('start_date');
  const end = q.get('end_date');
  const year = Number(start.slice(0, 4));
  const days = [];
  for (let d = start, i = 0; d <= end; d = addDay(d, 1), i++) days.push({ d, i });
  const tmax = options.tmax ?? 26;
  const tmin = options.tmin ?? 16;
  const wetEvery = options.wetEvery ?? 5;
  const body = { latitude: Number(q.get('latitude')), longitude: Number(q.get('longitude')), timezone: 'Europe/Test',
    daily: {
      time: days.map((x) => x.d),
      temperature_2m_max: days.map((x) => tmax + (year % 3) + (x.i % 3)),
      temperature_2m_min: days.map((x) => tmin + (year % 2)),
      precipitation_sum: days.map((x) => (x.i % wetEvery === 0 ? 4 : 0)),
      sunshine_duration: days.map(() => 36000)
    } };
  if (options.dailyCloud) body.daily.cloud_cover_mean = days.map(() => 40);
  else if (!options.noCloud) {
    const time = [];
    const cc = [];
    for (const x of days) for (let h = 0; h < 24; h++) { time.push(`${x.d}T${String(h).padStart(2, '0')}:00`); cc.push(h < 12 ? 20 : 40); }
    body.hourly = { time, cloud_cover: cc };
  }
  return body;
}
