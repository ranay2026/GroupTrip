// Page shell: header nav, trip nav, demo banner, live region, toasts, auto refresh.
import { el, clear, glyph } from './lib/dom.js';
import { safeUrl } from './lib/dom.js';
import { tripHref } from './lib/route-match.js';
import { signOut } from './auth.js';

const $ = (id) => document.getElementById(id);

/** Header navigation. Keeps the static no-JS links as the fallback. */
export function renderShell({ signedIn = false, displayName = '', demo = false, repoUrl = null } = {}) {
  const nav = $('site-nav');
  const header = $('site-header');
  if (nav) {
    clear(nav);
    const links = [];
    if (signedIn) {
      links.push(el('a', { href: 'app.html#/trips' }, 'My trips'));
      links.push(el('a', { href: 'app.html#/join' }, 'Join a trip'));
      links.push(el('a', { href: 'demo.html' }, 'Demo'));
      links.push(el('a', { href: 'resources.html' }, 'Resources'));
      if (displayName) links.push(el('span', { class: 'who' }, displayName));
      links.push(el('button', { type: 'button', class: 'link-btn', onclick: () => signOut() }, 'Sign out'));
    } else {
      links.push(el('a', { href: 'demo.html', ...(demo ? { 'aria-current': 'page' } : {}) }, 'See the demo'));
      links.push(el('a', { href: 'resources.html' }, 'Resources'));
      links.push(el('a', { href: 'index.html' }, 'Sign in'));
    }
    links.forEach((l) => nav.appendChild(l));
  }
  const menuBtn = $('menu-btn');
  if (header && menuBtn && !menuBtn.dataset.wired) {
    menuBtn.dataset.wired = '1';
    header.dataset.menu = 'ready';
    menuBtn.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }
  const gh = $('footer-github');
  const safe = repoUrl && safeUrl(repoUrl);
  if (gh && safe) gh.setAttribute('href', safe);
  const slot = $('demo-banner-slot');
  if (slot) {
    clear(slot);
    if (demo) {
      slot.appendChild(el('section', { class: 'banner demo-banner', role: 'region', 'aria-label': 'Demo notice' },
        glyph('ⓘ'),
        el('div', { class: 'banner-text' },
          el('p', {}, el('strong', {}, 'Demo trip with sample travelers.'), ' Read-only. Nothing here is real.'),
          el('p', {}, el('a', { class: 'btn secondary small', href: 'index.html' }, 'Sign in to plan your own trip')))));
    }
  }
}

/** Trip tabs under the header. current is the sub-page key ('' for Overview). */
export function setTripNav({ demo = false, tripId = '', current = '' } = {}) {
  const slot = $('trip-nav-slot');
  if (!slot) return;
  clear(slot);
  if (!tripId) return;
  const base = demo ? 'demo.html' : 'app.html';
  const tabs = [
    ['', 'Overview'], ['preferences', 'My preferences'], ['charter', 'Charter'],
    ['board', 'Decision board'], ['log', 'Decision log'], ['agents', 'Agents'],
  ];
  const items = tabs.map(([sub, label]) => {
    const text = demo && sub === 'preferences' ? 'Preferences' : label;
    return el('li', {}, el('a', { href: `${base}${tripHref(demo, tripId, sub)}`, ...(sub === current ? { 'aria-current': 'page' } : {}) }, text));
  });
  slot.appendChild(el('nav', { class: 'trip-nav', 'aria-label': 'Trip' }, el('ul', {}, items)));
}

/** Polite live region for "Saved", "3 of 6 done", chat replies. */
export function announce(message) {
  const region = $('status');
  if (!region) return;
  region.textContent = '';
  setTimeout(() => { region.textContent = message; }, 30);
}

/** A short toast. Pauses on hover or focus. Errors are not toasts: show them inline. */
export function toast(message) {
  const region = $('toast-region');
  if (!region) return;
  clear(region);
  let timer;
  const node = el('div', { class: 'toast', role: 'status' },
    el('span', {}, message),
    el('button', { type: 'button', onclick: () => node.remove() }, 'Dismiss'));
  const start = () => { clearTimeout(timer); timer = setTimeout(() => node.remove(), 6000); };
  node.addEventListener('mouseenter', () => clearTimeout(timer));
  node.addEventListener('focusin', () => clearTimeout(timer));
  node.addEventListener('mouseleave', start);
  node.addEventListener('focusout', start);
  region.appendChild(node);
  start();
}

export function setPageTitle(...parts) {
  document.title = [...parts.filter(Boolean), 'GroupTrip'].join(' - ');
}

/** Move focus to the page heading after a route change. */
export function focusHeading(root = document) {
  const h = root.querySelector('h1');
  if (h) {
    if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: false });
  }
}

/** True when the region holds unsaved input (forms mark themselves with data-dirty). */
export function hasUnsavedInput(root) {
  return Boolean(root.querySelector('[data-dirty="true"]'));
}

/** Calls fn every ms while the tab is visible, nothing is being typed and focus is not inside root. */
export function startAutoRefresh(fn, ms = 30000, root = document.body) {
  const id = setInterval(() => {
    if (document.hidden) return;
    if (hasUnsavedInput(root)) return;
    const active = document.activeElement;
    if (active && active !== document.body && root.contains(active) && active.tagName !== 'H1' && active.id !== 'refresh-btn') return;
    if (document.querySelector('dialog[open]')) return;
    fn();
  }, ms);
  return () => clearInterval(id);
}
