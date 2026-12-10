// S4: join with an invite code or link.
import { el, clear } from '../lib/dom.js';
import { normalizeInviteCode, isPlausibleInviteCode, formatInviteCode } from '../lib/format.js';
import { tripAction } from '../api.js';
import { isDefiniteJoinRefusal } from '../lib/route-match.js';
import { navigate } from '../router.js';
import { peekPendingInvite, clearPendingInvite } from '../auth.js';
import { toast } from '../page.js';

const INVALID = 'That invite does not work. Ask your organizer for a new one.';

function messageFor(err) {
  if (err.code === 'trip_full') return 'This trip is full (10 travelers).';
  if (err.code === 'trip_locked') return "This trip's charter is locked, so no one new can join.";
  if (err.code === 'network') return "Can't reach GroupTrip right now. Try again in a moment.";
  if (err.code === 'invite_invalid' || err.code === 'not_found' || err.code === 'bad_request' || err.code === 'invalid_input') return INVALID;
  return "We couldn't check that invite. Try again.";
}

export function render(root, ctx) {
  const linkCode = ctx.params && ctx.params.code ? normalizeInviteCode(ctx.params.code) : '';
  // After a magic-link sign-in the code is not in the URL (N14): pick it up from storage.
  const pending = linkCode ? null : peekPendingInvite();
  const fromLink = linkCode || (pending && isPlausibleInviteCode(pending) ? normalizeInviteCode(pending) : '');
  clear(root);
  const errorP = el('p', { class: 'error-text', id: 'join-error', role: 'alert', hidden: true });

  async function join(code, button) {
    errorP.hidden = true;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = 'Checking invite...';
    try {
      const res = await tripAction('join_trip', { code });
      toast(res.alreadyMember ? 'You are already in this trip.' : "You're in. Next: fill in your preferences.");
      clearPendingInvite();
      navigate(`#/trip/${res.tripId}`);
    } catch (err) {
      if (isDefiniteJoinRefusal(err)) clearPendingInvite();
      button.disabled = false;
      button.textContent = original;
      errorP.textContent = `Error: ${messageFor(err)}`;
      errorP.hidden = false;
    }
  }

  if (fromLink) {
    const joinBtn = el('button', { type: 'button', class: 'btn', onclick: () => join(fromLink, joinBtn) }, 'Join trip');
    root.appendChild(el('div', {},
      el('h1', { id: 'page-title', tabindex: '-1' }, 'Join a trip'),
      el('div', { class: 'card' },
        el('p', {}, "You're about to join a trip."),
        errorP,
        el('div', { class: 'card-actions' }, joinBtn, el('a', { class: 'btn secondary', href: '#/trips' }, 'Not now')))));
    return;
  }

  const input = el('input', { type: 'text', id: 'invite-code', name: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-describedby': 'code-help' });
  const btn = el('button', { type: 'submit', class: 'btn' }, 'Join trip');
  const form = el('form', { novalidate: 'true' },
    el('div', { class: 'field' },
      el('label', { for: 'invite-code' }, 'Invite code'), input,
      el('p', { class: 'help', id: 'code-help' }, 'Letters and numbers, like ABCD-EFGH.')),
    errorP, btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!isPlausibleInviteCode(input.value)) {
      errorP.textContent = `Error: ${INVALID}`;
      errorP.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    join(normalizeInviteCode(input.value), btn);
  });
  input.addEventListener('blur', () => { if (isPlausibleInviteCode(input.value)) input.value = formatInviteCode(input.value); });
  root.appendChild(el('div', {}, el('h1', { id: 'page-title', tabindex: '-1' }, 'Join a trip'), form));
}
