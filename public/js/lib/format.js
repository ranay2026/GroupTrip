// Pure presentation helpers (labels, counters, next-step logic). No DOM.
import { isIsoDate } from './dates.js';
import { isOverdue } from './booking.js';
import { BUDGET_BANDS, FILTER_REASONS, FILTER_REASON_ORDER } from './constants.js';

export const DECISION_TYPE_LABELS = {
  limited_inventory_stay: 'Limited-inventory stay',
  vacation_rental: 'Vacation rental',
  hotel: 'Hotel',
  international_flight: 'International flight',
  domestic_flight: 'Domestic flight',
  timed_tickets: 'Timed tickets',
  rental_car: 'Rental car',
  other: 'Other',
};

export function decisionTypeLabel(type) {
  return DECISION_TYPE_LABELS[type] || 'Other';
}

export const VIBE_LABELS = {
  relaxed: 'Relaxed',
  adventure: 'Adventure',
  culture: 'Culture',
  food: 'Food',
  nightlife: 'Nightlife',
  nature: 'Nature',
};

export const TRIP_SHAPE_LABELS = { one_base: 'One base', multi_city: 'Several cities' };

export const DEFAULT_WHY = 'Ordered by how early this kind of booking usually fills up.';

export function pluralize(n, one, many) {
  return n === 1 ? one : many;
}

export function counter(n, max) {
  return `${n}/${max}`;
}

export function progressText(done, total) {
  return `${done} of ${total} done`;
}

/** Non-negotiables textarea: one per line, trimmed, blanks dropped, duplicates removed (case-insensitive). */
export function parseLines(value, maxItems = 10) {
  const seen = new Set();
  const out = [];
  for (const raw of String(value ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Invite codes are 8 characters shown as XXXX-XXXX. */
export function normalizeInviteCode(input) {
  return String(input ?? '').replace(/[\s-]+/g, '').toUpperCase();
}

export function formatInviteCode(code) {
  const c = normalizeInviteCode(code);
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function isPlausibleInviteCode(input) {
  return /^[A-Z0-9]{8}$/.test(normalizeInviteCode(input));
}

/** Parse a whole-dollar ceiling field. Returns null for empty, NaN for invalid, else the integer. */
export function parseWholeNumber(value) {
  const s = String(value ?? '').replace(/[,\s]/g, '').trim();
  if (s === '') return null;
  if (!/^\d+$/.test(s)) return Number.NaN;
  return Number(s);
}

const PHASE_BADGES = {
  preferences: 'Gathering preferences',
  voting: 'Voting on trip shapes',
  voting_closed: 'Voting on trip shapes',
  locked: 'Charter locked',
};

export function phaseLabel(charterStatus, hasDecisions = false) {
  if (charterStatus === 'locked' && hasDecisions) return 'Decision board';
  return PHASE_BADGES[charterStatus] || 'Gathering preferences';
}

/** 1-based index of the current step in the five-step phase list. */
export function phaseIndex(charterStatus, { hasShapes = false } = {}) {
  if (charterStatus === 'locked') return 5;
  if (charterStatus === 'voting_closed') return 4;
  if (charterStatus === 'voting') return 3;
  return hasShapes ? 2 : 1;
}

export const PHASE_STEPS = [
  'Gather preferences',
  'Agents argue and propose shapes',
  'Vote',
  'Lock charter and "I\'m in"',
  'Decision board',
];

/**
 * "Your next step" for the trip overview.
 * Returns { text, sub } where sub is a trip sub-page to link to (or null for no link).
 */
export function nextStep(s) {
  const waiting = Math.max(0, s.membersWithoutAnswers || 0);
  switch (s.charterStatus) {
    case 'voting':
      return s.iVoted
        ? { text: 'Your vote is saved. Waiting for voting to close.', sub: 'charter' }
        : { text: 'Vote on trip shapes', sub: 'charter' };
    case 'voting_closed':
      return s.isOrganizer
        ? { text: 'Lock the charter', sub: 'charter' }
        : { text: 'Waiting for the organizer to lock the charter', sub: null };
    case 'locked': {
      if (s.myCommitment == null && !s.commitmentPassed) return { text: "Say if you're in", sub: 'charter' };
      if (!s.decisionsCount) return { text: 'Open the Decision board', sub: 'board' };
      if (s.undecidedCount === 0) return { text: 'Everything is decided', sub: 'board' };
      return { text: 'Open the Decision board', sub: 'board' };
    }
    default: {
      if (!s.iHaveAnswers) return { text: 'Fill in your preferences', sub: 'preferences' };
      if (waiting > 0) {
        return {
          text: `Waiting for ${waiting} ${pluralize(waiting, 'traveler', 'travelers')} to finish preferences`,
          sub: s.isOrganizer ? 'charter' : null,
        };
      }
      return s.isOrganizer
        ? { text: 'Run the advocates', sub: 'charter' }
        : { text: 'Waiting for the organizer to run the advocates', sub: null };
    }
  }
}

/** Overdue is derived, never stored. Delegates to the shared booking.js rule. */
export function isDecisionOverdue(decision, now = new Date()) {
  if (!decision) return false;
  return isOverdue(decision, now);
}

/** Badge info for a decision: { label, tone, glyph }. Always words plus a glyph. */
export function decisionBadge(decision, { now = new Date(), isActive = false, suppressOverdue = false } = {}) {
  if (decision.status === 'approved') return { label: 'Approved', tone: 'success', glyph: '✓' };
  if (decision.status === 'skipped') return { label: 'Skipped', tone: 'neutral', glyph: '–' };
  if (!suppressOverdue && isDecisionOverdue(decision, now)) {
    return { label: 'Overdue: organizer decides', tone: 'warning', glyph: '⚠' };
  }
  if (decision.status === 'organizer_call') return { label: "Organizer's call", tone: 'warning', glyph: '⚠' };
  if (decision.status === 'queued') return { label: 'Waiting', tone: 'neutral', glyph: '⧗' };
  if (Number(decision.round) > 1) return { label: `Vetoed, round ${decision.round}`, tone: 'danger', glyph: '✗' };
  return { label: isActive || decision.status ? 'Active' : 'Waiting', tone: 'info', glyph: '●' };
}

export function isActiveStatus(status) {
  return ['collecting', 'comparing', 'voting', 'organizer_call'].includes(status);
}

export function isClosedStatus(status) {
  return status === 'approved' || status === 'skipped';
}

export function sortDecisions(decisions) {
  return [...decisions].sort((a, b) => (a.priority - b.priority) || String(a.decide_by).localeCompare(String(b.decide_by)));
}

/** Count compromises per member id from compromise rows. */
export function tallyCompromises(rows) {
  const counts = new Map();
  for (const r of rows || []) counts.set(r.member_id, (counts.get(r.member_id) || 0) + 1);
  return counts;
}

/**
 * Charter vote results: one entry per shape with approvals and approver names.
 * ballots: [{ member_id, shape_ids }]; members: [{ id, display_name }].
 */
export function shapeResults(shapes, ballots, members) {
  const names = new Map((members || []).map((m) => [m.id, m.display_name]));
  const results = (shapes || []).map((shape) => {
    const approvedBy = [];
    for (const b of ballots || []) {
      if ((b.shape_ids || []).includes(shape.id)) approvedBy.push(names.get(b.member_id) || 'Someone');
    }
    return { shape, approvals: approvedBy.length, approvedBy };
  });
  const top = Math.max(0, ...results.map((r) => r.approvals));
  return results.map((r) => ({ ...r, isTop: top > 0 && r.approvals === top }));
}

/** Newest row per key, where keyFn builds the grouping key. Rows need created_at. */
export function newestBy(rows, keyFn) {
  const best = new Map();
  for (const row of rows || []) {
    const k = keyFn(row);
    const cur = best.get(k);
    if (!cur || String(row.created_at) > String(cur.created_at)) best.set(k, row);
  }
  return [...best.values()];
}

export function remainingRepliesText(remaining, limit = 5) {
  const n = Math.max(0, Number.isFinite(remaining) ? remaining : 0);
  return `${n} of ${limit} free demo replies left today.`;
}

/** Message for a failed API call. Never echoes server text beyond the short safe message. */
export function friendlyError(err, fallback = 'Something went wrong. Try again.') {
  if (!err) return fallback;
  if (err.code === 'network') return "Can't reach GroupTrip right now. Try again in a moment.";
  if (err.code === 'rate_limited') {
    const secs = Number(err.retryAfterSeconds);
    return Number.isFinite(secs) && secs > 0
      ? `That's too many requests for now. Try again in ${Math.ceil(secs / 60)} min.`
      : "That's too many requests for now. Try again later.";
  }
  if (err.code === 'demo_read_only') return 'Demo is read-only.';
  if (err.code === 'unauthorized') return 'Your session ended. Sign in again.';
  return err.message && typeof err.message === 'string' && err.message.length < 140 ? err.message : fallback;
}

const GROUP_AGENT_LABELS = {
  facilitator: 'Maya, the Facilitator',
  researcher: 'Nell, the Researcher',
  logistics: 'Otto, Logistics',
  devils_advocate: "Quinn, the Devil's Advocate",
  weather_scout: 'Skye, the Weather Scout',
  budget_keeper: 'Penny, the Budget Keeper',
};

/** Label for an agent chat key (display names from docs/plan/trip-panel-spec.md). */
export function agentLabel(agentKey, members = [], myMemberId = null) {
  if (Object.hasOwn(GROUP_AGENT_LABELS, agentKey)) return GROUP_AGENT_LABELS[agentKey];
  if (typeof agentKey === 'string' && agentKey.startsWith('advocate:')) {
    const id = agentKey.slice('advocate:'.length);
    if (id === myMemberId) return 'Remy, your advocate';
    const m = members.find((x) => x.id === id);
    return m ? `Remy, ${m.display_name}'s advocate` : 'Remy, an advocate';
  }
  return 'Agent';
}

/**
 * Panel steps built on the client for resuming a saved panel (same order as panel_start):
 * one advocate reply per answered member, then researcher, logistics, devil's advocate,
 * then the facilitator summary last.
 */
export function panelSteps(members, answeredMemberIds, myMemberId = null) {
  const answered = new Set(answeredMemberIds || []);
  const steps = [];
  for (const m of members || []) {
    if (!answered.has(m.id)) continue;
    const agentKey = `advocate:${m.id}`;
    steps.push({ agentKey, label: agentLabel(agentKey, members, myMemberId), kind: 'reply' });
  }
  for (const agentKey of ['researcher', 'logistics', 'devils_advocate']) {
    steps.push({ agentKey, label: agentLabel(agentKey), kind: 'reply' });
  }
  steps.push({ agentKey: 'facilitator', label: `${agentLabel('facilitator')} (last)`, kind: 'summary' });
  return steps.map((s, index) => ({ index, ...s }));
}

export function validIsoOrNull(value) {
  return isIsoDate(value) ? value : null;
}

const usd = (n) => `US$${Number(n).toLocaleString('en-US')}`;

/** "Mid-range (US$1,000 to 2,500)" from the shared band list. */
export function budgetBandLabel(code, withRange = true) {
  const b = BUDGET_BANDS.find((x) => x.code === code);
  if (!b) return '';
  if (!withRange) return b.label;
  if (b.min === 0 && b.max !== null) return `${b.label} (under ${usd(b.max)})`;
  if (b.max === null) return `${b.label} (over ${usd(b.min)})`;
  return `${b.label} (${usd(b.min)} to ${Number(b.max).toLocaleString('en-US')})`;
}

/** Generic filter reasons in a fixed order. Never names a person or a number. */
export function filterReasonTexts(codes) {
  const set = new Set(codes || []);
  return FILTER_REASON_ORDER.filter((c) => set.has(c)).map((c) => FILTER_REASONS[c]);
}

/** Group saved panel rows (question rows have agent_key 'panel'; replies carry panel_id). Newest first. */
export function groupPanels(rows) {
  const panels = new Map();
  for (const r of rows || []) {
    if (r.agent_key === 'panel' && r.role === 'user') {
      panels.set(r.id, { panelId: r.id, question: r.content, createdAt: r.created_at, replies: [], summary: null });
    }
  }
  for (const r of rows || []) {
    if (!r.panel_id || r.role !== 'assistant') continue;
    const p = panels.get(r.panel_id);
    if (!p) continue;
    if (r.agent_key === 'facilitator') p.summary = { content: r.content, createdAt: r.created_at };
    else p.replies.push({ agentKey: r.agent_key, content: r.content, createdAt: r.created_at });
  }
  return [...panels.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
