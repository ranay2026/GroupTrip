// Thin Netlify entry. Logic lives in netlify/lib/handlers/fx-refresh.mjs (outside the functions directory on purpose).
import { createFxRefreshHandler } from '../lib/handlers/fx-refresh.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createFxRefreshHandler(defaultDeps());
export const config = { schedule: '@daily' };
