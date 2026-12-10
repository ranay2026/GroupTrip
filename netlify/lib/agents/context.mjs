// Prompt-input builders for the in-app agents (docs/plan/v1-contracts.md §7.1, §8).
// Owner: ai-agent-engineer. Pure functions: no DB, no network, no env.
//
// Layout of the user content (one user message, no prefill):
//   <trip_context> JSON of group-visible data </trip_context>
//   <private_to_this_advocate> own-advocate facts </private_to_this_advocate>  (own-advocate tasks only)
//   <untrusted_options> <option label="A">JSON</option> ... </untrusted_options>
//   <untrusted_message> JSON string </untrusted_message>
//
// Privacy design:
// - An exact ceiling enters a prompt ONLY through `ownCeilingUsd`, and only where the output is
//   private to that traveler: one-to-one chat with your own advocate. Passing it anywhere else
//   throws, including advocate_argue and advocate_score, whose outputs the group sees (N8).
// - Those two tasks get code-computed budget facts instead (computed in ceilings.mjs, the only
//   module that reads ceilings): `ownBudgetHint` for advocate_argue and `budgetFacts` for
//   advocate_score. Both are closed enums with no numbers, validated strictly here, so pasted
//   text can at most steer the model into repeating what the facts already say.
// - Group context objects are built from explicit allow-lists, and assertNoPrivateFields()
//   throws if any key that looks like a ceiling is present, so a raw DB row passed by mistake
//   fails loudly in tests instead of leaking into a prompt.
// - Every block body is JSON with <, > and & escaped as <, >, &, so pasted text
//   can never close a tag or open a new one.
// - The model sees handles (T1..T10, A/B/C, D1..), never UUIDs. Builders return the maps.

export const TAGS = Object.freeze({
  tripContext: 'trip_context',
  private: 'private_to_this_advocate',
  options: 'untrusted_options',
  message: 'untrusted_message',
});

const PRIVATE_KEY = /ceiling|traveler_?private/i;
const LABELS = ['A', 'B', 'C'];

/** JSON with tag characters escaped. Still valid JSON; the model reads it normally. */
export function safeJson(value) {
  return JSON.stringify(value, null, 1)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function block(tag, body) {
  return `<${tag}>\n${body}\n</${tag}>`;
}

/** Throws if any nested key looks like a private ceiling field. */
export function assertNoPrivateFields(value, path = 'context') {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoPrivateFields(v, `${path}[${i}]`));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (PRIVATE_KEY.test(k)) throw new Error(`private field not allowed in ${path}.${k}`);
      assertNoPrivateFields(v, `${path}.${k}`);
    }
  }
  return value;
}

const pick = (row, ...keys) => {
  for (const k of keys) if (row?.[k] !== undefined) return row[k];
  return undefined;
};

/** Traveler handles in the given order (join order). */
export function makeTravelerHandles(memberIds) {
  if (memberIds.length > 10) throw new Error('at most 10 travelers');
  const toHandle = new Map();
  const toMember = new Map();
  memberIds.forEach((id, i) => {
    const h = `T${i + 1}`;
    toHandle.set(id, h);
    toMember.set(h, id);
  });
  return { toHandle, toMember };
}

/** Group-visible charter answers (allow-list). Accepts camelCase or snake_case rows. */
export function publicAnswers(row) {
  if (!row) return null;
  return {
    tripShape: pick(row, 'tripShape', 'trip_shape') ?? null,
    window: {
      startMonth: pick(row, 'windowStartMonth', 'window_start_month') ?? pick(row.window, 'startMonth') ?? null,
      endMonth: pick(row, 'windowEndMonth', 'window_end_month') ?? pick(row.window, 'endMonth') ?? null,
    },
    lengthDays: {
      min: pick(row, 'lengthMinDays', 'length_min_days') ?? pick(row.lengthDays, 'min') ?? null,
      max: pick(row, 'lengthMaxDays', 'length_max_days') ?? pick(row.lengthDays, 'max') ?? null,
    },
    budgetBand: pick(row, 'budgetBand', 'budget_band') ?? null,
    vibes: [...(pick(row, 'vibes') ?? [])],
    vibeNote: pick(row, 'vibeNote', 'vibe_note') ?? null,
    nonNegotiables: [...(pick(row, 'nonNegotiables', 'non_negotiables') ?? [])],
  };
}

/** Locked charter snapshot (§4.2), group-visible fields only. */
export function publicCharter(c) {
  if (!c) return null;
  return {
    title: c.title ?? null,
    summary: c.summary ?? null,
    tripShape: c.tripShape ?? null,
    window: c.window ?? null,
    lengthDays: c.lengthDays ?? null,
    budgetBand: c.budgetBand ?? null,
    vibes: [...(c.vibes ?? [])],
    nonNegotiables: [...(c.nonNegotiables ?? [])],
  };
}

function publicTrip(trip) {
  return {
    name: trip?.name ?? null,
    destinationHint: pick(trip, 'destinationHint', 'destination_hint') ?? null,
    startDate: pick(trip, 'startDate', 'start_date') ?? null,
    endDate: pick(trip, 'endDate', 'end_date') ?? null,
  };
}

/** Price facts computed by code, group-visible (§6.6, §8.3 per-person rule). */
export function optionFacts(options, activeMemberCount) {
  return options.map((o) => {
    const basis = pick(o, 'priceBasis', 'price_basis');
    const usd = pick(o, 'usdAmount', 'usd_amount');
    const usdNum = usd === null || usd === undefined ? null : Number(usd);
    let perPersonUsd = null;
    if (usdNum !== null && Number.isFinite(usdNum)) {
      perPersonUsd = basis === 'group_total' ? usdNum / Math.max(1, activeMemberCount) : usdNum;
      perPersonUsd = Math.round(perPersonUsd * 100) / 100;
    }
    return {
      option: o.label,
      priceAmount: Number(pick(o, 'priceAmount', 'price_amount')),
      priceCurrency: pick(o, 'priceCurrency', 'price_currency'),
      priceBasis: basis,
      usdSource: pick(o, 'usdSource', 'usd_source') ?? 'unavailable',
      perPersonUsd,
    };
  });
}

/** Pasted option text, delimited as untrusted data. */
export function untrustedOptionsBlock(options) {
  const parts = options.map((o) => {
    if (!LABELS.includes(o.label)) throw new Error(`bad option label ${o.label}`);
    const body = { title: o.title ?? '', details: o.details ?? '', url: o.url ?? '' };
    return `<option label="${o.label}">\n${safeJson(body)}\n</option>`;
  });
  return block(TAGS.options, parts.join('\n'));
}

export function untrustedMessageBlock(message) {
  return block(TAGS.message, safeJson(String(message)));
}

/** The advocate's own ceiling. Own-advocate chat only. null means "no ceiling given" (AC-CH-12). */
export function privateCeilingBlock(ownCeilingUsd) {
  const body = ownCeilingUsd === null
    ? { budgetCeilingUsdPerPerson: null, note: 'Your traveler gave no ceiling. Treat cost by the budget band only.' }
    : { budgetCeilingUsdPerPerson: ownCeilingUsd, note: 'Private. Use it for judgment. State it only if your traveler asks.' };
  // This block is deliberately exempt from assertNoPrivateFields.
  return block(TAGS.private, safeJson(body));
}

// ---------------------------------------------------------------------------
// Budget facts for group-visible advocate tasks (N8). No numbers, ever.
// ---------------------------------------------------------------------------

/** advocate_argue: how firmly to push on cost. See docs/agents/advocate.md for the thresholds. */
export const COST_STANCES = Object.freeze(['firm', 'flexible', 'band_only']);
/** advocate_score: does this option's per-person USD price fit the traveler's own ceiling? */
export const FITS_VALUES = Object.freeze([true, false, 'unknown', 'no_ceiling']);

const COST_STANCE_NOTES = {
  firm: 'Your traveler is cost-conscious within their budget band. Push to keep costs toward the lower end of the band.',
  flexible: 'Cost is not your traveler\'s main concern within their budget band. Spend your argument on their other priorities.',
  band_only: 'You have no private budget information. Talk about cost through the shared budget band only.',
};

/** Throws unless `hint` is exactly { costStance: one of COST_STANCES }. */
export function assertOwnBudgetHint(hint) {
  if (!hint || typeof hint !== 'object' || Array.isArray(hint)) throw new Error('ownBudgetHint is required');
  const keys = Object.keys(hint);
  if (keys.length !== 1 || keys[0] !== 'costStance' || !COST_STANCES.includes(hint.costStance)) {
    throw new Error(`ownBudgetHint must be { costStance: ${COST_STANCES.join('|')} }`);
  }
  return hint;
}

/** Throws unless `facts` is exactly { [label]: { fits } } for the given labels, fits in FITS_VALUES. */
export function assertBudgetFacts(facts, labels) {
  if (!facts || typeof facts !== 'object' || Array.isArray(facts)) throw new Error('budgetFacts is required');
  const keys = Object.keys(facts).sort();
  if (keys.join() !== [...labels].sort().join()) throw new Error(`budgetFacts must cover exactly options ${labels.join(', ')}`);
  for (const k of keys) {
    const f = facts[k];
    if (!f || typeof f !== 'object' || Object.keys(f).length !== 1 || !('fits' in f) || !FITS_VALUES.includes(f.fits)) {
      throw new Error(`budgetFacts.${k} must be { fits: true|false|"unknown"|"no_ceiling" }`);
    }
  }
  return facts;
}

/** advocate_argue private block: a coarse stance, never a number. */
export function privateHintBlock(ownBudgetHint) {
  const { costStance } = assertOwnBudgetHint(ownBudgetHint);
  return block(TAGS.private, safeJson({ costStance, note: COST_STANCE_NOTES[costStance] }));
}

/** advocate_score private block: per-option fit facts, never a number. */
export function privateBudgetFactsBlock(budgetFacts, labels) {
  assertBudgetFacts(budgetFacts, labels);
  const body = {
    fitsYourTravelersBudget: Object.fromEntries(labels.map((l) => [l, budgetFacts[l].fits])),
    note: 'Computed by the server from your traveler\'s private budget. You are not given the amount and must not guess it.',
  };
  return block(TAGS.private, safeJson(body));
}

function checkCeilingArg(ownCeilingUsd, allowed, where) {
  if (ownCeilingUsd === undefined) return false;
  if (!allowed) throw new Error(`a ceiling must not be passed to ${where}`);
  if (ownCeilingUsd !== null && !(Number.isFinite(ownCeilingUsd) && ownCeilingUsd > 0)) {
    throw new Error('ownCeilingUsd must be a positive number or null');
  }
  return true;
}

function contextBlock(ctx) {
  assertNoPrivateFields(ctx);
  return block(TAGS.tripContext, safeJson(ctx));
}

function join(...blocks) {
  return blocks.filter(Boolean).join('\n\n');
}

// ---------------------------------------------------------------------------
// Task builders. Each returns { user, ...maps } where `user` is the user content string.
// ---------------------------------------------------------------------------

/**
 * §7.2 advocate_argue. The argument is published to the group, so no ceiling (N8).
 * @param {{ trip, self: {memberId, displayName, answers}, ownBudgetHint: {costStance} }} p
 *   ownBudgetHint comes from ceilings.mjs argueBudgetHint(ownCeiling, ownBandCode).
 */
export function buildAdvocateArgueInput({ trip, self, ownBudgetHint, ownCeilingUsd }) {
  checkCeilingArg(ownCeilingUsd, false, 'advocate_argue (group-visible output; pass ownBudgetHint)');
  const ctx = {
    trip: publicTrip(trip),
    youRepresent: { displayName: self.displayName },
    answers: publicAnswers(self.answers),
  };
  return { user: join(contextBlock(ctx), privateHintBlock(ownBudgetHint)) };
}

/**
 * §7.3 facilitator_shapes. No ceilings.
 * @param {{ trip, travelers: [{memberId, displayName, answers, argument}] }} p
 */
export function buildFacilitatorShapesInput({ trip, travelers, ownCeilingUsd }) {
  checkCeilingArg(ownCeilingUsd, false, 'facilitator_shapes');
  const handles = makeTravelerHandles(travelers.map((t) => t.memberId));
  const ctx = {
    trip: publicTrip(trip),
    travelers: travelers.map((t) => ({
      traveler: handles.toHandle.get(t.memberId),
      displayName: t.displayName,
      answers: publicAnswers(t.answers),
      advocateArgument: t.argument
        ? { priorities: t.argument.priorities ?? [], dealbreakers: t.argument.dealbreakers ?? [], argument: t.argument.argument ?? '' }
        : null,
    })),
  };
  return { user: contextBlock(ctx), handles };
}

/**
 * §7.4 advocate_score. Scores and reasons are published to the group, so no ceiling (N8).
 * @param {{ trip, charter, decision: {type, title}, self: {memberId, displayName, answers},
 *           budgetFacts: {[label]: {fits: true|false|'unknown'|'no_ceiling'}},
 *           options: [{label,title,details,url,priceAmount,priceCurrency,priceBasis,usdAmount,usdSource}],
 *           activeMemberCount: number }} p
 *   budgetFacts comes from ceilings.mjs scoreBudgetFacts(ownCeiling, options, activeMemberCount).
 */
export function buildAdvocateScoreInput({ trip, charter, decision, self, budgetFacts, ownCeilingUsd, options, activeMemberCount }) {
  checkCeilingArg(ownCeilingUsd, false, 'advocate_score (group-visible output; pass budgetFacts)');
  if (!options?.length) throw new Error('at least one remaining option');
  const labels = options.map((o) => o.label);
  const ctx = {
    trip: publicTrip(trip),
    charter: publicCharter(charter),
    decision: { type: decision.type, title: decision.title },
    youRepresent: { displayName: self.displayName },
    answers: publicAnswers(self.answers),
    remainingOptions: options.map((o) => o.label),
    optionFacts: optionFacts(options, activeMemberCount),
  };
  return {
    user: join(contextBlock(ctx), privateBudgetFactsBlock(budgetFacts, labels), untrustedOptionsBlock(options)),
    labels,
  };
}

/**
 * §7.4 facilitator_table. No ceilings. `computed` is the result of scoring.computeDecision().
 * @param {{ trip, charter, decision, travelers: [{memberId, displayName}], options,
 *           scoreRows: [{memberId, scores:{[optionId]:n}, reasons:{[optionId]:string[]}}],
 *           tally: {[memberId]: n}, computed, filteredCount, activeMemberCount }} p
 */
export function buildFacilitatorTableInput({ trip, charter, decision, travelers, options, scoreRows, tally, computed, filteredCount = 0, activeMemberCount, ownCeilingUsd }) {
  checkCeilingArg(ownCeilingUsd, false, 'facilitator_table');
  const handles = makeTravelerHandles(travelers.map((t) => t.memberId));
  const labelOf = new Map(options.map((o) => [o.optionId, o.label]));
  const h = (id) => handles.toHandle.get(id);
  const ctx = {
    trip: publicTrip(trip),
    charter: publicCharter(charter),
    decision: { type: decision.type, title: decision.title },
    travelers: travelers.map((t) => ({ traveler: h(t.memberId), displayName: t.displayName, compromisesSoFar: tally?.[t.memberId] ?? 0 })),
    optionFacts: optionFacts(options, activeMemberCount ?? travelers.length),
    scoreTable: scoreRows.map((r) => ({
      traveler: h(r.memberId),
      scores: Object.fromEntries(options.map((o) => [o.label, r.scores[o.optionId]])),
      reasons: Object.fromEntries(options.map((o) => [o.label, r.reasons?.[o.optionId] ?? []])),
    })),
    totals: Object.fromEntries(options.map((o) => [o.label, computed.totals[o.optionId]])),
    closeCall: computed.closeCall,
    recommended: labelOf.get(computed.recommendedOptionId),
    compromisers: computed.compromiserIds.map(h),
    optionsRemovedForLimits: filteredCount,
  };
  return {
    user: join(contextBlock(ctx), untrustedOptionsBlock(options)),
    handles,
    compromiserHandles: computed.compromiserIds.map(h),
  };
}

/**
 * §7.5 researcher_why. Dates come from booking.js; the model never does date math.
 * @param {{ trip, charter, queue: [{decisionId, type, priority, decideBy, urgent, leadDays}] }} p
 */
export function buildResearcherInput({ trip, charter, queue, ownCeilingUsd }) {
  checkCeilingArg(ownCeilingUsd, false, 'researcher_why');
  const refs = new Map();
  const items = queue.map((d, i) => {
    const ref = `D${i + 1}`;
    refs.set(ref, d.decisionId);
    return { ref, type: d.type, priority: d.priority, decideBy: d.decideBy, urgent: !!d.urgent, leadDays: d.leadDays };
  });
  const ctx = { trip: publicTrip(trip), charter: publicCharter(charter), queue: items };
  return {
    user: contextBlock(ctx),
    refs,
    refList: items.map((i) => i.ref),
    allowedDates: items.map((i) => i.decideBy),
  };
}

/**
 * §7.6 chat, panel_reply and demo chat for any agent.
 * `context` is a group-visible object the handler assembles per agent (§7.6). It must not
 * contain ceilings. `ownCeilingUsd` is accepted only when `ownAdvocate` is true and
 * `surface` is 'chat' (one-to-one chat with your own advocate, AC-AG-6).
 * `history` is [{role:'user'|'assistant', content}] (last 10), placed in trip_context as data.
 */
export function buildChatInput({ surface = 'chat', ownAdvocate = false, context = {}, history = [], message, ownCeilingUsd }) {
  if (!['chat', 'panel', 'demo'].includes(surface)) throw new Error(`unknown surface ${surface}`);
  const allowed = surface === 'chat' && ownAdvocate === true;
  const hasCeiling = checkCeilingArg(ownCeilingUsd, allowed, `${surface} (ownAdvocate=${ownAdvocate})`);
  const ctx = {
    ...context,
    chatHistory: history.slice(-10).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content) })),
  };
  return {
    user: join(contextBlock(ctx), hasCeiling ? privateCeilingBlock(ownCeilingUsd) : null, untrustedMessageBlock(message)),
  };
}

/**
 * §7.6 panel_summary. `replies` are the saved replies read from the DB by panel_id.
 * @param {{ question, replies: [{agent: string, reply: string}], missing: string[], context? }} p
 */
export function buildPanelSummaryInput({ question, replies, missing = [], context = {}, ownCeilingUsd }) {
  checkCeilingArg(ownCeilingUsd, false, 'panel_summary');
  const ctx = {
    ...context,
    replies: replies.map((r) => ({ agent: r.agent, reply: r.reply })),
    missing: [...missing],
  };
  return { user: join(contextBlock(ctx), untrustedMessageBlock(question)) };
}

// ---------------------------------------------------------------------------
// Group context for Otto (logistics) and Quinn (devil's advocate), trip-panel-spec §3.
// The handler loads rows; these allow-list what the model sees. Neither ever takes a
// ceiling: passing `ownCeilingUsd` at all (even null) throws, and assertNoPrivateFields()
// rejects any ceiling-like key. The result goes into buildChatInput({ context }).
// ---------------------------------------------------------------------------

const clip = (s, n) => (s === null || s === undefined ? null : String(s).slice(0, n));

function refuseCeiling(ownCeilingUsd, where) {
  if (ownCeilingUsd !== undefined) throw new Error(`a ceiling must not be passed to ${where}`);
}

function publicPlace(p) {
  if (!p) return null;
  return { name: p.name ?? null, country: p.country ?? null };
}

/**
 * Otto's context: charter shape, places, dates, the decision queue and approved options.
 * @param {{ trip, charter, decisions: [{ title, type, status, priority, decideBy|decide_by, urgent,
 *           place?: {name, country}, approvedOption?: {label, title, details} }] }} p
 */
export function buildLogisticsContext({ trip, charter, decisions = [], ownCeilingUsd }) {
  refuseCeiling(ownCeilingUsd, 'logistics');
  const ctx = {
    trip: publicTrip(trip),
    charter: publicCharter(charter),
    queue: decisions.map((d) => ({
      decision: clip(d.title, 120),
      type: d.type ?? null,
      status: d.status ?? null,
      priority: d.priority ?? null,
      decideBy: pick(d, 'decideBy', 'decide_by') ?? null,
      urgent: !!d.urgent,
      place: publicPlace(d.place),
    })),
    approvedOptions: decisions
      .filter((d) => pick(d, 'approvedOption', 'approved_option'))
      .map((d) => {
        const o = pick(d, 'approvedOption', 'approved_option');
        return { decision: clip(d.title, 120), type: d.type ?? null, place: publicPlace(d.place),
          option: o.label ?? null, title: clip(o.title, 200), details: clip(o.details, 1500) };
      }),
  };
  return assertNoPrivateFields(ctx);
}

/**
 * Quinn's context: the charter, the current decision's options, published scores and the
 * recommendation. Hard-limit flags are private and never included (only the filtered count).
 * @param {{ trip, charter, decision: {title, type, status, round},
 *           options: [{label, title, details, priceAmount, priceCurrency, priceBasis, usdSource}],
 *           scoreTable?: [{ displayName, scores: {[label]: n}, reasons: {[label]: string[]} }],
 *           recommendation?: { option, text, closeCall }, optionsRemovedForLimits?: number }} p
 */
export function buildDevilsAdvocateContext({ trip, charter, decision = null, options = [], scoreTable = [], recommendation = null, optionsRemovedForLimits = 0, ownCeilingUsd }) {
  refuseCeiling(ownCeilingUsd, "devil's advocate");
  const labels = options.map((o) => o.label);
  for (const l of labels) if (!LABELS.includes(l)) throw new Error(`bad option label ${l}`);
  const ctx = {
    trip: publicTrip(trip),
    charter: publicCharter(charter),
    decision: decision ? { title: clip(decision.title, 120), type: decision.type ?? null, status: decision.status ?? null, round: decision.round ?? null } : null,
    options: options.map((o) => ({
      option: o.label,
      title: clip(o.title, 200),
      details: clip(o.details, 1500),
      priceAmount: pick(o, 'priceAmount', 'price_amount') ?? null,
      priceCurrency: pick(o, 'priceCurrency', 'price_currency') ?? null,
      priceBasis: pick(o, 'priceBasis', 'price_basis') ?? null,
    })),
    publishedScores: scoreTable.map((r) => ({
      displayName: r.displayName ?? null,
      scores: Object.fromEntries(labels.map((l) => [l, r.scores?.[l] ?? null])),
      reasons: Object.fromEntries(labels.map((l) => [l, [...(r.reasons?.[l] ?? [])].map((s) => clip(s, 200))])),
    })),
    recommendation: recommendation
      ? { option: recommendation.option ?? null, text: clip(recommendation.text, 800), closeCall: !!recommendation.closeCall }
      : null,
    optionsRemovedForLimits: Number(optionsRemovedForLimits) || 0,
  };
  return assertNoPrivateFields(ctx);
}
