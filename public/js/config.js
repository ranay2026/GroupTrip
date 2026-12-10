// Public configuration comes from /api/config (nothing is hard-coded in the browser).
let pending = null;

export function getConfig() {
  if (!pending) {
    pending = fetch('/api/config', { headers: { Accept: 'application/json' } })
      .then((res) => {
        if (!res.ok) throw new Error('config_unavailable');
        return res.json();
      })
      .then((cfg) => {
        if (!cfg || !cfg.supabaseUrl || !cfg.supabasePublishableKey) throw new Error('config_incomplete');
        return cfg;
      })
      .catch((err) => {
        pending = null; // allow a retry
        throw err;
      });
  }
  return pending;
}

/** Like getConfig but resolves null instead of throwing (static pages such as Resources). */
export async function tryGetConfig() {
  try {
    return await getConfig();
  } catch {
    return null;
  }
}
