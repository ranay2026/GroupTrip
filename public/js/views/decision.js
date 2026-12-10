// S8 (one decision): options, filtered, weather, compare run, score table, compromises, approve/veto, organizer's call.
import { el, safeLink, safeUrl } from '../lib/dom.js';
import {
  loadDecisions, loadOptions, loadOutputs, loadDecisionVotes, loadTallies, loadCompromises,
} from '../data.js';
import { tripAction, agentTask, weatherAction, getFx } from '../api.js';
import {
  decisionTypeLabel, decisionBadge, isDecisionOverdue, isActiveStatus, isClosedStatus, DEFAULT_WHY, newestBy,
  tallyCompromises, pluralize, friendlyError, counter,
} from '../lib/format.js';
import { formatDate } from '../lib/dates.js';
import { validAmount, validText, validVetoReason } from '../lib/validate.js';
import { LIMITS } from '../lib/limits.js';
import { userLocale, priceBlock } from '../components/price.js';
import { scoreTable, filteredList } from '../components/score-table.js';
import { weatherCard } from '../components/weather-card.js';
import { stepsView } from '../components/progress-list.js';
import { confirmDialog, openDialog } from '../components/dialog.js';
import { mountView } from '../components/view-kit.js';
import { announce } from '../page.js';

const FALLBACK_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'MXN'];
const CLOSED_RULE_TEXT = {
  majority: 'Approved by majority.',
  organizer_call: "Organizer's call.",
  organizer_after_deadline: 'Decided by organizer after decide-by date.',
  skipped: 'Skipped.',
};

export function render(root, ctx) {
  const locale = userLocale();
  const decisionId = ctx.params.decisionId;
  const ui = {
    error: '', compare: null, weatherMsg: '', weatherBusy: false, matches: null, voteMsg: '', voteError: '', callError: '', noFitMsg: '',
  };
  const sample = ctx.demo ? ' (sample date)' : '';

  async function load() {
    const sc = await ctx.scope();
    const decision = (await loadDecisions(ctx.tripId)).find((x) => x.id === decisionId);
    if (!decision) {
      const err = new Error('not_found');
      err.notFound = true;
      throw err;
    }
    const [options, tableRows, votes, tallies, compromises] = await Promise.all([
      loadOptions(decisionId),
      loadOutputs(ctx.tripId, { kind: 'facilitator_table', decisionId }),
      loadDecisionVotes(decisionId).catch(() => []),
      decision.status === 'voting' ? loadTallies(ctx.tripId).catch(() => null) : Promise.resolve(null),
      loadCompromises(ctx.tripId).catch(() => []),
    ]);
    let rates = null;
    let ratesFailed = false;
    const needs = options.filter((o) => !o.usd_source && String(o.price_currency).toUpperCase() !== 'USD');
    if (needs.length && !ctx.demo) {
      try {
        rates = await getFx([...new Set(needs.map((o) => String(o.price_currency).toUpperCase()))]);
      } catch {
        ratesFailed = true;
      }
    }
    return { ...sc, decision, options, tables: newestBy(tableRows, (r) => r.round), votes, tallies, compromises, rates, ratesFailed };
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

  const nameOf = (d, id) => (d.members.find((m) => m.id === id) || {}).display_name || 'Someone';
  const section = (id, title, ...kids) => el('section', { class: 'card', 'aria-labelledby': id }, el('h2', { id }, title), ...kids);
  const readOnlyP = () => el('p', { class: 'muted' }, 'Demo is read-only.');

  // ---------- add option dialog ----------
  async function openAddOption(api, d) {
    let supported = FALLBACK_CURRENCIES;
    if (!ctx.demo) {
      try { supported = ['USD', ...(await getFx()).supported.filter((c) => c !== 'USD')]; } catch { /* keep the short list */ }
    }
    openDialog({
      title: 'Add an option',
      build: (close) => {
        const title = el('input', { type: 'text', id: 'opt-title', autocomplete: 'off' });
        const details = el('textarea', { id: 'opt-details', rows: '4', 'aria-describedby': 'opt-details-help' });
        const amount = el('input', { type: 'text', inputmode: 'decimal', id: 'opt-amount', autocomplete: 'off' });
        const currency = el('select', { id: 'opt-currency' },
          supported.map((c) => el('option', { value: c, selected: c === 'USD' }, c)),
          el('option', { value: 'OTHER' }, 'Other (enter US$ manually)'));
        const otherCode = el('input', { type: 'text', id: 'opt-other-code', maxlength: '3', autocomplete: 'off', 'aria-describedby': 'opt-other-help' });
        const otherUsd = el('input', { type: 'text', inputmode: 'decimal', id: 'opt-other-usd', autocomplete: 'off' });
        const otherBox = el('div', { hidden: true },
          el('div', { class: 'field' }, el('label', { for: 'opt-other-code' }, 'Currency code (3 letters)'), otherCode),
          el('div', { class: 'field' }, el('label', { for: 'opt-other-usd' }, 'Price in US$ (entered by hand)'), otherUsd,
            el('p', { class: 'help', id: 'opt-other-help' }, 'This price is shown as not converted.')));
        currency.addEventListener('change', () => { otherBox.hidden = currency.value !== 'OTHER'; });
        const err = el('p', { class: 'error-text', id: 'opt-error', role: 'alert', hidden: true });
        const submit = el('button', { type: 'submit', class: 'btn' }, 'Add option');
        const form = el('form', { novalidate: 'true' },
          el('div', { class: 'field' }, el('label', { for: 'opt-title' }, 'Title (required)'), title),
          el('div', { class: 'field' }, el('label', { for: 'opt-details' }, 'Details or link (https://...)'), details,
            el('p', { class: 'help', id: 'opt-details-help' }, 'Pasted text is shown as plain text. Links open only if they start with https://.')),
          el('div', { class: 'inline-fields' },
            el('div', { class: 'field' }, el('label', { for: 'opt-amount' }, 'Price (required)'), amount),
            el('div', { class: 'field' }, el('label', { for: 'opt-currency' }, 'Currency'), currency)),
          otherBox,
          el('fieldset', {}, el('legend', {}, 'The price is'),
            el('label', { class: 'choice', for: 'basis-pp' }, el('input', { type: 'radio', name: 'basis', id: 'basis-pp', value: 'per_person', checked: true }), 'per person'),
            el('label', { class: 'choice', for: 'basis-gt' }, el('input', { type: 'radio', name: 'basis', id: 'basis-gt', value: 'group_total' }), 'total for group')),
          err,
          el('div', { class: 'card-actions' }, submit, el('button', { type: 'button', class: 'btn secondary', onclick: close }, 'Cancel')));
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const fail = (msg, node) => { err.textContent = `Error: ${msg}`; err.hidden = false; if (node) node.focus(); };
          err.hidden = true;
          const t = validText(title.value, 120, { multiline: false });
          if (!t.ok) return fail('Add a title.', title);
          const det = details.value.trim();
          if (det.length > 2000) return fail('Details can be up to 2000 characters.', details);
          const amt = validAmount(amount.value.trim());
          if (!amt.ok) return fail('Enter an amount above 0 with up to 2 decimals.', amount);
          const body = {
            decisionId, title: t.value, priceAmount: amt.value,
            priceBasis: form.querySelector('input[name="basis"]:checked').value,
          };
          if (currency.value === 'OTHER') {
            const code = otherCode.value.trim().toUpperCase();
            if (!/^[A-Z]{3}$/.test(code)) return fail('Enter a 3-letter currency code.', otherCode);
            const usd = validAmount(otherUsd.value.trim());
            if (!usd.ok) return fail('Enter an amount above 0 with up to 2 decimals.', otherUsd);
            body.priceCurrency = code;
            body.manualUsd = usd.value;
          } else body.priceCurrency = currency.value;
          if (det) {
            body.details = det;
            if (/^https:\/\/\S+$/i.test(det) && det.length <= 500) body.url = det;
          }
          submit.disabled = true;
          submit.textContent = 'Adding...';
          try {
            await tripAction('add_option', body);
            close();
            announce('Option added.');
            await api.refresh({ quiet: true });
            api.repaint();
          } catch (e) {
            submit.disabled = false;
            submit.textContent = 'Add option';
            if (e.code === 'options_full') fail('2-3 options per decision.');
            else if (e.code === 'wrong_state') fail('Options are locked for this round.');
            else fail(friendlyError(e, "We couldn't add that option. Try again."));
          }
        });
        return form;
      },
    });
  }

  // ---------- compare run ----------
  async function advanceCompare(api, d) {
    const c = ui.compare;
    api.pause();
    const setStatus = (s, status) => { s.status = status; api.repaint(); };
    for (const s of c.steps.filter((x) => x.kind === 'advocate' && x.status !== 'done')) {
      setStatus(s, 'running');
      try {
        await agentTask('advocate_score', { tripId: ctx.tripId, decisionId, memberId: s.memberId });
        s.status = 'done';
      } catch {
        s.status = 'failed';
      }
      announce(`${c.steps.filter((x) => x.status === 'done').length} of ${c.steps.length} done`);
      api.repaint();
    }
    const fac = c.steps.find((x) => x.kind === 'facilitator');
    if (c.steps.filter((x) => x.kind === 'advocate').every((x) => x.status === 'done')) {
      setStatus(fac, 'running');
      try {
        const res = await agentTask('facilitator_table', { tripId: ctx.tripId, decisionId });
        fac.status = 'done';
        if (res.status === 'no_fit') ui.noFitMsg = "No option fits everyone's limits. Add new options to try again.";
        ui.compare = null;
        announce(res.status === 'no_fit' ? ui.noFitMsg : 'The score table is ready.');
      } catch (err) {
        fac.status = 'failed';
        if (err.code === 'scores_missing') {
          const missing = err.extra?.missingMemberIds || err.extra?.error?.missingMemberIds || [];
          for (const s of c.steps.filter((x) => x.kind === 'advocate' && missing.includes(x.memberId))) s.status = 'failed';
        }
        c.error = "Something didn't finish. Your earlier results are safe. Try again.";
      }
    } else {
      c.error = "Something didn't finish. Your earlier results are safe. Try again.";
    }
    api.resume();
    await api.refresh({ quiet: true });
    api.repaint();
  }

  async function startCompare(api, d) {
    api.pause();
    ui.error = '';
    ui.compare = { steps: [{ key: 'limits', label: 'Checking limits...', status: 'running', kind: 'limits' }], error: '' };
    api.repaint();
    const resuming = d.decision.status === 'comparing';
    try {
      const res = await tripAction('compare_start', { decisionId });
      ui.compare.steps = [
        { key: 'limits', label: 'Checking limits', status: 'done', kind: 'limits' },
        ...res.scoringMemberIds.map((id) => ({ key: id, memberId: id, label: `${nameOf(d, id)}: scoring`, status: 'waiting', kind: 'advocate' })),
        { key: 'fac', label: 'Facilitator: building the table', status: 'waiting', kind: 'facilitator' },
      ];
      if (resuming) {
        // Saved scores can't be read back, so ask for the table first and only re-run advocates the server says are missing.
        try {
          const done = await agentTask('facilitator_table', { tripId: ctx.tripId, decisionId });
          if (done.status === 'no_fit') ui.noFitMsg = "No option fits everyone's limits. Add new options to try again.";
          ui.compare = null;
          api.resume();
          await api.refresh({ quiet: true });
          api.repaint();
          return;
        } catch (err) {
          if (err.code !== 'scores_missing') throw err;
          const missing = err.extra?.missingMemberIds || err.extra?.error?.missingMemberIds || null;
          for (const s of ui.compare.steps.filter((x) => x.kind === 'advocate')) if (!missing || !missing.includes(s.memberId)) s.status = 'done';
        }
      }
      api.resume();
      await advanceCompare(api, d);
    } catch (err) {
      ui.compare = null;
      ui.error = err.code === 'not_enough_options' ? 'Add at least 2 options.' : friendlyError(err, "Something didn't finish. Your earlier results are safe. Try again.");
      announce(ui.error);
      api.resume();
      await api.refresh({ quiet: true });
      api.repaint();
    }
  }

  // ---------- sections ----------
  function optionCard(d, api, o, canEdit) {
    const link = o.url ? safeLink(o.url, 'Link') : null;
    const detailsIsUrl = o.details && safeUrl(o.details) && o.details.trim() === o.url;
    return el('article', { class: 'card option-card', 'aria-label': `Option ${o.label}` },
      el('h3', {}, `Option ${o.label}: ${o.title}`),
      el('p', { class: 'muted small' }, `Added by ${nameOf(d, o.added_by_member_id)}`),
      priceBlock(o, { rates: d.rates, ratesFailed: d.ratesFailed, showBasis: true }),
      o.details && !detailsIsUrl ? el('p', { class: 'pasted' }, o.details) : null,
      link ? el('p', {}, link) : null,
      canEdit && (d.isOrganizer || o.added_by_member_id === d.memberId) ? el('button', {
        type: 'button', class: 'btn secondary small', id: `rm-${o.id}`, 'aria-label': `Remove option ${o.label}`,
        onclick: async () => {
          const yes = await confirmDialog({ title: `Remove option ${o.label}?`, confirmLabel: 'Remove', cancelLabel: 'Keep', danger: true });
          if (yes) await op(api, () => tripAction('remove_option', { optionId: o.id }), 'Option removed.');
        },
      }, 'Remove') : null);
  }

  function weatherSection(d, api) {
    const dec = d.decision;
    const dates = d.trip.start_date && d.trip.end_date ? `${formatDate(d.trip.start_date, locale)} to ${formatDate(d.trip.end_date, locale)}` : '';
    const kids = [];
    if (dec.weather) kids.push(weatherCard(dec.weather, { placeName: dec.place && dec.place.name, dateText: dates }));
    else if (ctx.readOnly) kids.push(el('p', { class: 'muted' }, 'No weather check saved for this decision.'));
    if (!ctx.readOnly && !isClosedStatus(dec.status)) {
      const q = el('input', { type: 'text', id: 'place-q', autocomplete: 'off', value: (dec.place && dec.place.name) || d.trip.destination_hint || '' });
      const msg = el('p', { class: ui.weatherMsg.startsWith('ok:') ? 'help' : 'error-text', id: 'weather-msg', role: 'status' }, ui.weatherMsg.replace(/^ok:/, ''));
      const checkBtn = el('button', { type: 'button', class: 'btn secondary', id: 'check-weather', disabled: ui.weatherBusy || !dec.place }, ui.weatherBusy ? 'Looking up past weather...' : 'Check usual weather');
      const runSummary = async () => {
        ui.weatherBusy = true; ui.weatherMsg = ''; api.pause(); api.repaint();
        try {
          await weatherAction('summary', { tripId: ctx.tripId, decisionId });
          announce('Usual weather is ready.');
        } catch (err) {
          ui.weatherMsg = err.code === 'upstream_unavailable' ? 'Weather data is unavailable right now, try later.' : friendlyError(err);
        } finally {
          ui.weatherBusy = false; api.resume(); await api.refresh({ quiet: true }); api.repaint();
        }
      };
      checkBtn.addEventListener('click', runSummary);
      const lookup = el('button', {
        type: 'button', class: 'btn secondary', id: 'place-search',
        onclick: async () => {
          if (q.value.trim().length < 2) { ui.weatherMsg = 'Type at least 2 characters.'; api.repaint(); return; }
          ui.weatherBusy = true; ui.weatherMsg = ''; ui.matches = null; api.repaint();
          try {
            const res = await weatherAction('geocode', { tripId: ctx.tripId, query: q.value.trim() });
            ui.matches = res.matches || [];
            if (!ui.matches.length) ui.weatherMsg = "We couldn't find that place. Pick one of these or type a clearer name.";
          } catch (err) {
            ui.weatherMsg = err.code === 'upstream_unavailable' ? 'Weather data is unavailable right now, try later.' : friendlyError(err);
          } finally { ui.weatherBusy = false; api.repaint(); }
        },
      }, 'Look up place');
      const matchForm = ui.matches && ui.matches.length ? (() => {
        const f = el('form', {},
          el('fieldset', {}, el('legend', {}, 'Which place?'), ui.matches.map((m, i) => el('label', { class: 'choice', for: `match-${i}` },
            el('input', { type: 'radio', name: 'match', id: `match-${i}`, value: String(i), checked: i === 0 }),
            [m.name, m.admin1, m.country].filter(Boolean).join(', ')))),
          el('button', { type: 'submit', class: 'btn', id: 'use-place' }, 'Use this place'));
        f.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const m = ui.matches[Number(f.querySelector('input[name="match"]:checked').value)];
          const place = { name: m.name, country: m.country, latitude: m.latitude, longitude: m.longitude, timezone: m.timezone };
          if (m.admin1) place.admin1 = m.admin1;
          ui.matches = null;
          await op(api, () => tripAction('set_decision_place', { decisionId, place }), 'Place saved.');
        });
        return f;
      })() : null;
      kids.push(el('details', { class: 'section', open: !dec.place || Boolean(ui.matches) },
        el('summary', {}, dec.place ? `Place: ${[dec.place.name, dec.place.country].filter(Boolean).join(', ')}` : 'Choose a place for the weather check'),
        el('div', { class: 'field' }, el('label', { for: 'place-q' }, 'Place'), q),
        lookup, matchForm, msg));
      kids.push(checkBtn);
    }
    return kids.length ? el('div', {}, kids) : null;
  }

  function votesSection(d) {
    const dec = d.decision;
    const roundClosed = (r) => r < dec.round || ['organizer_call', 'approved', 'skipped'].includes(dec.status);
    const rounds = [...new Set(d.votes.map((v) => v.round))].filter(roundClosed).sort((a, b) => a - b);
    if (!rounds.length) return null;
    return section('voted-h', 'How the group voted', rounds.map((r) => {
      const rows = d.votes.filter((v) => v.round === r);
      const vetoes = rows.filter((v) => v.vote === 'veto');
      const approvals = rows.filter((v) => v.vote === 'approve');
      return el('div', {},
        el('h3', {}, `Round ${r}`),
        el('p', {}, `${approvals.length} ${pluralize(approvals.length, 'approval', 'approvals')}, ${vetoes.length} ${pluralize(vetoes.length, 'veto', 'vetoes')}.`),
        approvals.length ? el('p', { class: 'muted small' }, `Approved by: ${approvals.map((v) => nameOf(d, v.member_id)).join(', ')}`) : null,
        vetoes.map((v) => el('p', {}, el('span', { class: 'badge danger' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '✗'), 'Vetoed'),
          ` Vetoed by ${nameOf(d, v.member_id)}: ${v.reason || ''}`)));
    }));
  }

  function yourDecision(d, api) {
    const dec = d.decision;
    if (dec.status !== 'voting') return null;
    const tally = d.tallies && d.tallies.decision;
    const counts = tally
      ? el('p', {}, `Approve ${tally.approvals} · Veto ${tally.vetoes} · Waiting ${tally.notYet}`, el('span', { class: 'muted small' }, ' (names appear after the round closes)'))
      : null;
    const kids = [];
    if (ctx.readOnly) kids.push(readOnlyP());
    else if (d.me) {
      const mine = d.votes.find((v) => v.member_id === d.me.id && v.round === dec.round);
      const vetoed = mine && mine.vote === 'veto';
      if (vetoed) {
        kids.push(el('p', { class: 'banner' }, "You vetoed this round. A veto can't be changed.", mine.reason ? ` Your reason: ${mine.reason}` : ''));
      } else {
        const reason = el('textarea', { id: 'veto-reason', rows: '3', 'aria-describedby': 'veto-hint veto-count' });
        const count = el('p', { class: 'help', id: 'veto-count' }, counter(0, LIMITS.vetoReasonMax));
        const reasonErr = el('p', { class: 'error-text', id: 'veto-error', role: 'alert', hidden: true });
        const reasonBox = el('div', { class: 'field', hidden: true },
          el('label', { for: 'veto-reason' }, 'Why are you vetoing? Tie it to something in our charter.'), reason,
          el('p', { class: 'help', id: 'veto-hint' }, 'Do not share private numbers here.'), count, reasonErr);
        reason.addEventListener('input', () => { count.textContent = counter(reason.value.length, LIMITS.vetoReasonMax); });
        const form = el('form', { novalidate: 'true' },
          el('fieldset', {}, el('legend', {}, 'Your decision'),
            el('label', { class: 'choice', for: 'v-approve' }, el('input', { type: 'radio', name: 'vote', id: 'v-approve', value: 'approve', checked: mine && mine.vote === 'approve' }), 'Approve'),
            el('label', { class: 'choice', for: 'v-veto' }, el('input', { type: 'radio', name: 'vote', id: 'v-veto', value: 'veto' }), 'Veto')),
          reasonBox, el('p', { class: ui.voteError ? 'error-text' : 'help', role: 'status', id: 'vote-msg' }, ui.voteError || ui.voteMsg),
          el('button', { type: 'submit', class: 'btn', id: 'submit-vote' }, 'Submit'));
        form.addEventListener('change', () => { const v = form.querySelector('input[name="vote"]:checked'); reasonBox.hidden = !(v && v.value === 'veto'); });
        form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const v = form.querySelector('input[name="vote"]:checked');
          if (!v) return;
          ui.voteError = ''; ui.voteMsg = '';
          const body = { decisionId, vote: v.value };
          if (v.value === 'veto') {
            const r = validVetoReason(reason.value);
            if (!r.ok) { reasonErr.textContent = 'Error: Write 10 to 300 characters.'; reasonErr.hidden = false; reason.setAttribute('aria-invalid', 'true'); reason.focus(); return; }
            body.reason = r.value;
          }
          api.pause();
          try {
            await tripAction('cast_decision_vote', body);
            ui.voteMsg = v.value === 'approve' ? 'Your approval is saved.' : 'Your veto is saved.';
            announce(ui.voteMsg);
          } catch (e) {
            ui.voteError = e.code === 'veto_used' ? "You've already used your veto on this decision." : friendlyError(e);
          } finally { api.resume(); await api.refresh({ quiet: true }); api.repaint(); }
        });
        kids.push(form);
      }
    }
    kids.push(counts);
    if (d.isOrganizer && !ctx.readOnly) {
      kids.push(el('button', {
        type: 'button', class: 'btn secondary', id: 'close-round',
        onclick: async () => {
          const yes = await confirmDialog({ title: 'Close this round?', body: 'Votes can’t be changed after this.', confirmLabel: 'Close round', cancelLabel: 'Keep open' });
          if (!yes) return;
          ui.voteError = '';
          const res = await op(api, async () => {
            try { return await tripAction('close_round', { decisionId }); } catch (e) {
              if (e.code === 'wrong_state') throw Object.assign(new Error('Needs a majority.'), { code: 'wrong_state', message: 'Needs a majority.' });
              throw e;
            }
          }, 'Round closed.');
          return res;
        },
      }, 'Close round'));
    }
    return section('decide-h', 'Your decision', ...kids);
  }

  function organizerCall(d, api) {
    const dec = d.decision;
    if (isClosedStatus(dec.status) || dec.status === 'queued') return null;
    const overdue = !ctx.demo && isDecisionOverdue(dec, new Date());
    if (dec.status !== 'organizer_call' && !overdue) return null;
    const remaining = d.options.filter((o) => o.round === dec.round && !o.filtered);
    if (!d.isOrganizer || ctx.readOnly) {
      return el('p', { class: 'banner warning' }, 'The organizer will make the final call.');
    }
    const form = el('form', {},
      el('fieldset', {}, el('legend', {}, "Organizer's call"),
        remaining.map((o, i) => el('label', { class: 'choice', for: `call-${o.id}` },
          el('input', { type: 'radio', name: 'call', id: `call-${o.id}`, value: o.id, checked: i === 0 }), `Option ${o.label}: ${o.title}`)),
        el('label', { class: 'choice', for: 'call-skip' }, el('input', { type: 'radio', name: 'call', id: 'call-skip', value: '', checked: remaining.length === 0 }), 'Skip this decision')),
      ui.callError ? el('p', { class: 'error-text', role: 'alert' }, `Error: ${ui.callError}`) : null,
      el('button', { type: 'submit', class: 'btn', id: 'record-decision' }, 'Record decision'));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = form.querySelector('input[name="call"]:checked');
      ui.callError = '';
      const res = await op(api, () => tripAction('organizer_decide', { decisionId, optionId: v && v.value ? v.value : null }), 'Decision recorded.');
      if (!res) ui.callError = ui.error;
    });
    return section('call-h', "Organizer's call", form);
  }

  function build(d, api) {
    const dec = d.decision;
    const label = dec.title || decisionTypeLabel(dec.type);
    const b = decisionBadge(dec, { suppressOverdue: ctx.demo, isActive: isActiveStatus(dec.status) });
    const current = d.options.filter((o) => o.round === dec.round);
    const remaining = current.filter((o) => !o.filtered);
    const filtered = current.filter((o) => o.filtered);
    const table = d.tables.find((t) => t.round === dec.round);
    const out = el('div', {},
      el('p', {}, el('a', { href: ctx.link('board') }, '‹ Back to board')),
      el('div', { class: 'row between' }, el('h1', { id: 'page-title', tabindex: '-1' }, label), api.refreshBar()),
      el('p', {},
        el('span', { class: `badge ${b.tone}` }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, b.glyph), b.label), ' ',
        dec.urgent && !isClosedStatus(dec.status) ? el('span', { class: 'badge warning' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '⚠'), 'Urgent') : null,
        el('span', { class: 'muted' }, ` Round ${dec.round} · Decide by ${formatDate(dec.decide_by, locale)}${sample}`)));
    if (ui.error) out.appendChild(el('p', { class: 'error-text', role: 'alert' }, `Error: ${ui.error}`));
    if (dec.status !== 'queued') out.appendChild(el('p', { class: 'muted small' }, el('strong', {}, 'Why now: '), dec.why || DEFAULT_WHY));
    if (!ctx.demo && isDecisionOverdue(dec, new Date()) && !isClosedStatus(dec.status)) {
      out.appendChild(el('p', { class: 'banner warning', role: 'status' },
        `Overdue: organizer decides. The decide-by date (${formatDate(dec.decide_by, locale)}) has passed. Nothing is approved automatically.`));
    }
    if (dec.round > 1 && dec.status === 'collecting') out.appendChild(el('p', { class: 'banner' }, 'Round 2. One veto stood. Add new options or pick the second-ranked option.'));
    if (ui.noFitMsg || (dec.status === 'collecting' && d.tables.some((t) => t.round === dec.round - 1 && t.output && t.output.noFit))) {
      out.appendChild(el('p', { class: 'banner warning', role: 'status' }, "No option fits everyone's limits. Add new options to try again."));
    }
    if (dec.status === 'organizer_call' && !(d.isOrganizer && !ctx.readOnly)) out.appendChild(el('p', { class: 'banner warning' }, 'The organizer will make the final call.'));

    if (dec.status === 'queued') {
      out.appendChild(el('p', { class: 'card' }, ctx.readOnly ? 'Waiting. This decision has not started in the demo.' : 'Waiting. The organizer starts this decision from the board.'));
      return out;
    }

    const w = weatherSection(d, api);
    if (w) out.appendChild(w);

    // Options
    const canEdit = dec.status === 'collecting' && !ctx.readOnly && Boolean(d.me);
    const optKids = [];
    if (!current.length) optKids.push(el('p', { class: 'muted' }, 'No options yet. Paste 2-3 candidate options.'));
    remaining.forEach((o) => optKids.push(optionCard(d, api, o, canEdit)));
    if (canEdit) {
      const full = current.length >= LIMITS.optionsPerRound;
      optKids.push(el('div', { class: 'card-actions' },
        el('button', { type: 'button', class: 'btn secondary', id: 'add-option', disabled: full, onclick: () => openAddOption(api, d) }, '+ Add an option'),
        full ? el('span', { class: 'muted' }, '2-3 options per decision') : null));
      if (d.isOrganizer) {
        optKids.push(el('div', { class: 'card-actions' },
          el('button', { type: 'button', class: 'btn', id: 'compare', disabled: current.length < LIMITS.minOptionsToCompare || Boolean(ui.compare),
            onclick: () => startCompare(api, d) }, 'Compare options'),
          current.length < LIMITS.minOptionsToCompare ? el('span', { class: 'muted' }, 'Add at least 2 options.') : null));
      }
    } else if (ctx.readOnly && dec.status === 'collecting') optKids.push(readOnlyP());
    else if (dec.status !== 'collecting' && !isClosedStatus(dec.status)) optKids.push(el('p', { class: 'muted' }, 'Options are locked for this round.'));
    out.appendChild(section('opt-h', `Options (${remaining.length} of ${LIMITS.optionsPerRound})`, ...optKids));

    // Resume affordance after a reload while comparing
    if (dec.status === 'comparing' && d.isOrganizer && !ctx.readOnly && !ui.compare) {
      out.appendChild(section('cmp-h', 'Comparing', el('p', {}, 'This comparison did not finish.'),
        el('button', { type: 'button', class: 'btn', id: 'resume-compare', onclick: () => startCompare(api, d) }, 'Resume comparing')));
    }
    if (ui.compare) {
      const c = ui.compare;
      out.appendChild(section('cmp-h', 'Comparing options',
        stepsView(c.steps, { mode: 'run', onRetry: () => advanceCompare(api, d) }),
        c.error ? el('p', { class: 'error-text', role: 'alert' }, `Error: ${c.error}`) : null,
        c.error ? el('button', { type: 'button', class: 'btn', onclick: () => { c.error = ''; advanceCompare(api, d); } }, 'Try again') : null));
    }

    if (filtered.length) out.appendChild(section('filt-h', 'Filtered out', filteredList(filtered)));

    if (table && table.output && !table.output.noFit && ['voting', 'organizer_call', 'approved', 'skipped'].includes(dec.status)) {
      out.appendChild(section('score-h', 'Score table', scoreTable(table.output, { options: current, rates: d.rates })));
      const comps = table.output.compromises || [];
      const tally = tallyCompromises(d.compromises);
      const across = d.activeMembers.filter((m) => tally.get(m.id));
      out.appendChild(section('comp-h', 'Who compromises',
        el('h3', {}, 'This round'),
        comps.length ? el('ul', {}, comps.map((c) => el('li', {}, `${c.displayName} gives way on ${c.onWhat}`))) : el('p', { class: 'muted' }, 'No one needed to give way.'),
        across.length ? el('div', {}, el('h3', {}, 'Across the trip so far'),
          el('ul', {}, across.map((m) => el('li', {}, `${m.display_name}: ${tally.get(m.id)} ${pluralize(tally.get(m.id), 'time', 'times')}`)))) : null,
        el('p', { class: 'help' }, 'When scores are close, the recommendation favors the person who has given way most.')));
    }

    if (dec.status === 'approved' || dec.status === 'skipped') {
      const final = d.options.find((o) => o.id === dec.final_option_id);
      out.appendChild(section('result-h', dec.status === 'approved' ? `Approved: ${final ? final.title : ''}` : 'Skipped',
        el('p', {}, CLOSED_RULE_TEXT[dec.closed_rule] || ''),
        final ? priceBlock(final, { rates: d.rates, ratesFailed: d.ratesFailed }) : null,
        el('a', { class: 'btn secondary', href: ctx.link('log') }, 'View in log')));
    }

    const yd = yourDecision(d, api);
    if (yd) out.appendChild(yd);
    const oc = organizerCall(d, api);
    if (oc) out.appendChild(oc);
    const vs = votesSection(d);
    if (vs) out.appendChild(vs);
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips', auto: true });
  return view.dispose;
}
