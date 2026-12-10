// POST /api/agent: Claude tasks (JWT + membership). Exactly one Claude call per request.
// Order of checks: JWT, input shape, trip + membership, role, preconditions, quota, then the call.
// Prompts come from the database, never from client text (except the chat/panel message).
// Every model output is scrubbed for ceilings before it is saved or returned.
import { json, runHandler, readJson, badRequest, invalidInput, notFound, forbidden, wrongState, ApiError } from '../http.mjs';
import { requireUser, requireMember, requireOrganizer, requireUuid } from '../auth.mjs';
import { callClaudeJson } from '../claude.mjs';
import { loadCeilings, argueBudgetHint, scoreBudgetFacts } from '../ceilings.mjs';
import { scrubCeilings } from '../privacy.mjs';
import { currentBy, currentArguments, loadGroupContext } from '../facts.mjs';
import { takeQuota, finishQuota, quotaCaps, rateLimited } from '../quota.mjs';
import { LEAD_DAYS, AGENT_NAMES } from '../../../public/js/lib/constants.js';
import { LIMITS } from '../../../public/js/lib/limits.js';
import { urgentVotingEnds } from '../../../public/js/lib/booking.js';
import { prepareCall, validateTaskOutput, parseAgentKey, resolveChatTask } from '../agents/tasks.mjs';
import { buildAdvocateArgueInput, buildFacilitatorShapesInput, buildAdvocateScoreInput, buildFacilitatorTableInput,
  buildResearcherInput, buildChatInput, buildPanelSummaryInput } from '../agents/context.mjs';
import { computeDecision, mergeFilterReasons, buildFacilitatorTableOutput, buildNoFitOutput, splitAdvocateScores,
  scoreRowsFromOutputs, tallyCompromises } from '../agents/scoring.mjs';

const iso = (ms) => new Date(ms).toISOString();

// ---------- quotas (contract 6.4.1, review B2/N19) ----------
// agent_quota_take reserves a ledger row atomically BEFORE any ceiling is loaded or prompt built; runClaude closes it
// (status + token counts) in its finally. Denied: 429 + Retry-After. RPC error: generic 500 and no Claude call.

/** One reservation per request. Panel steps are separate requests, so each takes its own. */
async function reserve(ctx, taskName) {
  ctx.quota = await takeQuota(ctx.deps, { userId: ctx.user.id, tripId: ctx.trip.id, task: taskName });
}

/** One Claude call. The reservation taken by reserve() is closed here, whatever happens (counts only, no content). */
async function runClaude(ctx, _taskName, prepared, taskKey, validateOpts) {
  const { deps } = ctx;
  let status = 'ok';
  let usage = null;
  try {
    const res = await callClaudeJson(deps, {
      ...prepared,
      validate: (v) => {
        const r = validateTaskOutput(taskKey, v, validateOpts);
        return r.ok ? r : { ok: false };
      }
    });
    usage = res.usage;
    return res.data;
  } catch (err) {
    status = (err && err.callStatus) || 'upstream_error';
    usage = (err && err.usage) || null;
    throw err;
  } finally {
    await finishQuota(deps, ctx.quota, status, usage);
  }
}

/** Scrub, and log the redaction count only. */
function scrub(ctx, value, ceilings, allowMemberId = null) {
  const r = scrubCeilings(value, ceilings, { allowMemberId });
  if (r.redactions > 0) ctx.deps.log.warn({ fn: 'agent', task: ctx.task, redactions: r.redactions });
  return r.value;
}

// ---------- shared loaders ----------

const tripMember = async (ctx, memberId) => {
  const m = await ctx.deps.repo.getMemberById(ctx.trip.id, memberId);
  if (!m || m.removed_at) throw notFound();
  return m;
};

async function loadDecision(ctx, decisionId) {
  const d = await ctx.deps.repo.getDecision(requireUuid(decisionId, 'decisionId'));
  if (!d || d.trip_id !== ctx.trip.id) throw notFound();
  return d;
}

const scoringMembers = async (ctx) => {
  const [members, answers] = await Promise.all([ctx.deps.repo.listActiveMembers(ctx.trip.id), ctx.deps.repo.listAnswers(ctx.trip.id)]);
  const has = new Set(answers.map((a) => a.member_id));
  return { members, answers, scoring: members.filter((m) => has.has(m.id)) };
};

const optionShape = (o) => ({ ...o, optionId: o.id });

// ---------- task implementations ----------

async function advocateArgue(ctx) {
  const { deps, user, trip, member, body } = ctx;
  const memberId = requireUuid(body.memberId, 'memberId');
  if (member.role !== 'organizer' && member.id !== memberId) throw forbidden();
  if (trip.charter_status === 'locked') throw wrongState('The charter is locked.', 'trip_locked');
  const target = await tripMember(ctx, memberId);
  const answers = (await deps.repo.listAnswers(trip.id)).find((a) => a.member_id === memberId);
  if (!answers) throw wrongState('Save preferences first.');
  await reserve(ctx, 'advocate_argue');
  const ceilings = await loadCeilings(deps.db, trip.id);
  const built = buildAdvocateArgueInput({ trip, self: { memberId, displayName: target.display_name, answers }, ownBudgetHint: argueBudgetHint(ceilings.get(memberId) ?? null, answers.budget_band) });
  const prepared = prepareCall('advocate_argue', { user: built.user });
  const data = await runClaude(ctx, 'advocate_argue', prepared, 'advocate_argue');
  const output = { memberId, ...scrub(ctx, data, ceilings) };
  await deps.repo.insertAgentOutput({ trip_id: trip.id, member_id: memberId, kind: 'advocate_argument', output, published: true, model: prepared.model, created_by_user: user.id });
  return { memberId, output };
}

async function facilitatorShapes(ctx) {
  const { deps, user, trip, member } = ctx;
  requireOrganizer(member);
  if (trip.charter_status !== 'preferences') throw wrongState('Shapes can only be made while preferences are open.');
  const [{ members, answers }, args] = await Promise.all([scoringMembers(ctx), currentArguments(deps.repo, trip.id)]);
  const argBy = new Map(args.map((a) => [a.member_id, a]));
  const travelers = members.filter((m) => argBy.has(m.id) && answers.some((a) => a.member_id === m.id))
    .map((m) => ({ memberId: m.id, displayName: m.display_name, answers: answers.find((a) => a.member_id === m.id),
      argument: argBy.get(m.id).output }));
  if (travelers.length < 2) throw wrongState('Run at least two advocates first.');
  await reserve(ctx, 'facilitator_shapes');
  const ceilings = await loadCeilings(deps.db, trip.id);
  const built = buildFacilitatorShapesInput({ trip, travelers });
  const prepared = prepareCall('facilitator_shapes', { user: built.user });
  const data = await runClaude(ctx, 'facilitator_shapes', prepared, 'facilitator_shapes');
  const clean = scrub(ctx, data, ceilings);
  const saved = await deps.repo.insertAgentOutput({ trip_id: trip.id, kind: 'facilitator_shapes', output: clean, published: true, model: prepared.model, created_by_user: user.id });
  const rows = await deps.repo.replaceShapes(trip.id, clean.shapes.map((s, i) => ({ trip_id: trip.id, position: i + 1, title: s.title, summary: s.summary,
    who_gains: s.whoGains, who_gives: s.whoGives, trip_shape: s.tripShape, window_start_month: s.window.startMonth,
    window_end_month: s.window.endMonth, length_min_days: s.lengthDays.min, length_max_days: s.lengthDays.max,
    budget_band: s.budgetBand, vibes: s.vibes, agent_output_id: saved.id })));
  return { shapes: rows.map((r) => ({ id: r.id, position: r.position, title: r.title, summary: r.summary, whoGains: r.who_gains,
    whoGives: r.who_gives, tripShape: r.trip_shape, window: { startMonth: r.window_start_month, endMonth: r.window_end_month },
    lengthDays: { min: r.length_min_days, max: r.length_max_days }, budgetBand: r.budget_band, vibes: r.vibes })) };
}

async function advocateScore(ctx) {
  const { deps, user, trip, member, body } = ctx;
  requireOrganizer(member);
  const memberId = requireUuid(body.memberId, 'memberId');
  const decision = await loadDecision(ctx, body.decisionId);
  if (decision.status !== 'comparing') throw wrongState('This decision is not being compared.');
  const options = (await deps.repo.listOptions(decision.id, decision.round)).filter((o) => !o.filtered);
  if (!options.length) throw wrongState('No options remain to score.');
  const { members, answers, scoring } = await scoringMembers(ctx);
  const target = scoring.find((m) => m.id === memberId);
  if (!target) throw wrongState('That traveler has no saved preferences.');
  await reserve(ctx, 'advocate_score');
  const ceilings = await loadCeilings(deps.db, trip.id);
  const built = buildAdvocateScoreInput({ trip, charter: trip.charter, decision,
    budgetFacts: scoreBudgetFacts(ceilings.get(memberId) ?? null, options, members.length),
    self: { memberId, displayName: target.display_name, answers: answers.find((a) => a.member_id === memberId) },
    options, activeMemberCount: members.length });
  const prepared = prepareCall('advocate_score', { user: built.user });
  const data = await runClaude(ctx, 'advocate_score', prepared, 'advocate_score', { labels: built.labels });
  const clean = scrub(ctx, data, ceilings);
  const { output, flags } = splitAdvocateScores(clean, { memberId, round: decision.round, optionIdByLabel: Object.fromEntries(options.map((o) => [o.label, o.id])) });
  await deps.repo.insertAgentOutput({ trip_id: trip.id, decision_id: decision.id, round: decision.round, member_id: memberId, kind: 'advocate_scores',
    output, published: false, model: prepared.model, created_by_user: user.id });
  await deps.repo.replaceOptionFlags(decision.id, decision.round, memberId, flags.map((f) => ({ decision_id: decision.id, round: decision.round,
    option_id: f.optionId, member_id: memberId, codes: f.codes })));
  return { memberId, done: true }; // no scores, no flags (contract 8.3)
}

async function facilitatorTable(ctx) {
  const { deps, user, trip, member, body } = ctx;
  requireOrganizer(member);
  const decision = await loadDecision(ctx, body.decisionId);
  if (decision.status !== 'comparing') throw wrongState('This decision is not being compared.');
  const round = decision.round;
  const options = await deps.repo.listOptions(decision.id, round);
  const { members, scoring } = await scoringMembers(ctx);
  const priceRemaining = options.filter((o) => !o.filtered);
  const scoringIds = priceRemaining.length ? scoring.map((m) => m.id) : [];

  const outRows = await deps.repo.listAgentOutputs(trip.id, { kind: 'advocate_scores', decision_id: decision.id, round });
  const current = currentBy(outRows, (r) => r.member_id).filter((r) => scoringIds.includes(r.member_id));
  const missing = scoringIds.filter((id) => !current.some((r) => r.member_id === id));
  if (missing.length) throw new ApiError(409, 'scores_missing', 'Some advocates have not scored yet.', { missingMemberIds: missing });

  // Step 2: apply the advocates' private flags together with the price filter.
  const flags = (await deps.repo.listOptionFlags(decision.id, round)).filter((f) => scoringIds.includes(f.member_id));
  const reasonsBy = new Map(options.map((o) => [o.id, mergeFilterReasons(o.filter_reasons || [], flags.filter((f) => f.option_id === o.id).flatMap((f) => f.codes))]));
  const isFiltered = (o) => reasonsBy.get(o.id).length > 0;
  const remaining = options.filter((o) => !isFiltered(o));
  const filteredList = options.filter(isFiltered).map((o) => ({ optionId: o.id, label: o.label, title: o.title, reasons: reasonsBy.get(o.id) }));
  const optionPatches = options.map((o) => ({ id: o.id, patch: { filtered: isFiltered(o), filter_reasons: reasonsBy.get(o.id) } }));

  // Step 3: nothing fits. No Claude call.
  if (!remaining.length) {
    const output = buildNoFitOutput(round, filteredList);
    for (const p of optionPatches) await deps.repo.updateOption(p.id, p.patch);
    await deps.repo.insertAgentOutput({ trip_id: trip.id, decision_id: decision.id, round, kind: 'facilitator_table', output, published: true, model: 'code', created_by_user: user.id });
    // An urgent decision gets a fresh 48 h voting window for the new round (contract section 15 C4).
    await deps.repo.updateDecision(decision.id, { round: round + 1, status: 'collecting', recommended_option_id: null,
      ...(decision.urgent ? { voting_ends_at: urgentVotingEnds(iso(deps.now())) } : {}) });
    return { status: 'no_fit', output };
  }

  // Steps 4-5: code computes the table, one Claude call writes the words. Nothing is written before both succeed.
  await reserve(ctx, 'facilitator_table');
  const remainingIds = new Set(remaining.map((o) => o.id));
  const scoreRows = scoreRowsFromOutputs(current.map((r) => ({ memberId: r.member_id,
    scores: r.output.scores.filter((s) => remainingIds.has(s.optionId)) })));
  const tally = tallyCompromises(await deps.repo.listCompromises(trip.id));
  const opts = remaining.map(optionShape);
  const computed = computeDecision({ options: opts, scoreRows, tally });
  const travelers = scoring.map((m) => ({ memberId: m.id, displayName: m.display_name }));
  const ceilings = await loadCeilings(deps.db, trip.id);
  const built = buildFacilitatorTableInput({ trip, charter: trip.charter, decision, travelers, options: opts, scoreRows, tally, computed,
    filteredCount: filteredList.length, activeMemberCount: members.length });
  const prepared = prepareCall('facilitator_table', { user: built.user });
  const words = scrub(ctx, await runClaude(ctx, 'facilitator_table', prepared, 'facilitator_table',
    { compromiserHandles: built.compromiserHandles }), ceilings);
  const output = buildFacilitatorTableOutput({ round, options: opts, travelers, scoreRows, filtered: filteredList, computed, modelOutput: words, handles: built.handles });

  // Step 6: write in one go, the status flip last (supabase-js has no transactions; see caveats in the hand-off).
  for (const p of optionPatches) await deps.repo.updateOption(p.id, p.patch);
  for (const r of current) {
    await deps.repo.updateAgentOutput(r.id, { published: true, output: { ...r.output, scores: r.output.scores.filter((s) => remainingIds.has(s.optionId)) } });
  }
  await deps.repo.insertAgentOutput({ trip_id: trip.id, decision_id: decision.id, round, kind: 'facilitator_table', output, published: true, model: prepared.model, created_by_user: user.id });
  await deps.repo.updateDecision(decision.id, { status: 'voting', recommended_option_id: computed.recommendedOptionId });
  return { status: 'voting', output };
}

async function researcherWhy(ctx) {
  const { deps, trip, member } = ctx;
  requireOrganizer(member);
  const decisions = await deps.repo.listDecisions(trip.id);
  if (!decisions.length) throw wrongState('Set up the decisions first.');
  await reserve(ctx, 'researcher_why');
  const ceilings = await loadCeilings(deps.db, trip.id);
  const built = buildResearcherInput({ trip, charter: trip.charter, queue: decisions.map((d) => ({ decisionId: d.id, type: d.type,
    priority: d.priority, decideBy: d.decide_by, urgent: d.urgent, leadDays: LEAD_DAYS[d.type] })) });
  const data = await runClaude(ctx, 'researcher_why', prepareCall('researcher_why', { user: built.user }), 'researcher_why',
    { refs: built.refList, allowedDates: built.allowedDates });
  const clean = scrub(ctx, data, ceilings);
  const items = clean.items.map((i) => ({ decisionId: built.refs.get(i.decision), why: i.why }));
  for (const it of items) await deps.repo.updateDecision(it.decisionId, { why: it.why });
  return { items };
}

function parseKey(ctx, key) {
  const parsed = parseAgentKey(key);
  if (!parsed) throw invalidInput('agentKey', 'Choose one of the agents.');
  if (parsed.kind === 'advocate') requireUuid(parsed.memberId, 'agentKey');
  return parsed;
}

function messageOf(value, field, max = LIMITS.chatMessage) {
  const m = typeof value === 'string' ? value.trim() : '';
  if (m.length < 1 || m.length > max) throw invalidInput(field, `Use 1 to ${max} characters.`);
  return m;
}

async function chat(ctx) {
  const { deps, user, trip, member, body } = ctx;
  const parsed = parseKey(ctx, body.agentKey);
  const message = messageOf(body.message, 'message');
  if (parsed.kind === 'advocate') await tripMember(ctx, parsed.memberId);
  await reserve(ctx, 'chat');
  const ceilings = await loadCeilings(deps.db, trip.id);
  const taskKey = resolveChatTask({ agentKey: body.agentKey, viewerMemberId: member.id });
  const own = taskKey === 'chat_own_advocate';
  const history = (await deps.repo.listChat({ userId: user.id, tripId: trip.id, agentKey: body.agentKey, limit: 10 })).reverse()
    .map((m) => ({ role: m.role, content: m.content }));
  const context = await loadGroupContext(deps, trip, { agentKind: parsed.kind, targetMemberId: parsed.memberId ?? null });
  const built = buildChatInput({ surface: 'chat', ownAdvocate: own, context, history, message, ...(own ? { ownCeilingUsd: ceilings.get(member.id) ?? null } : {}) });
  const prepared = prepareCall(taskKey, { agentKind: parsed.kind, user: built.user });
  const data = await runClaude(ctx, 'chat', prepared, taskKey);
  const reply = scrub(ctx, data, ceilings, own ? member.id : null).reply;
  const t = deps.now();
  const rows = await deps.repo.insertChat([
    { trip_id: trip.id, user_id: user.id, agent_key: body.agentKey, role: 'user', content: message, created_at: iso(t) },
    { trip_id: trip.id, user_id: user.id, agent_key: body.agentKey, role: 'assistant', content: reply, created_at: iso(t + 1) }
  ]);
  const a = rows[1];
  return { reply, messageId: a.id, createdAt: a.created_at };
}

// Panel: client-driven, one request per step (contract 6.4).
async function panelSteps(ctx) {
  const { members, scoring } = await scoringMembers(ctx);
  void members;
  return [
    ...scoring.map((m) => ({ agentKey: `advocate:${m.id}`, label: `${AGENT_NAMES.advocate}, ${m.display_name}’s advocate`, kind: 'reply' })),
    { agentKey: 'researcher', label: `${AGENT_NAMES.researcher}, the Researcher`, kind: 'reply' },
    { agentKey: 'logistics', label: `${AGENT_NAMES.logistics}, Logistics`, kind: 'reply' },
    { agentKey: 'devils_advocate', label: `${AGENT_NAMES.devils_advocate}, the Devil’s Advocate`, kind: 'reply' },
    { agentKey: 'facilitator', label: `${AGENT_NAMES.facilitator}, the Facilitator`, kind: 'summary' }
  ].map((s, index) => ({ index, ...s }));
}

async function loadPanel(ctx, panelId) {
  const row = await ctx.deps.repo.getChatMessage(requireUuid(panelId, 'panelId'));
  if (!row || row.agent_key !== 'panel' || row.user_id !== ctx.user.id || row.trip_id !== ctx.trip.id) throw notFound();
  return row;
}

async function panelStart(ctx) {
  const { deps, user, trip, body } = ctx;
  const question = messageOf(body.question, 'question');
  const steps = await panelSteps(ctx);
  // Advisory up-front refusal (AC-AG-18, contract C16): not atomic, it only stops the common case. The per-step take is the real guard.
  const nowMs = deps.now();
  const used = await deps.repo.listAgentCalls({ userId: user.id, since: iso(nowMs - 3_600_000), tasks: ['chat', 'panel_reply', 'panel_summary'] });
  const cap = quotaCaps(deps.env).hourly;
  if (used.length + steps.filter((x) => x.kind === 'reply').length + 1 > cap) {
    throw rateLimited((Date.parse(used[0] ? used[0].created_at : iso(nowMs)) + 3_600_000 - nowMs) / 1000);
  }
  // No Claude call here. Each later step is its own request and takes its own quota. This row only caps how often panels can be started.
  await reserve(ctx, 'panel_start');
  await finishQuota(deps, ctx.quota, 'ok');
  const [row] = await deps.repo.insertChat([{ trip_id: trip.id, user_id: user.id, agent_key: 'panel', role: 'user', content: question, created_at: iso(deps.now()) }]);
  return { panelId: row.id, steps };
}

async function panelReply(ctx) {
  const { deps, user, trip, body } = ctx;
  const panel = await loadPanel(ctx, body.panelId);
  const steps = (await panelSteps(ctx)).filter((s) => s.kind === 'reply');
  const step = steps.find((s) => s.agentKey === body.agentKey);
  if (!step) throw invalidInput('agentKey', 'That agent is not part of this panel.');
  const existing = await deps.repo.listChatByPanel(panel.id);
  if (existing.some((m) => m.role === 'assistant' && m.agent_key === step.agentKey)) throw wrongState('That agent has already answered.');
  await reserve(ctx, 'panel_reply');
  const parsed = parseAgentKey(step.agentKey);
  const ceilings = await loadCeilings(deps.db, trip.id); // used only to scrub; panel prompts never contain a ceiling
  const context = await loadGroupContext(deps, trip, { agentKind: parsed.kind, targetMemberId: parsed.memberId ?? null });
  const built = buildChatInput({ surface: 'panel', context, history: [], message: panel.content });
  const data = await runClaude(ctx, 'panel_reply', prepareCall('panel_reply', { agentKind: parsed.kind, user: built.user }), 'panel_reply');
  const reply = scrub(ctx, data, ceilings).reply;
  const [row] = await deps.repo.insertChat([{ trip_id: trip.id, user_id: user.id, agent_key: step.agentKey, panel_id: panel.id, role: 'assistant', content: reply, created_at: iso(deps.now()) }]);
  return { agentKey: step.agentKey, status: 'done', reply, messageId: row.id };
}

async function panelSummary(ctx) {
  const { deps, user, trip, body } = ctx;
  const panel = await loadPanel(ctx, body.panelId);
  const steps = await panelSteps(ctx);
  const saved = await deps.repo.listChatByPanel(panel.id);
  const replies = saved.filter((m) => m.role === 'assistant' && m.agent_key !== 'facilitator');
  const missing = steps.filter((s) => s.kind === 'reply' && !replies.some((r) => r.agent_key === s.agentKey));
  const answered = steps.filter((s) => s.kind === 'reply').length - missing.length;
  const done = saved.find((m) => m.role === 'assistant' && m.agent_key === 'facilitator');
  if (done) return { agentKey: 'facilitator', status: 'done', reply: done.content, messageId: done.id, answered, missing: missing.map((s) => s.agentKey) };
  await reserve(ctx, 'panel_summary');
  const ceilings = await loadCeilings(deps.db, trip.id);
  const labelOf = new Map(steps.map((s) => [s.agentKey, s.label]));
  const context = await loadGroupContext(deps, trip, { agentKind: 'facilitator' });
  const built = buildPanelSummaryInput({ question: panel.content, context, missing: missing.map((s) => s.label),
    replies: replies.map((r) => ({ agent: labelOf.get(r.agent_key) || 'Agent', reply: r.content })) });
  const data = await runClaude(ctx, 'panel_summary', prepareCall('panel_summary', { user: built.user }), 'panel_summary');
  const reply = scrub(ctx, data, ceilings).reply;
  const [row] = await deps.repo.insertChat([{ trip_id: trip.id, user_id: user.id, agent_key: 'facilitator', panel_id: panel.id, role: 'assistant', content: reply, created_at: iso(deps.now()) }]);
  return { agentKey: 'facilitator', status: 'done', reply, messageId: row.id, answered, missing: missing.map((s) => s.agentKey) };
}

const TASKS = {
  advocate_argue: advocateArgue, facilitator_shapes: facilitatorShapes, advocate_score: advocateScore,
  facilitator_table: facilitatorTable, researcher_why: researcherWhy, chat, panel_start: panelStart,
  panel_reply: panelReply, panel_summary: panelSummary
};

export function createAgentHandler(deps) {
  return (req, context) => runHandler(deps, 'agent', req, context, { methods: ['POST'] }, async ({ meta }) => {
    const user = await requireUser(deps, req);
    const body = await readJson(req);
    const impl = typeof body.task === 'string' && Object.hasOwn(TASKS, body.task) ? TASKS[body.task] : null;
    if (!impl) throw badRequest('Unknown task.');
    meta.task = body.task;
    const tripId = requireUuid(body.tripId, 'tripId');
    const { trip, member } = await requireMember(deps, user.id, tripId);
    const ctx = { deps, user, trip, member, body, task: body.task, quota: null };
    try {
      return json(await impl(ctx));
    } finally {
      // A reservation not closed by runClaude (an error before the call) is closed as a failed attempt.
      await finishQuota(deps, ctx.quota, 'upstream_error');
    }
  });
}
