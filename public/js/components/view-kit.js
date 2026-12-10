// Shared view plumbing: loading skeleton, standard error card, repaint that keeps focus, auto refresh.
import { el, clear } from '../lib/dom.js';
import { formatTime } from '../lib/dates.js';
import { announce, startAutoRefresh, focusHeading } from '../page.js';

export function skeleton(lines = 3) {
  const wrap = el('div', { class: 'card' }, el('span', { class: 'visually-hidden' }, 'Loading'));
  for (let i = 0; i < lines; i += 1) wrap.appendChild(el('span', { class: `skeleton${i === 0 ? ' tall' : ''}`, 'aria-hidden': 'true' }));
  return wrap;
}

export function errorCard(onRetry, { notFound = false, backHref = null, message = null } = {}) {
  if (notFound) {
    return el('div', { class: 'card', role: 'alert' },
      el('h2', {}, "We can't find that trip."),
      backHref ? el('p', {}, el('a', { class: 'btn', href: backHref }, 'Back to my trips')) : null);
  }
  return el('div', { class: 'card', role: 'alert' },
    el('h2', {}, message || "We couldn't load this."),
    el('p', {}, 'Check your connection and try again.'),
    onRetry ? el('button', { type: 'button', class: 'btn', onclick: onRetry }, 'Try again') : null);
}

/** Run fn (which rewrites root) and put keyboard focus and scroll position back where they were. */
export function keepFocus(root, fn) {
  const active = document.activeElement;
  const id = active && active !== document.body && root.contains(active) ? active.id : '';
  const y = window.scrollY;
  fn();
  if (id) {
    const again = document.getElementById(id);
    if (again) again.focus({ preventScroll: true });
  }
  window.scrollTo(0, y);
}

/**
 * mountView(root, { load, build, backHref, intervalMs })
 *  load()  -> Promise<data> (throw an error with notFound = true for "can't find that trip")
 *  build(data, api) -> Node. api = { refresh, repaint, pause, resume, refreshBar, announce, data }
 * Returns { dispose, api }.
 */
export function mountView(root, { load, build, backHref = null, intervalMs = 30000, auto = true, onFirstPaint = null }) {
  let disposed = false;
  let busy = 0;
  let data = null;
  let loadedAt = null;
  let first = true;

  const api = {
    get data() { return data; },
    setData(next) { data = next; },
    announce,
    pause() { busy += 1; },
    resume() { busy = Math.max(0, busy - 1); },
    repaint() { if (data) paint(); },
    refresh: (opts) => refresh(opts),
    refreshBar() {
      return el('div', { class: 'row between' },
        el('span', { class: 'muted small' }, loadedAt ? `Updated ${formatTime(loadedAt)}` : ''),
        el('button', { type: 'button', class: 'btn secondary small', id: 'refresh-btn', onclick: () => refresh({ announceDone: true }) }, 'Refresh'));
    },
  };

  function paint() {
    keepFocus(root, () => {
      clear(root);
      root.setAttribute('aria-busy', 'false');
      root.appendChild(build(data, api));
    });
    if (first) {
      first = false;
      focusHeading(root);
      if (onFirstPaint) onFirstPaint();
    }
  }

  async function refresh({ quiet = false, announceDone = false } = {}) {
    if (!quiet && !data) {
      clear(root);
      root.setAttribute('aria-busy', 'true');
      root.appendChild(skeleton());
    }
    try {
      const next = await load();
      if (disposed) return;
      data = next;
      loadedAt = new Date();
      paint();
      if (announceDone) announce('Updated.');
    } catch (err) {
      if (disposed) return;
      if (quiet && data) return; // keep what is on screen
      root.setAttribute('aria-busy', 'false');
      clear(root);
      root.appendChild(errorCard(() => refresh(), { notFound: Boolean(err && err.notFound), backHref }));
    }
  }

  refresh();
  const stop = auto ? startAutoRefresh(() => { if (!busy) refresh({ quiet: true }); }, intervalMs, root) : () => {};
  return { api, dispose() { disposed = true; stop(); } };
}

/** Small helpers for forms. */
export function markDirty(form) {
  form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
}

export function field({ id, label, control, help, error }) {
  const describedBy = [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(' ');
  if (describedBy) control.setAttribute('aria-describedby', describedBy);
  if (error) control.setAttribute('aria-invalid', 'true');
  return el('div', { class: 'field' },
    el('label', { for: id }, label),
    control,
    help ? el('p', { class: 'help', id: `${id}-help` }, help) : null,
    error ? el('p', { class: 'error-text', id: `${id}-error` }, `Error: ${error}`) : null);
}

/** Error summary box that receives focus on a failed submit. errors: [{ id, message }] */
export function errorSummary(errors) {
  const box = el('div', { class: 'error-summary', role: 'alert', tabindex: '-1', id: 'error-summary' },
    el('h2', {}, `Fix ${errors.length} ${errors.length === 1 ? 'thing' : 'things'} to save:`),
    el('ul', {}, errors.map((e) => el('li', {}, el('a', { href: `#${e.id}`, onclick: (ev) => { ev.preventDefault(); const t = document.getElementById(e.id); if (t) t.focus(); } }, e.message)))));
  return box;
}
