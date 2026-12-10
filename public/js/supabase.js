// Creates the Supabase client with the PUBLISHABLE key only (from /api/config).
// The pinned UMD build is loaded by a classic script tag (vendor/supabase.js) and exposes window.supabase.
import { getConfig } from './config.js';

const clients = {};

export function getSupabase({ demo = false } = {}) {
  const slot = demo ? 'demo' : 'user';
  if (!clients[slot]) {
    clients[slot] = getConfig()
      .then((cfg) => {
        const lib = window.supabase;
        if (!lib || typeof lib.createClient !== 'function') throw new Error('supabase_library_missing');
        const auth = demo
          // The demo never uses a session: anonymous, nothing stored (contract section 9.2).
          ? { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
          // PKCE keeps the return link as ?code=... so our #/route survives the redirect.
          : { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true };
        return lib.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, { auth });
      })
      .catch((err) => {
        delete clients[slot];
        throw err;
      });
  }
  return clients[slot];
}
