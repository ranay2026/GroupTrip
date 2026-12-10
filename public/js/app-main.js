import { getConfig } from './config.js';
import { getSession, requireSession, saveReturnTo, signInUrl, cleanAuthParams, linkErrorFromUrl, onAuthChange } from './auth.js';
import { loadProfile } from './data.js';
import { startRouter } from './router.js';
import { renderShell, setTripNav, setPageTitle, focusHeading } from './page.js';
import { tripRoute } from './trip-scope.js';
import { clear, el } from './lib/dom.js';
import { errorCard } from './components/view-kit.js';
import * as trips from './views/trips.js';
import * as tripNew from './views/trip-new.js';
import * as join from './views/join.js';
import * as overview from './views/overview.js';
import * as preferences from './views/preferences.js';
import * as charter from './views/charter.js';
import * as board from './views/board.js';
import * as decision from './views/decision.js';
import * as log from './views/log.js';
import * as agents from './views/agents.js';

async function init() {
  const root = document.getElementById('view-root');
  let cfg;
  try {
    cfg = await getConfig();
  } catch {
    clear(root);
    root.appendChild(errorCard(() => window.location.reload()));
    return;
  }
  if (linkErrorFromUrl() && !(await getSession())) {
    window.location.replace('index.html?error=expired');
    return;
  }
  const session = await requireSession();
  if (!session) return;
  cleanAuthParams();

  let profile = null;
  try { profile = await loadProfile(); } catch { profile = null; }
  if (!profile) {
    saveReturnTo(window.location.hash || '#/trips');
    window.location.replace(signInUrl(window.location.hash || '#/trips', 'reason=name'));
    return;
  }
  renderShell({ signedIn: true, displayName: profile.display_name, repoUrl: cfg.repoUrl });
  onAuthChange((event) => { if (event === 'SIGNED_OUT') window.location.replace('index.html'); }).catch(() => {});
  window.addEventListener('gt:unauthorized', () => {
    saveReturnTo(window.location.hash);
    window.location.replace(signInUrl(window.location.hash, 'reason=signin'));
  });

  const ctxBase = { config: cfg, profile };
  const simple = (view, title) => async (params) => {
    setTripNav({});
    setPageTitle(title);
    const dispose = await view.render(root, { ...ctxBase, params });
    focusHeading(root);
    return dispose;
  };
  const trip = (sub, view) => tripRoute({ demo: false, config: cfg, sub, view, tripIdFor: (p) => p.id });

  const routes = [
    { pattern: '/trips/new', render: simple(tripNew, 'Create a trip') },
    { pattern: '/trips', render: simple(trips, 'My trips') },
    { pattern: '/join', render: simple(join, 'Join a trip') },
    { pattern: '/join/:code', render: simple(join, 'Join a trip') },
    { pattern: '/trip/:id', render: trip('', overview) },
    { pattern: '/trip/:id/preferences', render: trip('preferences', preferences) },
    { pattern: '/trip/:id/charter', render: trip('charter', charter) },
    { pattern: '/trip/:id/board', render: trip('board', board) },
    { pattern: '/trip/:id/board/:decisionId', render: trip('board', decision) },
    { pattern: '/trip/:id/log', render: trip('log', log) },
    { pattern: '/trip/:id/agents', render: trip('agents', agents) },
  ];
  await startRouter(routes, {
    defaultHash: '#/trips',
    onNotFound: () => {
      setTripNav({});
      clear(root);
      root.appendChild(el('div', { class: 'card' },
        el('h1', { tabindex: '-1' }, 'We can\'t find that page.'),
        el('a', { class: 'btn', href: '#/trips' }, 'Back to my trips')));
      setPageTitle('Page not found');
      focusHeading(root);
    },
  });
}

init();
