import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDecideBy, buildQueue, isOverdue, addDays, daysBetween, parseIsoDate, utcDate, urgentVotingEnds, LEAD_DAYS, PRIORITY_RANK } from '../../public/js/lib/booking.js';

test('decide_by = start - lead days - 7 for each type', () => {
  assert.equal(computeDecideBy('hotel', '2027-06-10'), '2027-04-04'); // 60 + 7 = 67 days before
  assert.equal(computeDecideBy('international_flight', '2027-06-10'), '2027-02-03'); // 127 days
  assert.equal(computeDecideBy('domestic_flight', '2027-06-10'), '2027-04-04');
  assert.equal(computeDecideBy('vacation_rental', '2027-06-10'), '2026-12-05'); // 187 days
  assert.equal(computeDecideBy('timed_tickets', '2027-06-10'), '2027-04-19'); // 52 days
  assert.equal(computeDecideBy('rental_car', '2027-06-10'), '2027-05-04'); // 37 days
  assert.equal(computeDecideBy('other', '2027-06-10'), '2027-05-20'); // 21 days
  for (const t of Object.keys(LEAD_DAYS)) assert.equal(daysBetween(computeDecideBy(t, '2027-06-10'), '2027-06-10'), LEAD_DAYS[t] + 7);
});

test('limited inventory: 395 days by default, booking-opens + 1 day when given', () => {
  assert.equal(daysBetween(computeDecideBy('limited_inventory_stay', '2027-08-01'), '2027-08-01'), 402);
  assert.equal(computeDecideBy('limited_inventory_stay', '2027-08-01', '2026-07-01'), '2026-07-02');
  assert.equal(computeDecideBy('limited_inventory_stay', '2027-08-01', null), '2026-06-25');
  // a booking-opens date is ignored for other types
  assert.equal(computeDecideBy('hotel', '2027-06-10', '2026-01-01'), '2027-04-04');
});

test('leap years and month ends are exact', () => {
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(computeDecideBy('hotel', '2028-03-10'), '2028-01-03'); // 67 days back across Feb 29
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(daysBetween('2027-02-28', '2027-03-01'), 1);
});

test('dates are pure calendar dates: no time zone shift', () => {
  const tz = process.env.TZ;
  for (const z of ['Pacific/Auckland', 'America/Los_Angeles', 'UTC']) {
    process.env.TZ = z;
    assert.equal(addDays('2027-03-14', 1), '2027-03-15'); // spans a US DST change
    assert.equal(computeDecideBy('hotel', '2027-06-10'), '2027-04-04');
  }
  process.env.TZ = tz;
  assert.equal(utcDate(Date.parse('2026-12-31T23:59:59Z')), '2026-12-31');
  assert.equal(utcDate('2027-01-01T00:00:00Z'), '2027-01-01');
});

test('invalid dates are rejected', () => {
  assert.equal(parseIsoDate('2027-02-30'), null);
  assert.equal(parseIsoDate('2027-2-3'), null);
  assert.equal(parseIsoDate(20270203), null);
  assert.throws(() => addDays('nope', 1), RangeError);
  assert.throws(() => computeDecideBy('boat', '2027-06-10'), RangeError);
});

test('buildQueue orders by priority rank, then earlier decide_by, then type order', () => {
  const q = buildQueue(['rental_car', 'hotel', 'international_flight', 'timed_tickets', 'domestic_flight', 'vacation_rental', 'limited_inventory_stay', 'other'], '2027-06-10', '2026-12-10');
  assert.deepEqual(q.map((x) => x.type), ['limited_inventory_stay', 'vacation_rental', 'hotel', 'international_flight', 'domestic_flight', 'timed_tickets', 'rental_car', 'other']);
  assert.deepEqual(q.map((x) => x.priority), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(PRIORITY_RANK.hotel === PRIORITY_RANK.vacation_rental);
  // a hotel with an earlier decide_by than a rental (same rank) goes first: same rank only for hotel and vacation_rental
  const ties = buildQueue(['hotel', 'vacation_rental'], '2027-06-10', '2026-12-10');
  assert.deepEqual(ties.map((x) => x.type), ['vacation_rental', 'hotel']); // rental decide_by is earlier
});

test('past-due decisions are urgent', () => {
  const q = buildQueue(['hotel', 'international_flight'], '2027-03-01', '2026-12-10');
  const hotel = q.find((x) => x.type === 'hotel');
  assert.equal(hotel.decideBy, '2026-12-24');
  assert.equal(hotel.urgent, false);
  const flight = q.find((x) => x.type === 'international_flight');
  assert.equal(flight.decideBy, '2026-10-25');
  assert.equal(flight.urgent, true);
  assert.equal(buildQueue(['hotel'], '2027-06-10', '2027-04-04')[0].urgent, false); // decide_by today is not past
  assert.equal(buildQueue(['hotel'], '2027-06-10', '2027-04-05')[0].urgent, true);
});

test('buildQueue rejects empty and duplicate input', () => {
  assert.throws(() => buildQueue([], '2027-06-10', '2026-12-10'), RangeError);
  assert.throws(() => buildQueue(['hotel', 'hotel'], '2027-06-10', '2026-12-10'), RangeError);
});

test('urgent voting window is 48 hours', () => {
  assert.equal(urgentVotingEnds('2026-12-10T12:00:00.000Z'), '2026-12-12T12:00:00.000Z');
});

test('isOverdue is derived, never stored', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(isOverdue({ status: 'collecting', decide_by: '2026-12-09' }, now), true);
  assert.equal(isOverdue({ status: 'collecting', decide_by: '2026-12-10' }, now), false);
  assert.equal(isOverdue({ status: 'approved', decide_by: '2020-01-01' }, now), false);
  assert.equal(isOverdue({ status: 'skipped', decideBy: '2020-01-01' }, now), false);
  assert.equal(isOverdue({ status: 'queued', decideBy: '2026-12-01' }, now), true);
  // urgent: judged by the 48-hour voting window
  assert.equal(isOverdue({ status: 'collecting', urgent: true, decide_by: '2020-01-01', voting_ends_at: '2026-12-11T00:00:00Z' }, now), false);
  assert.equal(isOverdue({ status: 'voting', urgent: true, decide_by: '2020-01-01', votingEndsAt: '2026-12-10T11:00:00Z' }, now), true);
  assert.equal(isOverdue({ status: 'queued', urgent: true, decide_by: '2020-01-01', voting_ends_at: null }, now), false);
});
