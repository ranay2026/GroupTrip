// Thin Netlify entry. Logic lives in netlify/lib/handlers/weather.mjs (outside the functions directory on purpose).
import { createWeatherHandler } from '../lib/handlers/weather.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createWeatherHandler(defaultDeps());
export const config = { path: '/api/weather' };
