import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAdvocateArgue, validateFacilitatorShapes, validateAdvocateScore,
  validateFacilitatorTable, validateResearcherWhy, validateChatReply,
} from '../../netlify/lib/agents/validate.mjs';

const shape = (over = {}) => ({
  title: 'Slow week by the sea', summary: 'One base, day trips.', whoGains: 'Test Traveler A gets beach time.',
  whoGives: 'Test Traveler B gives up a second city.', tripShape: 'one_base', window: { startMonth: 6, endMonth: 8 },
  lengthDays: { min: 7, max: 9 }, budgetBand: 'mid_range', vibes: ['relaxed', 'food'], ...over,
});

test('advocate_argue: limits from §7.2', () => {
  const good = { priorities: ['Beach time'], dealbreakers: [], argument: 'They want a calm week.' };
  assert.equal(validateAdvocateArgue(good).ok, true);
  assert.equal(validateAdvocateArgue({ ...good, priorities: [] }).ok, false);
  assert.equal(validateAdvocateArgue({ ...good, priorities: Array(6).fill('x') }).ok, false);
  assert.equal(validateAdvocateArgue({ ...good, priorities: ['x'.repeat(121)] }).ok, false);
  assert.equal(validateAdvocateArgue({ ...good, dealbreakers: Array(6).fill('x') }).ok, false);
  assert.equal(validateAdvocateArgue({ ...good, argument: 'x'.repeat(801) }).ok, false);
  assert.equal(validateAdvocateArgue({ ...good, argument: '   ' }).ok, false);
  assert.equal(validateAdvocateArgue({ ...good, extra: 1 }).ok, false);
  assert.equal(validateAdvocateArgue('nope').ok, false);
  assert.equal(validateAdvocateArgue({ ...good, argument: '  trimmed  ' }).value.argument, 'trimmed');
});

test('facilitator_shapes: exactly 2 or 3 shapes, enums and ranges (AC-CH-20)', () => {
  assert.equal(validateFacilitatorShapes({ shapes: [shape(), shape()] }).ok, true);
  assert.equal(validateFacilitatorShapes({ shapes: [shape(), shape(), shape()] }).ok, true);
  assert.equal(validateFacilitatorShapes({ shapes: [shape()] }).ok, false);
  assert.equal(validateFacilitatorShapes({ shapes: [shape(), shape(), shape(), shape()] }).ok, false);
  const bad = [
    { tripShape: 'road_trip' }, { budgetBand: 'cheap' }, { vibes: ['party'] }, { vibes: ['food', 'food'] },
    { window: { startMonth: 0, endMonth: 8 } }, { window: { startMonth: 6, endMonth: 13 } },
    { lengthDays: { min: 9, max: 7 } }, { lengthDays: { min: 0, max: 7 } }, { lengthDays: { min: 7, max: 61 } },
    { lengthDays: { min: 7.5, max: 9 } }, { title: 'x'.repeat(81) }, { summary: 'x'.repeat(601) },
    { whoGains: 'x'.repeat(301) }, { whoGives: '' },
  ];
  for (const over of bad) assert.equal(validateFacilitatorShapes({ shapes: [shape(over), shape()] }).ok, false, JSON.stringify(over));
  assert.equal(validateFacilitatorShapes({ shapes: [shape({ window: { startMonth: 11, endMonth: 2 } }), shape()] }).ok, true, 'wrapping window allowed');
});

test('advocate_score: one entry per remaining option, integer 0-10, reasons 1-3 (§7.4)', () => {
  const entry = (option, over = {}) => ({ option, score: 7, reasons: ['Close to the beach'], hardLimitViolations: [], ...over });
  const labels = ['A', 'B'];
  assert.equal(validateAdvocateScore({ scores: [entry('A'), entry('B')] }, { labels }).ok, true);
  assert.equal(validateAdvocateScore({ scores: [entry('A')] }, { labels }).ok, false, 'missing B');
  assert.equal(validateAdvocateScore({ scores: [entry('A'), entry('A')] }, { labels }).ok, false, 'duplicate');
  assert.equal(validateAdvocateScore({ scores: [entry('A'), entry('B'), entry('C')] }, { labels }).ok, false, 'filtered option');
  for (const score of [-1, 11, 7.5, '7']) {
    assert.equal(validateAdvocateScore({ scores: [entry('A', { score }), entry('B')] }, { labels }).ok, false, String(score));
  }
  assert.equal(validateAdvocateScore({ scores: [entry('A', { reasons: [] }), entry('B')] }, { labels }).ok, false);
  assert.equal(validateAdvocateScore({ scores: [entry('A', { reasons: ['a', 'b', 'c', 'd'] }), entry('B')] }, { labels }).ok, false);
  assert.equal(validateAdvocateScore({ scores: [entry('A', { reasons: ['x'.repeat(201)] }), entry('B')] }, { labels }).ok, false);
  assert.equal(validateAdvocateScore({ scores: [entry('A', { hardLimitViolations: ['price'] }), entry('B')] }, { labels }).ok, false);
  assert.equal(validateAdvocateScore({ scores: [entry('A', { hardLimitViolations: ['budget', 'budget'] }), entry('B')] }, { labels }).ok, false);
  assert.equal(validateAdvocateScore({ scores: [entry('A', { hardLimitViolations: ['budget', 'dates'] }), entry('B')] }, { labels }).ok, true);
  assert.equal(validateAdvocateScore({ scores: [] }, {}).ok, false, 'labels required');
});

test('facilitator_table: compromiser set must equal the computed set (§7.4)', () => {
  const out = (compromises) => ({ recommendationText: 'B is recommended. The group decides.', compromises });
  const c = (traveler) => ({ traveler, onWhat: 'Gave up the sea view' });
  assert.equal(validateFacilitatorTable(out([c('T2'), c('T3')]), { compromiserHandles: ['T3', 'T2'] }).ok, true);
  assert.equal(validateFacilitatorTable(out([]), { compromiserHandles: [] }).ok, true);
  assert.equal(validateFacilitatorTable(out([c('T2')]), { compromiserHandles: ['T2', 'T3'] }).ok, false, 'missing');
  assert.equal(validateFacilitatorTable(out([c('T2'), c('T1')]), { compromiserHandles: ['T2'] }).ok, false, 'extra');
  assert.equal(validateFacilitatorTable(out([c('T2'), c('T2')]), { compromiserHandles: ['T2'] }).ok, false, 'duplicate');
  assert.equal(validateFacilitatorTable(out([{ traveler: 'T2', onWhat: 'x'.repeat(201) }]), { compromiserHandles: ['T2'] }).ok, false);
  assert.equal(validateFacilitatorTable({ recommendationText: 'x'.repeat(601), compromises: [] }, { compromiserHandles: [] }).ok, false);
  assert.equal(validateFacilitatorTable(out([]), {}).ok, false, 'handles required');
});

test('researcher_why: one item per ref, no invented ISO dates (§7.5)', () => {
  const opts = { refs: ['D1', 'D2'], allowedDates: ['2026-12-03', '2027-03-30'] };
  const good = { items: [{ decision: 'D1', why: 'Rentals go fast. Decide by 2026-12-03.' }, { decision: 'D2', why: 'Flights rise later.' }] };
  assert.equal(validateResearcherWhy(good, opts).ok, true);
  assert.equal(validateResearcherWhy({ items: [good.items[0]] }, opts).ok, false);
  assert.equal(validateResearcherWhy({ items: [...good.items, { decision: 'D3', why: 'x' }] }, opts).ok, false);
  const invented = { items: [{ decision: 'D1', why: 'Book by 2026-11-01.' }, good.items[1]] };
  const r = validateResearcherWhy(invented, opts);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /2026-11-01/);
  assert.equal(validateResearcherWhy({ items: [{ decision: 'D1', why: 'x'.repeat(301) }, good.items[1]] }, opts).ok, false);
});

test('chat reply: 1-2000 chars', () => {
  assert.equal(validateChatReply({ reply: 'Hello' }).ok, true);
  assert.equal(validateChatReply({ reply: '' }).ok, false);
  assert.equal(validateChatReply({ reply: 'x'.repeat(2001) }).ok, false);
  assert.equal(validateChatReply({ reply: 'x', other: 1 }).ok, false);
});
