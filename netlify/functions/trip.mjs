// Thin Netlify entry. Logic lives in netlify/lib/handlers/trip.mjs (outside the functions directory on purpose).
import { createTripHandler } from '../lib/handlers/trip.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createTripHandler(defaultDeps());
export const config = { path: '/api/trip' };
