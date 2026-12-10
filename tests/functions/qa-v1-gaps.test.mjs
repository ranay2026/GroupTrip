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

// BUG-1 (fixed): the database trigger guard_trip_capacity is the real cap (SQLSTATE GT010 'trip_full'); the fake repo emulates it.
test('two people taking the 10th seat at the same moment leave at most 10 active travelers; the loser gets a friendly 409 trip_full', async () => {
  const { h, w, t } = await setup({ travelers: 8 });
  const code = (await h.repo.getInviteForTrip(w.tripId)).code;
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 9);
  const a = await h.user('Test Traveler P');
  const b = await h.user('Test Traveler Q');
  const [ra, rb] = await Promise.all([t(a, { action: 'join_trip', code }), t(b, { action: 'join_trip', code })]);
  assert.deepEqual([ra.status, rb.status].sort(), [200, 409]);
  const loser = ra.status === 409 ? ra : rb;
  assert.equal(loser.body.error.code, 'trip_full');
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 10);
});

test('the same user joining twice at the same moment is one member, not an error', async () => {
  const { h, w, t } = await setup({ travelers: 2 });
  const code = (await h.repo.getInviteForTrip(w.tripId)).code;
  const a = await h.user('Test Traveler P');
  const rs = await Promise.all([t(a, { action: 'join_trip', code }), t(a, { action: 'join_trip', code })]);
  assert.deepEqual(rs.map((r) => r.status), [200, 200]);
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 4);
});

test('N11: join attempts are limited to 10 per user per hour, then 429 with Retry-After; other users and later hours are fine', async () => {
  const { h, w, t } = await setup({ travelers: 1 });
  const code = (await h.repo.getInviteForTrip(w.tripId)).code;
  const a = await h.user('Test Traveler P');
  for (let i = 0; i < 10; i++) assert.equal((await t(a, { action: 'join_trip', code: i % 2 ? code : 'AAAAAAAA' })).status === 429, false);
  const over = await t(a, { action: 'join_trip', code });
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, 'rate_limited');
  assert.ok(Number(over.headers.get('retry-after')) > 0);
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 3, 'a joined once, on the first valid code; the limited attempt changed nothing');
  const b = await h.user('Test Traveler Q');
  assert.equal((await t(b, { action: 'join_trip', code })).status, 200);
  h.setNow(Date.parse('2026-12-10T12:00:00Z') + 3_700_000);
  assert.equal((await t(a, { action: 'join_trip', code })).status, 200);
});

test('AC-DB-39 re-test: even past decide-by the organizer cannot approve a filtered option, an option from another decision or a missing one; the pick is logged once', async () => {
  const { h, w, t } = await setup({ charterStatus: 'locked' });
  const mk = (type, status) => h.repo.insertDecisions([{ trip_id: w.tripId, type, title: type, priority: 1, decide_by: '2026-12-01', urgent: false, status, round: 1 }]).then((r) => r[0]);
  const d = await mk('hotel', 'voting');
  const opt = (dec, label, extra = {}) => h.repo.insertOption({ decision_id: dec.id, trip_id: w.tripId, round: 1, label, title: label, price_amount: 500, price_currency: 'USD', price_basis: 'per_person', added_by_member_id: w.organizer.memberId, ...extra });
  const ok = await opt(d, 'A');
  const bad = await opt(d, 'B');
  await h.repo.updateOption(bad.id, { filtered: true });
  const other = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'rental_car', title: 'car', priority: 2, decide_by: '2027-01-01', urgent: false, status: 'queued', round: 1 }]).then((r) => r[0]);
  const foreign = await opt(other, 'C');
  for (const optionId of [bad.id, foreign.id, '00000000-0000-4000-8000-000000000000']) {
    const r = await t(w.organizer, { action: 'organizer_decide', decisionId: d.id, optionId });
    assert.ok(r.status >= 400 && r.status < 500, `${optionId} rejected (got ${r.status})`);
    assert.equal((await h.repo.getDecision(d.id)).status, 'voting');
  }
  assert.equal((await t(w.organizer, { action: 'organizer_decide', decisionId: d.id, optionId: ok.id })).status, 200);
  assert.equal(h.table('decision_log').filter((l) => /approved|decided/.test(l.kind) && l.decision_id === d.id).length, 1);
  assert.equal((await t(w.organizer, { action: 'organizer_decide', decisionId: d.id, optionId: ok.id })).status, 409, 'second call is refused');
});
