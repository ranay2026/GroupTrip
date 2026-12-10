// Per-agent progress for client-driven runs (advocates, compare, whole panel). Statuses per contract 6.4.
import { el, clear } from '../lib/dom.js';
import { progressText } from '../lib/format.js';
import { announce } from '../page.js';

const STATUS_TEXT = { waiting: 'Waiting', running: 'Running...', done: 'Done' };

/** Declarative render: items [{ key, label, status }] -> Node (summary line plus ordered list). */
export function stepsView(items, { mode = 'run', onRetry = null } = {}) {
  const done = items.filter((s) => s.status === 'done').length;
  return el('div', {},
    el('p', { class: 'muted', role: 'status' }, progressText(done, items.length)),
    el('ol', { class: 'steps' }, items.map((s) => {
      const failedText = mode === 'panel' ? 'No answer' : "Didn't answer. Try again.";
      const text = s.status === 'failed' ? failedText : (STATUS_TEXT[s.status] || s.status);
      return el('li', {},
        el('span', {}, s.label),
        el('span', { class: 'row' },
          el('span', { class: `badge${s.status === 'done' ? ' success' : s.status === 'failed' ? ' warning' : ''}` }, text),
          s.status === 'failed' && mode === 'run' && onRetry
            ? el('button', { type: 'button', class: 'btn secondary small', onclick: () => onRetry(s) }, 'Try again')
            : null));
    })));
}

/**
 * Imperative wrapper (used by the whole-panel run).
 *   steps: [{ key, label, status }]  status: waiting | running | done | failed
 */
export function createProgress(steps, { mode = 'run', onRetry = null, unit = 'agents' } = {}) {
  const items = steps.map((s) => ({ ...s }));
  const node = el('div', {});
  function render() {
    clear(node);
    node.appendChild(stepsView(items, { mode, onRetry }));
    return items.filter((s) => s.status === 'done').length;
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
    doneCount: () => items.filter((s) => s.status === 'done').length,
  };
}
