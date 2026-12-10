// Group-visible context for chat, panel and demo chat (contract 7.6). Never loads a ceiling:
// ceilings are read only in ceilings.mjs and passed to the prompt builders by the agent handler for own-advocate tasks.
import { publicAnswers, publicCharter } from './agents/context.mjs';
import { describePrice, DISCLOSURE_TEMPLATE } from '../../public/js/lib/money.js';
import { LEAD_DAYS, ACTIVE_DECISION_STATUSES } from '../../public/js/lib/constants.js';

/** First (newest) row per key. Rows must be newest first, as repo.listAgentOutputs returns them. */
export function currentBy(rows, keyFn) {
  const seen = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!seen.has(k)) seen.set(k, r);
  }
  return [...seen.values()];
}

/** Current advocate_argument outputs, one per member. */
export async function currentArguments(repo, tripId) {
  const rows = await repo.listAgentOutputs(tripId, { kind: 'advocate_argument' });
  return currentBy(rows, (r) => r.member_id);
}

const argOf = (row) => (row ? { priorities: row.output.priorities, dealbreakers: row.output.dealbreakers, argument: row.output.argument } : null);

/**
 * Group-visible context for one agent kind ('advocate' | 'facilitator' | 'researcher' | 'logistics' | 'devils_advocate' | 'weather_scout' | 'budget_keeper').
 * Display names and decision text are data, escaped later by the prompt builder.
 */
export async function loadGroupContext(deps, trip, { agentKind, targetMemberId = null }) {
  const repo = deps.repo;
  const members = await repo.listActiveMembers(trip.id);
  const base = {
    trip: { name: trip.name, destinationHint: trip.destination_hint ?? null, startDate: trip.start_date ?? null,
      endDate: trip.end_date ?? null, charterStatus: trip.charter_status },
    charter: publicCharter(trip.charter),
    travelers: members.map((m) => ({ displayName: m.display_name, role: m.role }))
  };
  const nameOf = new Map(members.map((m) => [m.id, m.display_name]));

  if (agentKind === 'advocate') {
    const [answers, args] = await Promise.all([repo.listAnswers(trip.id), currentArguments(repo, trip.id)]);
    const target = members.find((m) => m.id === targetMemberId);
    const row = answers.find((a) => a.member_id === targetMemberId);
    return { ...base, traveler: { displayName: target ? target.display_name : null,
      answers: publicAnswers(row), argument: argOf(args.find((a) => a.member_id === targetMemberId)) } };
  }

  const decisions = await repo.listDecisions(trip.id);

  if (agentKind === 'facilitator') {
    const [answers, shapes, compromises] = await Promise.all([repo.listAnswers(trip.id), repo.listShapes(trip.id), repo.listCompromises(trip.id)]);
    const active = decisions.find((d) => ACTIVE_DECISION_STATUSES.includes(d.status));
    let table = null;
    if (active) {
      const outs = await repo.listAgentOutputs(trip.id, { kind: 'facilitator_table', decision_id: active.id });
      table = outs[0] ? outs[0].output : null;
    }
    const counts = new Map();
    for (const c of compromises) counts.set(c.member_id, (counts.get(c.member_id) || 0) + 1);
    return { ...base,
      travelerAnswers: answers.filter((a) => nameOf.has(a.member_id)).map((a) => ({ displayName: nameOf.get(a.member_id), answers: publicAnswers(a) })),
      shapes: shapes.map((s) => ({ title: s.title, summary: s.summary, whoGains: s.who_gains, whoGives: s.who_gives })),
      activeDecision: active ? { type: active.type, title: active.title, status: active.status, round: active.round, table } : null,
      compromiseTally: members.map((m) => ({ displayName: m.display_name, count: counts.get(m.id) || 0 })) };
  }

  if (agentKind === 'researcher') {
    return { ...base, queue: decisions.map((d) => ({ type: d.type, priority: d.priority, decideBy: d.decide_by,
      urgent: d.urgent, status: d.status, leadDays: LEAD_DAYS[d.type], why: d.why ?? null })) };
  }

  if (agentKind === 'logistics') {
    // Charter shape, places, dates, the decision queue and approved options. No ceilings, no scores.
    const approved = [];
    for (const d of decisions.filter((x) => x.status === 'approved' && x.final_option_id)) {
      const o = (await repo.listOptions(d.id, d.round)).find((x) => x.id === d.final_option_id);
      if (o) approved.push({ decision: d.title, type: d.type, option: { title: o.title, details: o.details ?? null } });
    }
    return { ...base,
      places: decisions.filter((d) => d.place).map((d) => ({ decision: d.title, place: { name: d.place.name, country: d.place.country } })),
      queue: decisions.map((d) => ({ type: d.type, title: d.title, priority: d.priority, decideBy: d.decide_by, status: d.status })),
      approvedOptions: approved };
  }

  if (agentKind === 'devils_advocate') {
    // The charter, the current decision's options, published scores and the recommendation. No ceilings, no filter reasons by person.
    const active = decisions.find((d) => ACTIVE_DECISION_STATUSES.includes(d.status));
    let activeDecision = null;
    if (active) {
      const [options, outs] = await Promise.all([repo.listOptions(active.id, active.round),
        repo.listAgentOutputs(trip.id, { kind: 'facilitator_table', decision_id: active.id })]);
      const table = outs[0] ? outs[0].output : null;
      activeDecision = { type: active.type, title: active.title, status: active.status, round: active.round,
        options: options.filter((o) => !o.filtered).map((o) => ({ label: o.label, title: o.title, details: o.details ?? null })),
        publishedTable: table, recommendedOptionId: active.recommended_option_id ?? null };
    }
    return { ...base, activeDecision };
  }

  if (agentKind === 'weather_scout') {
    return { ...base, places: decisions.filter((d) => d.weather).map((d) => ({ decision: d.title, place: d.place ? { name: d.place.name, country: d.place.country } : null,
      weather: { label: d.weather.label, window: d.weather.window, highs: d.weather.highs, lows: d.weather.lows, rainChance: d.weather.rainChance,
        cloud: d.weather.cloud, notes: d.weather.notes, summary: d.weather.summary } })) };
  }

  if (agentKind === 'budget_keeper') {
    const prices = [];
    for (const d of decisions.filter((x) => x.status !== 'queued')) {
      for (const o of await repo.listOptions(d.id, d.round)) {
        const p = describePrice(o);
        prices.push({ decision: d.title, option: o.label, title: o.title, priceBasis: o.price_basis, ...p });
      }
    }
    return { ...base, prices, disclosureTemplate: DISCLOSURE_TEMPLATE };
  }
  throw new Error('unknown agent kind');
}
