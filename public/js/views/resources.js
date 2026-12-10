// S12: every link the project relies on, from one array (lib/resources.js).
import { el } from '../lib/dom.js';
import { groupResources } from '../lib/resources.js';

export function render(root, ctx = {}) {
  for (const { group, items } of groupResources()) {
    const headingId = `res-${group.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    root.appendChild(el('section', { 'aria-labelledby': headingId },
      el('h2', { id: headingId }, group),
      el('ul', {}, items.map((r) => el('li', {}, el('a', { href: r.url, rel: 'noopener noreferrer' }, r.title))))));
  }
  const line = ctx.modelLine;
  const model = ctx.config && ctx.config.model;
  if (line && model) {
    line.textContent = `Model in use: ${model}`;
    line.hidden = false;
  } else if (line) {
    line.hidden = true;
  }
}
