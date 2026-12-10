// S8 (home): decision queue, setup, current decision. Read-only in the demo.
import { el } from '../lib/dom.js';
import { loadDecisions } from '../data.js';
import { tripAction, agentTask } from '../api.js';
import {
  decisionTypeLabel, decisionBadge, isDecisionOverdue, isActiveStatus, isClosedStatus, sortDecisions, DEFAULT_WHY,
  DECISION_TYPE_LABELS, friendlyError,
} from '../lib/format.js';
import { formatDate, todayUTC, daysBetween, datesOutsideWindow, hoursLeft, isIsoDate } from '../lib/dates.js';
import { DECISION_TYPES } from '../lib/constants.js';
import { userLocale } from '../components/price.js';
import { confirmDialog } from '../components/dialog.js';
import { mountView } from '../components/view-kit.js';
import { announce } from '../page.js';
import { navigate } from '../router.js';

export function render(root, ctx) {
  const locale = userLocale();
  const ui = { error: '', setupBusy: false, warnOutside: false };
  const sample = ctx.demo ? ' (sample date)' : '';
  const dateText = (d) => `${formatDate(d, locale)}${sample}`;

  async function load() {
    const sc = await ctx.scope();
    const decisions = sortDecisions(await loadDecisions(ctx.tripId));
    return { ...sc, decisions };
  }

  async function op(api, fn, ok) {
    api.pause();
    ui.error = '';
    try {
      const res = await fn();
      if (ok) announce(ok);
      return res || true;
    } catch (err) {
      ui.error = friendlyError(err);
      announce(ui.error);
      return null;
    } finally {
      api.resume();
      await api.refresh({ quiet: true });
      api.repaint();
    }
  }

  function badge(d, decision) {
    const b = decisionBadge(decision, { suppressOverdue: ctx.demo, isActive: isActiveStatus(decision.status) });
    return el('span', { class: `badge ${b.tone}` }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, b.glyph), b.label);
  }

  function urgentBadge(decision) {
    return decision.urgent && !isClosedStatus(decision.status)
      ? el('span', { class: 'badge warning' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '⚠'), 'Urgent') : null;
  }

  function setupForm(d, api) {
    const start = el('input', { type: 'date', id: 'trip-start', min: todayUTC(), required: true });
    const end = el('input', { type: 'date', id: 'trip-end', min: todayUTC(), required: true });
    const opens = el('input', { type: 'date', id: 'booking-opens', 'aria-describedby': 'opens-help' });
    const opensField = el('div', { class: 'field', hidden: true },
      el('label', { for: 'booking-opens' }, 'Booking opens on (optional)'), opens,
      el('p', { class: 'help', id: 'opens-help' }, 'If you know the date reservations open, we use it for the decide-by date.'));
    const boxes = DECISION_TYPES.map((t) => el('label', { class: 'choice', for: `type-${t}` },
      el('input', { type: 'checkbox', id: `type-${t}`, value: t, checked: t === 'international_flight' }), DECISION_TYPE_LABELS[t]));
    const err = el('p', { class: 'error-text', id: 'setup-error', role: 'alert', hidden: true });
    const warn = el('div', { class: 'banner warning', id: 'outside-warning', hidden: true },
      el('div', {}, el('p', {}, 'These dates are outside the time-of-year window the group chose. You can still save.'),
        el('button', { type: 'button', class: 'btn secondary', id: 'save-anyway' }, 'Save anyway')));
    const submit = el('button', { type: 'submit', class: 'btn', id: 'setup-btn' }, 'Set up decisions');
    const form = el('form', { novalidate: 'true' },
      el('div', { class: 'inline-fields' },
        el('div', { class: 'field' }, el('label', { for: 'trip-start' }, 'Trip start date'), start),
        el('div', { class: 'field' }, el('label', { for: 'trip-end' }, 'Trip end date'), end)),
      el('fieldset', {}, el('legend', {}, 'Which decisions do we need?'), el('div', { class: 'choice-grid' }, boxes)),
      opensField, warn, err, submit);
    form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
    form.querySelector('#type-limited_inventory_stay').addEventListener('change', (e) => { opensField.hidden = !e.target.checked; });

    async function save() {
      const types = DECISION_TYPES.filter((t) => form.querySelector(`#type-${t}`).checked);
      const fail = (msg, node) => { err.textContent = `Error: ${msg}`; err.hidden = false; if (node) node.focus(); };
      err.hidden = true;
      if (!isIsoDate(start.value) || start.value < todayUTC()) return fail('Pick a start date that is today or later.', start);
      if (!isIsoDate(end.value) || end.value < start.value) return fail('The end date must be on or after the start date.', end);
      if (daysBetween(start.value, end.value) > 60) return fail('Trips can be up to 60 days long.', end);
      if (!types.length) return fail('Pick at least one decision.', form.querySelector('input[type="checkbox"]'));
      const body = { tripId: ctx.tripId, startDate: start.value, endDate: end.value, types };
      if (types.includes('limited_inventory_stay') && opens.value) body.bookingOpensOn = opens.value;
      submit.disabled = true;
      submit.textContent = 'Setting up...';
      submit.setAttribute('aria-busy', 'true');
      api.pause();
      try {
        await tripAction('setup_decisions', body);
        announce('Decisions set up. Asking the researcher why...');
        await agentTask('researcher_why', { tripId: ctx.tripId }).catch(() => {}); // failure is fine: default text shows
        announce('Decisions are ready.');
      } catch (e) {
        submit.disabled = false;
        submit.textContent = 'Set up decisions';
        submit.removeAttribute('aria-busy');
        fail(friendlyError(e, "We couldn't set up the decisions. Try again."));
        api.resume();
        return;
      }
      api.resume();
      await api.refresh({ quiet: true });
      api.repaint();
    }

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const charter = d.trip.charter;
      if (charter && charter.window && datesOutsideWindow(start.value, end.value, charter.window)) {
        warn.hidden = false;
        warn.querySelector('button').focus();
        return;
      }
      save();
    });
    warn.querySelector('button').addEventListener('click', () => { warn.hidden = true; save(); });
    return form;
  }

  function queueTable(d, api) {
    const firstQueued = d.decisions.find((x) => x.status === 'queued');
    const noneActive = !d.decisions.some((x) => isActiveStatus(x.status));
    const canAct = d.isOrganizer && !ctx.readOnly;
    return el('div', { class: 'table-scroll' }, el('table', {},
      el('caption', { class: 'visually-hidden' }, 'Decision queue in priority order'),
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, '#'), el('th', { scope: 'col' }, 'Decision'), el('th', { scope: 'col' }, 'Decide by'), el('th', { scope: 'col' }, 'Status'),
        canAct ? el('th', { scope: 'col' }, el('span', { class: 'visually-hidden' }, 'Actions')) : null)),
      el('tbody', {}, d.decisions.map((x) => el('tr', {},
        el('td', {}, String(x.priority)),
        el('th', { scope: 'row' }, el('a', { href: ctx.link('board', x.id) }, x.title || decisionTypeLabel(x.type))),
        el('td', {}, dateText(x.decide_by)),
        el('td', {}, badge(d, x), ' ', urgentBadge(x)),
        canAct ? el('td', {},
          x === firstQueued && noneActive ? el('button', {
            type: 'button', class: 'btn small', id: `start-${x.id}`,
            onclick: async () => {
              const ok = await op(api, () => tripAction('start_decision', { decisionId: x.id }), 'Decision started.');
              if (ok && !ui.error) navigate(ctx.link('board', x.id));
            },
          }, 'Start') : null,
          !isClosedStatus(x.status) ? el('button', {
            type: 'button', class: 'btn secondary small', id: `skip-${x.id}`,
            onclick: async () => {
              const yes = await confirmDialog({ title: 'Skip this decision?', body: 'It will be logged as skipped.', confirmLabel: 'Skip decision', cancelLabel: 'Keep it' });
              if (yes) await op(api, () => tripAction('skip_decision', { decisionId: x.id }), 'Decision skipped.');
            },
          }, 'Skip decision') : null) : null)))));
  }

  function build(d, api) {
    const out = el('div', {}, el('div', { class: 'row between' }, el('h1', { id: 'page-title', tabindex: '-1' }, 'Decision board'), api.refreshBar()));
    if (ui.error) out.appendChild(el('p', { class: 'error-text', role: 'alert' }, `Error: ${ui.error}`));
    if (d.trip.charter_status !== 'locked') {
      out.appendChild(el('div', { class: 'card' }, el('h2', {}, 'The board opens when the charter is locked.'), el('a', { class: 'btn', href: ctx.link('charter') }, 'Go to the charter')));
      return out;
    }
    if (!d.decisions.length) {
      const card = el('section', { class: 'card', 'aria-labelledby': 'empty-h' }, el('h2', { id: 'empty-h' }, 'No decisions set up yet.'));
      if (d.isOrganizer && !ctx.readOnly) { card.appendChild(el('h3', {}, 'Set up decisions')); card.appendChild(setupForm(d, api)); }
      else if (ctx.readOnly) card.appendChild(el('p', { class: 'muted' }, 'Demo is read-only.'));
      else card.appendChild(el('p', {}, 'The organizer will set up the decisions.'));
      out.appendChild(card);
      return out;
    }
    const now = new Date();
    if (!ctx.demo) {
      for (const x of d.decisions.filter((y) => isDecisionOverdue(y, now))) {
        out.appendChild(el('p', { class: 'banner warning', role: 'status' },
          el('span', { class: 'glyph', 'aria-hidden': 'true' }, '⚠'),
          `${x.title || decisionTypeLabel(x.type)}: Overdue: organizer decides. The decide-by date (${formatDate(x.decide_by, locale)}) has passed. Nothing is approved automatically.`));
      }
    }
    const current = d.decisions.find((x) => isActiveStatus(x.status));
    const open = d.decisions.filter((x) => !isClosedStatus(x.status));
    if (!open.length) out.appendChild(el('p', { class: 'banner success' }, 'Every decision is made. Time to book!'));

    if (current) {
      out.appendChild(el('section', { class: 'card', 'aria-labelledby': 'cur-h' },
        el('h2', { id: 'cur-h' }, 'Current decision'),
        el('h3', {}, current.title || decisionTypeLabel(current.type)),
        el('p', {}, badge(d, current), ' ', urgentBadge(current), ' ', el('span', {}, `Decide by ${dateText(current.decide_by)}`)),
        current.urgent && current.voting_ends_at && !ctx.demo
          ? el('p', { class: 'muted' }, `Urgent. ${hoursLeft(current.voting_ends_at)} hours left to decide.`) : null,
        el('p', {}, el('strong', {}, 'Why now: '), current.why || DEFAULT_WHY),
        el('p', { class: 'muted small' }, 'Typical window, not a guarantee. ', el('a', { href: 'resources.html' }, 'See sources')),
        el('a', { class: 'btn', href: ctx.link('board', current.id) }, 'Open decision')));
    } else if (open.length) {
      out.appendChild(el('section', { class: 'card' }, el('h2', {}, 'Current decision'),
        el('p', {}, d.isOrganizer && !ctx.readOnly ? 'No decision is active. Start the next one from the queue.' : 'No decision is active yet. The organizer starts the next one.')));
    }
    out.appendChild(el('section', { class: 'card', 'aria-labelledby': 'queue-h' },
      el('h2', { id: 'queue-h' }, 'Queue (priority order)'), queueTable(d, api),
      el('ul', { class: 'plain-list small muted' }, d.decisions.filter((x) => x.urgent && x.status === 'queued')
        .map((x) => el('li', {}, `${x.title || decisionTypeLabel(x.type)}: Urgent. Decide within 48 hours of starting.`)))));
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips', auto: true });
  return view.dispose;
}
