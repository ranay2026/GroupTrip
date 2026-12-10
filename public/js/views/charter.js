// S7: advocates, trip shapes, vote, lock, "I'm in". Read-only in the demo.
import { el } from '../lib/dom.js';
import {
  loadAnswers, loadOutputs, loadShapes, loadVotes, loadMyVote, loadTallies, loadCommitments,
} from '../data.js';
import { tripAction, agentTask } from '../api.js';
import {
  newestBy, shapeResults, budgetBandLabel, VIBE_LABELS, TRIP_SHAPE_LABELS, pluralize, friendlyError,
} from '../lib/format.js';
import { formatDate, formatMonthWindow, todayUTC, addDays } from '../lib/dates.js';
import { userLocale } from '../components/price.js';
import { confirmDialog } from '../components/dialog.js';
import { mountView } from '../components/view-kit.js';
import { announce, toast } from '../page.js';

const STEPS = ['Advocates', 'Shapes', 'Vote', 'Lock', "I'm in"];
const READ_ONLY = 'Demo is read-only.';

export function render(root, ctx) {
  const locale = userLocale();
  const runState = new Map(); // memberId -> 'running' | 'failed'
  const ui = { shapesBusy: false, shapesError: '', opError: '', voteMsg: '', commitMsg: '' };

  async function load() {
    const sc = await ctx.scope();
    const [answers, outputs, shapes, votes, tallies, commitments] = await Promise.all([
      loadAnswers(ctx.tripId),
      loadOutputs(ctx.tripId, { kind: 'advocate_argument' }),
      loadShapes(ctx.tripId),
      loadVotes(ctx.tripId),
      loadTallies(ctx.tripId).catch(() => null),
      loadCommitments(ctx.tripId),
    ]);
    const myVote = sc.me ? await loadMyVote(ctx.tripId, sc.me.id).catch(() => null) : null;
    return { ...sc, answers, outputs: newestBy(outputs, (o) => o.member_id), shapes, votes, tallies, commitments, myVote };
  }

  const today = () => todayUTC();

  async function op(api, fn, { ok, fail } = {}) {
    api.pause();
    ui.opError = '';
    try {
      const res = await fn();
      if (ok) announce(ok);
      return res;
    } catch (err) {
      ui.opError = fail || friendlyError(err);
      announce(ui.opError);
      return null;
    } finally {
      api.resume();
      await api.refresh({ quiet: true });
      api.repaint();
    }
  }

  async function runAdvocates(api, d, ids) {
    api.pause();
    let done = 0;
    for (const id of ids) {
      runState.set(id, 'running');
      api.repaint();
      try {
        await agentTask('advocate_argue', { tripId: ctx.tripId, memberId: id });
        runState.delete(id);
        done += 1;
      } catch {
        runState.set(id, 'failed');
      }
      announce(`${done} of ${ids.length} advocates done`);
      await api.refresh({ quiet: true });
      api.repaint();
    }
    api.resume();
  }

  function section(id, title, ...kids) {
    return el('section', { class: 'card', 'aria-labelledby': id }, el('h2', { id }, title), ...kids);
  }

  function readOnlyP() {
    return el('p', { class: 'muted' }, READ_ONLY);
  }

  function advocatesSection(d, api) {
    const answered = new Map(d.answers.map((a) => [a.member_id, a]));
    const status = d.trip.charter_status;
    const canRun = d.isOrganizer && !ctx.readOnly && status === 'preferences';
    const outFor = new Map(d.outputs.map((o) => [o.member_id, o]));
    const stale = (m) => {
      const o = outFor.get(m.id);
      const a = answered.get(m.id);
      return Boolean(o && a && String(o.created_at) < String(a.updated_at));
    };
    const todo = d.activeMembers.filter((m) => answered.has(m.id) && (!outFor.has(m.id) || stale(m) || runState.get(m.id) === 'failed'));
    const answeredCount = d.activeMembers.filter((m) => answered.has(m.id)).length;
    const running = [...runState.values()].includes('running');

    const rows = d.activeMembers.map((m) => {
      const st = runState.get(m.id);
      let label;
      if (st === 'running') label = 'Running...';
      else if (st === 'failed') label = "Didn't answer. Try again.";
      else if (!answered.has(m.id)) label = 'Waiting for answers';
      else if (outFor.has(m.id)) label = 'Done';
      else label = 'Ready';
      return el('li', {},
        el('span', {}, m.display_name),
        el('span', { class: 'row' },
          el('span', { class: `badge${label === 'Done' ? ' success' : st === 'failed' ? ' warning' : ''}` }, label),
          stale(m) ? el('span', { class: 'badge warning' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '⚠'), 'Out of date') : null,
          canRun && !running && (st === 'failed' || stale(m)) ? el('button', {
            type: 'button', class: 'btn secondary small', id: `rerun-${m.id}`,
            onclick: () => runAdvocates(api, d, [m.id]),
          }, st === 'failed' ? 'Try again' : 'Run again') : null));
    });

    const cards = d.activeMembers.filter((m) => outFor.has(m.id)).map((m) => {
      const o = outFor.get(m.id).output || {};
      return el('article', { class: 'card', 'aria-label': `${m.display_name}'s advocate` },
        el('h3', {}, `${m.display_name}'s advocate`),
        o.priorities && o.priorities.length ? el('div', {}, el('strong', {}, 'Priorities: '), el('ul', {}, o.priorities.map((p) => el('li', {}, p)))) : null,
        o.dealbreakers && o.dealbreakers.length ? el('div', {}, el('strong', {}, 'Dealbreakers: '), el('ul', {}, o.dealbreakers.map((p) => el('li', {}, p)))) : null,
        o.argument ? el('p', {}, el('strong', {}, 'Argument: '), o.argument) : null);
    });

    let control = null;
    if (ctx.readOnly) control = readOnlyP();
    else if (canRun) {
      const blocked = answeredCount < 2;
      control = el('div', {},
        el('button', {
          type: 'button', class: 'btn', id: 'run-advocates', disabled: blocked || running || todo.length === 0,
          onclick: () => runAdvocates(api, d, todo.map((m) => m.id)),
        }, running ? 'Running...' : 'Run advocates'),
        blocked ? el('p', { class: 'help' }, 'At least 2 travelers need to finish their preferences first.') : null,
        !blocked && todo.length === 0 ? el('p', { class: 'help' }, 'All advocates are up to date.') : null);
    }
    const body = [
      el('p', { class: 'muted' }, "Advocates argue for each traveler. They never reveal anyone's budget ceiling."),
      answeredCount === 0 ? el('p', {}, 'Nothing to argue yet. Travelers need to finish their preferences first.', ' ', el('a', { href: ctx.link('') }, 'See who has finished')) : null,
      control,
      el('ol', { class: 'steps', 'aria-label': 'Advocate progress' }, rows),
      cards,
    ];
    return d.trip.charter_status === 'locked'
      ? el('details', { class: 'section' }, el('summary', {}, '1. What each advocate argued'), body)
      : section('adv-h', '1. What each advocate argues', ...body);
  }

  function shapeFacts(s) {
    return el('dl', { class: 'small' },
      el('dt', {}, 'Style'), el('dd', {}, TRIP_SHAPE_LABELS[s.trip_shape] || s.trip_shape),
      el('dt', {}, 'Time of year'), el('dd', {}, formatMonthWindow(s.window_start_month, s.window_end_month, locale)),
      el('dt', {}, 'Length'), el('dd', {}, `${s.length_min_days} to ${s.length_max_days} days`),
      el('dt', {}, 'Budget band'), el('dd', {}, budgetBandLabel(s.budget_band, false)),
      el('dt', {}, 'Vibe'), el('dd', {}, (s.vibes || []).map((v) => VIBE_LABELS[v] || v).join(', ')));
  }

  function shapesSection(d, api) {
    const status = d.trip.charter_status;
    const advDone = d.outputs.length;
    const canPropose = d.isOrganizer && !ctx.readOnly && status === 'preferences';
    const cards = d.shapes.map((s) => el('article', { class: 'card', 'aria-label': `Shape ${String.fromCharCode(64 + s.position)}` },
      el('h3', {}, `${String.fromCharCode(64 + s.position)}. ${s.title}`),
      el('p', {}, s.summary),
      el('p', {}, el('strong', {}, 'Who gains: '), s.who_gains),
      el('p', {}, el('strong', {}, 'Who gives: '), s.who_gives),
      shapeFacts(s)));
    let control = null;
    if (ctx.readOnly) control = readOnlyP();
    else if (canPropose) {
      control = el('div', {},
        el('button', {
          type: 'button', class: 'btn', id: 'propose', disabled: ui.shapesBusy || advDone < 2,
          onclick: async () => {
            ui.shapesBusy = true;
            ui.shapesError = '';
            api.pause();
            api.repaint();
            announce('The facilitator is proposing trip shapes...');
            try {
              await agentTask('facilitator_shapes', { tripId: ctx.tripId });
              announce('Trip shapes are ready.');
            } catch (err) {
              ui.shapesError = ['agent_invalid_output', 'agent_refused'].includes(err.code)
                ? "The facilitator's answer wasn't usable. Try again." : friendlyError(err);
              announce(ui.shapesError);
            } finally {
              ui.shapesBusy = false;
              api.resume();
              await api.refresh({ quiet: true });
              api.repaint();
            }
          },
        }, ui.shapesBusy ? 'Proposing...' : (d.shapes.length ? 'Propose trip shapes again' : 'Propose trip shapes')),
        advDone < 2 ? el('p', { class: 'help' }, 'Run at least 2 advocates first.') : null,
        ui.shapesError ? el('p', { class: 'error-text', role: 'alert' }, `Error: ${ui.shapesError}`) : null);
    } else if (status !== 'preferences' && d.shapes.length) {
      control = el('p', { class: 'muted' }, 'Shapes are fixed once voting opens.');
    }
    const body = [
      el('p', { class: 'muted' }, 'The facilitator suggests. The group decides.'),
      control,
      d.shapes.length === 0 && !canPropose && !ctx.readOnly ? el('p', {}, 'No shapes proposed yet.') : null,
      cards,
    ];
    return status === 'locked'
      ? el('details', { class: 'section' }, el('summary', {}, '2. Trip shapes'), body)
      : section('shapes-h', '2. Trip shapes', ...body);
  }

  function resultsTable(d) {
    const results = shapeResults(d.shapes, d.votes, d.activeMembers);
    const winnerId = d.trip.winning_shape_id;
    const label = (s) => `${String.fromCharCode(64 + s.position)}. ${s.title}`;
    return el('div', {},
      el('ul', { class: 'plain-list' }, results.map((r) => el('li', {},
        el('strong', {}, label(r.shape)), ' ',
        el('span', {}, `${r.approvals} ${pluralize(r.approvals, 'approval', 'approvals')}`),
        r.shape.id === winnerId || (!winnerId && r.isTop && !(d.trip.tie_shape_ids || []).length)
          ? el('span', { class: 'badge success' }, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '★'), 'Most approved') : null,
        el('div', { class: 'muted small' }, `Approved by: ${r.approvedBy.join(', ') || 'no one'}`)))),
      el('div', { class: 'table-scroll', role: 'region', 'aria-label': 'Vote results, scrolls sideways', tabindex: '0' },
        el('table', {},
          el('caption', {}, 'Who approved which shape'),
          el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Traveler'), d.shapes.map((s) => el('th', { scope: 'col' }, label(s))))),
          el('tbody', {}, d.activeMembers.map((m) => {
            const ballot = d.votes.find((v) => v.member_id === m.id);
            return el('tr', {}, el('th', { scope: 'row' }, m.display_name),
              d.shapes.map((s) => el('td', {}, ballot ? ((ballot.shape_ids || []).includes(s.id) ? 'Yes' : 'No') : 'No vote')));
          })))));
  }

  function voteSection(d, api) {
    const t = d.trip;
    const status = t.charter_status;
    const parts = [];
    const sample = ctx.demo ? ' (sample date)' : '';

    if (status === 'preferences') {
      if (ctx.readOnly) parts.push(readOnlyP());
      else if (d.isOrganizer && d.shapes.length >= 2) {
        const vd = el('input', { type: 'date', id: 'voting-deadline', min: today(), 'aria-describedby': 'vd-help' });
        const cd = el('input', { type: 'date', id: 'open-commit', min: addDays(today(), 1), 'aria-describedby': 'oc-help' });
        const err = el('p', { class: 'error-text', id: 'open-error', role: 'alert', hidden: true });
        const form = el('form', { novalidate: 'true' },
          el('div', { class: 'field' }, el('label', { for: 'voting-deadline' }, 'Voting closes on (optional)'), vd,
            el('p', { class: 'help', id: 'vd-help' }, 'If you pick a date, voting closes by itself and the most approved shape wins.')),
          el('div', { class: 'field' }, el('label', { for: 'open-commit' }, 'Commitment deadline (needed if voting closes on a date)'), cd,
            el('p', { class: 'help', id: 'oc-help' }, "Everyone says 'I'm in' or 'I'm out' by this date.")),
          err,
          el('button', { type: 'submit', class: 'btn', id: 'open-voting' }, 'Open voting'));
        form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          err.hidden = true;
          const body = { tripId: ctx.tripId };
          if (vd.value) {
            if (vd.value < today()) { err.textContent = 'Error: Pick a date in the future.'; err.hidden = false; vd.focus(); return; }
            if (!cd.value || cd.value <= vd.value) { err.textContent = 'Error: Pick a commitment deadline after the voting date.'; err.hidden = false; cd.focus(); return; }
            body.votingDeadline = vd.value;
          }
          if (cd.value) {
            if (cd.value <= today()) { err.textContent = 'Error: Pick a date in the future.'; err.hidden = false; cd.focus(); return; }
            body.commitmentDeadline = cd.value;
          }
          await op(api, () => tripAction('open_voting', body), { ok: 'Voting is open.' });
        });
        parts.push(form);
      } else {
        parts.push(el('p', {}, d.shapes.length >= 2 ? 'Voting has not opened yet. The organizer opens it.' : 'Voting opens after the facilitator proposes trip shapes.'));
      }
    }

    if (status === 'voting') {
      if (t.voting_deadline) parts.push(el('p', { class: 'banner' }, `Voting closes ${formatDate(t.voting_deadline, locale)}.${sample}`));
      const voted = d.tallies ? d.tallies.charterVoters : 0;
      const total = d.tallies ? d.tallies.membersActive : d.activeMembers.length;
      if (!ctx.readOnly && d.me) {
        const chosen = new Set((d.myVote && d.myVote.shape_ids) || []);
        const boxes = d.shapes.map((s) => el('label', { class: 'choice', for: `vote-${s.id}` },
          el('input', { type: 'checkbox', id: `vote-${s.id}`, value: s.id, checked: chosen.has(s.id) }),
          `${String.fromCharCode(64 + s.position)}. ${s.title}`));
        const form = el('form', { novalidate: 'true' },
          el('fieldset', {}, el('legend', {}, 'Tick every shape you could live with.'), boxes),
          el('button', { type: 'submit', class: 'btn', id: 'submit-vote' }, 'Submit my vote'));
        form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const ids = [...form.querySelectorAll('input[type="checkbox"]:checked')].map((i) => i.value);
          const res = await op(api, () => tripAction('cast_shape_vote', { tripId: ctx.tripId, shapeIds: ids }), { ok: 'Your vote is saved.' });
          if (res) ui.voteMsg = 'Your vote is saved. You can change it until voting closes.';
          api.repaint();
        });
        parts.push(form);
        if (ui.voteMsg || d.myVote) parts.push(el('p', { class: 'banner success', role: 'status' }, ui.voteMsg || 'Your vote is saved. You can change it until voting closes.'));
      } else parts.push(readOnlyP());
      parts.push(el('p', {}, `${voted} of ${total} travelers have voted.`), el('p', { class: 'muted' }, 'Votes stay hidden until voting closes.'));
      if (d.isOrganizer && !ctx.readOnly) {
        parts.push(el('button', {
          type: 'button', class: 'btn secondary', id: 'close-voting',
          onclick: async () => {
            const yes = await confirmDialog({ title: 'Close voting now?', body: "Votes can't be changed after this.", confirmLabel: 'Close voting', cancelLabel: 'Keep open' });
            if (yes) await op(api, () => tripAction('close_voting', { tripId: ctx.tripId }), { ok: 'Voting is closed.' });
          },
        }, 'Close voting'));
      }
    }

    if (status === 'voting_closed' || status === 'locked') {
      const tie = t.tie_shape_ids || [];
      if (status === 'voting_closed' && t.voting_deadline && today() > t.voting_deadline) {
        parts.push(el('p', { class: 'banner' }, tie.length
          ? 'Voting closed in a tie. The organizer needs to choose before the charter can lock.'
          : `Voting closed on ${formatDate(t.voting_deadline, locale)}. The most approved shape won.`));
      }
      parts.push(resultsTable(d));
      if (tie.length && status === 'voting_closed') {
        const names = d.shapes.filter((s) => tie.includes(s.id)).map((s) => String.fromCharCode(64 + s.position));
        if (d.isOrganizer && !ctx.readOnly) {
          const form = el('form', {},
            el('fieldset', {}, el('legend', {}, `Tie between ${names.join(' and ')}. Choose one to continue.`),
              d.shapes.filter((s) => tie.includes(s.id)).map((s, i) => el('label', { class: 'choice', for: `tie-${s.id}` },
                el('input', { type: 'radio', name: 'tie', id: `tie-${s.id}`, value: s.id, checked: i === 0 }),
                `${String.fromCharCode(64 + s.position)}. ${s.title}`))),
            el('button', { type: 'submit', class: 'btn', id: 'choose-tie' }, 'Choose'));
          form.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const v = form.querySelector('input[name="tie"]:checked');
            if (v) await op(api, () => tripAction('resolve_tie', { tripId: ctx.tripId, shapeId: v.value }), { ok: 'Shape chosen.' });
          });
          parts.push(form);
        } else parts.push(el('p', { class: 'banner warning' }, 'Tie. Waiting for the organizer to choose.'));
      }
    }
    const body = [
      status === 'voting' || status === 'preferences' ? null : null,
      ...parts,
    ];
    return status === 'locked'
      ? el('details', { class: 'section' }, el('summary', {}, '3. Vote'), body)
      : section('vote-h', '3. Vote', ...body);
  }

  function lockedSummary(d) {
    const c = d.trip.charter;
    if (!c) return null;
    return el('section', { class: 'card', 'aria-labelledby': 'our-charter' },
      el('h2', { id: 'our-charter' }, 'Our charter'),
      el('dl', {},
        el('dt', {}, 'Chosen shape'), el('dd', {}, c.title),
        el('dt', {}, 'Trip style'), el('dd', {}, TRIP_SHAPE_LABELS[c.tripShape] || c.tripShape),
        el('dt', {}, 'Time window'), el('dd', {}, c.window ? formatMonthWindow(c.window.startMonth, c.window.endMonth, locale) : ''),
        el('dt', {}, 'Trip length'), el('dd', {}, c.lengthDays ? `${c.lengthDays.min} to ${c.lengthDays.max} days` : ''),
        el('dt', {}, 'Budget band'), el('dd', {}, budgetBandLabel(c.budgetBand)),
        el('dt', {}, 'Vibe'), el('dd', {}, (c.vibes || []).map((v) => VIBE_LABELS[v] || v).join(', ')),
        el('dt', {}, 'Non-negotiables (combined)'), el('dd', {}, (c.nonNegotiables || []).join('; ') || 'None'),
        el('dt', {}, 'Commitment deadline'), el('dd', {}, `${formatDate(c.commitmentDeadline || d.trip.commitment_deadline, locale)}${ctx.demo ? ' (sample date)' : ''}`)));
  }

  function lockSection(d, api) {
    const status = d.trip.charter_status;
    if (status === 'locked') return null;
    const parts = [];
    if (status !== 'voting_closed') {
      parts.push(el('p', { class: 'muted' }, 'Locking opens after voting closes.'));
    } else if (ctx.readOnly) parts.push(readOnlyP());
    else if (!d.isOrganizer) parts.push(el('p', {}, 'Waiting for the organizer to lock the charter.'));
    else if ((d.trip.tie_shape_ids || []).length) parts.push(el('p', {}, 'Choose between the tied shapes first.'));
    else {
      const cd = el('input', { type: 'date', id: 'lock-deadline', min: addDays(today(), 1), value: d.trip.commitment_deadline || '', 'aria-describedby': 'ld-help' });
      const err = el('p', { class: 'error-text', id: 'lock-error', role: 'alert', hidden: true });
      const form = el('form', { novalidate: 'true' },
        el('div', { class: 'field' }, el('label', { for: 'lock-deadline' }, 'Commitment deadline'), cd,
          el('p', { class: 'help', id: 'ld-help' }, "Everyone says 'I'm in' or 'I'm out' by this date.")),
        err, el('button', { type: 'submit', class: 'btn', id: 'lock-btn' }, 'Lock charter'));
      form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (!cd.value || cd.value <= today()) {
          err.textContent = 'Error: Pick a date in the future.';
          err.hidden = false;
          cd.setAttribute('aria-invalid', 'true');
          cd.focus();
          return;
        }
        const yes = await confirmDialog({
          title: 'Lock the charter?', body: "Preferences and shapes can't be changed after this, and no new travelers can join.",
          confirmLabel: 'Lock charter', cancelLabel: 'Not yet',
        });
        if (yes) await op(api, () => tripAction('lock_charter', { tripId: ctx.tripId, commitmentDeadline: cd.value }), { ok: 'Charter locked.' });
      });
      parts.push(form);
    }
    return section('lock-h', '4. Lock the charter', ...parts);
  }

  function commitSection(d, api) {
    const t = d.trip;
    if (t.charter_status !== 'locked') {
      return section('commit-h', "5. Are you in?", el('p', { class: 'muted' }, 'This opens after the charter is locked.'));
    }
    const passed = Boolean(t.commitment_deadline) && today() > t.commitment_deadline && !ctx.demo;
    const mine = d.me ? (d.commitments.find((c) => c.member_id === d.me.id) || {}).status : null;
    const parts = [];
    if (passed) parts.push(el('p', { class: 'banner warning' }, `The commitment deadline has passed (${formatDate(t.commitment_deadline, locale)}). Answers are closed.`));
    else if (!ctx.readOnly && d.me) {
      const form = el('form', {},
        el('fieldset', {}, el('legend', {}, 'Are you coming?'),
          el('label', { class: 'choice', for: 'c-in' }, el('input', { type: 'radio', name: 'commit', id: 'c-in', value: 'in', checked: mine === 'in' }), "I'm in"),
          el('label', { class: 'choice', for: 'c-out' }, el('input', { type: 'radio', name: 'commit', id: 'c-out', value: 'out', checked: mine === 'out' }), "I'm out")),
        el('button', { type: 'submit', class: 'btn', id: 'commit-save' }, 'Save'));
      form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const v = form.querySelector('input[name="commit"]:checked');
        if (!v) return;
        const res = await op(api, () => tripAction('set_commitment', { tripId: ctx.tripId, status: v.value }), { ok: 'Saved.' });
        if (res) ui.commitMsg = `Thanks. You can change this until ${formatDate(t.commitment_deadline, locale)}.`;
        api.repaint();
      });
      parts.push(form);
      if (ui.commitMsg) parts.push(el('p', { class: 'banner success', role: 'status' }, ui.commitMsg));
    } else if (ctx.readOnly) parts.push(readOnlyP());
    const answerText = (m) => {
      const c = d.commitments.find((x) => x.member_id === m.id);
      if (c) return c.status === 'in' ? 'In' : 'Out';
      return passed ? 'No response' : 'No response yet';
    };
    parts.push(el('div', { class: 'table-scroll' }, el('table', {},
      el('caption', {}, 'Who is in'),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Traveler'), el('th', { scope: 'col' }, 'Answer'))),
      el('tbody', {}, d.activeMembers.map((m) => el('tr', {}, el('th', { scope: 'row' }, m.display_name), el('td', {}, answerText(m))))))));
    if (passed) parts.push(el('p', { class: 'muted' }, 'No response counts as not confirmed, not as a yes.'));
    const everyoneIn = d.activeMembers.length > 0 && d.activeMembers.every((m) => (d.commitments.find((c) => c.member_id === m.id) || {}).status === 'in');
    if (everyoneIn) parts.push(el('p', {}, 'Everyone is in. ', el('a', { class: 'btn', href: ctx.link('board') }, 'Open decision board')));
    return section('commit-h', "5. Are you in?", ...parts);
  }

  function build(d, api) {
    const status = d.trip.charter_status;
    const current = status === 'locked' ? 5 : status === 'voting_closed' ? 4 : status === 'voting' ? 3 : (d.shapes.length ? 2 : 1);
    const out = el('div', {},
      el('div', { class: 'row between' }, el('h1', { id: 'page-title', tabindex: '-1' }, 'Trip charter'), api.refreshBar()),
      el('ol', { class: 'stepper', 'aria-label': 'Charter steps' }, STEPS.map((s, i) => el('li', { ...(i + 1 === current ? { 'aria-current': 'step' } : {}) }, `${i + 1}. ${s}`))));
    if (ui.opError) out.appendChild(el('p', { class: 'error-text', role: 'alert' }, `Error: ${ui.opError}`));
    if (status === 'locked') {
      const sum = lockedSummary(d);
      if (sum) out.appendChild(sum);
    }
    out.appendChild(advocatesSection(d, api));
    out.appendChild(shapesSection(d, api));
    out.appendChild(voteSection(d, api));
    const lock = lockSection(d, api);
    if (lock) out.appendChild(lock);
    out.appendChild(commitSection(d, api));
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips', auto: true });
  return view.dispose;
}
