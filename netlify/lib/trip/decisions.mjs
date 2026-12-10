// /api/trip actions: Phase 2 (Decision board). Hard limits are checked in code with the real numbers.
import { ApiError, invalidInput, wrongState, forbidden } from '../http.mjs';
import { dateField, isoNow, uuidField, logOnce } from './util.mjs';
import { buildQueue, addDays, daysBetween, urgentVotingEnds, isOverdue } from '../../../public/js/lib/booking.js';
import { DECISION_TYPES, ACTIVE_DECISION_STATUSES, CLOSED_DECISION_STATUSES, OPTION_LABELS } from '../../../public/js/lib/constants.js';
import { LIMITS } from '../../../public/js/lib/limits.js';
import { perPersonUsd } from '../../../public/js/lib/money.js';
import { validText, validAmount, validCurrency, validPriceBasis, validPlace, validVetoReason } from '../../../public/js/lib/validate.js';
import { loadCeilings, ceilingsOf } from '../ceilings.mjs';
import { tryEnsureRates, convertOption } from '../fx.mjs';
import { sortReasons } from '../privacy.mjs';
import { currentBy } from '../facts.mjs';

const requireOpen = (d) => {
  if (CLOSED_DECISION_STATUSES.includes(d.status)) throw wrongState('That decision is already closed.');
};
const needStatus = (d, status) => {
  if (d.status !== status) throw wrongState('That is not possible at this stage of the decision.');
};
const compact = (rows) => rows.map((o) => o.id);

// ---------- setup ----------

function windowMonths(win) {
  const set = new Set();
  const { startMonth: s, endMonth: e } = win;
  for (let m = 1; m <= 12; m++) if (s <= e ? m >= s && m <= e : m >= s || m <= e) set.add(m);
  return set;
}

function outsideWindow(start, end, win) {
  if (!win) return false;
  const ok = windowMonths(win);
  for (let d = start; d <= end; d = addDays(d, 1)) if (!ok.has(Number(d.slice(5, 7)))) return true;
  return false;
}

export const setupDecisions = {
  auth: 'organizer', target: 'trip',
  async run(ctx) {
    const { trip, body, today, deps } = ctx;
    if (trip.charter_status !== 'locked') throw wrongState('Lock the charter first.');
    if ((await deps.repo.listDecisions(trip.id)).length) throw wrongState('Decisions are already set up.');
    const start = dateField(body, 'startDate');
    const end = dateField(body, 'endDate');
    if (start < today) throw invalidInput('startDate', 'The trip cannot start in the past.');
    if (end < start) throw invalidInput('endDate', 'The end date must not be before the start date.');
    if (daysBetween(start, end) + 1 > 60) throw invalidInput('endDate', 'Trips can be at most 60 days.');
    const types = body.types;
    if (!Array.isArray(types) || types.length < 1 || types.length > 8 || new Set(types).size !== types.length
      || types.some((t) => !DECISION_TYPES.includes(t))) throw invalidInput('types', 'Choose 1 to 8 different decision types.');
    const opens = dateField(body, 'bookingOpensOn', { optional: true });
    if (opens && !types.includes('limited_inventory_stay')) throw invalidInput('bookingOpensOn', 'Only for a limited-inventory stay.');
    const queue = buildQueue(types, start, today, opens);
    const outside = outsideWindow(start, end, trip.charter && trip.charter.window);
    // Write order (contract 6.1): trip dates and log first, the decisions last. The "already set up" check above only
    // sees the decisions, so a retry after a failed write is accepted and converges.
    await deps.repo.updateTrip(trip.id, { start_date: start, end_date: end, dates_outside_window: outside });
    if (outside) await logOnce(deps.repo, { trip_id: trip.id, kind: 'dates_outside_window', entry: { startDate: start, endDate: end, window: trip.charter.window } });
    const rows = await deps.repo.insertDecisions(queue.map((q) => ({ trip_id: trip.id, type: q.type, title: q.type, priority: q.priority,
      decide_by: q.decideBy, booking_opens_on: q.bookingOpensOn, urgent: q.urgent, status: 'queued', round: 1 })));
    return { decisions: rows.map((r) => ({ id: r.id, type: r.type, priority: r.priority, decideBy: r.decide_by, urgent: r.urgent })), datesOutsideWindow: outside };
  }
};

export const startDecision = {
  auth: 'organizer', target: 'decision',
  async run(ctx) {
    const { decision, trip, deps } = ctx;
    needStatus(decision, 'queued');
    const all = await deps.repo.listDecisions(trip.id);
    if (all.some((d) => ACTIVE_DECISION_STATUSES.includes(d.status))) throw wrongState('Finish the current decision first.');
    const startedAt = isoNow(ctx);
    await deps.repo.updateDecision(decision.id, { status: 'collecting', started_at: startedAt,
      voting_ends_at: decision.urgent ? urgentVotingEnds(startedAt) : null });
    return {};
  }
};

const LOST_RACE = 'That is not possible at this stage of the decision.';

/** Log entry for a closed decision, written once per decision and kind (a retry does not duplicate it). */
async function logClosed(ctx, kind, decision, patch, extra) {
  await logOnce(ctx.deps.repo, { trip_id: ctx.trip.id, decision_id: decision.id, kind, entry: { type: decision.type, title: decision.title,
    round: decision.round, closedRule: patch.closed_rule, chosenOption: null, votes: { approve: 0, veto: 0 }, vetoes: [], compromises: [], agentOutputIds: [], ...extra } });
}

export const skipDecision = {
  auth: 'organizer', target: 'decision',
  async run(ctx) {
    requireOpen(ctx.decision);
    const patch = { status: 'skipped', closed_rule: 'skipped', closed_at: isoNow(ctx) };
    await logClosed(ctx, 'decision_skipped', ctx.decision, patch, {});
    if (!(await ctx.deps.repo.updateDecisionIf(ctx.decision.id, ctx.decision.status, patch))) throw wrongState(LOST_RACE);
    return {};
  }
};

export const setDecisionPlace = {
  auth: 'member', target: 'decision',
  async run(ctx) {
    requireOpen(ctx.decision);
    const p = validPlace(ctx.body.place);
    if (!p.ok) throw invalidInput('place', 'Choose a place from the search results.');
    const old = ctx.decision.place;
    const changed = !old || old.latitude !== p.value.latitude || old.longitude !== p.value.longitude || old.name !== p.value.name;
    await ctx.deps.repo.updateDecision(ctx.decision.id, { place: p.value, ...(changed ? { weather: null } : {}) });
    return {};
  }
};

// ---------- options ----------

export const addOption = {
  auth: 'member', target: 'decision',
  async run(ctx) {
    const { decision, body, deps, member } = ctx;
    needStatus(decision, 'collecting');
    const title = validText(body.title, 120, { multiline: false });
    if (!title.ok) throw invalidInput('title', 'Use 1 to 120 characters.');
    let details = null;
    if (body.details !== undefined && body.details !== null && body.details !== '') {
      const d = validText(body.details, 2000);
      if (!d.ok) throw invalidInput('details', 'Use up to 2000 characters.');
      details = d.value;
    }
    let url = null;
    if (body.url !== undefined && body.url !== null && body.url !== '') {
      const u = validText(body.url, 500, { multiline: false });
      if (!u.ok || !/^https?:\/\/\S+$/i.test(u.value)) throw invalidInput('url', 'Use a link that starts with https://');
      url = u.value;
    }
    const amount = validAmount(body.priceAmount);
    if (!amount.ok) throw invalidInput('priceAmount', 'Enter a positive amount with at most 2 decimals.');
    const currency = validCurrency(body.priceCurrency);
    if (!currency.ok) throw invalidInput('priceCurrency', 'Use a 3-letter currency code.');
    const basis = validPriceBasis(body.priceBasis);
    if (!basis.ok) throw invalidInput('priceBasis', 'Choose per person or group total.');
    let manualUsd = null;
    if (body.manualUsd !== undefined && body.manualUsd !== null && body.manualUsd !== '') {
      const m = validAmount(body.manualUsd);
      if (!m.ok) throw invalidInput('manualUsd', 'Enter a positive amount with at most 2 decimals.');
      if (currency.value === 'USD') throw invalidInput('manualUsd', 'Only for currencies that cannot be converted.');
      await tryEnsureRates(deps);
      const supported = (await deps.repo.listFxCurrencies()).map((c) => c.code);
      if (supported.includes(currency.value)) throw invalidInput('manualUsd', 'This currency is converted automatically.');
      manualUsd = m.value;
    }
    const existing = await deps.repo.listOptions(decision.id, decision.round);
    if (existing.length >= LIMITS.optionsPerRound) throw new ApiError(409, 'options_full', 'This round already has 3 options.');
    const label = OPTION_LABELS.find((l) => !existing.some((o) => o.label === l));
    const row = await deps.repo.insertOption({ decision_id: decision.id, trip_id: decision.trip_id, round: decision.round, label,
      added_by_member_id: member.id, title: title.value, details, url, price_amount: amount.value, price_currency: currency.value,
      price_basis: basis.value, manual_usd: manualUsd, filtered: false, filter_reasons: [] });
    return { optionId: row.id, label: row.label };
  }
};

export const removeOption = {
  auth: 'member', target: 'option',
  async run(ctx) {
    const { decision, option, member } = ctx;
    needStatus(decision, 'collecting');
    if (member.role !== 'organizer' && option.added_by_member_id !== member.id) throw forbidden();
    await ctx.deps.repo.deleteOption(option.id);
    return {};
  }
};

// ---------- compare ----------

async function compareResult(ctx, decision) {
  const options = await ctx.deps.repo.listOptions(decision.id, decision.round);
  const remaining = options.filter((o) => !o.filtered);
  const answers = new Set((await ctx.deps.repo.listAnswers(ctx.trip.id)).map((a) => a.member_id));
  const members = (await ctx.deps.repo.listActiveMembers(ctx.trip.id)).filter((m) => answers.has(m.id));
  // With nothing left to score, the browser goes straight to facilitator_table (no_fit).
  return { remainingOptionIds: compact(remaining), filteredOptionIds: compact(options.filter((o) => o.filtered)),
    scoringMemberIds: remaining.length ? members.map((m) => m.id) : [] };
}

export const compareStart = {
  auth: 'organizer', target: 'decision',
  async run(ctx) {
    const { decision, deps, trip } = ctx;
    if (decision.status === 'comparing') return compareResult(ctx, decision); // resume
    needStatus(decision, 'collecting');
    const options = await deps.repo.listOptions(decision.id, decision.round);
    if (options.length < LIMITS.minOptionsToCompare) throw new ApiError(409, 'not_enough_options', 'Add at least 2 options first.');
    const fx = await tryEnsureRates(deps); // null when no rates exist at all: non-USD prices become manual/unavailable
    const members = await deps.repo.listActiveMembers(trip.id);
    const ceilings = ceilingsOf(await loadCeilings(deps.db, trip.id), members.map((m) => m.id));
    const limits = [...ceilings.values()];
    for (const o of options) {
      const frozen = convertOption(o, fx);
      const per = perPersonUsd(frozen.usd_amount, o.price_basis, members.length);
      const priced = frozen.usd_source === 'usd' || frozen.usd_source === 'converted'; // manual and unavailable are never price-filtered
      const over = priced && per != null && limits.some((c) => per > c);
      await deps.repo.updateOption(o.id, { ...frozen, filtered: over, filter_reasons: over ? sortReasons(['over_budget']) : [] });
    }
    await deps.repo.updateDecision(decision.id, { status: 'comparing' });
    return compareResult(ctx, decision);
  }
};

// ---------- voting ----------

export const castDecisionVote = {
  auth: 'member', target: 'decision',
  async run(ctx) {
    const { decision, body, member, deps } = ctx;
    needStatus(decision, 'voting');
    if (decision.voting_ends_at && ctx.now > Date.parse(decision.voting_ends_at)) throw new ApiError(409, 'deadline_passed', 'Voting has closed.');
    if (!['approve', 'veto'].includes(body.vote)) throw invalidInput('vote', 'Choose approve or veto.');
    const mine = (await deps.repo.listDecisionVotes(decision.id)).filter((v) => v.member_id === member.id);
    const thisRound = mine.find((v) => v.round === decision.round);
    let reason = null;
    if (body.vote === 'veto') {
      const r = validVetoReason(body.reason);
      if (!r.ok) throw invalidInput('reason', 'Give a reason of 10 to 300 characters.');
      if (mine.some((v) => v.vote === 'veto')) throw new ApiError(409, 'veto_used', 'You have already used your veto on this decision.');
      reason = r.value;
    } else if (thisRound && thisRound.vote === 'veto') {
      throw new ApiError(409, 'veto_used', 'A veto cannot be changed.');
    }
    await deps.repo.upsertDecisionVote({ decision_id: decision.id, round: decision.round, member_id: member.id, trip_id: decision.trip_id,
      vote: body.vote, reason, updated_at: isoNow(ctx) });
    return {};
  }
};

const money = (o) => ({ id: o.id, label: o.label, title: o.title, priceAmount: Number(o.price_amount), priceCurrency: o.price_currency,
  usdAmount: o.usd_amount == null ? null : Number(o.usd_amount), usdSource: o.usd_source ?? null, rateDate: o.rate_date ?? null });

async function approve(ctx, decision, option, closedRule, compromises) {
  const { deps, trip } = ctx;
  const [votes, members, outs] = await Promise.all([deps.repo.listDecisionVotes(decision.id), deps.repo.listMembers(trip.id),
    deps.repo.listAgentOutputs(trip.id, { decision_id: decision.id })]);
  const nameOf = new Map(members.map((m) => [m.id, m.display_name]));
  const activeIds = new Set(members.filter((m) => !m.removed_at).map((m) => m.id));
  const thisRound = votes.filter((v) => v.round === decision.round && activeIds.has(v.member_id));
  const closedAt = isoNow(ctx);
  const patch = { status: 'approved', final_option_id: option.id, closed_rule: closedRule, closed_at: closedAt };
  // Write order (contract 6.1): compromises and the log entry first (each skipped if already written), the status flip
  // last as compare-and-set on the status read at the start, so a failed write can be retried and a lost race changes nothing more.
  const haveCompromises = (await deps.repo.listCompromises(trip.id)).some((c) => c.decision_id === decision.id);
  if (!haveCompromises) await deps.repo.insertCompromises(compromises.map((c) => ({ trip_id: trip.id, decision_id: decision.id, member_id: c.memberId, on_what: c.onWhat })));
  await logClosed(ctx, 'decision_approved', { ...decision }, patch, {
    chosenOption: money(option),
    votes: { approve: thisRound.filter((v) => v.vote === 'approve').length, veto: thisRound.filter((v) => v.vote === 'veto').length },
    vetoes: votes.filter((v) => v.vote === 'veto').map((v) => ({ displayName: nameOf.get(v.member_id) || '', reason: v.reason, round: v.round })),
    compromises: compromises.map((c) => ({ memberId: c.memberId, displayName: nameOf.get(c.memberId) || '', onWhat: c.onWhat })),
    agentOutputIds: currentBy(outs, (r) => `${r.kind}|${r.member_id}|${r.round}`).filter((r) => r.published).map((r) => r.id)
  });
  if (!(await deps.repo.updateDecisionIf(decision.id, decision.status, patch))) throw wrongState(LOST_RACE);
}

async function currentTable(ctx, decision) {
  const outs = await ctx.deps.repo.listAgentOutputs(ctx.trip.id, { kind: 'facilitator_table', decision_id: decision.id, round: decision.round });
  const hit = outs.find((o) => !o.output.noFit);
  return hit ? hit.output : null;
}

export const closeRound = {
  auth: 'organizer', target: 'decision',
  async run(ctx) {
    const { decision, deps, trip } = ctx;
    needStatus(decision, 'voting');
    const members = await deps.repo.listActiveMembers(trip.id);
    const ids = new Set(members.map((m) => m.id));
    const votes = (await deps.repo.listDecisionVotes(decision.id, decision.round)).filter((v) => ids.has(v.member_id));
    const vetoes = votes.filter((v) => v.vote === 'veto');
    const approvals = votes.filter((v) => v.vote === 'approve').length;
    const options = await deps.repo.listOptions(decision.id, decision.round);

    if (vetoes.length) {
      if (decision.round === 1) {
        // Idempotent (contract 6.1): carry the options over only if round + 1 has none yet, log the veto once for this round,
        // and flip the status last as compare-and-set. A retry after a failed write converges instead of hitting the unique label index.
        const names = new Map((await deps.repo.listMembers(trip.id)).map((m) => [m.id, m.display_name]));
        const keep = options.filter((o) => !o.filtered && o.id !== decision.recommended_option_id);
        const nextRound = await deps.repo.listOptions(decision.id, decision.round + 1);
        if (!nextRound.length) await deps.repo.insertOptions(keep.map((o, i) => ({ decision_id: decision.id, trip_id: trip.id, round: decision.round + 1, label: OPTION_LABELS[i],
          added_by_member_id: o.added_by_member_id, title: o.title, details: o.details, url: o.url, price_amount: o.price_amount,
          price_currency: o.price_currency, price_basis: o.price_basis, manual_usd: o.manual_usd, usd_amount: null, usd_source: null,
          fx_rate: null, rate_date: null, filtered: false, filter_reasons: [] })));
        await logOnce(deps.repo, { trip_id: trip.id, decision_id: decision.id, kind: 'round_vetoed',
          entry: { round: decision.round, vetoes: vetoes.map((v) => ({ displayName: names.get(v.member_id) || '', reason: v.reason })) } },
        (row) => row.entry && row.entry.round === decision.round);
        const flipped = await deps.repo.updateDecisionIf(decision.id, 'voting', { round: decision.round + 1, status: 'collecting', recommended_option_id: null,
          ...(decision.urgent ? { voting_ends_at: urgentVotingEnds(isoNow(ctx)) } : {}) });
        if (!flipped) throw wrongState(LOST_RACE);
        return { status: 'collecting', round: decision.round + 1 };
      }
      if (!(await deps.repo.updateDecisionIf(decision.id, 'voting', { status: 'organizer_call' }))) throw wrongState(LOST_RACE);
      return { status: 'organizer_call' };
    }
    if (approvals > members.length / 2 && decision.recommended_option_id) {
      const option = options.find((o) => o.id === decision.recommended_option_id);
      const table = await currentTable(ctx, decision);
      await approve(ctx, decision, option, 'majority', table ? table.compromises : []);
      return { status: 'approved' };
    }
    throw wrongState('Needs a majority.');
  }
};

export const organizerDecide = {
  auth: 'organizer', target: 'decision',
  async run(ctx) {
    const { decision, deps, trip, body } = ctx;
    const overdue = isOverdue(decision, ctx.now);
    if (decision.status !== 'organizer_call' && !(overdue && !CLOSED_DECISION_STATUSES.includes(decision.status))) {
      throw wrongState('The organizer cannot decide this yet.');
    }
    if (body.optionId === null) {
      const patch = { status: 'skipped', closed_rule: 'skipped', closed_at: isoNow(ctx) };
      await logClosed(ctx, 'decision_skipped', decision, patch, {});
      if (!(await deps.repo.updateDecisionIf(decision.id, decision.status, patch))) throw wrongState(LOST_RACE);
      return { status: 'skipped' };
    }
    // Brief decision 6: options that have not been through the hard-limit filter and the vote cannot be approved.
    // An overdue decision in 'collecting' or 'comparing' can only be skipped (above) or compared first.
    if (!['voting', 'organizer_call'].includes(decision.status)) throw wrongState('Compare the options and vote first, or skip this decision.');
    const optionId = uuidField(body, 'optionId');
    const options = await deps.repo.listOptions(decision.id, decision.round);
    const option = options.find((o) => o.id === optionId && !o.filtered);
    if (!option) throw invalidInput('optionId', 'Choose one of the remaining options.');
    const rule = decision.status === 'organizer_call' ? 'organizer_call' : 'organizer_after_deadline';
    const table = await currentTable(ctx, decision);
    let compromises = [];
    if (table) {
      if (option.id === decision.recommended_option_id) {
        compromises = table.compromises;
      } else {
        const remainingIds = table.columns.map((c) => c.optionId);
        compromises = table.rows.filter((r) => Number(r.scores[option.id]) < Math.max(...remainingIds.map((id) => Number(r.scores[id]))))
          .map((r) => ({ memberId: r.memberId, onWhat: "Accepted the organizer's call" }));
      }
    }
    await approve(ctx, decision, option, rule, compromises);
    return { status: 'approved' };
  }
};
