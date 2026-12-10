// Tiny hash router. Routes: [{ pattern: '/trip/:id/board', render(params) -> dispose | Promise<dispose> | void }]
import { matchRoute } from './lib/route-match.js';

let currentParams = {};
let currentDispose = null;
let token = 0;

export function params() {
  return currentParams;
}

export function navigate(hash) {
  const target = hash.startsWith('#') ? hash : `#${hash}`;
  if (window.location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else window.location.hash = target;
}

export function startRouter(routes, { onNotFound, onRoute, defaultHash = '#/' } = {}) {
  async function run() {
    const mine = ++token;
    if (typeof currentDispose === 'function') {
      try { currentDispose(); } catch { /* ignore */ }
    }
    currentDispose = null;
    const hash = window.location.hash || defaultHash;
    for (const route of routes) {
      const found = matchRoute(route.pattern, hash);
      if (found) {
        currentParams = found;
        if (onRoute) onRoute(route, found);
        const dispose = await route.render(found);
        if (mine !== token) {
          if (typeof dispose === 'function') dispose();
        } else {
          currentDispose = dispose;
        }
        return;
      }
    }
    currentParams = {};
    if (onNotFound) await onNotFound(hash);
  }
  window.addEventListener('hashchange', run);
  return run();
}
