// Loads the trip and who is in it, builds the ctx every trip view receives, mounts the view.
import { loadTrip, loadMembers } from './data.js';
import { getSession } from './auth.js';
import { tripAction } from './api.js';
import { tripHref } from './lib/route-match.js';
import { setTripNav, setPageTitle, focusHeading } from './page.js';
import { clear, el } from './lib/dom.js';
import { errorCard, skeleton } from './components/view-kit.js';

const TAB_TITLES = {
  '': 'Overview', preferences: 'My preferences', charter: 'Charter', board: 'Decision board', log: 'Decision log', agents: 'Agents',
};

/**
 * Returns a router render function for one trip sub-page.
 *  options: { demo, config, tripIdFor(params), sub, view }
 */
export function tripRoute({ demo, config, sub, view, tripIdFor }) {
  return async (params) => {
    const root = document.getElementById('view-root');
    clear(root);
    root.setAttribute('aria-busy', 'true');
    root.appendChild(skeleton());
    const tripId = tripIdFor(params);
    let userId = null;
    if (!demo) {
      const session = await getSession();
      userId = session ? session.user.id : null;
      // Idempotent deadline sweep on every trip page load (contract 6.3 "refresh"). Failure is fine.
      await tripAction('refresh', { tripId }).catch(() => {});
    }

    async function scope() {
      const [trip, members] = await Promise.all([loadTrip(tripId), loadMembers(tripId)]);
      if (!trip) {
        const err = new Error('not_found');
        err.notFound = true;
        throw err;
      }
      const active = members.filter((m) => !m.removed_at);
      const me = demo ? null : active.find((m) => m.user_id === userId) || null;
      if (!demo && !me) {
        const err = new Error('not_found');
        err.notFound = true;
        throw err;
      }
      return {
        trip, members, activeMembers: active, me,
        memberId: me ? me.id : null,
        isOrganizer: Boolean(me && me.role === 'organizer'),
      };
    }

    let first;
    try {
      first = await scope();
    } catch (err) {
      root.setAttribute('aria-busy', 'false');
      clear(root);
      root.appendChild(errorCard(() => window.dispatchEvent(new HashChangeEvent('hashchange')), {
        notFound: Boolean(err.notFound), backHref: demo ? 'index.html' : '#/trips',
        message: demo ? "The demo isn't available right now. Try again in a moment." : null,
      }));
      setPageTitle(err.notFound ? 'Trip not found' : 'Something went wrong');
      return undefined;
    }

    setTripNav({ demo, tripId, current: sub });
    setPageTitle(TAB_TITLES[sub], first.trip.name);
    const ctx = {
      tripId, demo, readOnly: demo, config, params, userId,
      trip: first.trip, members: first.members, activeMembers: first.activeMembers,
      me: first.me, memberId: first.memberId, isOrganizer: first.isOrganizer,
      scope,
      link: (s = '', extra = '') => tripHref(demo, tripId, s, extra),
    };
    clear(root);
    const dispose = await view.render(root, ctx);
    focusHeading(root);
    return () => {
      if (typeof dispose === 'function') dispose();
      setTripNav({});
    };
  };
}

export function readOnlyNote() {
  return el('p', { class: 'muted' }, 'Demo is read-only.');
}
