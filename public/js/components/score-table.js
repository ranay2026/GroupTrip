// The fairness screen: options are columns, travelers are rows. Desktop table plus stacked cards under 480 px.
import { el } from '../lib/dom.js';
import { filterReasonTexts } from '../lib/format.js';
import { priceParts, disclosureNode } from './price.js';

export const RECOMMENDATION_LABEL = 'Recommendation. Humans decide.';

function recommendedBadge() {
  return el('span', { class: 'badge info' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '★'), 'Recommended');
}

/**
 * output = saved facilitator_table output (contract 7.4).
 * options = option rows for the round (to show prices). rates optional.
 */
export function scoreTable(output, { options = [], rates = null } = {}) {
  const byId = new Map(options.map((o) => [o.id, o]));
  const cols = output.columns || [];
  const rows = output.rows || [];
  const memberNames = new Map(rows.map((r) => [r.memberId, r.displayName]));
  const rec = output.recommendedOptionId;

  const prices = new Map();
  const disclosures = new Set();
  for (const c of cols) {
    const o = byId.get(c.optionId);
    if (!o) continue;
    const p = priceParts(o, { rates, showBasis: true });
    prices.set(c.optionId, p);
    if (p.disclosure) disclosures.add(p.disclosure);
  }
  const priceNode = (id) => (prices.has(id) ? prices.get(id).node.cloneNode(true) : '');
  const gaveWay = (id) => ((output.gaveWay && output.gaveWay[id]) || []).map((m) => memberNames.get(m) || 'Someone').join(', ') || 'No one';
  const whyList = (row, id) => {
    const reasons = row.reasons && row.reasons[id];
    return reasons && reasons.length
      ? el('details', {}, el('summary', {}, 'Why'), el('ul', {}, reasons.map((r) => el('li', {}, r))))
      : null;
  };

  const wide = el('div', { class: 'score-wide table-scroll', role: 'region', 'aria-label': 'Score table, scrolls sideways', tabindex: '0' },
    el('table', { class: 'score-table' },
      el('caption', {}, 'Scores out of 10 (higher is a better fit)'),
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, 'Traveler'),
        cols.map((c) => el('th', { scope: 'col', class: c.optionId === rec ? 'recommended' : '' },
          `${c.label}: ${c.title}`, c.optionId === rec ? el('div', {}, recommendedBadge()) : null)))),
      el('tbody', {},
        rows.map((r) => el('tr', {},
          el('th', { scope: 'row' }, r.displayName),
          cols.map((c) => el('td', { class: 'num' },
            r.scores && r.scores[c.optionId] !== undefined ? String(r.scores[c.optionId]) : '',
            whyList(r, c.optionId))))),
        el('tr', { class: 'total' }, el('th', { scope: 'row' }, 'Total'), cols.map((c) => el('td', { class: 'num' }, String(output.totals?.[c.optionId] ?? '')))),
        el('tr', {}, el('th', { scope: 'row' }, 'Gave way'), cols.map((c) => el('td', {}, gaveWay(c.optionId)))),
        el('tr', {}, el('th', { scope: 'row' }, 'Price'), cols.map((c) => el('td', {}, priceNode(c.optionId)))),
        el('tr', {}, el('th', { scope: 'row' }, 'Fits everyone'), cols.map(() => el('td', { class: 'num' }, 'Yes'))))));

  const stack = el('div', { class: 'score-stack' },
    cols.map((c) => el('section', { class: `score-card${c.optionId === rec ? ' recommended' : ''}`, 'aria-label': `Option ${c.label}` },
      el('h4', {}, `${c.label}: ${c.title}`, ' ', c.optionId === rec ? recommendedBadge() : null),
      el('dl', {},
        rows.flatMap((r) => [el('dt', {}, r.displayName), el('dd', {}, r.scores && r.scores[c.optionId] !== undefined ? String(r.scores[c.optionId]) : '')]),
        el('dt', {}, 'Total'), el('dd', {}, String(output.totals?.[c.optionId] ?? '')),
        el('dt', {}, 'Gave way'), el('dd', {}, gaveWay(c.optionId)),
        el('dt', {}, 'Price'), el('dd', {}, priceNode(c.optionId)),
        el('dt', {}, 'Fits everyone'), el('dd', {}, 'Yes')),
      rows.map((r) => {
        const w = whyList(r, c.optionId);
        return w ? el('div', {}, el('strong', {}, `${r.displayName}: `), w) : null;
      }))));

  const filtered = (output.filtered || []);
  return el('div', {},
    el('p', {}, el('strong', {}, output.label || RECOMMENDATION_LABEL)),
    output.closeCall ? el('p', { class: 'muted' }, 'Scores were close. The recommendation favors the person who has given way most so far.') : null,
    wide, stack,
    [...disclosures].map((d) => disclosureNode(d)),
    output.recommendationText ? el('p', {}, output.recommendationText) : null,
    filtered.length ? el('p', { class: 'muted small' }, `${filtered.length} ${filtered.length === 1 ? 'option was' : 'options were'} filtered out before scoring.`) : null);
}

/** "Filtered out" section content with the generic reasons only. */
export function filteredList(options) {
  return el('ul', { class: 'plain-list' }, options.map((o) => el('li', {},
    el('strong', {}, `Option ${o.label}: ${o.title}`), ' ',
    filterReasonTexts(o.filter_reasons).join('. ') || 'Filtered out')));
}
