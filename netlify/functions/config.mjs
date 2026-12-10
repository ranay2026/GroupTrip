// Thin Netlify entry. Logic lives in netlify/lib/handlers/config.mjs (outside the functions directory on purpose).
import { createConfigHandler } from '../lib/handlers/config.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createConfigHandler(defaultDeps());
export const config = { path: '/api/config' };
