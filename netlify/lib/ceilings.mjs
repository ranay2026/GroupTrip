// The ONLY module that reads private budget ceilings. Callers must have verified membership first.
// Allowed callers: trip/decisions.mjs (price filter), facts.mjs (own-advocate tasks only), privacy scrubbing.
// A unit test fails if the table name appears in any other file under netlify/ or public/js/ (except data.js).

/** Returns Map<memberId, number> of every non-null ceiling in the trip (used for filtering and scrubbing). */
export async function loadCeilings(db, tripId) {
  const rows = await db.select('traveler_private', { where: { trip_id: tripId }, columns: 'member_id,budget_ceiling_usd' });
  const map = new Map();
  for (const r of rows) {
    const n = Number(r.budget_ceiling_usd);
    if (r.budget_ceiling_usd != null && Number.isFinite(n) && n > 0) map.set(r.member_id, n);
  }
  return map;
}

/** One member's own ceiling or null. Only for tasks run on behalf of that member's own advocate. */
export async function loadOwnCeiling(db, tripId, memberId) {
  const map = await loadCeilings(db, tripId);
  return map.has(memberId) ? map.get(memberId) : null;
}

/** Ceilings of the given active members only. */
export function ceilingsOf(map, memberIds) {
  const out = new Map();
  for (const id of memberIds) if (map.has(id)) out.set(id, map.get(id));
  return out;
}
