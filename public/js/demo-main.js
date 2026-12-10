import { getConfig } from './config.js';
import { setDemoMode } from './data.js';
import { startRouter } from './router.js';
import { renderShell, setTripNav, setPageTitle } from './page.js';
import { tripRoute } from './trip-scope.js';
import { clear, el } from './lib/dom.js';
import { DEMO_TRIP_ID } from './lib/constants.js';
import { errorCard } from './components/view-kit.js';
import * as overview from './views/overview.js';
import * as preferences from './views/preferences.js';
import * as charter from './views/charter.js';
import * as board from './views/board.js';
import * as decision from './views/decision.js';
import * as log from './views/log.js';
import * as agents from './views/agents.js';

async function init() {
  setDemoMode(true);
  renderShell({ signedIn: false, demo: true });
  const root = document.getElementById('view-root');
  let cfg;
  try {
    cfg = await getConfig();
  } catch {
    clear(root);
    root.appendChild(errorCard(() => window.location.reload(), { message: "The demo isn't available right now. Try again in a moment." }));
    return;
  }
  renderShell({ signedIn: false, demo: true, repoUrl: cfg.repoUrl });
  const demoId = cfg.demoTripId || DEMO_TRIP_ID;
  const trip = (sub, view) => tripRoute({ demo: true, config: cfg, sub, view, tripIdFor: () => demoId });
  const routes = [
    { pattern: '/', render: trip('', overview) },
    { pattern: '/preferences', render: trip('preferences', preferences) },
    { pattern: '/charter', render: trip('charter', charter) },
    { pattern: '/board', render: trip('board', board) },
    { pattern: '/board/:decisionId', render: trip('board', decision) },
    { pattern: '/log', render: trip('log', log) },
    { pattern: '/agents', render: trip('agents', agents) },
  ];
  await startRouter(routes, {
    defaultHash: '#/',
    onNotFound: () => {
      setTripNav({});
      clear(root);
      root.appendChild(el('div', { class: 'card' }, el('h1', { tabindex: '-1' }, "We can't find that page."), el('a', { class: 'btn', href: 'demo.html#/' }, 'Back to the demo')));
      setPageTitle('Page not found');
    },
  });
}

init();
