// Budget Keeper rate cache (Frankfurter). The conversion itself is done in public/js/lib/money.js, never by the API.
// Only `base` and `symbols` parameters are used (v1-verification items 10 and 11).
import { ApiError } from './http.mjs';
import { freezeUsd } from '../../public/js/lib/money.js';
import { utcDate } from '../../public/js/lib/booking.js';

export const FRANKFURTER_BASE = 'https://api.frankfurter.dev/v1';
const TIMEOUT_MS = 8000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

async function getJson(deps, url) {
  const res = await deps.fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
  if (!res || !res.ok) throw new Error('upstream_status');
  return res.json();
}

function toState(rateRows, currencyRows, stale) {
  const rates = {};
  for (const r of rateRows) rates[r.quote] = Number(r.rate);
  const supported = new Set(currencyRows.map((c) => c.code));
  if (!supported.size) for (const q of Object.keys(rates)) supported.add(q);
  supported.add('USD');
  return { base: 'USD', rateDate: rateRows[0].rate_date, rates, supported: [...supported].sort(), stale };
}

/**
 * Returns { base, rateDate, rates, supported, stale }.
 * Cache hit: any row fetched today (zero upstream calls). Otherwise fetch once, store `date` as-is, upsert on the PK.
 * Upstream down: serve the latest stored rates with stale: true. No rows at all: 503 upstream_unavailable.
 */
export async function ensureTodayRates(deps) {
  const today = utcDate(deps.now());
  const cached = await deps.repo.listFxFetchedOn(today);
  if (cached.length) {
    const newest = cached.reduce((a, b) => (a.rate_date >= b.rate_date ? a : b)).rate_date;
    return toState(cached.filter((r) => r.rate_date === newest), await deps.repo.listFxCurrencies(), false);
  }
  try {
    const latest = await getJson(deps, `${FRANKFURTER_BASE}/latest?base=USD`);
    if (!latest || typeof latest.date !== 'string' || !ISO.test(latest.date) || !latest.rates || typeof latest.rates !== 'object') {
      throw new Error('upstream_shape');
    }
    const fetchedAt = new Date(deps.now()).toISOString();
    const rows = Object.entries(latest.rates)
      .filter(([q, v]) => /^[A-Z]{3}$/.test(q) && q !== 'USD' && Number.isFinite(Number(v)) && Number(v) > 0)
      .map(([quote, rate]) => ({ rate_date: latest.date, base: 'USD', quote, rate: Number(rate), fetched_on: today, fetched_at: fetchedAt }));
    if (!rows.length) throw new Error('upstream_shape');
    await deps.repo.upsertFxRates(rows);
    let currencies = [];
    try {
      const list = await getJson(deps, `${FRANKFURTER_BASE}/currencies`);
      currencies = Object.entries(list || {})
        .filter(([code, name]) => /^[A-Z]{3}$/.test(code) && typeof name === 'string')
        .map(([code, name]) => ({ code, name: name.slice(0, 100), fetched_on: today }));
      await deps.repo.upsertFxCurrencies(currencies);
    } catch {
      deps.log.warn({ fn: 'fx', msg: 'currency list unavailable' });
    }
    return toState(rows, currencies, false);
  } catch {
    const latestRows = await deps.repo.listLatestFx();
    if (!latestRows.length) throw new ApiError(503, 'upstream_unavailable', 'Exchange rates are unavailable right now.');
    deps.log.warn({ fn: 'fx', msg: 'serving stale rates' });
    return toState(latestRows, await deps.repo.listFxCurrencies(), true);
  }
}

/** Like ensureTodayRates, but returns null instead of throwing when no rates exist at all. */
export async function tryEnsureRates(deps) {
  try {
    return await ensureTodayRates(deps);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'upstream_unavailable') return null;
    throw err;
  }
}

/** Frozen USD columns for an option row (snake_case), from money.js freezeUsd. */
export function convertOption(option, fx) {
  const f = freezeUsd(option, fx);
  return { usd_amount: f.usdAmount, usd_source: f.usdSource, fx_rate: f.fxRate, rate_date: f.rateDate };
}
