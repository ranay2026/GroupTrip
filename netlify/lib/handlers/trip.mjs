// POST /api/trip: all state changes (JWT required). Body: { action, ...params }.
// For every action: verify the JWT, resolve the trip, check membership, then the role, then the preconditions.
// A non-member and a missing trip get the same 404. Demo trips are rejected with 403 demo_read_only.
import { json, runHandler, readJson, badRequest, notFound, ApiError } from '../http.mjs';
import { requireUser, requireMember, requireOrganizer, requireUuid } from '../auth.mjs';
import { utcDate } from '../../../public/js/lib/booking.js';
import * as members from '../trip/members.mjs';
import * as charter from '../trip/charter.mjs';
import * as decisions from '../trip/decisions.mjs';

const ACTIONS = {
  set_profile: members.setProfile, create_trip: members.createTrip, join_trip: members.joinTrip,
  regenerate_invite: members.regenerateInvite, remove_member: members.removeMember, refresh: charter.refresh,
  open_voting: charter.openVoting, cast_shape_vote: charter.castShapeVote, close_voting: charter.closeVoting,
  resolve_tie: charter.resolveTie, lock_charter: charter.lockCharter, set_commitment: charter.setCommitment,
  setup_decisions: decisions.setupDecisions, start_decision: decisions.startDecision, skip_decision: decisions.skipDecision,
  set_decision_place: decisions.setDecisionPlace, add_option: decisions.addOption, remove_option: decisions.removeOption,
  compare_start: decisions.compareStart, cast_decision_vote: decisions.castDecisionVote, close_round: decisions.closeRound,
  organizer_decide: decisions.organizerDecide
};

export function createTripHandler(deps) {
  return (req, context) => runHandler(deps, 'trip', req, context, { methods: ['POST'] }, async ({ meta }) => {
    const user = await requireUser(deps, req);
    const body = await readJson(req);
    const def = typeof body.action === 'string' && Object.hasOwn(ACTIONS, body.action) ? ACTIONS[body.action] : null;
    if (!def) throw badRequest('Unknown action.');
    meta.action = body.action;
    const now = deps.now();
    const ctx = { deps, user, body, now, today: utcDate(now), trip: null, member: null, decision: null, option: null };

    if (def.target) {
      let tripId;
      if (def.target === 'trip') {
        tripId = requireUuid(body.tripId, 'tripId');
      } else if (def.target === 'decision') {
        ctx.decision = await deps.repo.getDecision(requireUuid(body.decisionId, 'decisionId'));
        if (!ctx.decision) throw notFound();
        tripId = ctx.decision.trip_id;
      } else {
        ctx.option = await deps.repo.getOption(requireUuid(body.optionId, 'optionId'));
        if (!ctx.option) throw notFound();
        ctx.decision = await deps.repo.getDecision(ctx.option.decision_id);
        if (!ctx.decision) throw notFound();
        tripId = ctx.decision.trip_id;
      }
      const found = await requireMember(deps, user.id, tripId);
      ctx.trip = found.trip;
      ctx.member = found.member;
      if (def.auth === 'organizer') requireOrganizer(ctx.member);
    }
    if (def.auth !== 'user' && !def.target) throw new ApiError(500, 'internal', 'Something went wrong. Please try again.');
    return json({ ok: true, ...(await def.run(ctx)) });
  });
}
