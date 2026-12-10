// S9: decision log. Append-only, so there are no edit or delete controls anywhere.
import { el } from '../lib/dom.js';
import { loadLog, loadOutputs } from '../data.js';
import { decisionTypeLabel, newestBy, pluralize, budgetBandLabel, TRIP_SHAPE_LABELS } from '../lib/format.js';
import { formatDate, formatMonthWindow } from '../lib/dates.js';
import { userLocale, priceBlock } from '../components/price.js';
import { mountView } from '../components/view-kit.js';

const RULE_TEXT = {
  majority: 'Approved by majority',
  organizer_call: "Organizer's call",
  organizer_after_deadline: 'Decided by organizer after decide-by date',
  skipped: 'Skipped',
};

export function render(root, ctx) {
  const locale = userLocale();
  const sample = ctx.demo ? ' (sample date)' : '';

  async function load() {
    const sc = await ctx.scope();
    const [entries, outputs] = await Promise.all([
      loadLog(ctx.tripId),
      loadOutputs(ctx.tripId, { kind: 'facilitator_table' }).catch(() => []),
    ]);
    return { ...sc, entries, outputs };
  }

  function when(entry) {
    const day = String(entry.created_at).slice(0, 10);
    return el('time', { datetime: entry.created_at }, `${formatDate(day, locale)}${sample}`);
  }

  function agentNotes(d, entry) {
    if (!entry.decision_id) return null;
    const tables = newestBy(d.outputs.filter((o) => o.decision_id === entry.decision_id), (o) => o.round)
      .sort((a, b) => a.round - b.round);
    const notes = tables.map((t) => t.output).filter((o) => o && (o.recommendationText || o.message));
    if (!notes.length) return null;
    return el('details', {}, el('summary', {}, 'What the agents said'),
      notes.map((o) => el('div', {},
        el('p', { class: 'small muted' }, `Round ${o.round}: ${o.label || ''}`),
        el('p', {}, o.recommendationText || o.message))));
  }

  function charterEntry(d, e) {
    const c = e.entry || {};
    return el('article', { class: 'card', 'aria-labelledby': `log-${e.id}` },
      el('h2', { id: `log-${e.id}` }, 'Charter'),
      el('p', {}, el('span', { class: 'badge success' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '✓'), 'Locked'), ' ', when(e)),
      el('dl', {},
        el('dt', {}, 'Shape'), el('dd', {}, c.title || ''),
        c.tripShape ? el('dt', {}, 'Style') : null, c.tripShape ? el('dd', {}, TRIP_SHAPE_LABELS[c.tripShape] || c.tripShape) : null,
        c.window ? el('dt', {}, 'Time window') : null, c.window ? el('dd', {}, formatMonthWindow(c.window.startMonth, c.window.endMonth, locale)) : null,
        c.budgetBand ? el('dt', {}, 'Budget band') : null, c.budgetBand ? el('dd', {}, budgetBandLabel(c.budgetBand)) : null,
        el('dt', {}, 'Commitment deadline'), el('dd', {}, `${c.commitmentDeadline ? formatDate(c.commitmentDeadline, locale) : ''}${sample}`)),
      (c.votes || []).length ? el('div', {}, el('h3', {}, 'Votes'),
        el('ul', {}, c.votes.map((v) => el('li', {}, `${v.title}: ${v.approvals} ${pluralize(v.approvals, 'approval', 'approvals')} (${(v.approvedBy || []).join(', ') || 'no one'})`)))) : null);
  }

  function decisionEntry(d, e) {
    const c = e.entry || {};
    const label = c.title || decisionTypeLabel(c.type);
    const skipped = e.kind === 'decision_skipped';
    const chosen = c.chosenOption;
    return el('article', { class: 'card', 'aria-labelledby': `log-${e.id}` },
      el('h2', { id: `log-${e.id}` }, label),
      el('p', {},
        el('span', { class: `badge ${skipped ? '' : 'success'}` }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, skipped ? '–' : '✓'), skipped ? 'Skipped' : 'Approved'),
        ' ', when(e), RULE_TEXT[c.closedRule] ? ` · ${RULE_TEXT[c.closedRule]}` : ''),
      chosen ? el('div', {}, el('p', {}, `Chosen: Option ${chosen.label}, ${chosen.title}`), priceBlock(chosen, { rates: null })) : null,
      c.votes ? el('p', {}, `Votes: ${c.votes.approve} approve, ${c.votes.veto} veto`) : null,
      (c.vetoes || []).map((v) => el('p', {}, `Vetoed by ${v.displayName}: ${v.reason}`, v.round ? ` (round ${v.round})` : '')),
      (c.compromises || []).length ? el('div', {}, el('h3', {}, 'Compromises'),
        el('ul', {}, c.compromises.map((x) => el('li', {}, `${x.displayName} gave way on ${x.onWhat}`)))) : null,
      agentNotes(d, e));
  }

  function simpleEntry(d, e) {
    const c = e.entry || {};
    if (e.kind === 'round_vetoed') {
      return el('article', { class: 'card', 'aria-labelledby': `log-${e.id}` },
        el('h2', { id: `log-${e.id}` }, `Round ${c.round || ''} was vetoed`),
        el('p', {}, when(e)),
        (c.vetoes || []).map((v) => el('p', {}, `Vetoed by ${v.displayName}: ${v.reason}`)));
    }
    return el('article', { class: 'card', 'aria-labelledby': `log-${e.id}` },
      el('h2', { id: `log-${e.id}` }, 'Trip dates are outside the chosen window'),
      el('p', {}, when(e)),
      c.startDate ? el('p', {}, `${formatDate(c.startDate, locale)} to ${formatDate(c.endDate, locale)}${sample}`) : null);
  }

  function build(d, api) {
    const out = el('div', {},
      el('div', { class: 'row between' }, el('h1', { id: 'page-title', tabindex: '-1' }, 'Decision log'), api.refreshBar()),
      el('p', { class: 'muted' }, "Newest first. Entries can't be edited or deleted."));
    if (!d.entries.length) {
      out.appendChild(el('div', { class: 'card' }, el('p', {}, 'Nothing decided yet. Entries appear here as the group decides.')));
      return out;
    }
    for (const e of d.entries) {
      if (e.kind === 'charter_locked') out.appendChild(charterEntry(d, e));
      else if (e.kind === 'decision_approved' || e.kind === 'decision_skipped') out.appendChild(decisionEntry(d, e));
      else out.appendChild(simpleEntry(d, e));
    }
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips', auto: true });
  return view.dispose;
}
