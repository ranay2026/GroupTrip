// POST /api/demo-chat: public, capped. No Claude call until every check passes. Nothing about the message is stored.
// Demo context is fake data only and NO ceilings are ever loaded here.
import { json, runHandler, readJson, invalidInput, ApiError } from '../http.mjs';
import { LIMITS } from '../../../public/js/lib/limits.js';
import { utcDate } from '../../../public/js/lib/booking.js';
import { callClaudeJson } from '../claude.mjs';
import { DEMO_TRIP_ID, DEMO_AGENT_KEYS, DEFAULT_PER_VISITOR, DEFAULT_GLOBAL, visitorHash, intFromEnv, saltOk, cannedReply } from '../demo.mjs';
import { loadGroupContext } from '../facts.mjs';
import { prepareCall, parseAgentKey } from '../agents/tasks.mjs';
import { buildChatInput } from '../agents/context.mjs';
import { validateTaskOutput } from '../agents/tasks.mjs';
import { validUuid } from '../../../public/js/lib/validate.js';

const DEMO_BODY_BYTES = 2048;

export function createDemoChatHandler(deps) {
  return (req, context) => runHandler(deps, 'demo-chat', req, context, { methods: ['POST'] }, async ({ meta }) => {
    meta.action = 'chat';
    const body = await readJson(req, DEMO_BODY_BYTES);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (message.length < 1 || message.length > LIMITS.demoMessage) throw invalidInput('message', `Use 1 to ${LIMITS.demoMessage} characters.`);
    const parsed = parseAgentKey(body.agentKey);
    if (!parsed || (parsed.kind === 'advocate' && !validUuid(parsed.memberId).ok)
      || (parsed.kind !== 'advocate' && !DEMO_AGENT_KEYS.includes(parsed.kind))) throw invalidInput('agentKey', 'Choose one of the demo agents.');
    const agentKey = body.agentKey;

    const perVisitor = intFromEnv(deps.env.DEMO_CHAT_PER_VISITOR_DAILY, DEFAULT_PER_VISITOR);
    const globalCap = intFromEnv(deps.env.DEMO_CHAT_GLOBAL_DAILY, DEFAULT_GLOBAL);
    const canned = (reason, remaining) => json({ reply: cannedReply(agentKey), canned: true, reason, remainingToday: Math.max(0, remaining), perVisitorLimit: perVisitor });

    // 2. Visitor hash. No salt: fail closed with a canned reply. The IP comes only from Netlify's context.ip (N15): request headers
    // are client-controlled and are never trusted. Without it every visitor shares one bucket, so the caps still bound the cost.
    const ip = context && typeof context.ip === 'string' && context.ip ? context.ip : 'no-ip';
    if (!saltOk(deps.env.DEMO_SALT)) return canned('unavailable', 0);
    const today = utcDate(deps.now());
    const hash = visitorHash(deps.env.DEMO_SALT, today, ip);

    // The demo advocate must belong to the demo trip.
    let demoMember = null;
    if (parsed.kind === 'advocate') {
      demoMember = await deps.repo.getMemberById(DEMO_TRIP_ID, parsed.memberId).catch(() => null);
      if (!demoMember) throw invalidInput('agentKey', 'Choose one of the demo agents.');
    }

    // 3. Atomic counters.
    let take;
    try {
      take = await deps.repo.demoChatTake(hash, perVisitor, globalCap);
    } catch {
      return canned('unavailable', 0);
    }
    const used = Number(take && take.visitorCount) || 0;
    const remaining = perVisitor - used;
    if (!take || take.allowed !== true) {
      return canned(take && take.reason === 'global_cap' ? 'global_cap' : take && take.reason === 'visitor_cap' ? 'visitor_cap' : 'unavailable', remaining);
    }

    // 4. One Claude call, demo data only. The quota is not refunded on failure.
    let status = 'ok';
    let usage = null;
    try {
      const trip = await deps.repo.getTrip(DEMO_TRIP_ID);
      if (!trip || !trip.is_demo) throw new ApiError(502, 'upstream_error', 'unavailable');
      const ctx = await loadGroupContext(deps, trip, { agentKind: parsed.kind, targetMemberId: demoMember ? demoMember.id : null });
      const built = buildChatInput({ surface: 'demo', context: ctx, history: [], message });
      const prepared = prepareCall('demo_chat', { agentKind: parsed.kind, user: built.user });
      const res = await callClaudeJson(deps, {
        ...prepared,
        validate: (v) => validateTaskOutput('demo_chat', v)
      });
      usage = res.usage;
      return json({ reply: res.data.reply, canned: false, reason: null, remainingToday: Math.max(0, remaining), perVisitorLimit: perVisitor });
    } catch (err) {
      status = (err && err.callStatus) || 'upstream_error';
      usage = (err && err.usage) || null;
      return canned('unavailable', remaining);
    } finally {
      await deps.repo.insertAgentCall({ user_id: null, trip_id: DEMO_TRIP_ID, task: 'demo_chat', status,
        input_tokens: usage ? usage.inputTokens : null, output_tokens: usage ? usage.outputTokens : null,
        created_at: new Date(deps.now()).toISOString() }).catch(() => {});
    }
  });
}
