// Thin Netlify entry. Logic lives in netlify/lib/handlers/agent.mjs (outside the functions directory on purpose).
import { createAgentHandler } from '../lib/handlers/agent.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createAgentHandler(defaultDeps());
export const config = { path: '/api/agent' };
