// /api/trip actions: profile, trips, invites, members.
import { ApiError, invalidInput, notFound, wrongState } from '../http.mjs';
import { validDisplayName, validTripName, validText } from '../../../public/js/lib/validate.js';
import { LIMITS } from '../../../public/js/lib/limits.js';
import { isoNow, uuidField, newInviteCode, normalizeCode } from './util.mjs';
import { takeHourly } from '../quota.mjs';

// N11: join attempts per user per hour. Counted with the atomic quota ledger (task 'join'), before the invite code is looked up.
export const JOIN_PER_HOUR = 10;

const inviteConflict = (err) => err && (err.code === '23505' || err.name === 'DbError' && err.code === '23505');

async function issueInvite(ctx, tripId) {
  for (let i = 0; i < 4; i++) {
    const code = newInviteCode(ctx.deps.randomBytes);
    try {
      await ctx.deps.repo.upsertInvite(tripId, code);
      return code;
    } catch (err) {
      if (!inviteConflict(err)) throw err;
    }
  }
  throw new ApiError(500, 'internal', 'Something went wrong. Please try again.');
}

export const setProfile = {
  auth: 'user',
  async run(ctx) {
    const name = validDisplayName(ctx.body.displayName);
    if (!name.ok) throw invalidInput('displayName', `Use 1 to ${LIMITS.displayName} characters.`);
    await ctx.deps.repo.upsertProfile(ctx.user.id, name.value, isoNow(ctx));
    await ctx.deps.repo.updateMemberNames(ctx.user.id, name.value);
    return {};
  }
};

export const createTrip = {
  auth: 'user',
  async run(ctx) {
    const { repo } = ctx.deps;
    const name = validTripName(ctx.body.name);
    if (!name.ok) throw invalidInput('name', `Use 1 to ${LIMITS.tripName} characters.`);
    let hint = null;
    if (ctx.body.destinationHint !== undefined && ctx.body.destinationHint !== null && ctx.body.destinationHint !== '') {
      const h = validText(ctx.body.destinationHint, 120, { multiline: false });
      if (!h.ok) throw invalidInput('destinationHint', 'Use up to 120 characters.');
      hint = h.value;
    }
    const profile = await repo.getProfile(ctx.user.id);
    if (!profile) throw wrongState('Set a display name first.');
    const trip = await repo.insertTrip({ name: name.value, destination_hint: hint, is_demo: false, charter_status: 'preferences' });
    const member = await repo.insertMember({ trip_id: trip.id, user_id: ctx.user.id, display_name: profile.display_name, role: 'organizer' });
    await repo.updateTrip(trip.id, { organizer_member_id: member.id });
    await issueInvite(ctx, trip.id);
    return { tripId: trip.id };
  }
};

export const joinTrip = {
  auth: 'user',
  async run(ctx) {
    const { repo } = ctx.deps;
    await takeHourly(ctx.deps, { userId: ctx.user.id, task: 'join', perHour: JOIN_PER_HOUR });
    const code = normalizeCode(ctx.body.code);
    const invite = code ? await repo.getInviteByCode(code) : null;
    const trip = invite ? await repo.getTrip(invite.trip_id) : null;
    if (!trip || trip.is_demo) throw new ApiError(404, 'invite_invalid', 'That invite link is not valid.');
    const profile = await repo.getProfile(ctx.user.id);
    if (!profile) throw wrongState('Set a display name first.');
    const all = await repo.listMembers(trip.id);
    const mine = all.find((m) => m.user_id === ctx.user.id);
    if (mine && !mine.removed_at) return { tripId: trip.id, alreadyMember: true };
    if (mine && mine.removed_at) throw new ApiError(404, 'invite_invalid', 'That invite link is not valid.');
    if (trip.charter_status === 'locked') throw new ApiError(409, 'trip_locked', 'This trip has already locked its charter.');
    if (all.filter((m) => !m.removed_at).length >= LIMITS.maxTravelers) throw new ApiError(409, 'trip_full', 'This trip is full.');
    try {
      await repo.insertMember({ trip_id: trip.id, user_id: ctx.user.id, display_name: profile.display_name, role: 'traveler' });
    } catch (err) {
      // The count above is only a fast path. The database trigger is the real guard (QA BUG-1): SQLSTATE GT010 'trip_full'.
      if (err && err.code === 'GT010') throw new ApiError(409, 'trip_full', 'This trip is full.');
      if (err && err.code === '23505') return { tripId: trip.id, alreadyMember: true }; // two simultaneous joins by the same user
      throw err;
    }
    return { tripId: trip.id };
  }
};

export const regenerateInvite = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    return { code: await issueInvite(ctx, ctx.trip.id) };
  }
};

export const removeMember = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    const memberId = uuidField(ctx.body, 'memberId');
    if (ctx.trip.charter_status === 'locked') throw new ApiError(409, 'trip_locked', 'The charter is locked.');
    if (memberId === ctx.member.id) throw invalidInput('memberId', 'You cannot remove yourself.');
    const target = await ctx.deps.repo.getMemberById(ctx.trip.id, memberId);
    if (!target || target.removed_at) throw notFound();
    if (target.role === 'organizer') throw invalidInput('memberId', 'You cannot remove the organizer.');
    await ctx.deps.repo.updateMember(memberId, { removed_at: isoNow(ctx) });
    return {};
  }
};
