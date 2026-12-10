// GET /api/fx?currencies=EUR,JPY: Budget Keeper rates (JWT). Reads the daily cache; fetches Frankfurter at most once a day.
import { json, runHandler, invalidInput } from '../http.mjs';
import { requireUser } from '../auth.mjs';
import { ensureTodayRates } from '../fx.mjs';

export function createFxHandler(deps) {
  return (req, context) => runHandler(deps, 'fx', req, context, { methods: ['GET'] }, async () => {
    await requireUser(deps, req);
    const raw = new URL(req.url).searchParams.get('currencies');
    let wanted = null;
    if (raw !== null && raw !== '') {
      wanted = [...new Set(raw.split(',').map((c) => c.trim().toUpperCase()))];
      if (wanted.length > 10 || wanted.some((c) => !/^[A-Z]{3}$/.test(c))) throw invalidInput('currencies', 'Use up to 10 three-letter currency codes.');
    }
    const fx = await ensureTodayRates(deps);
    const supported = new Set(fx.supported);
    const rates = {};
    const unsupported = [];
    if (wanted) {
      for (const c of wanted) {
        if (c === 'USD') continue;
        if (supported.has(c) && Object.hasOwn(fx.rates, c)) rates[c] = fx.rates[c];
        else unsupported.push(c);
      }
    } else {
      Object.assign(rates, fx.rates);
    }
    return json({ base: 'USD', rateDate: fx.rateDate, rates, supported: fx.supported, unsupported, stale: fx.stale });
  });
}
