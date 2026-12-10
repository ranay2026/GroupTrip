// /api/trip: Phase 1 (Trip Charter) actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTripHandler } from '../../netlify/lib/handlers/trip.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { post } from '../helpers/request.mjs';
import { assertNoCeilings } from '../helpers/assert-privacy.mjs';

const CEILINGS = [2347, 3182, 1763];
const shapeRow = (tripId, i, extra = {}) => ({ trip_id: tripId, position: i + 1, title: `Shape ${'ABC'[i]}`, summary: 'A sample shape.', who_gains: 'Everyone a little', who_gives: 'Nobody a lot',
  trip_shape: 'one_base', window_start_month: 6, window_end_month: 8, length_min_days: 7, length_max_days: 10, budget_band: 'mid_range', vibes: ['relaxed'], ...extra });

async function setup({ shapes = 3, status = 'preferences' } = {}) {
  const h = createHarness();
  const w = await h.seedTrip({ travelers: 2, ceilings: CEILINGS, charterStatus: status });
  const rows = shapes ? await h.repo.replaceShapes(w.tripId, Array.from({ length: shapes }, (_, i) => shapeRow(w.tripId, i))) : [];
  const handler = createTripHandler(h.deps());
  const t = async (who, body) => {
    const r = await post(handler, '/api/trip', who.token, { tripId: w.tripId, ...body });
    assertNoCeilings(r.text, CEILINGS, body.action);
    return r;
  };
  return { h, w, rows, t, trip: () => h.repo.getTrip(w.tripId) };
}
const vote = (t, who, ids) => t(who, { action: 'cast_shape_vote', shapeIds: ids });

test('open_voting: needs 2 or 3 shapes and valid deadlines, and only from the preferences stage', async () => {
  for (const n of [0, 1]) {
    const { w, t } = await setup({ shapes: n });
    assert.equal((await t(w.organizer, { action: 'open_voting' })).body.error.code, 'wrong_state');
  }
  const { w, t, trip } = await setup();
  assert.equal((await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-09', commitmentDeadline: '2027-02-01' })).body.error.field, 'votingDeadline');
  assert.equal((await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-20' })).body.error.field, 'commitmentDeadline');
  assert.equal((await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-20', commitmentDeadline: '2026-12-20' })).body.error.field, 'commitmentDeadline');
  assert.equal((await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-13-40', commitmentDeadline: '2027-02-01' })).status, 400);
  assert.equal((await trip()).charter_status, 'preferences');
  const ok = await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-20', commitmentDeadline: '2027-02-01' });
  assert.deepEqual(ok.body, { ok: true });
  const row = await trip();
  assert.equal(row.charter_status, 'voting'); assert.equal(row.voting_deadline, '2026-12-20'); assert.equal(row.commitment_deadline, '2027-02-01');
  assert.equal((await t(w.organizer, { action: 'open_voting' })).body.error.code, 'wrong_state');
});

test('open_voting without a deadline is allowed (the organizer closes it)', async () => {
  const { w, t, trip } = await setup({ shapes: 2 });
  assert.equal((await t(w.organizer, { action: 'open_voting' })).status, 200);
  assert.equal((await trip()).voting_deadline, null);
});

test('cast_shape_vote: only while voting, only this trip\'s shapes, up to 3 unique; a ballot can be changed', async () => {
  const { h, w, rows, t } = await setup();
  assert.equal((await vote(t, w.members[1], [rows[0].id])).body.error.code, 'wrong_state', 'not open yet');
  await t(w.organizer, { action: 'open_voting' });
  assert.equal((await vote(t, w.members[1], [rows[0].id, rows[1].id])).status, 200);
  assert.deepEqual((await h.repo.listShapeVotes(w.tripId))[0].shape_ids, [rows[0].id, rows[1].id]);
  assert.equal((await vote(t, w.members[1], [rows[2].id])).status, 200);
  assert.equal((await h.repo.listShapeVotes(w.tripId)).length, 1, 'one ballot per member');
  assert.equal((await vote(t, w.members[1], [])).status, 200, 'abstain is a valid ballot');
  for (const ids of [[rows[0].id, rows[0].id], [rows[0].id, rows[1].id, rows[2].id, rows[0].id], ['nope'], 'x', null, ['30000000-0000-4000-8000-000000000009']]) {
    const r = await vote(t, w.members[1], ids);
    assert.equal(r.status, 400, JSON.stringify(ids));
    assert.equal(r.body.error.field, 'shapeIds');
  }
  const other = await h.seedTrip({ travelers: 0 });
  const foreign = await h.repo.replaceShapes(other.tripId, [shapeRow(other.tripId, 0)]);
  assert.equal((await vote(t, w.members[1], [foreign[0].id])).status, 400, 'a shape from another trip is rejected');
});

test('cast_shape_vote after the voting deadline is deadline_passed', async () => {
  const { h, w, rows, t } = await setup();
  await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-11', commitmentDeadline: '2027-02-01' });
  h.setNow(Date.parse('2026-12-12T09:00:00Z'));
  assert.equal((await vote(t, w.members[1], [rows[0].id])).body.error.code, 'deadline_passed');
});

test('close_voting: a single top shape wins; a tie waits for the organizer; no ballots is a tie of all', async () => {
  let s = await setup();
  await s.t(s.w.organizer, { action: 'open_voting' });
  await vote(s.t, s.w.organizer, [s.rows[0].id, s.rows[1].id]);
  await vote(s.t, s.w.members[1], [s.rows[1].id]);
  await vote(s.t, s.w.members[2], [s.rows[1].id, s.rows[2].id]);
  let r = await s.t(s.w.organizer, { action: 'close_voting' });
  assert.deepEqual(r.body, { ok: true, winnerShapeId: s.rows[1].id, tieShapeIds: null });
  let trip = await s.trip();
  assert.equal(trip.charter_status, 'voting_closed'); assert.equal(trip.winning_shape_id, s.rows[1].id);
  assert.equal((await s.t(s.w.organizer, { action: 'close_voting' })).body.error.code, 'wrong_state');

  s = await setup();
  await s.t(s.w.organizer, { action: 'open_voting' });
  await vote(s.t, s.w.organizer, [s.rows[0].id]);
  await vote(s.t, s.w.members[1], [s.rows[1].id]);
  r = await s.t(s.w.organizer, { action: 'close_voting' });
  assert.equal(r.body.winnerShapeId, null);
  assert.deepEqual([...r.body.tieShapeIds].sort(), [s.rows[0].id, s.rows[1].id].sort());
  trip = await s.trip();
  assert.equal(trip.winning_shape_id, null); assert.equal(trip.tie_shape_ids.length, 2);

  s = await setup();
  await s.t(s.w.organizer, { action: 'open_voting' });
  r = await s.t(s.w.organizer, { action: 'close_voting' });
  assert.equal(r.body.tieShapeIds.length, 3);
});

test('votes from removed members do not count', async () => {
  const { w, rows, t } = await setup();
  await t(w.organizer, { action: 'open_voting' });
  await vote(t, w.members[1], [rows[0].id]);
  await vote(t, w.members[2], [rows[1].id]);
  await vote(t, w.organizer, [rows[1].id]);
  await t(w.organizer, { action: 'remove_member', memberId: w.members[2].memberId });
  await vote(t, w.members[1], [rows[0].id]);
  const r = await t(w.organizer, { action: 'close_voting' });
  assert.equal(r.body.winnerShapeId, null, '1 vs 1 after the removal is a tie');
});

test('resolve_tie: only a tied shape; then the charter can lock', async () => {
  const { w, rows, t, trip } = await setup();
  await t(w.organizer, { action: 'open_voting' });
  await vote(t, w.organizer, [rows[0].id]);
  await vote(t, w.members[1], [rows[1].id]);
  await t(w.organizer, { action: 'close_voting' });
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-02-01' })).body.error.code, 'wrong_state', 'tie must be resolved first');
  assert.equal((await t(w.organizer, { action: 'resolve_tie', shapeId: rows[2].id })).body.error.field, 'shapeId');
  assert.equal((await t(w.members[1], { action: 'resolve_tie', shapeId: rows[0].id })).status, 403);
  assert.equal((await t(w.organizer, { action: 'resolve_tie', shapeId: rows[1].id })).status, 200);
  const row = await trip();
  assert.equal(row.winning_shape_id, rows[1].id); assert.equal(row.tie_shape_ids, null);
});

test('lock_charter: snapshot with the de-duplicated union of non-negotiables, a log entry, and a future deadline', async () => {
  const { h, w, rows, t, trip } = await setup();
  const answers = h.table('charter_answers');
  answers[0].non_negotiables = ['Step-free access', 'None'];
  answers[1].non_negotiables = ['step-free access', 'Vegetarian food'];
  answers[2].non_negotiables = ['None'];
  await t(w.organizer, { action: 'open_voting' });
  await vote(t, w.organizer, [rows[0].id]);
  await vote(t, w.members[1], [rows[0].id, rows[1].id]);
  await t(w.organizer, { action: 'close_voting' });
  assert.equal((await t(w.members[1], { action: 'lock_charter', commitmentDeadline: '2027-02-01' })).status, 403);
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2026-12-10' })).body.error.field, 'commitmentDeadline');
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: 'soon' })).status, 400);
  assert.equal((await t(w.organizer, { action: 'lock_charter' })).status, 400);
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-02-01' })).status, 200);
  const row = await trip();
  assert.equal(row.charter_status, 'locked'); assert.equal(row.commitment_deadline, '2027-02-01'); assert.ok(row.locked_at);
  assert.deepEqual(row.charter.nonNegotiables, ['Step-free access', 'Vegetarian food']);
  assert.equal(row.charter.shapeId, rows[0].id);
  assert.deepEqual(row.charter.window, { startMonth: 6, endMonth: 8 });
  assert.deepEqual(row.charter.lengthDays, { min: 7, max: 10 });
  assert.equal(row.charter.budgetBand, 'mid_range');
  assert.equal(row.charter.commitmentDeadline, '2027-02-01');
  const [log] = h.table('decision_log');
  assert.equal(log.kind, 'charter_locked');
  assert.equal(log.entry.votes.find((v) => v.shapeId === rows[0].id).approvals, 2);
  assert.deepEqual(log.entry.votes.find((v) => v.shapeId === rows[0].id).approvedBy.sort(), ['Test Traveler A', 'Test Traveler B']);
  assertNoCeilings(JSON.stringify([row.charter, log.entry]), CEILINGS, 'snapshot and log');
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-03-01' })).body.error.code, 'wrong_state', 'already locked');
});

test('refresh: closes voting and locks only after the voting deadline, once, with the preset commitment date', async () => {
  const { h, w, rows, t, trip } = await setup();
  await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-12', commitmentDeadline: '2027-02-01' });
  await vote(t, w.organizer, [rows[2].id]);
  await vote(t, w.members[1], [rows[2].id]);
  assert.deepEqual((await t(w.members[2], { action: 'refresh' })).body, { ok: true, changed: false }, 'before the deadline nothing happens');
  assert.equal((await trip()).charter_status, 'voting');
  h.setNow(Date.parse('2026-12-12T23:00:00Z'));
  assert.equal((await t(w.members[2], { action: 'refresh' })).body.changed, false, 'the deadline day itself is still open');
  h.setNow(Date.parse('2026-12-13T00:01:00Z'));
  assert.deepEqual((await t(w.members[2], { action: 'refresh' })).body, { ok: true, changed: true });
  const row = await trip();
  assert.equal(row.charter_status, 'locked'); assert.equal(row.winning_shape_id, rows[2].id); assert.equal(row.commitment_deadline, '2027-02-01');
  assert.equal(h.table('decision_log').length, 1);
  assert.equal((await t(w.members[2], { action: 'refresh' })).body.changed, false, 'idempotent');
  assert.equal(h.table('decision_log').length, 1);
});

test('refresh: a tie after the deadline stays closed for the organizer; no deadline means no automatic change', async () => {
  const { h, w, rows, t, trip } = await setup();
  await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-12', commitmentDeadline: '2027-02-01' });
  await vote(t, w.organizer, [rows[0].id]);
  await vote(t, w.members[1], [rows[1].id]);
  h.setNow(Date.parse('2026-12-14T09:00:00Z'));
  assert.equal((await t(w.members[2], { action: 'refresh' })).body.changed, true);
  const row = await trip();
  assert.equal(row.charter_status, 'voting_closed'); assert.equal(row.tie_shape_ids.length, 2);
  const s = await setup({ shapes: 2 });
  await s.t(s.w.organizer, { action: 'open_voting' });
  s.h.setNow(Date.parse('2027-06-01T00:00:00Z'));
  assert.equal((await s.t(s.w.organizer, { action: 'refresh' })).body.changed, false);
  assert.equal((await s.trip()).charter_status, 'voting');
});

test('refresh never auto-locks after the organizer closed voting or resolved a tie, even when the deadline has passed', async () => {
  const manual = await setup();
  await manual.t(manual.w.organizer, { action: 'open_voting', votingDeadline: '2026-12-12', commitmentDeadline: '2027-02-01' });
  await vote(manual.t, manual.w.organizer, [manual.rows[2].id]);
  assert.equal((await manual.t(manual.w.organizer, { action: 'close_voting' })).status, 200); // closed early by hand
  manual.h.setNow(Date.parse('2026-12-14T09:00:00Z'));
  assert.equal((await manual.t(manual.w.members[2], { action: 'refresh' })).body.changed, false);
  assert.equal((await manual.trip()).charter_status, 'voting_closed', 'the organizer chooses the date when pressing Lock');
  assert.equal(manual.h.table('decision_log').length, 0);

  const tie = await setup();
  await tie.t(tie.w.organizer, { action: 'open_voting', votingDeadline: '2026-12-12', commitmentDeadline: '2027-02-01' });
  await vote(tie.t, tie.w.organizer, [tie.rows[0].id]);
  await vote(tie.t, tie.w.members[1], [tie.rows[1].id]);
  tie.h.setNow(Date.parse('2026-12-14T09:00:00Z'));
  assert.equal((await tie.t(tie.w.members[2], { action: 'refresh' })).body.changed, true); // the sweep closes it (tie)
  assert.equal((await tie.t(tie.w.organizer, { action: 'resolve_tie', shapeId: tie.rows[1].id })).status, 200);
  assert.equal((await tie.t(tie.w.members[2], { action: 'refresh' })).body.changed, false);
  assert.equal((await tie.trip()).charter_status, 'voting_closed', 'a resolved tie is not locked automatically');
  assert.equal(tie.h.table('decision_log').length, 0);
});

test('simultaneous refreshes after the deadline: exactly one closes and locks, one log entry, the rest report changed:false', async () => {
  const { h, w, rows, t, trip } = await setup();
  await t(w.organizer, { action: 'open_voting', votingDeadline: '2026-12-12', commitmentDeadline: '2027-02-01' });
  await vote(t, w.organizer, [rows[2].id]);
  await vote(t, w.members[1], [rows[2].id]);
  h.setNow(Date.parse('2026-12-13T00:01:00Z'));
  const rs = await Promise.all([w.organizer, w.members[1], w.members[2], w.members[2], w.organizer].map((who) => t(who, { action: 'refresh' })));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(rs.filter((r) => r.body.changed).length, 1);
  assert.equal((await trip()).charter_status, 'locked');
  assert.equal(h.table('decision_log').filter((l) => l.kind === 'charter_locked').length, 1);
});

test('compare-and-set: two simultaneous close_voting or lock_charter calls give one 200 and one 409 wrong_state', async () => {
  const { h, w, rows, t, trip } = await setup();
  await t(w.organizer, { action: 'open_voting' });
  await vote(t, w.organizer, [rows[0].id]);
  const closes = await Promise.all([t(w.organizer, { action: 'close_voting' }), t(w.organizer, { action: 'close_voting' })]);
  assert.deepEqual(closes.map((r) => r.status).sort(), [200, 409]);
  assert.equal(closes.find((r) => r.status === 409).body.error.code, 'wrong_state');
  const locks = await Promise.all([t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-02-01' }), t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-02-01' })]);
  assert.deepEqual(locks.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await trip()).charter_status, 'locked');
  assert.equal(h.table('decision_log').filter((l) => l.kind === 'charter_locked').length >= 1, true);
});

test('lock_charter write order: the log entry is written before the status flip and is not duplicated on a retry', async () => {
  const { h, w, rows, t, trip } = await setup();
  await t(w.organizer, { action: 'open_voting' });
  await vote(t, w.organizer, [rows[0].id]);
  await t(w.organizer, { action: 'close_voting' });
  // the status flip fails once (a failed write after the log entry)
  const realUpdate = h.db.update;
  let failed = false;
  h.db.update = async (table, where, patch) => {
    if (table === 'trips' && patch.charter_status === 'locked' && !failed) { failed = true; throw new Error('boom'); }
    return realUpdate(table, where, patch);
  };
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-02-01' })).status, 500);
  assert.equal((await trip()).charter_status, 'voting_closed');
  assert.equal(h.table('decision_log').length, 1, 'the log entry went first');
  assert.equal((await t(w.organizer, { action: 'lock_charter', commitmentDeadline: '2027-02-01' })).status, 200, 'the retry converges');
  assert.equal(h.table('decision_log').length, 1, 'no duplicate on retry');
  assert.equal((await trip()).charter_status, 'locked');
});

test('set_commitment: in or out until the commitment deadline, then deadline_passed; can be changed before it', async () => {
  const { h, w, t } = await setup({ status: 'locked' });
  await h.repo.updateTrip(w.tripId, { commitment_deadline: '2027-02-01' });
  assert.equal((await t(w.members[1], { action: 'set_commitment', status: 'maybe' })).body.error.field, 'status');
  assert.equal((await t(w.members[1], { action: 'set_commitment', status: 'in' })).status, 200);
  assert.equal((await t(w.members[1], { action: 'set_commitment', status: 'out' })).status, 200);
  assert.deepEqual(h.table('commitments').map((c) => c.status), ['out']);
  h.setNow(Date.parse('2027-02-01T23:59:00Z'));
  assert.equal((await t(w.members[2], { action: 'set_commitment', status: 'in' })).status, 200, 'the deadline day is included');
  h.setNow(Date.parse('2027-02-02T00:01:00Z'));
  const late = await t(w.members[2], { action: 'set_commitment', status: 'out' });
  assert.equal(late.status, 409); assert.equal(late.body.error.code, 'deadline_passed');
  const open = await setup();
  assert.equal((await open.t(open.w.members[1], { action: 'set_commitment', status: 'in' })).body.error.code, 'wrong_state', 'not locked yet');
});
