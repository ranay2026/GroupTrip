// Fake data for the front-end smoke check. Everything here is invented. No real people, emails or numbers.
export const T = '00000000-0000-4000-8000-000000000001';
const M = (n) => `00000000-0000-4000-8000-0000000001a${n}`;
const D = (n) => `00000000-0000-4000-8000-0000000002a${n}`;
const O = (n) => `00000000-0000-4000-8000-0000000003a${n}`;
const S = (n) => `00000000-0000-4000-8000-0000000004a${n}`;
export const ME_USER = '00000000-0000-4000-8000-0000000009a1';

export const members = ['A', 'B', 'C'].map((l, i) => ({
  id: M(i + 1), trip_id: T, user_id: null, display_name: `Demo Traveler ${l}`, role: i === 0 ? 'organizer' : 'traveler',
  joined_at: `2026-11-0${i + 1}T10:00:00Z`, removed_at: null,
}));

const answers = members.map((m, i) => ({
  member_id: m.id, trip_id: T, user_id: null, trip_shape: 'one_base', window_start_month: 6, window_end_month: 8,
  length_min_days: 5, length_max_days: 9, budget_band: 'mid_range', vibes: ['relaxed', 'food'], vibe_note: null,
  non_negotiables: [i === 0 ? 'Needs step-free access' : 'None'], updated_at: '2026-11-05T10:00:00Z',
}));

const shapes = [1, 2].map((p) => ({
  id: S(p), trip_id: T, position: p, title: p === 1 ? 'Seaside week' : 'Two-city hop', summary: 'A sample summary.',
  who_gains: 'Everyone gets sunshine.', who_gives: 'Some give up nightlife.', trip_shape: p === 1 ? 'one_base' : 'multi_city',
  window_start_month: 6, window_end_month: 8, length_min_days: 6, length_max_days: 8, budget_band: 'mid_range', vibes: ['relaxed'],
}));

const decisions = [
  { id: D(1), trip_id: T, type: 'international_flight', title: 'International flight', priority: 1, decide_by: '2026-01-14', urgent: false,
    why: null, status: 'approved', round: 2, final_option_id: O(1), closed_rule: 'majority', place: { name: 'Lisbon', country: 'Portugal' },
    weather: {
      label: 'Typical for these dates, based on 2016-2025. Not a forecast.', place: { name: 'Lisbon', country: 'Portugal' },
      highs: { c: { p25: 24, median: 26, p75: 28 }, f: { p25: 75, median: 79, p75: 82 } },
      lows: { c: { p25: 16, median: 17, p75: 19 }, f: { p25: 61, median: 63, p75: 66 } },
      rainChance: 0.2, cloud: null, notes: ['heat_risk'], summary: 'Mostly dry and warm.', attribution: 'Weather data by Open-Meteo.com', computedAt: '2026-11-20T10:00:00Z',
    } },
  { id: D(2), trip_id: T, type: 'rental_car', title: 'Rental car', priority: 2, decide_by: '2026-03-01', urgent: false, why: 'Cars book late.', status: 'queued', round: 1 },
];

const options = [
  { id: O(1), decision_id: D(1), trip_id: T, round: 2, label: 'A', added_by_member_id: M(2), title: 'Nonstop <b>flight</b>', details: 'Pasted <script>alert(1)</script> text', url: 'https://example.com/flight',
    price_amount: 800, price_currency: 'EUR', price_basis: 'per_person', usd_amount: 859.1, usd_source: 'converted', fx_rate: 0.931, rate_date: '2026-12-09', filtered: false, filter_reasons: [] },
  { id: O(2), decision_id: D(1), trip_id: T, round: 2, label: 'B', added_by_member_id: M(3), title: 'One-stop flight', details: null, url: null,
    price_amount: 700, price_currency: 'USD', price_basis: 'per_person', usd_amount: 700, usd_source: 'usd', filtered: false, filter_reasons: [] },
  { id: O(3), decision_id: D(1), trip_id: T, round: 2, label: 'C', added_by_member_id: M(1), title: 'Luxury flight', details: null, url: 'http://insecure.example.com',
    price_amount: 4000, price_currency: 'USD', price_basis: 'per_person', usd_amount: 4000, usd_source: 'usd', filtered: true, filter_reasons: ['over_budget'] },
];

const table = {
  round: 2, label: 'Recommendation. Humans decide.',
  columns: [{ optionId: O(1), label: 'A', title: 'Nonstop flight' }, { optionId: O(2), label: 'B', title: 'One-stop flight' }],
  rows: members.map((m, i) => ({ memberId: m.id, displayName: m.display_name, scores: { [O(1)]: 9 - i, [O(2)]: 5 + i }, reasons: { [O(1)]: ['Fast and simple.'], [O(2)]: ['Cheaper.'] } })),
  totals: { [O(1)]: 24, [O(2)]: 18 }, gaveWay: { [O(1)]: [M(3)], [O(2)]: [M(1)] },
  filtered: [], recommendedOptionId: O(1), closeCall: false, recommendationText: 'Option A fits best.',
  compromises: [{ memberId: M(3), displayName: 'Demo Traveler C', onWhat: 'flight times' }],
};

export const tables = {
  trips: [{ id: T, name: 'Demo: Seaside week (sample)', destination_hint: null, is_demo: true, organizer_member_id: M(1), charter_status: 'locked',
    voting_deadline: null, commitment_deadline: '2026-02-01', winning_shape_id: S(1), tie_shape_ids: null, created_at: '2026-11-01T10:00:00Z',
    charter: { shapeId: S(1), title: 'Seaside week', tripShape: 'one_base', window: { startMonth: 6, endMonth: 8 }, lengthDays: { min: 6, max: 8 },
      budgetBand: 'mid_range', vibes: ['relaxed'], nonNegotiables: ['Needs step-free access'], commitmentDeadline: '2026-02-01' },
    start_date: '2027-06-10', end_date: '2027-06-17' }],
  trip_members: members,
  charter_answers: answers,
  charter_shapes: shapes,
  shape_votes: members.map((m) => ({ trip_id: T, member_id: m.id, shape_ids: [S(1)], updated_at: '2026-11-10T10:00:00Z' })),
  commitments: members.map((m) => ({ trip_id: T, member_id: m.id, status: 'in' })),
  decisions,
  options,
  decision_votes: [
    { decision_id: D(1), round: 1, member_id: M(2), trip_id: T, vote: 'veto', reason: 'Too many layovers for our non-negotiables.' },
    { decision_id: D(1), round: 2, member_id: M(1), trip_id: T, vote: 'approve', reason: null },
  ],
  compromises: [{ id: 'c1', trip_id: T, decision_id: D(1), member_id: M(3), on_what: 'flight times' }],
  agent_outputs: [
    { id: 'o1', trip_id: T, kind: 'advocate_argument', member_id: M(1), created_at: '2026-11-06T10:00:00Z', output: { priorities: ['Sun'], dealbreakers: ['Stairs'], argument: 'Seaside works for everyone.' } },
    { id: 'o2', trip_id: T, kind: 'facilitator_table', decision_id: D(1), round: 2, member_id: null, created_at: '2026-12-01T10:00:00Z', output: table },
  ],
  decision_log: [
    { id: 'l2', trip_id: T, decision_id: D(1), kind: 'decision_approved', created_at: '2026-12-02T10:00:00Z', entry: {
      type: 'international_flight', title: 'International flight', round: 2, closedRule: 'majority',
      chosenOption: { id: O(1), label: 'A', title: 'Nonstop flight', priceAmount: 800, priceCurrency: 'EUR', usdAmount: 859.1, usdSource: 'converted', rateDate: '2026-12-09' },
      votes: { approve: 3, veto: 0 }, vetoes: [{ displayName: 'Demo Traveler B', reason: 'Too many layovers.', round: 1 }],
      compromises: [{ memberId: M(3), displayName: 'Demo Traveler C', onWhat: 'flight times' }] } },
    { id: 'l1', trip_id: T, decision_id: null, kind: 'charter_locked', created_at: '2026-11-15T10:00:00Z', entry: {
      title: 'Seaside week', tripShape: 'one_base', window: { startMonth: 6, endMonth: 8 }, budgetBand: 'mid_range', commitmentDeadline: '2026-02-01',
      votes: [{ shapeId: S(1), title: 'Seaside week', approvals: 3, approvedBy: ['Demo Traveler A', 'Demo Traveler B', 'Demo Traveler C'] }] } },
  ],
  chat_messages: [],
  trip_invites: [],
  profiles: [],
  traveler_private: [],
};

// Signed-in fixtures: a private trip where the signed-in user (member 1) is the organizer.
export const PT = '00000000-0000-4000-8000-0000000005a1';
export const privateTables = {
  ...tables,
  trips: [
    { ...tables.trips[0], id: PT, name: 'Test Trip', is_demo: false, charter_status: 'preferences', charter: null, commitment_deadline: null, start_date: null, end_date: null },
    tables.trips[0],
  ],
  trip_members: [
    { id: M(1), trip_id: PT, user_id: ME_USER, display_name: 'Test Traveler A', role: 'organizer', joined_at: '2026-11-01T10:00:00Z', removed_at: null },
    { id: M(2), trip_id: PT, user_id: '00000000-0000-4000-8000-0000000009a2', display_name: 'Test Traveler B', role: 'traveler', joined_at: '2026-11-02T10:00:00Z', removed_at: null },
  ],
  charter_answers: [{ ...answers[1], member_id: M(2), trip_id: PT }],
  charter_shapes: [], shape_votes: [], commitments: [], decisions: [], options: [], decision_votes: [], compromises: [], agent_outputs: [], decision_log: [],
  trip_invites: [{ trip_id: PT, code: 'ABCD2345' }],
  profiles: [{ user_id: ME_USER, display_name: 'Test Traveler A' }],
  traveler_private: [{ member_id: M(1), trip_id: PT, user_id: ME_USER, budget_ceiling_usd: 1500 }],
};
export const ids = { M, D, O, S, T };

// Second private trip: locked charter with a decision in the collecting stage (to exercise board and compare flows).
export const PT2 = '00000000-0000-4000-8000-0000000005a2';
const D9 = '00000000-0000-4000-8000-0000000002b1';
const D8 = '00000000-0000-4000-8000-0000000002b2';
privateTables.trips.push({ ...tables.trips[0], id: PT2, name: 'Locked Test Trip', is_demo: false, charter_status: 'locked', start_date: '2027-06-10', end_date: '2027-06-17' });
privateTables.trip_members.push(
  { id: '00000000-0000-4000-8000-0000000006a1', trip_id: PT2, user_id: ME_USER, display_name: 'Test Traveler A', role: 'organizer', joined_at: '2026-11-01T10:00:00Z', removed_at: null },
  { id: '00000000-0000-4000-8000-0000000006a2', trip_id: PT2, user_id: '00000000-0000-4000-8000-0000000009a2', display_name: 'Test Traveler B', role: 'traveler', joined_at: '2026-11-02T10:00:00Z', removed_at: null },
);
privateTables.decisions.push(
  { id: D9, trip_id: PT2, type: 'international_flight', title: 'International flight', priority: 1, decide_by: '2099-01-14', urgent: false, why: null, status: 'collecting', round: 1, place: null, weather: null },
  { id: D8, trip_id: PT2, type: 'rental_car', title: 'Rental car', priority: 2, decide_by: '2099-03-01', urgent: false, why: null, status: 'queued', round: 1, place: null, weather: null },
);
privateTables.options.push(
  { id: '00000000-0000-4000-8000-0000000003b1', decision_id: D9, trip_id: PT2, round: 1, label: 'A', added_by_member_id: '00000000-0000-4000-8000-0000000006a1', title: 'Option one', details: null, url: null, price_amount: 800, price_currency: 'EUR', price_basis: 'per_person', usd_amount: null, usd_source: null, rate_date: null, filtered: false, filter_reasons: [] },
  { id: '00000000-0000-4000-8000-0000000003b2', decision_id: D9, trip_id: PT2, round: 1, label: 'B', added_by_member_id: '00000000-0000-4000-8000-0000000006a2', title: 'Option two', details: null, url: null, price_amount: 700, price_currency: 'USD', price_basis: 'per_person', usd_amount: null, usd_source: null, rate_date: null, filtered: false, filter_reasons: [] },
);
// Fourth private trip: both members have answers (so advocates can run). Same members as PT.
export const PT4 = '00000000-0000-4000-8000-0000000005a4';
privateTables.trips.push({ ...tables.trips[0], id: PT4, name: 'Advocate Test Trip', is_demo: false, charter_status: 'preferences', charter: null, commitment_deadline: null, start_date: null, end_date: null });
privateTables.trip_members.push(
  { id: M(1), trip_id: PT4, user_id: ME_USER, display_name: 'Test Traveler A', role: 'organizer', joined_at: '2026-11-01T10:00:00Z', removed_at: null },
  { id: M(2), trip_id: PT4, user_id: '00000000-0000-4000-8000-0000000009a2', display_name: 'Test Traveler B', role: 'traveler', joined_at: '2026-11-02T10:00:00Z', removed_at: null },
);
privateTables.charter_answers.push({ ...answers[0], member_id: M(1), trip_id: PT4 }, { ...answers[1], member_id: M(2), trip_id: PT4 });
ids.PT4 = PT4;
ids.PT2 = PT2; ids.D9 = D9; ids.D8 = D8;

// Third private trip: locked, no decisions yet (to exercise the setup form).
export const PT3 = '00000000-0000-4000-8000-0000000005a3';
privateTables.trips.push({ ...tables.trips[0], id: PT3, name: 'Setup Test Trip', is_demo: false, charter_status: 'locked', start_date: null, end_date: null });
privateTables.trip_members.push({ id: '00000000-0000-4000-8000-0000000007a1', trip_id: PT3, user_id: ME_USER, display_name: 'Test Traveler A', role: 'organizer', joined_at: '2026-11-01T10:00:00Z', removed_at: null });
ids.PT3 = PT3;
