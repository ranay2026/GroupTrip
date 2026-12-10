// S2: my trips.
import { el } from '../lib/dom.js';
import { listMyTrips } from '../data.js';
import { phaseLabel, pluralize } from '../lib/format.js';
import { mountView } from '../components/view-kit.js';

function nextStepText(t) {
  if (t.charter_status === 'preferences') return t.iHaveAnswers ? 'Waiting on the group' : 'Fill in your preferences';
  if (t.charter_status === 'voting') return 'Vote on trip shapes';
  if (t.charter_status === 'voting_closed') return t.isOrganizer ? 'Lock the charter' : 'Waiting for the organizer to lock the charter';
  return t.hasDecisions ? 'Open the Decision board' : 'Say if you\'re in';
}

export function render(root) {
  const { dispose } = mountView(root, {
    load: listMyTrips,
    build: (list) => {
      const frag = el('div', {},
        el('h1', { id: 'page-title', tabindex: '-1' }, 'My trips'),
        el('div', { class: 'card-actions' },
          el('a', { class: 'btn', href: '#/trips/new' }, '+ Create a trip'),
          el('a', { class: 'btn secondary', href: '#/join' }, 'Join a trip')));
      if (!list.length) {
        frag.appendChild(el('div', { class: 'card' },
          el('h2', {}, 'No trips yet.'),
          el('p', {}, 'Create one for your group, or join with an invite.')));
      }
      for (const t of list) {
        frag.appendChild(el('section', { class: 'card', 'aria-labelledby': `trip-${t.id}` },
          el('h2', { id: `trip-${t.id}` }, el('a', { href: `#/trip/${t.id}` }, t.name)),
          el('p', {}, el('span', { class: 'badge info' }, phaseLabel(t.charter_status, t.hasDecisions))),
          el('p', {}, `${t.travelerCount} ${pluralize(t.travelerCount, 'traveler', 'travelers')} · Your next step: ${nextStepText(t)}`),
          el('a', { class: 'btn secondary', href: `#/trip/${t.id}`, 'aria-label': `Open ${t.name}` }, 'Open trip')));
      }
      frag.appendChild(el('div', { class: 'card' },
        el('p', {}, 'Want to look around first? ', el('a', { href: 'demo.html' }, 'See the demo trip'))));
      return frag;
    },
  });
  return dispose;
}
