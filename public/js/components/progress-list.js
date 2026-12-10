// Per-agent progress for client-driven runs (advocates, compare, whole panel). Statuses per contract 6.4.
import { el, clear } from '../lib/dom.js';
import { progressText } from '../lib/format.js';
import { announce } from '../page.js';

const STATUS_TEXT = { waiting: 'Waiting', running: 'Running...', done: 'Done' };

/**
 * createProgress(steps, { mode, onRetry })
 *   steps: [{ key, label, status }]  status: waiting | running | done | failed
 *   mode:  'panel' (failed = "No answer") or 'run' (failed = "Didn't answer. Try again." with a button)
 */
export function createProgress(steps, { mode = 'run', onRetry = null, unit = 'agents' } = {}) {
  const items = steps.map((s) => ({ ...s }));
  const summary = el('p', { class: 'muted', role: 'status' });
  const list = el('ol', { class: 'steps' });
  const node = el('div', {}, summary, list);

  function render() {
    clear(list);
    const done = items.filter((s) => s.status === 'done').length;
    summary.textContent = progressText(done, items.length);
    for (const s of items) {
      const failedText = mode === 'panel' ? 'No answer' : "Didn't answer. Try again.";
      const text = s.status === 'failed' ? failedText : (STATUS_TEXT[s.status] || s.status);
      list.appendChild(el('li', {},
        el('span', {}, s.label),
        el('span', { class: 'row' },
          el('span', { class: 'badge' + (s.status === 'done' ? ' success' : s.status === 'failed' ? ' warning' : '') }, text),
          s.status === 'failed' && mode === 'run' && onRetry
            ? el('button', { type: 'button', class: 'btn secondary small', onclick: () => onRetry(s) }, 'Try again')
            : null)));
    }
    return done;
  }
  render();

  return {
    node,
    items,
    set(key, status, extra = {}) {
      const s = items.find((x) => x.key === key);
      if (!s) return;
      s.status = status;
      Object.assign(s, extra);
      const done = render();
      if (status === 'done' || status === 'failed') announce(`${done} of ${items.length} ${unit} done`);
    },
    add(step) {
      items.push({ ...step });
      render();
    },
    doneCount: () => items.filter((s) => s.status === 'done').length,
  };
}
