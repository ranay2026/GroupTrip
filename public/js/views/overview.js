// S5: trip overview (and the demo's home page).
import { el } from '../lib/dom.js';
import {
  loadAnswers, loadOutputs, loadShapes, loadCommitments, loadCompromises, loadDecisions, loadInvite, loadMyVote, loadTallies,
} from '../data.js';
import { tripAction } from '../api.js';
import { nextStep, phaseIndex, PHASE_STEPS, tallyCompromises, formatInviteCode, pluralize, friendlyError } from '../lib/format.js';
import { formatDate } from '../lib/dates.js';
import { userLocale } from '../components/price.js';
import { confirmDialog } from '../components/dialog.js';
import { mountView } from '../components/view-kit.js';
import { announce, toast } from '../page.js';

export function render(root, ctx) {
  const locale = userLocale();
  const sample = ctx.demo ? ' (sample date)' : '';

  async function load() {
    const sc = await ctx.scope();
    const [answers, advocates, shapes, commitments, compromises, decisions] = await Promise.all([
      loadAnswers(ctx.tripId),
      loadOutputs(ctx.tripId, { kind: 'advocate_argument' }),
      loadShapes(ctx.tripId),
      loadCommitments(ctx.tripId),
      loadCompromises(ctx.tripId),
      loadDecisions(ctx.tripId),
    ]);
    let invite = null;
    let myVote = null;
    let tallies = null;
    if (!ctx.demo) {
      invite = await loadInvite(ctx.tripId).catch(() => null);
      if (sc.me && sc.trip.charter_status === 'voting') myVote = await loadMyVote(ctx.tripId, sc.me.id).catch(() => null);
    }
    if (sc.trip.charter_status === 'voting' || ctx.demo) tallies = await loadTallies(ctx.tripId).catch(() => null);
    return { ...sc, answers, advocates, shapes, commitments, compromises, decisions, invite, myVote, tallies };
  }

  async function act(fn, okMessage, failMessage, api) {
    api.pause();
    try {
      await fn();
      if (okMessage) announce(okMessage);
      await api.refresh({ quiet: true });
    } catch (err) {
      announce(failMessage || friendlyError(err));
      toast(failMessage || friendlyError(err));
    } finally {
      api.resume();
    }
  }

  function build(d, api) {
    const t = d.trip;
    const locked = t.charter_status === 'locked';
    const answered = new Set(d.answers.map((a) => a.member_id));
    const compTally = tallyCompromises(d.compromises);
    const myCommit = d.me ? (d.commitments.find((c) => c.member_id === d.me.id) || {}).status ?? null : null;
    const closed = d.decisions.filter((x) => ['approved', 'skipped'].includes(x.status));
    const step = nextStep({
      charterStatus: t.charter_status,
      isOrganizer: d.isOrganizer,
      iHaveAnswers: d.me ? answered.has(d.me.id) : false,
      membersWithoutAnswers: d.activeMembers.filter((m) => !answered.has(m.id)).length,
      iVoted: Boolean(d.myVote),
      myCommitment: myCommit,
      commitmentPassed: Boolean(t.commitment_deadline) && new Date().toISOString().slice(0, 10) > t.commitment_deadline,
      decisionsCount: d.decisions.length,
      undecidedCount: d.decisions.length - closed.length,
    });
    const idx = phaseIndex(t.charter_status, { hasShapes: d.shapes.length > 0 });

    const out = el('div', {},
      el('div', { class: 'row between' },
        el('h1', { id: 'page-title', tabindex: '-1' }, t.name),
        api.refreshBar()));
    if (t.destination_hint) out.appendChild(el('p', { class: 'muted' }, `Destination idea: ${t.destination_hint}`));

    if (t.charter_status === 'voting' && t.voting_deadline) {
      out.appendChild(el('p', { class: 'banner' }, `Voting closes ${formatDate(t.voting_deadline, locale)}.${sample}`));
    }
    if (locked) {
      out.appendChild(el('p', { class: 'banner success' }, `Charter locked. Commitment deadline: ${formatDate(t.commitment_deadline, locale)}.${sample}`));
    }

    if (!ctx.demo) {
      out.appendChild(el('section', { class: 'card', 'aria-labelledby': 'next-h' },
        el('h2', { id: 'next-h' }, 'Your next step'),
        el('p', {}, step.text),
        step.sub !== null ? el('a', { class: 'btn', href: ctx.link(step.sub) }, 'Go there') : null));
    } else {
      out.appendChild(el('section', { class: 'card' },
        el('h2', {}, 'This is a sample trip'),
        el('p', {}, 'Look around the tabs above. Everything is read-only.'),
        el('p', {}, el('a', { class: 'btn secondary', href: 'index.html' }, 'Create your own trip'))));
    }

    out.appendChild(el('section', { class: 'card', 'aria-labelledby': 'where-h' },
      el('h2', { id: 'where-h' }, 'Where we are'),
      el('ol', { class: 'phase-list' }, PHASE_STEPS.map((label, i) => el('li', {
        ...(i + 1 === idx ? { 'aria-current': 'step' } : {}),
        class: i + 1 < idx ? 'done' : '',
      }, label, i + 1 === idx ? el('span', { class: 'visually-hidden' }, ' (current step)') : null)))));

    // Travelers
    const showComp = d.compromises.length > 0;
    const rows = d.activeMembers.map((m) => {
      const done = answered.has(m.id);
      const canRemove = d.isOrganizer && !locked && !ctx.demo && m.role !== 'organizer' && m.id !== (d.me && d.me.id);
      return el('tr', {},
        el('th', { scope: 'row' }, m.display_name, m.role === 'organizer' ? ' (organizer)' : '', m.id === (d.me && d.me.id) ? ' (you)' : ''),
        el('td', {}, done ? el('span', {}, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '✓'), 'Done') : el('span', {}, el('span', { class: 'glyph', 'aria-hidden': 'true' }, '⧗'), 'Not yet')),
        showComp ? el('td', {}, `${compTally.get(m.id) || 0} ${pluralize(compTally.get(m.id) || 0, 'time', 'times')}`) : null,
        canRemove ? el('td', {}, el('button', {
          type: 'button', class: 'btn secondary small', 'aria-label': `Remove ${m.display_name}`, id: `remove-${m.id}`,
          onclick: async () => {
            const yes = await confirmDialog({
              title: `Remove ${m.display_name}?`, body: "They lose access and their answers won't be used.",
              confirmLabel: 'Remove', cancelLabel: 'Keep', danger: true,
            });
            if (yes) await act(() => tripAction('remove_member', { tripId: ctx.tripId, memberId: m.id }), `${m.display_name} was removed.`, null, api);
          },
        }, 'Remove')) : (d.isOrganizer && !locked && !ctx.demo ? el('td', {}) : null));
    });
    out.appendChild(el('section', { class: 'card', 'aria-labelledby': 'trav-h' },
      el('h2', { id: 'trav-h' }, `Travelers (${d.activeMembers.length} of 10)`),
      d.activeMembers.length === 1 && !ctx.demo ? el('p', {}, "You're the only traveler so far. Share the invite.") : null,
      el('div', { class: 'table-scroll' }, el('table', {},
        el('caption', { class: 'visually-hidden' }, 'Travelers and progress'),
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col' }, 'Name'), el('th', { scope: 'col' }, 'Preferences'),
          showComp ? el('th', { scope: 'col' }, 'Compromises so far') : null,
          d.isOrganizer && !locked && !ctx.demo ? el('th', { scope: 'col' }, el('span', { class: 'visually-hidden' }, 'Actions')) : null)),
        el('tbody', {}, rows))),
      showComp ? el('p', { class: 'help' }, 'How often each person has given way on a decision so far. Fairness check, not a score.') : null));

    // Invite (members only; never in the demo)
    if (!ctx.demo) {
      if (locked) {
        out.appendChild(el('section', { class: 'card' }, el('h2', {}, 'Invite'), el('p', {}, 'Invites are closed because the charter is locked.')));
      } else if (d.invite) {
        const link = `${window.location.origin}/app.html#/join/${d.invite}`;
        out.appendChild(el('section', { class: `card${d.activeMembers.length === 1 ? ' highlight' : ''}`, 'aria-labelledby': 'invite-h' },
          el('h2', { id: 'invite-h' }, 'Invite'),
          el('p', {}, 'Link: ', el('span', { id: 'invite-link' }, link)),
          el('p', {}, 'Code: ', el('strong', {}, formatInviteCode(d.invite))),
          el('div', { class: 'card-actions' },
            el('button', {
              type: 'button', class: 'btn secondary', id: 'copy-link',
              onclick: async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  toast('Invite link copied.');
                } catch {
                  toast('Select the link above and copy it.');
                }
              },
            }, 'Copy link'),
            d.isOrganizer ? el('button', {
              type: 'button', class: 'btn secondary', id: 'regen',
              onclick: async () => {
                const yes = await confirmDialog({
                  title: 'Make a new invite?', body: 'The old link and code will stop working.',
                  confirmLabel: 'Make new invite', cancelLabel: 'Keep current',
                });
                if (yes) await act(() => tripAction('regenerate_invite', { tripId: ctx.tripId }), 'New invite ready.', null, api);
              },
            }, 'Regenerate invite') : null)));
      }
    }
    return out;
  }

  const view = mountView(root, { load, build, backHref: '#/trips' });
  return view.dispose;
}
