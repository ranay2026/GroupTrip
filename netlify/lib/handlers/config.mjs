// GET /api/config: public. Built from an explicit allow-list. Only the publishable key reaches the browser.
import { json, runHandler, ApiError } from '../http.mjs';
import { AGENT_MODELS, DEMO_TRIP_ID, REPO_URL } from '../../../public/js/lib/constants.js';

export function createConfigHandler(deps) {
  return (req, context) => runHandler(deps, 'config', req, context, { methods: ['GET'] }, async () => {
    const supabaseUrl = deps.env.SUPABASE_URL;
    const supabasePublishableKey = deps.env.SUPABASE_PUBLISHABLE_KEY;
    if (!supabaseUrl || !supabasePublishableKey) throw new ApiError(500, 'internal', 'The app is not configured yet.');
    return json({ supabaseUrl, supabasePublishableKey, models: AGENT_MODELS, demoTripId: DEMO_TRIP_ID, repoUrl: REPO_URL },
      200, { 'cache-control': 'public, max-age=300' });
  });
}
