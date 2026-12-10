// Thin Netlify entry. Logic lives in netlify/lib/handlers/fx.mjs (outside the functions directory on purpose).
import { createFxHandler } from '../lib/handlers/fx.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createFxHandler(defaultDeps());
export const config = { path: '/api/fx' };
