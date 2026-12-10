import { getConfig } from './config.js';
import { getSession, takeReturnTo, linkErrorFromUrl } from './auth.js';
import { loadProfile } from './data.js';
import { safeNext } from './lib/route-match.js';
import { renderShell } from './page.js';
import { el, clear } from './lib/dom.js';
import { render as renderSignin } from './views/signin.js';
import { render as renderDisplayName } from './views/display-name.js';

async function init() {
  const root = document.getElementById('signin-root');
  const params = new URLSearchParams(window.location.search);
  const next = safeNext(params.get('next')) || takeReturnTo();
  const invite = Boolean(next && next.startsWith('#/join'));
  const expired = params.get('error') === 'expired' || linkErrorFromUrl();
  renderShell({ signedIn: false });

  let cfg;
  try {
    cfg = await getConfig();
  } catch {
    root.appendChild(el('section', { class: 'card' }, el('h2', {}, 'Sign in'),
      el('p', { class: 'banner error', role: 'alert' }, "Sign-in isn't available right now. Try again in a moment.")));
    return;
  }
  renderShell({ signedIn: false, repoUrl: cfg.repoUrl });

  let session = null;
  try { session = await getSession(); } catch { session = null; }
  if (!session) {
    renderSignin(root, { next, invite, expired, notice: params.get('reason') === 'signin' ? 'Sign in to see your trips.' : '' });
    return;
  }

  let profile = null;
  try { profile = await loadProfile(); } catch { profile = null; }
  const goApp = () => window.location.replace(`app.html${next || '#/trips'}`);
  if (!profile) {
    document.title = 'Your display name - GroupTrip';
    const hero = document.querySelector('.hero');
    if (hero) hero.hidden = true;
    renderDisplayName(root, { onDone: goApp });
    return;
  }
  renderShell({ signedIn: true, displayName: profile.display_name, repoUrl: cfg.repoUrl });
  if (next || params.has('code')) {
    goApp();
    return;
  }
  clear(root);
  root.appendChild(el('section', { class: 'card' },
    el('h2', {}, "You're signed in"),
    el('p', {}, `Welcome back, ${profile.display_name}.`),
    el('a', { class: 'btn', href: 'app.html#/trips' }, 'Go to my trips')));
}

init();
