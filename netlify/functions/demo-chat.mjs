// Thin Netlify entry. Logic lives in netlify/lib/handlers/demo-chat.mjs (outside the functions directory on purpose).
import { createDemoChatHandler } from '../lib/handlers/demo-chat.mjs';
import { defaultDeps } from '../lib/deps.mjs';

export default createDemoChatHandler(defaultDeps());
export const config = { path: '/api/demo-chat' };
