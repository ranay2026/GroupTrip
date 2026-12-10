// Claude and upstream quotas. All counting happens in SQL under a lock (agent_quota_take / agent_quota_finish, review B2 + N19),
// so parallel requests cannot pass a stale count. Caps come from env with safe integer defaults: a missing, empty or
// invalid value uses the default and never means "no limit".
//   AGENT_HOURLY_CAP        chat family (chat, panel_reply, panel_summary) per user per hour   default 30
//   AGENT_DAILY_CAP         every task per user per UTC day                                    default 200
//   AGENT_GLOBAL_DAILY_CAP  every task, all users, per UTC day (platform spend ceiling)        default 1000
import { ApiError } from './http.mjs';
import { LIMITS } from '../../public/js/lib/limits.js';
import { intFromEnv } from './demo.mjs';

export const DEFAULT_GLOBAL_DAILY_CAP = 1000;
const HOUR_MS = 3_600_000;
const internal = () => new ApiError(500, 'internal', 'Something went wrong. Please try again.');

export const rateLimited = (seconds) =>
  new ApiError(429, 'rate_limited', 'You have reached the limit for now. Please try again later.', { retryAfterSeconds: Math.max(1, Math.ceil(Number(seconds) || 60)) });

export function quotaCaps(env = {}) {
  return {
    hourly: intFromEnv(env.AGENT_HOURLY_CAP, LIMITS.chatPerHour),
    daily: intFromEnv(env.AGENT_DAILY_CAP, LIMITS.agentCallsPerDay),
    global: intFromEnv(env.AGENT_GLOBAL_DAILY_CAP, DEFAULT_GLOBAL_DAILY_CAP)
  };
}

/**
 * Reserves one ledger row before any prompt is built or Claude is called.
 * Returns { callId, done: false }. Denied: 429 with retryAfterSeconds. Any RPC problem: generic 500 (and the caller makes no Claude call).
 */
export async function takeQuota(deps, { userId, tripId = null, task }) {
  const caps = quotaCaps(deps.env);
  let res;
  try {
    res = await deps.repo.agentQuotaTake({ userId, tripId, task, hourlyCap: caps.hourly, dailyCap: caps.daily, globalDailyCap: caps.global });
  } catch {
    deps.log.error({ fn: 'quota', msg: 'quota take failed', task });
    throw internal();
  }
  if (!res || typeof res !== 'object') throw internal();
  if (res.allowed === false) throw rateLimited(res.retryAfterSeconds);
  if (res.allowed !== true || res.callId == null) throw internal();
  return { callId: res.callId, done: false };
}

/** Closes a reservation with the final status and token counts (never deletes it: a failed call still costs). Never throws. */
export async function finishQuota(deps, quota, status, usage = null) {
  if (!quota || quota.done) return;
  quota.done = true;
  try {
    await deps.repo.agentQuotaFinish(quota.callId, status, usage ? usage.inputTokens : null, usage ? usage.outputTokens : null);
  } catch {
    deps.log.error({ fn: 'quota', msg: 'quota finish failed' });
  }
}

/**
 * A per-user hourly limit for a non-Claude action (join_trip, weather). It reuses the same ledger and the atomic take:
 *  1. take a ledger row (this enforces the per-user daily and the global daily caps atomically),
 *  2. count this user's rows for `task` in the last hour, including the new one,
 *  3. over `perHour`: the row is closed as 'refusal' (it still counts, so hammering extends the wait) and the caller gets 429.
 * Because every row is inserted before it is counted, at most `perHour` requests in any window can pass, even when parallel.
 * Cost: none against Claude budgets. The SQL function exempts these non-Claude tasks from the daily and global caps.
 */
export async function takeHourly(deps, { userId, tripId = null, task, perHour }) {
  const quota = await takeQuota(deps, { userId, tripId, task });
  let rows;
  try {
    const nowMs = deps.now();
    rows = await deps.repo.listAgentCalls({ userId, since: new Date(nowMs - HOUR_MS).toISOString(), tasks: [task] });
  } catch {
    await finishQuota(deps, quota, 'upstream_error');
    throw internal();
  }
  if (rows.length > perHour) {
    await finishQuota(deps, quota, 'refusal');
    const oldest = rows.length ? Date.parse(rows[0].created_at) : deps.now();
    throw rateLimited((oldest + HOUR_MS - deps.now()) / 1000);
  }
  await finishQuota(deps, quota, 'ok');
}
