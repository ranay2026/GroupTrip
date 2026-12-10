// QA (Mateo) v1 gap-fillers: edge cases the feature tests did not pin down. Fake data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTripHandler } from '../../netlify/lib/handlers/trip.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { createFakeFetch, frankfurterLatest, frankfurterCurrencies } from '../helpers/fake-fetch.mjs';
import { post } from '../helpers/request.mjs';
import { assertNoCeilings } from '../helpers/assert-privacy.mjs';

const CEILINGS = [2347, 3182, 1763];

async function setup(opts = {}) {
  const h = createHarness();
  const w = await h.seedTrip({ travelers: 2, ceilings: CEILINGS, ...opts });
  const f = createFakeFetch();
  f.on('/v1/latest', () => frankfurterLatest('2026-12-09', { EUR: 0.92 }));
  f.on('/v1/currencies', () => frankfurterCurrencies(['EUR']));
  const handler = createTripHandler(h.deps({ fetch: f.fetch }));
  const t = async (who, body) => {
    const r = await post(handler, '/api/trip', who.token, body);
    assertNoCeilings(r.text, CEILINGS, body.action);
    return r;
  };
  return { h, w, t };
}

test('AC-DB-19 boundary: a price equal to the lowest ceiling stays, one dollar above is filtered, with the same generic reason', async () => {
  const { h, w, t } = await setup({ charterStatus: 'locked' });
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'hotel', priority: 1, decide_by: '2027-04-04', urgent: false, status: 'collecting', round: 1 }]);
  const mk = (label, amount) => h.repo.insertOption({ decision_id: d.id, trip_id: w.tripId, round: 1, label, title: `Option ${label}`, price_amount: amount,
    price_currency: 'USD', price_basis: 'per_person', added_by_member_id: w.organizer.memberId });
  const at = await mk('A', 1763);
  const over = await mk('B', 1764);
  const high = await mk('C', 3000);
  const r = await t(w.organizer, { action: 'compare_start', decisionId: d.id });
  assert.equal(r.status, 200);
  const rows = Object.fromEntries(h.table('options').map((o) => [o.id, o]));
  assert.equal(rows[at.id].filtered, false, 'equal to the ceiling is not over it');
  assert.equal(rows[over.id].filtered, true);
  assert.equal(rows[high.id].filtered, true);
  assert.deepEqual(rows[over.id].filter_reasons, rows[high.id].filter_reasons, 'same text whichever limit it broke');
  assert.deepEqual(rows[over.id].filter_reasons, ['over_budget']);
});

test('AC-DB-39: past the decide-by date nothing is approved by itself, whatever pages are loaded', async () => {
  const { h, w, t } = await setup({ charterStatus: 'locked' });
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'hotel', priority: 1, decide_by: '2026-12-01', urgent: false, status: 'voting', round: 1 }]);
  const a = await h.repo.insertOption({ decision_id: d.id, trip_id: w.tripId, round: 1, label: 'A', title: 'A', price_amount: 500, price_currency: 'USD', price_basis: 'per_person', added_by_member_id: w.organizer.memberId });
  await h.repo.updateDecision(d.id, { recommended_option_id: a.id });
  await t(w.members[1], { action: 'cast_decision_vote', decisionId: d.id, vote: 'approve' }); // 1 of 3: no majority
  for (const who of [w.organizer, w.members[1], w.members[2]]) await t(who, { action: 'refresh', tripId: w.tripId });
  assert.equal((await h.repo.getDecision(d.id)).status, 'voting', 'still waiting for the organizer');
  assert.equal(h.table('decision_log').filter((l) => /approved/.test(l.kind)).length, 0);
  assert.equal((await t(w.members[1], { action: 'organizer_decide', decisionId: d.id, optionId: a.id })).status, 403, 'only the organizer decides');
  assert.equal((await t(w.members[1], { action: 'close_round', decisionId: d.id })).status, 403);
  assert.equal((await h.repo.getDecision(d.id)).status, 'voting');
});

test('a removed traveler can no longer vote on shapes, vote on a decision or add an option', async () => {
  const { h, w, t } = await setup({ charterStatus: 'locked' });
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'hotel', priority: 1, decide_by: '2027-04-04', urgent: false, status: 'voting', round: 1 }]);
  await h.repo.updateMember(w.members[2].memberId, { removed_at: '2026-12-09T00:00:00Z' });
  for (const body of [{ action: 'cast_decision_vote', decisionId: d.id, vote: 'approve' },
    { action: 'add_option', decisionId: d.id, title: 'x', priceAmount: 5, priceCurrency: 'USD', priceBasis: 'per_person' },
    { action: 'cast_shape_vote', tripId: w.tripId, shapeIds: [] }]) {
    const r = await t(w.members[2], body);
    assert.equal(r.status, 404, body.action);
  }
  assert.equal(h.table('decision_votes').length, 0);
});

// Known gap (BUG-1, non-blocking): joining checks the head count and then inserts, with no database guard.
// Two people using the last seat at the same moment can both get in. Marked todo so the suite stays green;
// remove `todo` when the owner adds an atomic cap (for example a trigger or an RPC).
test('two people taking the 10th seat at the same moment leave at most 10 active travelers', { todo: 'BUG-1: head-count check is not atomic' }, async () => {
  const { h, w, t } = await setup({ travelers: 8 });
  const code = (await h.repo.getInviteForTrip(w.tripId)).code;
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 9);
  const a = await h.user('Test Traveler P');
  const b = await h.user('Test Traveler Q');
  await Promise.all([t(a, { action: 'join_trip', code }), t(b, { action: 'join_trip', code })]);
  assert.ok((await h.repo.listActiveMembers(w.tripId)).length <= 10);
});
