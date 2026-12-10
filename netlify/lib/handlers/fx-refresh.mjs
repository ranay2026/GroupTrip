// Scheduled daily (see functions/fx-refresh.mjs). Only pre-warms the cache; correctness never depends on it.
import { json, runHandler } from '../http.mjs';
import { ensureTodayRates } from '../fx.mjs';

export function createFxRefreshHandler(deps) {
  return (req, context) => runHandler(deps, 'fx-refresh', req, context, { methods: ['GET', 'POST'] }, async ({ meta }) => {
    meta.action = 'refresh';
    const fx = await ensureTodayRates(deps);
    return json({ ok: true, stale: fx.stale });
  });
}
