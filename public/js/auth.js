// Magic-link sign-in and session helpers. The session lives in supabase-js; we never store tokens ourselves.
import { getSupabase } from './supabase.js';
import { safeNext } from './lib/route-match.js';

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
  const next = safeNext(hash);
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
  const sb = await getSupabase();
  const hash = safeNext(returnHash) || '#/trips';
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
