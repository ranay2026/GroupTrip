// Magic-link sign-in and session helpers. The session lives in supabase-js; we never store tokens ourselves.
import { getSupabase } from './supabase.js';
import { safeNext, redactInvite, inviteFromHash } from './lib/route-match.js';

const RETURN_KEY = 'gt.returnTo';

export async function getSession() {
  const sb = await getSupabase();
  const { data } = await sb.auth.getSession();
  return data?.session || null;
}

export async function getAccessToken() {
  const session = await getSession();
  return session ? session.access_token : null;
}

export function saveReturnTo(hash) {
  const ok = safeNext(hash);
  if (ok) {
    try { sessionStorage.setItem(RETURN_KEY, ok); } catch { /* storage may be blocked */ }
    const code = inviteFromHash(ok);
    if (code) savePendingInvite(code);
  }
}

// N14: the invite code is kept in web storage (never in a query string or emailRedirectTo) across the magic-link trip.
// The link usually opens in a new tab, so it is mirrored in localStorage with a short expiry. Cleared after use.
const INVITE_KEY = 'gt.pendingInvite';
const INVITE_TTL_MS = 60 * 60 * 1000;

export function savePendingInvite(code, now = Date.now()) {
  const v = JSON.stringify({ code: String(code), at: now });
  for (const s of ['sessionStorage', 'localStorage']) {
    try { globalThis[s].setItem(INVITE_KEY, v); } catch { /* storage may be blocked */ }
  }
}

export function peekPendingInvite(now = Date.now()) {
  for (const s of ['sessionStorage', 'localStorage']) {
    try {
      const raw = globalThis[s].getItem(INVITE_KEY);
      if (!raw) continue;
      const v = JSON.parse(raw);
      if (v && typeof v.code === 'string' && now - v.at < INVITE_TTL_MS) return v.code;
    } catch { /* ignore bad value */ }
  }
  return null;
}

export function clearPendingInvite() {
  for (const s of ['sessionStorage', 'localStorage']) {
    try { globalThis[s].removeItem(INVITE_KEY); } catch { /* ignore */ }
  }
}

export function takeReturnTo() {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return safeNext(v);
  } catch {
    return null;
  }
}

/** Where to send the visitor to sign in. Keeps the current hash as ?next=. */
export function signInUrl(hash, extra = '') {
  const next = redactInvite(safeNext(hash));
  const params = [];
  if (next) params.push(`next=${encodeURIComponent(next)}`);
  if (extra) params.push(extra);
  return `index.html${params.length ? `?${params.join('&')}` : ''}`;
}

/** Signed-out visitors on a protected page: remember where they were and go to sign-in. */
export async function requireSession() {
  const session = await getSession();
  if (session) return session;
  const hash = window.location.hash || '#/trips';
  saveReturnTo(hash);
  window.location.replace(signInUrl(hash, 'reason=signin'));
  return null;
}

/** Returns { error } like supabase-js. emailRedirectTo follows contract section 11.1. */
export async function sendMagicLink(email, returnHash) {
  const code = inviteFromHash(safeNext(returnHash));
  if (code) savePendingInvite(code);
  const sb = await getSupabase();
  const hash = redactInvite(safeNext(returnHash)) || '#/trips';
  return sb.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${window.location.origin}/app.html${hash}` },
  });
}

export async function signOut() {
  const sb = await getSupabase();
  await sb.auth.signOut();
  window.location.assign('index.html');
}

export async function onAuthChange(cb) {
  const sb = await getSupabase();
  const { data } = sb.auth.onAuthStateChange((event, session) => cb(event, session));
  return () => data.subscription.unsubscribe();
}

/** True when the page was opened from an email link that failed (expired or already used). */
export function linkErrorFromUrl(loc = window.location) {
  const blob = `${loc.search}&${loc.hash.replace('#', '&')}`;
  return /(?:^|[&?])(error|error_code|error_description)=/.test(blob);
}

/** Remove the one-time ?code= from the address bar once supabase-js has used it. */
export function cleanAuthParams() {
  const url = new URL(window.location.href);
  if (url.searchParams.has('code')) {
    url.searchParams.delete('code');
    window.history.replaceState(window.history.state, '', url.toString());
  }
}
