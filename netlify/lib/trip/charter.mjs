// /api/trip actions: Phase 1 (Trip Charter).
import { ApiError, invalidInput, wrongState } from '../http.mjs';
import { dateField, isoNow, uuidField } from './util.mjs';
import { validUuid } from '../../../public/js/lib/validate.js';

const needStatus = (trip, status) => {
  if (trip.charter_status !== status) throw wrongState('That is not possible at this stage of the charter.');
};


/** Counts approvals from active members. Returns { counts: Map<shapeId, n>, approvedBy: Map<shapeId, names[]> }. */
async function tallyVotes(repo, trip) {
  const [shapes, votes, members] = await Promise.all([repo.listShapes(trip.id), repo.listShapeVotes(trip.id), repo.listActiveMembers(trip.id)]);
  const names = new Map(members.map((m) => [m.id, m.display_name]));
  const counts = new Map(shapes.map((s) => [s.id, 0]));
  const approvedBy = new Map(shapes.map((s) => [s.id, []]));
  for (const v of votes) {
    if (!names.has(v.member_id)) continue;
    for (const sid of new Set(v.shape_ids || [])) {
      if (!counts.has(sid)) continue;
      counts.set(sid, counts.get(sid) + 1);
      approvedBy.get(sid).push(names.get(v.member_id));
    }
  }
  return { shapes, counts, approvedBy };
}

async function closeVotingCore(ctx, trip) {
  const { shapes, counts } = await tallyVotes(ctx.deps.repo, trip);
  const max = Math.max(0, ...counts.values());
  const winners = shapes.filter((s) => counts.get(s.id) === max).map((s) => s.id);
  const single = winners.length === 1;
  await ctx.deps.repo.updateTrip(trip.id, { charter_status: 'voting_closed', winning_shape_id: single ? winners[0] : null, tie_shape_ids: single ? null : winners });
  return { winnerShapeId: single ? winners[0] : null, tieShapeIds: single ? null : winners };
}

async function lockCore(ctx, trip, commitmentDeadline) {
  const { repo } = ctx.deps;
  const { shapes, counts, approvedBy } = await tallyVotes(repo, trip);
  const shape = shapes.find((s) => s.id === trip.winning_shape_id);
  if (!shape) throw wrongState('Pick a winning shape first.');
  const members = await repo.listActiveMembers(trip.id);
  const ids = new Set(members.map((m) => m.id));
  const answers = (await repo.listAnswers(trip.id)).filter((a) => ids.has(a.member_id));
  const seen = new Set();
  const nonNegotiables = [];
  for (const a of answers) for (const item of a.non_negotiables || []) {
    const t = String(item).trim();
    const k = t.toLowerCase();
    if (!t || /^none\.?$/.test(k) || seen.has(k)) continue;
    seen.add(k);
    nonNegotiables.push(t);
  }
  const lockedAt = isoNow(ctx);
  const charter = { shapeId: shape.id, title: shape.title, summary: shape.summary, tripShape: shape.trip_shape,
    window: { startMonth: shape.window_start_month, endMonth: shape.window_end_month },
    lengthDays: { min: shape.length_min_days, max: shape.length_max_days }, budgetBand: shape.budget_band,
    vibes: shape.vibes || [], nonNegotiables, commitmentDeadline, lockedAt };
  await repo.updateTrip(trip.id, { charter, charter_status: 'locked', locked_at: lockedAt, commitment_deadline: commitmentDeadline });
  await repo.insertLog({ trip_id: trip.id, kind: 'charter_locked', entry: { ...charter,
    votes: shapes.map((s) => ({ shapeId: s.id, title: s.title, approvals: counts.get(s.id), approvedBy: approvedBy.get(s.id) })) } });
}

export const openVoting = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    const { trip, body, today } = ctx;
    needStatus(trip, 'preferences');
    const shapes = await ctx.deps.repo.listShapes(trip.id);
    if (shapes.length < 2 || shapes.length > 3) throw wrongState('Make the trip shapes first.');
    const votingDeadline = dateField(body, 'votingDeadline', { optional: true });
    const commitmentDeadline = dateField(body, 'commitmentDeadline', { optional: true });
    if (votingDeadline) {
      if (votingDeadline < today) throw invalidInput('votingDeadline', 'The voting deadline cannot be in the past.');
      if (!commitmentDeadline) throw invalidInput('commitmentDeadline', 'Add a commitment deadline too.');
      if (commitmentDeadline <= votingDeadline) throw invalidInput('commitmentDeadline', 'It must be after the voting deadline.');
    } else if (commitmentDeadline && commitmentDeadline <= today) {
      throw invalidInput('commitmentDeadline', 'It must be in the future.');
    }
    await ctx.deps.repo.updateTrip(trip.id, { charter_status: 'voting', voting_deadline: votingDeadline, commitment_deadline: commitmentDeadline });
    return {};
  }
};

export const castShapeVote = {
  auth: 'member', target: 'trip',
  async run(ctx) {
    const { trip, body, member, today } = ctx;
    needStatus(trip, 'voting');
    if (trip.voting_deadline && today > trip.voting_deadline) throw new ApiError(409, 'deadline_passed', 'Voting has closed.');
    const ids = body.shapeIds;
    if (!Array.isArray(ids) || ids.length > 3 || ids.some((i) => !validUuid(i).ok) || new Set(ids).size !== ids.length) {
      throw invalidInput('shapeIds', 'Choose up to 3 shapes.');
    }
    const shapes = await ctx.deps.repo.listShapes(trip.id);
    const known = new Set(shapes.map((s) => s.id));
    const clean = ids.map((i) => i.toLowerCase());
    if (clean.some((i) => !known.has(i))) throw invalidInput('shapeIds', 'Choose from the shapes on this trip.');
    await ctx.deps.repo.upsertShapeVote({ trip_id: trip.id, member_id: member.id, shape_ids: clean, updated_at: isoNow(ctx) });
    return {};
  }
};

export const closeVoting = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    needStatus(ctx.trip, 'voting');
    return closeVotingCore(ctx, ctx.trip);
  }
};

export const resolveTie = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    needStatus(ctx.trip, 'voting_closed');
    const shapeId = uuidField(ctx.body, 'shapeId');
    if (!(ctx.trip.tie_shape_ids || []).includes(shapeId)) throw invalidInput('shapeId', 'Choose one of the tied shapes.');
    await ctx.deps.repo.updateTrip(ctx.trip.id, { winning_shape_id: shapeId, tie_shape_ids: null });
    return {};
  }
};

export const lockCharter = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    const { trip, today } = ctx;
    needStatus(trip, 'voting_closed');
    if (!trip.winning_shape_id) throw wrongState('Resolve the tie first.');
    const deadline = dateField(ctx.body, 'commitmentDeadline');
    if (deadline <= today) throw invalidInput('commitmentDeadline', 'The commitment deadline must be in the future.');
    await lockCore(ctx, trip, deadline);
    return {};
  }
};

export const setCommitment = {
  auth: 'member', target: 'trip',
  async run(ctx) {
    const { trip, today } = ctx;
    needStatus(trip, 'locked');
    if (!trip.commitment_deadline || today > trip.commitment_deadline) throw new ApiError(409, 'deadline_passed', 'The commitment deadline has passed.');
    if (!['in', 'out'].includes(ctx.body.status)) throw invalidInput('status', 'Choose in or out.');
    await ctx.deps.repo.upsertCommitment({ trip_id: trip.id, member_id: ctx.member.id, status: ctx.body.status, updated_at: isoNow(ctx) });
    return {};
  }
};

/** Idempotent deadline sweep, called on every trip page load. */
export const refresh = {
  auth: 'member', target: 'trip',
  async run(ctx) {
    let trip = ctx.trip;
    let changed = false;
    if (trip.charter_status === 'voting' && trip.voting_deadline && ctx.today > trip.voting_deadline) {
      await closeVotingCore(ctx, trip);
      trip = await ctx.deps.repo.getTrip(trip.id);
      changed = true;
    }
    // Auto-lock only on the voting-deadline path, with a single winner and a commitment deadline already set.
    if (trip.charter_status === 'voting_closed' && trip.voting_deadline && ctx.today > trip.voting_deadline
      && trip.winning_shape_id && !trip.tie_shape_ids && trip.commitment_deadline) {
      await lockCore(ctx, trip, trip.commitment_deadline);
      changed = true;
    }
    return { changed };
  }
};
