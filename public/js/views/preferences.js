// S6: my preferences (charter form) with the private budget ceiling. In the demo: read-only summary, no ceiling numbers.
import { el } from '../lib/dom.js';
import { loadAnswers, loadMyCeiling, saveMyAnswers, saveMyCeiling, loadOutputs } from '../data.js';
import { validAnswers, validCeiling } from '../lib/validate.js';
import { BUDGET_BANDS, VIBES } from '../lib/constants.js';
import { budgetBandLabel, parseLines, VIBE_LABELS, TRIP_SHAPE_LABELS } from '../lib/format.js';
import { monthName, formatMonthWindow } from '../lib/dates.js';
import { userLocale } from '../components/price.js';
import { mountView, markDirty, field, errorSummary } from '../components/view-kit.js';
import { announce } from '../page.js';

const FIELD_ID = {
  trip_shape: 'f-shape', window_start_month: 'f-from', window_end_month: 'f-to', length_min_days: 'f-min', length_max_days: 'f-max',
  budget_band: 'f-band', vibes: 'f-vibes', non_negotiables: 'f-nn', ceiling: 'f-ceiling',
};

function messageFor(fieldName, code) {
  switch (fieldName) {
    case 'trip_shape': return 'Choose a trip shape.';
    case 'window_start_month':
    case 'window_end_month': return 'Choose a start and end month.';
    case 'length_min_days':
      return code === 'min_over_max' ? "Shortest trip can't be longer than the longest." : 'Enter whole days, 1 to 60.';
    case 'length_max_days': return 'Enter whole days, 1 to 60.';
    case 'budget_band': return 'Choose a budget band.';
    case 'vibes': return 'Pick at least one vibe or write your own.';
    case 'vibe_note': return 'Keep the note to 200 characters or fewer.';
    case 'non_negotiables': return "Add at least one non-negotiable, or write 'None'.";
    case 'ceiling': return 'Budget ceiling must be a whole number above 0.';
    default: return 'Check this field.';
  }
}

export function render(root, ctx) {
  const locale = userLocale();

  async function load() {
    const sc = await ctx.scope();
    const answers = await loadAnswers(ctx.tripId);
    if (ctx.demo) return { ...sc, answers };
    const mine = answers.find((a) => a.member_id === sc.me.id) || null;
    const [ceiling, advocates] = await Promise.all([
      loadMyCeiling(sc.me.id),
      loadOutputs(ctx.tripId, { kind: 'advocate_argument' }).catch(() => []),
    ]);
    return { ...sc, answers, mine, ceiling, advocates };
  }

  function demoView(d) {
    const out = el('div', {}, el('h1', { id: 'page-title', tabindex: '-1' }, 'Preferences'),
      el('p', {}, 'What each sample traveler told the group. Everything except the budget ceiling is shared.'));
    out.appendChild(el('section', { class: 'card private' },
      el('h2', {}, 'Budget ceilings stay private'),
      el('p', {}, "In a real trip, each traveler's ceiling is private. Agents use it to filter options. The group only sees 'fits everyone' or 'over at least one traveler's budget'.")));
    for (const m of d.activeMembers) {
      const a = d.answers.find((x) => x.member_id === m.id);
      out.appendChild(el('section', { class: 'card', 'aria-labelledby': `p-${m.id}` },
        el('h2', { id: `p-${m.id}` }, m.display_name),
        a ? summaryList(a) : el('p', { class: 'muted' }, 'No answers yet.'),
        el('p', {}, el('strong', {}, 'Budget ceiling: '), 'Hidden from other travelers')));
    }
    return out;
  }

  function summaryList(a) {
    return el('dl', {},
      el('dt', {}, 'Trip shape'), el('dd', {}, TRIP_SHAPE_LABELS[a.trip_shape] || a.trip_shape),
      el('dt', {}, 'Time of year'), el('dd', {}, formatMonthWindow(a.window_start_month, a.window_end_month, locale)),
      el('dt', {}, 'Trip length'), el('dd', {}, `${a.length_min_days} to ${a.length_max_days} days`),
      el('dt', {}, 'Budget band'), el('dd', {}, budgetBandLabel(a.budget_band)),
      el('dt', {}, 'Vibe'), el('dd', {}, [...(a.vibes || []).map((v) => VIBE_LABELS[v] || v), a.vibe_note].filter(Boolean).join(', ') || 'None'),
      el('dt', {}, 'Non-negotiables'), el('dd', {}, (a.non_negotiables || []).join('; ')));
  }

  function build(d, api) {
    if (ctx.demo) return demoView(d);
    const locked = d.trip.charter_status === 'locked';
    const a = d.mine || {};
    const staleAdvocate = d.mine && d.advocates.some((o) => o.member_id === d.me.id && String(o.created_at) < String(a.updated_at));

    const out = el('div', {}, el('h1', { id: 'page-title', tabindex: '-1' }, 'My preferences'));
    if (locked) {
      out.appendChild(el('p', { class: 'banner' }, "The charter is locked. Preferences can't be changed."));
      if (d.mine) out.appendChild(el('section', { class: 'card' }, el('h2', {}, 'Your answers'), summaryList(a)));
      out.appendChild(el('section', { class: 'card private', 'aria-labelledby': 'ceil-h' },
        el('h2', { id: 'ceil-h' }, 'Your budget ceiling'),
        el('p', {}, d.ceiling == null ? 'No ceiling given. The agents will assume you have no limit. Only you see this note.' : `US$${Number(d.ceiling).toLocaleString(locale)} per person, whole trip.`),
        privacyTag()));
      return out;
    }

    out.appendChild(el('p', {}, 'Tell the group what you want. Your answers, except the budget ceiling, are shared with everyone on the trip.'));
    const summaryHolder = el('div', { id: 'summary-holder' });
    const statusP = el('p', { id: 'save-status', class: 'banner success', role: 'status', hidden: true });
    const saveError = el('p', { id: 'save-error', class: 'error-text', role: 'alert', hidden: true });

    // controls
    const radio = (name, value, label, checked, id) => el('label', { class: 'choice', for: id },
      el('input', { type: 'radio', name, value, id, checked }), label);
    const shapeSet = el('fieldset', { id: 'f-shape-set' }, el('legend', {}, 'Trip shape'),
      radio('trip_shape', 'one_base', TRIP_SHAPE_LABELS.one_base, a.trip_shape === 'one_base', 'f-shape'),
      radio('trip_shape', 'multi_city', TRIP_SHAPE_LABELS.multi_city, a.trip_shape === 'multi_city', 'f-shape-multi'));

    const monthSelect = (id, value) => {
      const s = el('select', { id, name: id },
        el('option', { value: '' }, 'Choose'),
        Array.from({ length: 12 }, (_, i) => el('option', { value: String(i + 1), selected: value === i + 1 }, monthName(i + 1, locale))));
      return s;
    };
    const from = monthSelect('f-from', a.window_start_month);
    const to = monthSelect('f-to', a.window_end_month);
    const windowSet = el('fieldset', {}, el('legend', {}, 'When could you go?'),
      el('div', { class: 'inline-fields' },
        el('div', { class: 'field' }, el('label', { for: 'f-from' }, 'From month'), from),
        el('div', { class: 'field' }, el('label', { for: 'f-to' }, 'To month'), to)));

    const numInput = (id, value) => el('input', { type: 'text', inputmode: 'numeric', id, name: id, autocomplete: 'off', value: value ?? '' });
    const minI = numInput('f-min', a.length_min_days);
    const maxI = numInput('f-max', a.length_max_days);
    const lengthSet = el('fieldset', {}, el('legend', {}, 'How long?'),
      el('div', { class: 'inline-fields' },
        el('div', { class: 'field' }, el('label', { for: 'f-min' }, 'Shortest (days)'), minI),
        el('div', { class: 'field' }, el('label', { for: 'f-max' }, 'Longest (days)'), maxI)));

    const bandSet = el('fieldset', { id: 'f-band-set' }, el('legend', {}, 'Budget band'),
      el('div', { class: 'choice-grid' }, BUDGET_BANDS.map((b, i) =>
        radio('budget_band', b.code, budgetBandLabel(b.code), a.budget_band === b.code, i === 0 ? 'f-band' : `f-band-${b.code}`))),
      el('p', { class: 'help' }, 'The group sees this band. It is a rough range, not your exact limit.'));

    const vibeBoxes = VIBES.map((v, i) => el('label', { class: 'choice', for: i === 0 ? 'f-vibes' : `f-vibe-${v}` },
      el('input', { type: 'checkbox', name: 'vibes', value: v, id: i === 0 ? 'f-vibes' : `f-vibe-${v}`, checked: (a.vibes || []).includes(v) }), VIBE_LABELS[v]));
    const noteI = el('input', { type: 'text', id: 'f-note', name: 'vibe_note', autocomplete: 'off', value: a.vibe_note || '' });
    const vibeSet = el('fieldset', {}, el('legend', {}, 'Vibe'),
      el('div', { class: 'choice-grid' }, vibeBoxes),
      el('div', { class: 'field' }, el('label', { for: 'f-note' }, 'Anything else?'), noteI));

    const nn = el('textarea', { id: 'f-nn', name: 'non_negotiables', rows: '4', 'aria-describedby': 'nn-help' }, (a.non_negotiables || []).join('\n'));
    const nnField = el('div', { class: 'field' }, el('label', { for: 'f-nn' }, 'Non-negotiables'), nn,
      el('p', { class: 'help', id: 'nn-help' }, 'Things that must be true for you to go. One per line. Example: Needs step-free access.'));

    const ceil = el('input', { type: 'text', inputmode: 'numeric', id: 'f-ceiling', name: 'ceiling', autocomplete: 'off', value: d.ceiling ?? '', 'aria-describedby': 'ceil-private ceil-help ceil-guess ceil-empty' });
    const ceilEmpty = el('p', { class: 'help', id: 'ceil-empty', hidden: ceil.value !== '' }, 'No ceiling given. The agents will assume you have no limit. Only you see this note.');
    ceil.addEventListener('input', () => { ceilEmpty.hidden = ceil.value.trim() !== ''; });
    const ceilCard = el('section', { class: 'card private', 'aria-labelledby': 'ceil-h' },
      el('h2', { id: 'ceil-h' }, 'Your budget ceiling'),
      el('div', { class: 'field' },
        el('label', { for: 'f-ceiling' }, 'Your budget ceiling (US$, per person, whole trip)'),
        el('div', { class: 'row' }, el('span', { 'aria-hidden': 'true' }, 'US$'), ceil),
        privacyTag('ceil-private'),
        el('p', { class: 'help', id: 'ceil-help' }, "Other travelers will never see this number. The agents use it to drop options that cost too much for anyone. The group only hears 'over at least one traveler's budget'."),
        el('p', { class: 'help', id: 'ceil-guess' }, 'In small groups, others may be able to guess roughly whether an option fits your budget from what gets filtered out.'),
        ceilEmpty));

    const saveBtn = el('button', { type: 'submit', class: 'btn', id: 'save-btn' }, 'Save my preferences');
    const form = el('form', { novalidate: 'true', autocomplete: 'off' },
      summaryHolder, shapeSet, windowSet, lengthSet, bandSet, vibeSet, nnField, ceilCard, saveError, saveBtn);
    markDirty(form);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const vibes = [...form.querySelectorAll('input[name="vibes"]:checked')].map((i) => i.value);
      const toInt = (v) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
      const row = {
        member_id: d.me.id,
        trip_id: ctx.tripId,
        trip_shape: (form.querySelector('input[name="trip_shape"]:checked') || {}).value || null,
        window_start_month: from.value ? Number(from.value) : null,
        window_end_month: to.value ? Number(to.value) : null,
        length_min_days: toInt(minI.value),
        length_max_days: toInt(maxI.value),
        budget_band: (form.querySelector('input[name="budget_band"]:checked') || {}).value || null,
        vibes,
        vibe_note: noteI.value.trim() || null,
        non_negotiables: parseLines(nn.value, 10),
      };
      const errs = [];
      const result = validAnswers(row);
      const seen = new Set();
      for (const [name, code] of Object.entries(result.errors || {})) {
        if (!FIELD_ID[name] && name !== 'vibe_note') continue;
        seen.add(name);
        errs.push({ id: FIELD_ID[name] || 'f-note', name, message: messageFor(name, code) });
      }
      if (!vibes.length && !row.vibe_note && !seen.has('vibes')) errs.push({ id: 'f-vibes', name: 'vibes', message: messageFor('vibes') });
      const ceilCheck = validCeiling(ceil.value.trim().replace(/,/g, ''));
      if (!ceilCheck.ok) errs.push({ id: 'f-ceiling', name: 'ceiling', message: messageFor('ceiling') });

      for (const n of form.querySelectorAll('[aria-invalid]')) n.removeAttribute('aria-invalid');
      for (const e of errs) {
        const target = document.getElementById(e.id);
        if (target) target.setAttribute('aria-invalid', 'true');
      }
      summaryHolder.replaceChildren();
      saveError.hidden = true;
      statusP.hidden = true;
      if (errs.length) {
        const box = errorSummary(errs);
        summaryHolder.appendChild(box);
        box.focus();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        await saveMyAnswers(row);
        await saveMyCeiling({ memberId: d.me.id, tripId: ctx.tripId, budgetCeilingUsd: ceilCheck.value });
        delete form.dataset.dirty;
        announce('Saved.');
        saveError.hidden = true;
        statusP.textContent = d.advocates.some((o) => o.member_id === d.me.id)
          ? "Saved. Your advocate's argument is now out of date. The organizer can re-run it."
          : 'Saved.';
        statusP.hidden = false;
      } catch {
        saveError.textContent = "Error: We couldn't save. Your answers are still here. Try again.";
        saveError.hidden = false;
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save my preferences';
      }
    });

    if (staleAdvocate) out.appendChild(el('p', { class: 'banner warning' }, "Your advocate's argument is now out of date. The organizer can re-run it."));
    out.appendChild(form);
    out.appendChild(statusP);
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips', auto: ctx.demo });
  return view.dispose;
}

function privacyTag(id) {
  return el('p', { class: 'privacy-tag', ...(id ? { id } : {}) },
    el('span', { class: 'glyph', 'aria-hidden': 'true' }, '🔒'),
    'Only you and the trip agents can see this.');
}
