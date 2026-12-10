import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLines, normalizeInviteCode, formatInviteCode, isPlausibleInviteCode, parseWholeNumber,
  nextStep, phaseLabel, phaseIndex, decisionBadge, isDecisionOverdue, sortDecisions, tallyCompromises,
  shapeResults, newestBy, remainingRepliesText, friendlyError, agentLabel, panelSteps,
  budgetBandLabel, filterReasonTexts, decisionTypeLabel, progressText,
} from '../../public/js/lib/format.js';

test('parseLines trims, drops blanks and de-duplicates case-insensitively', () => {
  assert.deepEqual(parseLines('  Needs step-free access \n\nneeds STEP-FREE access\nNo red-eye flights'), [
    'Needs step-free access', 'No red-eye flights',
  ]);
  assert.deepEqual(parseLines(''), []);
  assert.equal(parseLines(Array.from({ length: 15 }, (_, i) => `item ${i}`).join('\n')).length, 10);
});

test('invite codes ignore dashes, spaces and case', () => {
  assert.equal(normalizeInviteCode(' abcd-efgh '), 'ABCDEFGH');
  assert.equal(formatInviteCode('abcdefgh'), 'ABCD-EFGH');
  assert.equal(isPlausibleInviteCode('abcd efgh'), true);
  assert.equal(isPlausibleInviteCode('abc'), false);
});

test('parseWholeNumber: empty is null, junk is NaN', () => {
  assert.equal(parseWholeNumber(''), null);
  assert.equal(parseWholeNumber('2,400'), 2400);
  assert.ok(Number.isNaN(parseWholeNumber('24.5')));
  assert.ok(Number.isNaN(parseWholeNumber('abc')));
});

test('nextStep follows the phase and the role', () => {
  const base = { charterStatus: 'preferences', isOrganizer: false, iHaveAnswers: false, membersWithoutAnswers: 2 };
  assert.equal(nextStep(base).text, 'Fill in your preferences');
  assert.equal(nextStep({ ...base, iHaveAnswers: true }).text, 'Waiting for 2 travelers to finish preferences');
  assert.equal(nextStep({ ...base, iHaveAnswers: true, membersWithoutAnswers: 1 }).text, 'Waiting for 1 traveler to finish preferences');
  assert.equal(nextStep({ ...base, iHaveAnswers: true, membersWithoutAnswers: 0 }).text, 'Waiting for the organizer to run the advocates');
  assert.equal(nextStep({ ...base, iHaveAnswers: true, membersWithoutAnswers: 0, isOrganizer: true }).text, 'Run the advocates');
  assert.equal(nextStep({ ...base, charterStatus: 'voting' }).text, 'Vote on trip shapes');
  assert.equal(nextStep({ ...base, charterStatus: 'voting_closed', isOrganizer: true }).text, 'Lock the charter');
  assert.equal(nextStep({ ...base, charterStatus: 'locked', myCommitment: null }).text, "Say if you're in");
  assert.equal(nextStep({ ...base, charterStatus: 'locked', myCommitment: 'in', decisionsCount: 0 }).text, 'Open the Decision board');
  assert.equal(nextStep({ ...base, charterStatus: 'locked', myCommitment: 'in', decisionsCount: 3, undecidedCount: 0 }).text, 'Everything is decided');
});

test('phase labels and index', () => {
  assert.equal(phaseLabel('preferences'), 'Gathering preferences');
  assert.equal(phaseLabel('voting'), 'Voting on trip shapes');
  assert.equal(phaseLabel('locked'), 'Charter locked');
  assert.equal(phaseLabel('locked', true), 'Decision board');
  assert.equal(phaseIndex('preferences'), 1);
  assert.equal(phaseIndex('preferences', { hasShapes: true }), 2);
  assert.equal(phaseIndex('voting'), 3);
  assert.equal(phaseIndex('locked'), 5);
});

test('decide-by overdue is derived: today > decide_by, never on the day itself', () => {
  const d = { status: 'queued', decide_by: '2027-01-14', urgent: false };
  assert.equal(isDecisionOverdue(d, new Date('2027-01-14T23:00:00Z')), false);
  assert.equal(isDecisionOverdue(d, new Date('2027-01-15T00:00:01Z')), true);
  assert.equal(isDecisionOverdue({ ...d, status: 'approved' }, new Date('2027-06-01T00:00:00Z')), false);
  const b = decisionBadge(d, { now: new Date('2027-02-01T00:00:00Z') });
  assert.equal(b.label, 'Overdue: organizer decides');
  assert.ok(b.glyph.length > 0);
  assert.equal(decisionBadge(d, { now: new Date('2027-02-01T00:00:00Z'), suppressOverdue: true }).label, 'Waiting');
  assert.equal(decisionBadge({ ...d, status: 'approved' }).label, 'Approved');
  assert.equal(decisionBadge({ status: 'voting', round: 2, decide_by: '2099-01-01' }).label, 'Vetoed, round 2');
});

test('sortDecisions orders by priority then decide_by', () => {
  const out = sortDecisions([
    { id: 'c', priority: 2, decide_by: '2027-03-01' },
    { id: 'a', priority: 1, decide_by: '2027-05-01' },
    { id: 'b', priority: 2, decide_by: '2027-02-01' },
  ]);
  assert.deepEqual(out.map((d) => d.id), ['a', 'b', 'c']);
});

test('tallyCompromises counts per member', () => {
  const t = tallyCompromises([{ member_id: 'm1' }, { member_id: 'm2' }, { member_id: 'm1' }]);
  assert.equal(t.get('m1'), 2);
  assert.equal(t.get('m2'), 1);
});

test('shapeResults lists approvers by name and marks the top shape', () => {
  const shapes = [{ id: 's1' }, { id: 's2' }];
  const members = [{ id: 'm1', display_name: 'Test Traveler A' }, { id: 'm2', display_name: 'Test Traveler B' }];
  const r = shapeResults(shapes, [{ member_id: 'm1', shape_ids: ['s1', 's2'] }, { member_id: 'm2', shape_ids: ['s1'] }], members);
  assert.equal(r[0].approvals, 2);
  assert.deepEqual(r[0].approvedBy, ['Test Traveler A', 'Test Traveler B']);
  assert.equal(r[0].isTop, true);
  assert.equal(r[1].isTop, false);
  assert.equal(shapeResults(shapes, [], members).some((x) => x.isTop), false);
});

test('newestBy keeps the newest row per key', () => {
  const rows = [{ k: 'a', created_at: '2026-01-01' }, { k: 'a', created_at: '2026-02-01' }, { k: 'b', created_at: '2026-01-05' }];
  const out = newestBy(rows, (r) => r.k);
  assert.equal(out.length, 2);
  assert.equal(out.find((r) => r.k === 'a').created_at, '2026-02-01');
});

test('demo remaining text uses the server count', () => {
  assert.equal(remainingRepliesText(3, 5), '3 of 5 free demo replies left today.');
  assert.equal(remainingRepliesText(-1, 5), '0 of 5 free demo replies left today.');
});

test('friendlyError returns short safe text', () => {
  assert.match(friendlyError({ code: 'network' }), /Can't reach GroupTrip/);
  assert.equal(friendlyError({ code: 'demo_read_only' }), 'Demo is read-only.');
  assert.equal(friendlyError({ code: 'x', message: 'x'.repeat(500) }, 'Fallback.'), 'Fallback.');
  assert.match(friendlyError({ code: 'rate_limited', retryAfterSeconds: 600 }), /10 min/);
});

test('agent labels and panel steps follow the contract order (advocates, researcher, logistics, devils advocate, facilitator last)', () => {
  const members = [{ id: 'm1', display_name: 'Test Traveler A' }, { id: 'm2', display_name: 'Test Traveler B' }, { id: 'm3', display_name: 'Test Traveler C' }];
  assert.equal(agentLabel('advocate:m1', members, 'm1'), 'Remy, your advocate');
  assert.equal(agentLabel('facilitator'), 'Maya, the Facilitator');
  assert.equal(agentLabel('researcher'), 'Nell, the Researcher');
  assert.equal(agentLabel('logistics'), 'Otto, Logistics');
  assert.equal(agentLabel('devils_advocate'), "Quinn, the Devil's Advocate");
  assert.equal(agentLabel('weather_scout'), 'Skye, the Weather Scout');
  assert.equal(agentLabel('budget_keeper'), 'Penny, the Budget Keeper');
  assert.equal(agentLabel('advocate:m2', members, 'm1'), "Remy, Test Traveler B's advocate");
  const steps = panelSteps(members, ['m1', 'm3'], 'm1');
  assert.deepEqual(steps.map((s) => s.agentKey), ['advocate:m1', 'advocate:m3', 'researcher', 'logistics', 'devils_advocate', 'facilitator']);
  assert.equal(steps.at(-1).kind, 'summary');
  assert.equal(steps[0].kind, 'reply');
  assert.equal(progressText(3, 6), '3 of 6 done');
});

test('band labels and filter reasons are generic and ordered', () => {
  assert.equal(budgetBandLabel('comfortable'), 'Comfortable (US$2,500 to 5,000)');
  assert.deepEqual(filterReasonTexts(['dates', 'over_budget']), ["Over at least one traveler's budget", 'Conflicts with the trip dates']);
  assert.equal(decisionTypeLabel('international_flight'), 'International flight');
});

import { groupPanels } from '../../public/js/lib/format.js';

test('groupPanels attaches replies and the facilitator summary to their question', () => {
  const rows = [
    { id: 'p1', agent_key: 'panel', role: 'user', content: 'Where should we go?', created_at: '2026-12-01T10:00:00Z' },
    { id: 'r1', agent_key: 'advocate:m1', role: 'assistant', panel_id: 'p1', content: 'Somewhere warm.', created_at: '2026-12-01T10:00:05Z' },
    { id: 'r2', agent_key: 'facilitator', role: 'assistant', panel_id: 'p1', content: 'Summary.', created_at: '2026-12-01T10:00:20Z' },
    { id: 'p2', agent_key: 'panel', role: 'user', content: 'Newer question', created_at: '2026-12-02T10:00:00Z' },
  ];
  const out = groupPanels(rows);
  assert.equal(out[0].panelId, 'p2');
  assert.equal(out[1].replies.length, 1);
  assert.equal(out[1].summary.content, 'Summary.');
  assert.equal(out[0].summary, null);
});
