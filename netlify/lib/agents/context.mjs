// Prompt-input builders for the in-app agents (docs/plan/v1-contracts.md §7.1, §8).
// Owner: ai-agent-engineer. Pure functions: no DB, no network, no env.
//
// Layout of the user content (one user message, no prefill):
//   <trip_context> JSON of group-visible data </trip_context>
//   <private_to_this_advocate> own ceiling only </private_to_this_advocate>   (own-advocate tasks only)
//   <untrusted_options> <option label="A">JSON</option> ... </untrusted_options>
//   <untrusted_message> JSON string </untrusted_message>
//
// Privacy design:
// - Ceilings enter ONLY through the explicit `ownCeilingUsd` argument, and only on the
//   builders/modes the contract allows (§7.1 table). Passing it anywhere else throws.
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

/** The advocate's own ceiling. null means "no ceiling given" (AC-CH-12). */
export function privateCeilingBlock(ownCeilingUsd) {
  const body = ownCeilingUsd === null
    ? { budgetCeilingUsdPerPerson: null, note: 'Your traveler gave no ceiling. Treat cost by the budget band only.' }
    : { budgetCeilingUsdPerPerson: ownCeilingUsd, note: 'Private. Use it for judgment and the budget flag only. Never write it.' };
  // This block is deliberately exempt from assertNoPrivateFields.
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
 * §7.2 advocate_argue.
 * @param {{ trip, self: {memberId, displayName, answers}, ownCeilingUsd: number|null }} p
 */
export function buildAdvocateArgueInput({ trip, self, ownCeilingUsd }) {
  const hasCeiling = checkCeilingArg(ownCeilingUsd, true, 'advocate_argue');
  const ctx = {
    trip: publicTrip(trip),
    youRepresent: { displayName: self.displayName },
    answers: publicAnswers(self.answers),
  };
  return { user: join(contextBlock(ctx), hasCeiling ? privateCeilingBlock(ownCeilingUsd) : null) };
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
 * §7.4 advocate_score.
 * @param {{ trip, charter, decision: {type, title}, self: {memberId, displayName, answers},
 *           ownCeilingUsd: number|null, options: [{label,title,details,url,priceAmount,priceCurrency,priceBasis,usdAmount,usdSource}],
 *           activeMemberCount: number }} p
 */
export function buildAdvocateScoreInput({ trip, charter, decision, self, ownCeilingUsd, options, activeMemberCount }) {
  const hasCeiling = checkCeilingArg(ownCeilingUsd, true, 'advocate_score');
  if (!options?.length) throw new Error('at least one remaining option');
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
    user: join(contextBlock(ctx), hasCeiling ? privateCeilingBlock(ownCeilingUsd) : null, untrustedOptionsBlock(options)),
    labels: options.map((o) => o.label),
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
