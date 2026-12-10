import { tryGetConfig } from './config.js';
import { renderShell } from './page.js';
import { render } from './views/resources.js';

async function init() {
  renderShell({ signedIn: false });
  const cfg = await tryGetConfig(); // optional: the page works without it
  if (cfg && cfg.repoUrl) renderShell({ signedIn: false, repoUrl: cfg.repoUrl });
  render(document.getElementById('resources-root'), { config: cfg, modelLine: document.getElementById('model-line') });
}

init();
