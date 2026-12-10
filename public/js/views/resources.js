// S12: every link the project relies on, from one array (lib/resources.js).
import { el, clear } from '../lib/dom.js';
import { modelRows } from '../lib/agents-info.js';
import { groupResources } from '../lib/resources.js';

export function render(root, ctx = {}) {
  for (const { group, items } of groupResources()) {
    const headingId = `res-${group.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    root.appendChild(el('section', { 'aria-labelledby': headingId },
      el('h2', { id: headingId }, group),
      el('ul', {}, items.map((r) => el('li', {}, el('a', { href: r.url, rel: 'noopener noreferrer' }, r.title))))));
  }
  const line = ctx.modelLine;
  if (!line) return;
  const models = ctx.config && ctx.config.models;
  const list = line.querySelector('ul');
  if (!models || !list) { line.hidden = true; return; }
  clear(list);
  for (const row of modelRows(models)) list.appendChild(el('li', {}, `${row.label}: ${row.model}`));
  line.hidden = false;
}
