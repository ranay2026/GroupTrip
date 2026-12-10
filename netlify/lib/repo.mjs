// ALL Supabase queries live here (service key, bypasses RLS: callers must check identity and membership first).
// Two layers:
//   createSupabaseDb(env)  a tiny table API over supabase-js (the only code that touches supabase-js)
//   createRepo(db)         named domain queries on top of that API
// Tests run createRepo() against an in-memory db with the same table API (tests/helpers/fake-repo.mjs).
// Rows keep their snake_case DB column names. Handlers build responses from explicit field lists.
// The private ceilings table is read only in ceilings.mjs.
import { createClient } from '@supabase/supabase-js';

export class DbError extends Error {
  constructor(code) { super('db_error'); this.name = 'DbError'; this.code = code || 'unknown'; }
}

/**
 * where: { col: value } equality; null -> IS NULL; array -> IN;
 * { gt, gte, lt, lte, neq, notNull } operators.
 */
function applyWhere(q, where = {}) {
  for (const [k, v] of Object.entries(where)) {
    if (v === null) q = q.is(k, null);
    else if (Array.isArray(v)) q = q.in(k, v);
    else if (v && typeof v === 'object') {
      if ('gt' in v) q = q.gt(k, v.gt);
      if ('gte' in v) q = q.gte(k, v.gte);
      if ('lt' in v) q = q.lt(k, v.lt);
      if ('lte' in v) q = q.lte(k, v.lte);
      if ('neq' in v) q = v.neq === null ? q.not(k, 'is', null) : q.neq(k, v.neq);
      if (v.notNull) q = q.not(k, 'is', null);
    } else q = q.eq(k, v);
  }
  return q;
}

export function createSupabaseDb(env) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  if (!env.SUPABASE_URL || !key) throw new Error('Supabase is not configured');
  const client = createClient(env.SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const check = ({ data, error }) => {
    if (error) throw new DbError(error.code);
    return data;
  };
  return {
    async getUser(token) {
      const { data, error } = await client.auth.getUser(token);
      if (error || !data || !data.user) return null;
      return { id: data.user.id };
    },
    async select(table, { where = {}, columns = '*', order = null, limit = null } = {}) {
      let q = applyWhere(client.from(table).select(columns), where);
      if (order) for (const [col, dir] of order) q = q.order(col, { ascending: dir !== 'desc' });
      if (limit) q = q.limit(limit);
      return check(await q) || [];
    },
    async count(table, where = {}) {
      const { count, error } = await applyWhere(client.from(table).select('*', { count: 'exact', head: true }), where);
      if (error) throw new DbError(error.code);
      return count || 0;
    },
    async insert(table, rows) {
      return check(await client.from(table).insert(rows).select()) || [];
    },
    async update(table, where, patch) {
      return check(await applyWhere(client.from(table).update(patch), where).select()) || [];
    },
    async upsert(table, rows, { onConflict } = {}) {
      return check(await client.from(table).upsert(rows, onConflict ? { onConflict } : undefined).select()) || [];
    },
    async remove(table, where) {
      return check(await applyWhere(client.from(table).delete(), where).select()) || [];
    },
    async rpc(fn, args) {
      return check(await client.rpc(fn, args));
    }
  };
}

const newestFirst = [['created_at', 'desc']];

export function createRepo(db) {
  const one = async (table, where) => (await db.select(table, { where, limit: 1 }))[0] || null;
  return {
    db,
    // identity and membership
    getUserFromToken: (token) => db.getUser(token),
    getTrip: (id) => one('trips', { id }),
    getMember: (tripId, userId) => one('trip_members', { trip_id: tripId, user_id: userId, removed_at: null }),
    getMemberById: (tripId, memberId) => one('trip_members', { trip_id: tripId, id: memberId }),
    listMembers: (tripId) => db.select('trip_members', { where: { trip_id: tripId }, order: [['joined_at', 'asc']] }),
    listActiveMembers: (tripId) => db.select('trip_members', { where: { trip_id: tripId, removed_at: null }, order: [['joined_at', 'asc']] }),
    getProfile: (userId) => one('profiles', { user_id: userId }),
    async upsertProfile(userId, displayName, nowIso) {
      await db.upsert('profiles', [{ user_id: userId, display_name: displayName, updated_at: nowIso }], { onConflict: 'user_id' });
    },
    updateMemberNames: (userId, displayName) => db.update('trip_members', { user_id: userId }, { display_name: displayName }),
    // trips
    async insertTrip(row) { return (await db.insert('trips', [row]))[0]; },
    async updateTrip(id, patch) { return (await db.update('trips', { id }, patch))[0] || null; },
    /** Compare-and-set: updates only while charter_status still equals `expectedStatus`. Returns the row, or null when nothing was updated (lost race). */
    async updateTripIf(id, expectedStatus, patch) { return (await db.update('trips', { id, charter_status: expectedStatus }, patch))[0] || null; },
    async insertMember(row) { return (await db.insert('trip_members', [row]))[0]; },
    async updateMember(id, patch) { return (await db.update('trip_members', { id }, patch))[0] || null; },
    getInviteByCode: (code) => one('trip_invites', { code }),
    getInviteForTrip: (tripId) => one('trip_invites', { trip_id: tripId }),
    async upsertInvite(tripId, code) { await db.upsert('trip_invites', [{ trip_id: tripId, code }], { onConflict: 'trip_id' }); },
    // charter
    listAnswers: (tripId) => db.select('charter_answers', { where: { trip_id: tripId } }),
    listShapes: (tripId) => db.select('charter_shapes', { where: { trip_id: tripId }, order: [['position', 'asc']] }),
    async replaceShapes(tripId, rows) {
      await db.remove('charter_shapes', { trip_id: tripId });
      return rows.length ? db.insert('charter_shapes', rows) : [];
    },
    listShapeVotes: (tripId) => db.select('shape_votes', { where: { trip_id: tripId } }),
    async upsertShapeVote(row) { await db.upsert('shape_votes', [row], { onConflict: 'trip_id,member_id' }); },
    listCommitments: (tripId) => db.select('commitments', { where: { trip_id: tripId } }),
    async upsertCommitment(row) { await db.upsert('commitments', [row], { onConflict: 'trip_id,member_id' }); },
    // decisions and options
    listDecisions: (tripId) => db.select('decisions', { where: { trip_id: tripId }, order: [['priority', 'asc']] }),
    getDecision: (id) => one('decisions', { id }),
    insertDecisions: (rows) => db.insert('decisions', rows),
    async updateDecision(id, patch) { return (await db.update('decisions', { id }, patch))[0] || null; },
    /** Compare-and-set on decisions.status (see updateTripIf). */
    async updateDecisionIf(id, expectedStatus, patch) { return (await db.update('decisions', { id, status: expectedStatus }, patch))[0] || null; },
    listOptions: (decisionId, round) => db.select('options', { where: round == null ? { decision_id: decisionId } : { decision_id: decisionId, round }, order: [['label', 'asc']] }),
    getOption: (id) => one('options', { id }),
    async insertOption(row) { return (await db.insert('options', [row]))[0]; },
    insertOptions: (rows) => (rows.length ? db.insert('options', rows) : Promise.resolve([])),
    async updateOption(id, patch) { return (await db.update('options', { id }, patch))[0] || null; },
    async deleteOption(id) { await db.remove('options', { id }); },
    listDecisionVotes: (decisionId, round) => db.select('decision_votes', { where: round == null ? { decision_id: decisionId } : { decision_id: decisionId, round } }),
    async upsertDecisionVote(row) { await db.upsert('decision_votes', [row], { onConflict: 'decision_id,round,member_id' }); },
    insertCompromises: (rows) => (rows.length ? db.insert('compromises', rows) : Promise.resolve([])),
    listCompromises: (tripId) => db.select('compromises', { where: { trip_id: tripId } }),
    // agent outputs and flags
    async insertAgentOutput(row) { return (await db.insert('agent_outputs', [row]))[0]; },
    async updateAgentOutput(id, patch) { return (await db.update('agent_outputs', { id }, patch))[0] || null; },
    listAgentOutputs: (tripId, where = {}) => db.select('agent_outputs', { where: { trip_id: tripId, ...where }, order: newestFirst }),
    async replaceOptionFlags(decisionId, round, memberId, rows) {
      await db.remove('option_flags', { decision_id: decisionId, round, member_id: memberId });
      if (rows.length) await db.insert('option_flags', rows);
    },
    listOptionFlags: (decisionId, round) => db.select('option_flags', { where: { decision_id: decisionId, round } }),
    insertLog: (row) => db.insert('decision_log', [row]),
    /** Log rows of one kind for a trip (optionally one decision), oldest first. decision_log is append-only: rows are never updated or deleted. */
    listLogs: (tripId, kind, decisionId) => db.select('decision_log', { where: { trip_id: tripId, kind, ...(decisionId ? { decision_id: decisionId } : {}) }, order: [['created_at', 'asc']] }),
    // chat
    insertChat: (rows) => db.insert('chat_messages', rows),
    listChat: ({ userId, tripId, agentKey, limit = 10 }) => db.select('chat_messages', { where: { user_id: userId, trip_id: tripId, agent_key: agentKey, panel_id: null }, order: newestFirst, limit }),
    async getChatMessage(id) { return one('chat_messages', { id }); },
    listChatByPanel: (panelId) => db.select('chat_messages', { where: { panel_id: panelId }, order: [['created_at', 'asc']] }),
    // usage ledger
    async insertAgentCall(row) { await db.insert('agent_calls', [row]); },
    listAgentCalls: ({ userId, since, tasks }) => db.select('agent_calls', { where: { user_id: userId, created_at: { gte: since }, ...(tasks ? { task: tasks } : {}) }, columns: 'created_at,task', order: [['created_at', 'asc']], limit: 1000 }),
    // atomic quota (SQL functions agent_quota_take / agent_quota_finish, service role only)
    agentQuotaTake: ({ userId, tripId, task, hourlyCap, dailyCap, globalDailyCap }) => db.rpc('agent_quota_take',
      { p_user_id: userId, p_trip_id: tripId, p_task: task, p_hourly_cap: hourlyCap, p_daily_cap: dailyCap, p_global_daily_cap: globalDailyCap }),
    agentQuotaFinish: (callId, status, inputTokens, outputTokens) => db.rpc('agent_quota_finish',
      { p_call_id: callId, p_status: status, p_input_tokens: inputTokens, p_output_tokens: outputTokens }),
    // fx
    listFxFetchedOn: (day) => db.select('fx_rates', { where: { base: 'USD', fetched_on: day } }),
    async listLatestFx() {
      const top = await db.select('fx_rates', { where: { base: 'USD' }, order: [['rate_date', 'desc']], limit: 1 });
      if (!top.length) return [];
      return db.select('fx_rates', { where: { base: 'USD', rate_date: top[0].rate_date } });
    },
    async upsertFxRates(rows) { if (rows.length) await db.upsert('fx_rates', rows, { onConflict: 'rate_date,base,quote' }); },
    listFxCurrencies: () => db.select('fx_currencies'),
    async upsertFxCurrencies(rows) { if (rows.length) await db.upsert('fx_currencies', rows, { onConflict: 'code' }); },
    // weather
    async getWeatherCache(key) { return one('weather_cache', { key }); },
    async upsertWeatherCache(key, summary) { await db.upsert('weather_cache', [{ key, summary }], { onConflict: 'key' }); },
    // demo chat quota (atomic in SQL)
    demoChatTake: (bucket, perVisitor, global) => db.rpc('demo_chat_take', { p_bucket: bucket, p_per_visitor: perVisitor, p_global: global })
  };
}
