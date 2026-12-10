// Pure hash-route helpers. No DOM.

/** Split "#/trip/abc/board?x=1" into { path: ['trip','abc','board'], query: {x:'1'} }. */
export function parseHash(hash) {
  let h = typeof hash === 'string' ? hash : '';
  if (h.startsWith('#')) h = h.slice(1);
  const q = h.indexOf('?');
  const pathPart = q >= 0 ? h.slice(0, q) : h;
  const query = {};
  if (q >= 0) {
    for (const pair of h.slice(q + 1).split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      try {
        query[decodeURIComponent(k)] = decodeURIComponent(v);
      } catch {
        query[k] = v;
      }
    }
  }
  const path = pathPart.split('/').filter(Boolean).map((seg) => {
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  });
  return { path, query };
}

/**
 * Match a pattern like "/trip/:id/board/:decisionId" against a hash.
 * Returns the params object or null. "/" matches the empty path.
 */
export function matchRoute(pattern, hash) {
  const want = pattern.split('/').filter(Boolean);
  const { path, query } = parseHash(hash);
  if (want.length !== path.length) return null;
  const params = {};
  for (let i = 0; i < want.length; i += 1) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = path[i];
    else if (want[i] !== path[i]) return null;
  }
  return { ...query, ...params };
}

/** Build the hash for a trip sub-page, for the app (/trip/{id}/sub) or the demo (/sub). */
export function tripHref(demo, tripId, sub = '', extra = '') {
  const tail = [sub, extra].filter(Boolean).join('/');
  if (demo) return `#/${tail}`;
  return `#/trip/${tripId}${tail ? `/${tail}` : ''}`;
}

/** An open-redirect-safe "next" value: must be a hash route. */
export function safeNext(value) {
  if (typeof value !== 'string') return null;
  if (!value.startsWith('#/')) return null;
  if (value.length > 300) return null;
  if (/[\s<>"'\\]/.test(value)) return null;
  return value;
}

/** '#/join/CODE' -> '#/join'. Invite codes must never travel in a URL that a server or auth log can see. */
export function redactInvite(hash) {
  if (typeof hash !== 'string') return hash;
  return hash.replace(/^#\/join\/.*$/, '#/join');
}

/** The code part of '#/join/CODE', or null. */
export function inviteFromHash(hash) {
  if (typeof hash !== 'string') return null;
  const m = /^#\/join\/([^/?#]+)$/.exec(hash);
  return m ? m[1] : null;
}

/** Keep the stored invite after network errors, 5xx, rate limits and sign-in problems; drop it after a definite refusal. */
export function isDefiniteJoinRefusal(err) {
  const st = err && err.status;
  if (!st || st >= 500) return false;
  return st >= 400 && ![401, 408, 429].includes(st);
}
