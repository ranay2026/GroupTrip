// Decide-by dates and priority order. Pure, no DOM. Dates are ISO 'YYYY-MM-DD' strings handled in UTC,
// never as local timestamps, so leap years and time zones cannot shift a day.
// Rules: .claude/skills/booking-priority, docs/booking-windows.md, docs/plan/v1-contracts.md sections 6.3 and 13.
import { LEAD_DAYS, PRIORITY_RANK, VOTING_BUFFER_DAYS, DECISION_TYPES, URGENT_VOTING_HOURS,
  CLOSED_DECISION_STATUSES } from './constants.js';

export { LEAD_DAYS, PRIORITY_RANK };

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns a UTC Date for a valid ISO date string, else null. Rejects 2027-02-30 and similar. */
export function parseIsoDate(s) {
  if (typeof s !== 'string') return null;
  const m = ISO.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s ? d : null;
}

export function isIsoDate(s) { return parseIsoDate(s) !== null; }

/** Adds whole days to an ISO date and returns an ISO date. */
export function addDays(iso, n) {
  const d = parseIsoDate(iso);
  if (!d) throw new RangeError('Invalid date');
  return new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10);
}

/** Whole days from a to b (b minus a). */
export function daysBetween(a, b) {
  const da = parseIsoDate(a);
  const db = parseIsoDate(b);
  if (!da || !db) throw new RangeError('Invalid date');
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/** The UTC calendar date of a Date, number or ISO timestamp. */
export function utcDate(now) {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * decide_by = trip start - lead days - 7 (voting buffer).
 * A limited-inventory stay with a known booking-opens date uses opens + 1 day (AC-DB-2).
 */
export function computeDecideBy(type, startDate, bookingOpensOn) {
  if (!Object.hasOwn(LEAD_DAYS, type)) throw new RangeError('Unknown decision type');
  if (type === 'limited_inventory_stay' && bookingOpensOn != null && bookingOpensOn !== '') {
    return addDays(bookingOpensOn, 1);
  }
  return addDays(startDate, -(LEAD_DAYS[type] + VOTING_BUFFER_DAYS));
}

/**
 * Builds the ordered decision queue.
 * Returns [{ type, priority (1 = first), decideBy, urgent, leadDays, bookingOpensOn }].
 * urgent = decideBy is before today (voting is then shortened to 48 hours).
 */
export function buildQueue(types, startDate, todayUTC, bookingOpensOn) {
  if (!Array.isArray(types) || types.length === 0) throw new RangeError('No decision types');
  if (new Set(types).size !== types.length) throw new RangeError('Duplicate decision types');
  const items = types.map((type) => {
    const opens = type === 'limited_inventory_stay' && bookingOpensOn ? bookingOpensOn : null;
    const decideBy = computeDecideBy(type, startDate, opens);
    return { type, decideBy, urgent: decideBy < todayUTC, leadDays: LEAD_DAYS[type], bookingOpensOn: opens };
  });
  items.sort((a, b) =>
    PRIORITY_RANK[a.type] - PRIORITY_RANK[b.type]
    || (a.decideBy < b.decideBy ? -1 : a.decideBy > b.decideBy ? 1 : 0)
    || DECISION_TYPES.indexOf(a.type) - DECISION_TYPES.indexOf(b.type));
  return items.map((it, i) => ({ type: it.type, priority: i + 1, decideBy: it.decideBy, urgent: it.urgent,
    leadDays: it.leadDays, bookingOpensOn: it.bookingOpensOn }));
}

/** voting_ends_at for an urgent decision: started + 48 hours (ISO timestamp). */
export function urgentVotingEnds(startedAtIso) {
  return new Date(new Date(startedAtIso).getTime() + URGENT_VOTING_HOURS * 3600000).toISOString();
}

/**
 * Overdue is derived, never stored. Accepts camelCase or snake_case fields.
 * Not closed AND: (normal) today > decideBy, or (urgent) voting has started and now > votingEndsAt.
 */
export function isOverdue(decision, now) {
  const status = decision.status;
  if (CLOSED_DECISION_STATUSES.includes(status)) return false;
  const decideBy = decision.decideBy ?? decision.decide_by;
  const urgent = decision.urgent === true;
  const votingEndsAt = decision.votingEndsAt ?? decision.voting_ends_at ?? null;
  const nowMs = new Date(now).getTime();
  if (urgent) return votingEndsAt != null && nowMs > new Date(votingEndsAt).getTime();
  return typeof decideBy === 'string' && utcDate(nowMs) > decideBy;
}
