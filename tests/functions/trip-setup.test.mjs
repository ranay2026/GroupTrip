// /api/trip: auth, roles, demo guard, profile, create/join, invites, removal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTripHandler } from '../../netlify/lib/handlers/trip.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { post, call, makeRequest } from '../helpers/request.mjs';
import { assertNoCeilings } from '../helpers/assert-privacy.mjs';
import { DEMO_TRIP_ID } from '../../public/js/lib/constants.js';
import { INVITE_ALPHABET } from '../../netlify/lib/trip/util.mjs';

const CEILINGS = [2347, 3182, 1763];

async function setup(opts = {}) {
  const h = createHarness();
  const w = await h.seedTrip({ travelers: 2, ceilings: CEILINGS, ...opts });
  const handler = createTripHandler(h.deps());
  const t = async (who, body) => {
    const r = await post(handler, '/api/trip', who && who.token, body);
    assertNoCeilings(r.text, CEILINGS, body.action);
    return r;
  };
  return { h, w, handler, t };
}

test('every action needs a valid token (401) and a known action (400); POST only; body limits', async () => {
  const { w, handler, t } = await setup();
  assert.equal((await t(null, { action: 'refresh', tripId: w.tripId })).status, 401);
  assert.equal((await t({ token: 'not-a-real-token-1234' }, { action: 'refresh', tripId: w.tripId })).status, 401);
  assert.equal((await t(w.organizer, { action: 'drop_database' })).status, 400);
  assert.equal((await t(w.organizer, { action: 'constructor' })).body.error.code, 'bad_request');
  assert.equal((await t(w.organizer, {})).status, 400);
  assert.equal((await call(handler, makeRequest({ method: 'GET', path: '/api/trip', token: w.organizer.token }))).status, 405);
  assert.equal((await call(handler, makeRequest({ path: '/api/trip', token: w.organizer.token, rawBody: '{bad' }))).status, 400);
  assert.equal((await call(handler, makeRequest({ path: '/api/trip', token: w.organizer.token, rawBody: JSON.stringify({ action: 'refresh', pad: 'x'.repeat(17000) }) }))).status, 413);
  assert.equal((await call(handler, makeRequest({ path: '/api/trip', token: w.organizer.token, rawBody: '[]' }))).status, 400);
});

test('errors are an envelope with a code and a safe message, no stack or SQL', async () => {
  const { w, t } = await setup();
  const r = await t(w.organizer, { action: 'open_voting', tripId: 'not-a-uuid' });
  assert.equal(r.status, 400);
  assert.deepEqual(Object.keys(r.body), ['error']);
  assert.deepEqual(Object.keys(r.body.error).sort(), ['code', 'field', 'message']);
  assert.doesNotMatch(r.text, /at \w+ \(|select |insert |stack/i);
});

test('a non-member and a missing trip get the same 404; a member without the role gets 403', async () => {
  const { h, w, t } = await setup();
  const outsider = await h.user();
  const a = await t(outsider, { action: 'refresh', tripId: w.tripId });
  const b = await t(outsider, { action: 'refresh', tripId: '30000000-0000-4000-8000-000000000009' });
  assert.equal(a.status, 404);
  assert.deepEqual(a.body, b.body);
  for (const body of [{ action: 'open_voting' }, { action: 'regenerate_invite' }, { action: 'lock_charter', commitmentDeadline: '2027-03-01' }, { action: 'close_voting' }]) {
    const r = await t(w.members[1], { ...body, tripId: w.tripId });
    assert.equal(r.status, 403, body.action);
    assert.equal(r.body.error.code, 'forbidden');
  }
});

test('decision and option actions also check membership first, with the same 404', async () => {
  const { h, w, t } = await setup();
  const other = await h.seedTrip({ travelers: 0 });
  const [d] = await h.repo.insertDecisions([{ trip_id: w.tripId, type: 'hotel', title: 'Hotel', priority: 1, decide_by: '2027-04-04', status: 'collecting', round: 1 }]);
  const o = await h.repo.insertOption({ decision_id: d.id, trip_id: w.tripId, round: 1, label: 'A', title: 'T', price_amount: 100, price_currency: 'USD', price_basis: 'per_person' });
  assert.equal((await t(other.organizer, { action: 'start_decision', decisionId: d.id })).status, 404);
  assert.equal((await t(other.organizer, { action: 'remove_option', optionId: o.id })).status, 404);
  assert.equal((await t(other.organizer, { action: 'start_decision', decisionId: '30000000-0000-4000-8000-000000000009' })).status, 404);
  assert.equal((await t(w.members[1], { action: 'skip_decision', decisionId: d.id })).status, 403);
});

test('writes to a demo trip are rejected with 403 demo_read_only, even for signed-in users', async () => {
  const { h, w, t } = await setup();
  await h.db.insert('trips', [{ id: DEMO_TRIP_ID, name: 'Demo', is_demo: true, charter_status: 'locked' }]);
  const [dd] = await h.repo.insertDecisions([{ trip_id: DEMO_TRIP_ID, type: 'hotel', title: 'Hotel', priority: 1, decide_by: '2027-04-04', status: 'collecting', round: 1 }]);
  for (const body of [{ action: 'open_voting', tripId: DEMO_TRIP_ID }, { action: 'set_commitment', tripId: DEMO_TRIP_ID, status: 'in' }, { action: 'refresh', tripId: DEMO_TRIP_ID },
    { action: 'add_option', decisionId: dd.id }, { action: 'compare_start', decisionId: dd.id }]) {
    const r = await t(w.organizer, body);
    assert.equal(r.status, 403, body.action);
    assert.equal(r.body.error.code, 'demo_read_only');
  }
  assert.equal(h.table('decision_log').length, 0);
});

test('set_profile: 1 to 40 characters, updates the name on every trip membership', async () => {
  const { h, w, t } = await setup();
  for (const displayName of ['', '   ', 'x'.repeat(41), 7, 'bad\u0000name']) {
    const r = await t(w.organizer, { action: 'set_profile', displayName });
    assert.equal(r.status, 400); assert.equal(r.body.error.field, 'displayName');
  }
  const ok = await t(w.organizer, { action: 'set_profile', displayName: '  Test Traveler Z ' });
  assert.deepEqual(ok.body, { ok: true });
  assert.equal((await h.repo.getProfile(w.organizer.userId)).display_name, 'Test Traveler Z');
  assert.equal((await h.repo.getMemberById(w.tripId, w.organizer.memberId)).display_name, 'Test Traveler Z');
  const fresh = { token: h.token('20000000-0000-4000-8000-0000000000aa') };
  assert.equal((await t(fresh, { action: 'set_profile', displayName: 'New Person' })).status, 200);
});

test('create_trip: needs a display name first; makes an organizer, an 8-character invite and returns only the id', async () => {
  const { h, t } = await setup();
  const noProfile = { token: h.token('20000000-0000-4000-8000-0000000000bb') };
  const r0 = await t(noProfile, { action: 'create_trip', name: 'Beach week' });
  assert.equal(r0.status, 409); assert.match(r0.body.error.message, /display name/i);
  const u = await h.user('Test Traveler Q');
  assert.equal((await t(u, { action: 'create_trip', name: '' })).body.error.field, 'name');
  assert.equal((await t(u, { action: 'create_trip', name: 'x'.repeat(81) })).status, 400);
  assert.equal((await t(u, { action: 'create_trip', name: 'ok', destinationHint: 'x'.repeat(121) })).body.error.field, 'destinationHint');
  const r = await t(u, { action: 'create_trip', name: 'Beach week', destinationHint: 'Somewhere warm' });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['ok', 'tripId']);
  const trip = await h.repo.getTrip(r.body.tripId);
  assert.equal(trip.charter_status, 'preferences');
  assert.equal(trip.is_demo, false);
  const members = await h.repo.listActiveMembers(trip.id);
  assert.equal(members.length, 1);
  assert.equal(members[0].role, 'organizer');
  assert.equal(members[0].display_name, 'Test Traveler Q');
  assert.equal(trip.organizer_member_id, members[0].id);
  const inv = await h.repo.getInviteForTrip(trip.id);
  assert.match(inv.code, new RegExp(`^[${INVITE_ALPHABET}]{8}$`));
  assert.ok(!r.text.includes(inv.code), 'the code is not returned by create_trip');
});

test('join_trip: code is case-insensitive and ignores dashes and spaces; generic errors; already a member; profile needed', async () => {
  const { h, w, t } = await setup({ travelers: 1 });
  const code = (await h.repo.getInviteForTrip(w.tripId)).code;
  const joiner = await h.user('Test Traveler J');
  const dashed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
  const r = await t(joiner, { action: 'join_trip', code: ` ${dashed} ` });
  assert.deepEqual(r.body, { ok: true, tripId: w.tripId });
  assert.equal((await h.repo.getMember(w.tripId, joiner.userId)).role, 'traveler');
  assert.deepEqual((await t(joiner, { action: 'join_trip', code })).body, { ok: true, tripId: w.tripId, alreadyMember: true });
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 3, 'no duplicate membership');
  // unknown, malformed and demo codes look identical
  await h.repo.insertTrip({ name: 'Demo', is_demo: true }).then((d) => h.repo.upsertInvite(d.id, 'DEMOCODE'));
  const bodies = [];
  for (const c of ['ZZZZ9999', 'short', '', 'DEMOCODE', 12345, null]) {
    const e = await t(await h.user('Test Traveler K'), { action: 'join_trip', code: c });
    assert.equal(e.status, 404, String(c));
    assert.equal(e.body.error.code, 'invite_invalid');
    bodies.push(JSON.stringify(e.body));
  }
  assert.equal(new Set(bodies).size, 1);
  const noProfile = { token: h.token('20000000-0000-4000-8000-0000000000cc') };
  assert.equal((await t(noProfile, { action: 'join_trip', code })).status, 409);
});

test('join_trip: blocked once the charter is locked; capped at 10 active members; removed members cannot rejoin', async () => {
  const { h, w, t } = await setup({ travelers: 2 });
  const code = (await h.repo.getInviteForTrip(w.tripId)).code;
  for (let i = 0; i < 7; i++) assert.equal((await t(await h.user(`Test Traveler ${i}`), { action: 'join_trip', code })).status, 200);
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 10);
  const full = await t(await h.user('Test Traveler Late'), { action: 'join_trip', code });
  assert.equal(full.status, 409); assert.equal(full.body.error.code, 'trip_full');
  await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: w.members[2].memberId });
  const again = await t(w.members[2], { action: 'join_trip', code });
  assert.equal(again.body.error.code, 'invite_invalid');
  assert.equal((await h.repo.listActiveMembers(w.tripId)).length, 9);
  await h.repo.updateTrip(w.tripId, { charter_status: 'locked' });
  const late = await t(await h.user('Test Traveler Later'), { action: 'join_trip', code });
  assert.equal(late.status, 409); assert.equal(late.body.error.code, 'trip_locked');
});

test('regenerate_invite: organizer only, the old code stops working, the new code is returned', async () => {
  const { h, w, t } = await setup();
  const old = (await h.repo.getInviteForTrip(w.tripId)).code;
  const r = await t(w.organizer, { action: 'regenerate_invite', tripId: w.tripId });
  assert.match(r.body.code, new RegExp(`^[${INVITE_ALPHABET}]{8}$`));
  assert.notEqual(r.body.code, old);
  const joiner = await h.user('Test Traveler J');
  assert.equal((await t(joiner, { action: 'join_trip', code: old })).body.error.code, 'invite_invalid');
  assert.equal((await t(joiner, { action: 'join_trip', code: r.body.code })).status, 200);
  assert.equal(h.logs.info.some((l) => JSON.stringify(l).includes(r.body.code)), false, 'codes never appear in logs');
});

test('remove_member: not yourself, not the organizer, not after lock; a removed member loses access', async () => {
  const { h, w, t } = await setup();
  const victim = w.members[2];
  assert.equal((await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: w.organizer.memberId })).status, 400);
  assert.equal((await t(w.members[1], { action: 'remove_member', tripId: w.tripId, memberId: victim.memberId })).status, 403);
  assert.equal((await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: 'x' })).status, 400);
  assert.equal((await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: '30000000-0000-4000-8000-0000000000ff' })).status, 404);
  assert.equal((await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: victim.memberId })).status, 200);
  const row = await h.repo.getMemberById(w.tripId, victim.memberId);
  assert.ok(row.removed_at, 'soft removed, the row stays');
  assert.equal((await t(victim, { action: 'refresh', tripId: w.tripId })).status, 404);
  assert.equal((await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: victim.memberId })).status, 404);
  await h.repo.updateTrip(w.tripId, { charter_status: 'locked' });
  const locked = await t(w.organizer, { action: 'remove_member', tripId: w.tripId, memberId: w.members[1].memberId });
  assert.equal(locked.body.error.code, 'trip_locked');
});

test('invite codes use only unambiguous characters and are not predictable', async () => {
  const { newInviteCode } = await import('../../netlify/lib/trip/util.mjs');
  const { randomBytes } = await import('node:crypto');
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const c = newInviteCode(randomBytes);
    assert.match(c, new RegExp(`^[${INVITE_ALPHABET}]{8}$`));
    assert.ok(!/[01OIL]/.test(c));
    seen.add(c);
  }
  assert.ok(seen.size > 195);
  let first = true;
  const code = newInviteCode((n) => { if (first) { first = false; return Buffer.alloc(n, 255); } return Buffer.alloc(n, 3); });
  assert.equal(code, 'D'.repeat(8), 'rejected bytes (>= 248) are redrawn, not wrapped');
  assert.throws(() => newInviteCode((n) => Buffer.alloc(n, 255)), /random source/);
});
