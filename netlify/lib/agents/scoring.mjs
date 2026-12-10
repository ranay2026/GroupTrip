// Deterministic Phase 2 scoring (docs/plan/v1-contracts.md §6.4.2, §7.4, AC-DB-26/27/28).
// Owner: ai-agent-engineer. Pure functions only.
//
// Why in code and not in the prompt: fairness has to be checkable. The facilitator model only
// writes the words; the table, the close-call rule, the recommendation and who compromised are
// computed here, the same way every time, and unit-tested.
//
// Shapes used below:
//   options   [{ optionId, label, title? }]   remaining (unfiltered) options of the round
//   scoreRows [{ memberId, scores: { [optionId]: 0..10 }, reasons?: { [optionId]: string[] } }]
//   tally     { [memberId]: number }          compromises recorded on earlier decisions

export const CLOSE_CALL_RATIO = 0.95;
export const RECOMMENDATION_LABEL = 'Recommendation. Humans decide.';
export const NO_FIT_MESSAGE = "No option fits everyone's limits. Add new options to try again.";
export const FILTER_REASON_ORDER = ['over_budget', 'non_negotiable', 'dates'];
export const FLAG_TO_REASON = Object.freeze({ budget: 'over_budget', non_negotiable: 'non_negotiable', dates: 'dates' });

const byLabel = (a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);

/** Compromise tally from `compromises` rows (snake or camel case). */
export function tallyCompromises(rows = []) {
  const tally = {};
  for (const r of rows) {
    const id = r.memberId ?? r.member_id;
    if (id) tally[id] = (tally[id] ?? 0) + 1;
  }
  return tally;
}

/** total[o] = sum of every scoring member's score for o. */
export function computeTotals(options, scoreRows) {
  const totals = {};
  for (const o of options) {
    totals[o.optionId] = 0;
    for (const r of scoreRows) {
      const s = r.scores?.[o.optionId];
      if (!Number.isInteger(s)) throw new Error(`missing score for member ${r.memberId} option ${o.label}`);
      totals[o.optionId] += s;
    }
  }
  return totals;
}

/** Options whose total is at least 95% of the top total. closeCall = more than one. */
export function closeOptions(options, totals) {
  const top = Math.max(...options.map((o) => totals[o.optionId]));
  const close = options.filter((o) => totals[o.optionId] >= CLOSE_CALL_RATIO * top);
  return { top, close, closeCall: close.length > 1 };
}

/** Members with the highest tally among the scoring members (all of them if every tally is 0). */
export function topCompromisers(scoreRows, tally = {}) {
  const max = Math.max(0, ...scoreRows.map((r) => tally[r.memberId] ?? 0));
  return scoreRows.filter((r) => (tally[r.memberId] ?? 0) === max).map((r) => r.memberId);
}

/** Members whose score for optionId is below their own best score across the options. */
export function compromisersFor(optionId, options, scoreRows) {
  return scoreRows
    .filter((r) => {
      const best = Math.max(...options.map((o) => r.scores[o.optionId]));
      return r.scores[optionId] < best;
    })
    .map((r) => r.memberId);
}

/** The "Gave way" row: per option, who scores it below their own best. */
export function gaveWayByOption(options, scoreRows) {
  return Object.fromEntries(options.map((o) => [o.optionId, compromisersFor(o.optionId, options, scoreRows)]));
}

/**
 * Recommendation per §7.4:
 * - not a close call: the max total;
 * - close call: among close options, the highest summed score from the member(s) with the
 *   highest compromise tally so far; ties go to the higher total, then the earlier label.
 */
export function pickRecommendation(options, scoreRows, tally = {}) {
  if (!options.length) throw new Error('no remaining options');
  if (!scoreRows.length) throw new Error('no scores');
  const totals = computeTotals(options, scoreRows);
  const { top, close, closeCall } = closeOptions(options, totals);
  const favored = topCompromisers(scoreRows, tally);
  const favoredSum = (o) => scoreRows
    .filter((r) => favored.includes(r.memberId))
    .reduce((s, r) => s + r.scores[o.optionId], 0);
  const ranked = [...close].sort((a, b) => {
    if (closeCall) {
      const d = favoredSum(b) - favoredSum(a);
      if (d !== 0) return d;
    }
    const t = totals[b.optionId] - totals[a.optionId];
    if (t !== 0) return t;
    return byLabel(a, b);
  });
  return {
    totals,
    top,
    closeCall,
    closeOptionIds: close.map((o) => o.optionId),
    favoredMemberIds: closeCall ? favored : [],
    recommendedOptionId: ranked[0].optionId,
  };
}

/** Everything the facilitator_table step needs from code, in one call. */
export function computeDecision({ options, scoreRows, tally = {} }) {
  const sorted = [...options].sort(byLabel);
  const rec = pickRecommendation(sorted, scoreRows, tally);
  return {
    ...rec,
    compromiserIds: compromisersFor(rec.recommendedOptionId, sorted, scoreRows),
    gaveWay: gaveWayByOption(sorted, scoreRows),
  };
}

/**
 * Merge filter reasons for one option: price-filter codes from compare_start plus advocate
 * flags (budget/non_negotiable/dates). Returns unique codes in the fixed order (§8.3), so
 * the text never varies with who flagged or what the ceilings are.
 */
export function mergeFilterReasons(priceReasons = [], flagCodes = []) {
  const set = new Set(priceReasons);
  for (const f of flagCodes) {
    const r = FLAG_TO_REASON[f];
    if (!r) throw new Error(`unknown flag ${f}`);
    set.add(r);
  }
  return FILTER_REASON_ORDER.filter((r) => set.has(r));
}

/**
 * Assemble the saved facilitator_table output (§7.4) from code results and the validated
 * model words. Maps handles back to memberIds and attaches display names.
 */
export function buildFacilitatorTableOutput({ round, options, travelers, scoreRows, filtered = [], computed, modelOutput, handles }) {
  const sorted = [...options].sort(byLabel);
  const nameOf = new Map(travelers.map((t) => [t.memberId, t.displayName]));
  const order = travelers.map((t) => t.memberId);
  const rows = [...scoreRows]
    .sort((a, b) => order.indexOf(a.memberId) - order.indexOf(b.memberId))
    .map((r) => ({
      memberId: r.memberId,
      displayName: nameOf.get(r.memberId) ?? '',
      scores: Object.fromEntries(sorted.map((o) => [o.optionId, r.scores[o.optionId]])),
      reasons: Object.fromEntries(sorted.map((o) => [o.optionId, [...(r.reasons?.[o.optionId] ?? [])]])),
    }));
  const compromises = modelOutput.compromises
    .map((c) => ({ memberId: handles.toMember.get(c.traveler), onWhat: c.onWhat }))
    .filter((c) => c.memberId)
    .sort((a, b) => order.indexOf(a.memberId) - order.indexOf(b.memberId))
    .map((c) => ({ memberId: c.memberId, displayName: nameOf.get(c.memberId) ?? '', onWhat: c.onWhat }));
  return {
    round,
    label: RECOMMENDATION_LABEL,
    columns: sorted.map((o) => ({ optionId: o.optionId, label: o.label, title: o.title ?? '' })),
    rows,
    totals: { ...computed.totals },
    gaveWay: computed.gaveWay,
    filtered: filtered.map((f) => ({ optionId: f.optionId, label: f.label, title: f.title ?? '', reasons: [...f.reasons] })),
    recommendedOptionId: computed.recommendedOptionId,
    closeCall: computed.closeCall,
    recommendationText: modelOutput.recommendationText,
    compromises,
  };
}

/** The no-fit form (§6.4.2 step 3, AC-DB-23). No Claude call. */
export function buildNoFitOutput(round, filtered = []) {
  return {
    round,
    noFit: true,
    message: NO_FIT_MESSAGE,
    filtered: filtered.map((f) => ({ optionId: f.optionId, label: f.label, title: f.title ?? '', reasons: [...f.reasons] })),
  };
}

/**
 * Split a validated advocate_score model output into the saved, group-visible output
 * (no flags) and the private flags for option_flags (§7.4, §8.3).
 * @param {{ scores: [{option, score, reasons, hardLimitViolations}] }} validated
 * @param {{ memberId: string, round: number, optionIdByLabel: Map<string,string> | object }} p
 */
export function splitAdvocateScores(validated, { memberId, round, optionIdByLabel }) {
  const idOf = (l) => (optionIdByLabel instanceof Map ? optionIdByLabel.get(l) : optionIdByLabel[l]);
  const scores = [];
  const flags = [];
  for (const s of [...validated.scores].sort((a, b) => (a.option < b.option ? -1 : 1))) {
    const optionId = idOf(s.option);
    if (!optionId) throw new Error(`unknown option label ${s.option}`);
    scores.push({ optionId, score: s.score, reasons: [...s.reasons] });
    if (s.hardLimitViolations.length) flags.push({ optionId, codes: [...s.hardLimitViolations].sort() });
  }
  return { output: { memberId, round, scores }, flags };
}

/** Convert saved advocate_scores outputs into scoreRows for computeDecision(). */
export function scoreRowsFromOutputs(outputs) {
  return outputs.map((o) => ({
    memberId: o.memberId,
    scores: Object.fromEntries(o.scores.map((s) => [s.optionId, s.score])),
    reasons: Object.fromEntries(o.scores.map((s) => [s.optionId, s.reasons])),
  }));
}
