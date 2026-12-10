// The ONLY module that reads private budget ceilings. Callers must have verified membership first.
import { perPersonUsd } from '../../public/js/lib/money.js';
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

// ---------- number-free budget facts for group-visible advocate tasks (security finding N8) ----------
// advocate_argue and advocate_score publish to the group, so their prompts never get the ceiling.
// These turn the own ceiling into closed-enum facts. Shapes are validated by agents/context.mjs.

/** costStance is 'firm' when the own ceiling is below this (USD per person) for the traveler's own band. */
export const FIRM_BELOW_USD = Object.freeze({ budget: 500, mid_range: 1750, comfortable: 3750, splurge: 7500 });

/** advocate_argue: { costStance: 'firm' | 'flexible' | 'band_only' }. */
export function argueBudgetHint(ownCeilingUsd, bandCode) {
  const limit = FIRM_BELOW_USD[bandCode];
  if (ownCeilingUsd == null || limit === undefined) return { costStance: 'band_only' };
  return { costStance: ownCeilingUsd < limit ? 'firm' : 'flexible' };
}

/**
 * advocate_score: { [label]: { fits: true | false | 'unknown' | 'no_ceiling' } } for the given (unfiltered) options.
 * Same rule as the compare_start price filter: per-person USD > ceiling means it doesn't fit.
 * Only 'usd' and 'converted' prices are checked; 'manual' and 'unavailable' are 'unknown' (AC-FX-4).
 */
export function scoreBudgetFacts(ownCeilingUsd, options, activeMemberCount) {
  const out = {};
  for (const o of options) {
    const source = o.usd_source ?? o.usdSource;
    const usd = o.usd_amount ?? o.usdAmount;
    const per = perPersonUsd(usd == null ? null : Number(usd), o.price_basis ?? o.priceBasis, activeMemberCount);
    let fits;
    if (ownCeilingUsd == null) fits = 'no_ceiling';
    else if ((source !== 'usd' && source !== 'converted') || per == null || !Number.isFinite(per)) fits = 'unknown';
    else fits = per <= ownCeilingUsd;
    out[o.label] = { fits };
  }
  return out;
}
