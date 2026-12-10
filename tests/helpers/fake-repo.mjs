// In-memory database + the real repo. createRepo() from netlify/lib/repo.mjs runs on top of this memory db, so function tests
// exercise the real query code (not a hand-written fake of it). No network.
//
// USAGE
//   const h = createHarness({ now: () => FIXED_NOW });     // { db, repo, tables, setNow, token(userId), seedTrip(), ... }
//   const w = h.seedTrip({ travelers: 3, ceilings: [2347, 3182, 1763], charterStatus: 'locked' });
//   w.organizer / w.members[i] = { userId, token, memberId, name }       w.tripId
//   h.deps({ claude, fetch, env })                              builds deps for a handler
//   h.table('options')                                          the live rows of a table (for assertions)
//   Spies: h.writes() lists [{ table, op }] so tests can assert "nothing was written".
import { randomBytes } from 'node:crypto';
import { createRepo, DbError } from '../../netlify/lib/repo.mjs';

export const FIXED_NOW = Date.parse('2026-12-10T12:00:00Z');
const UUID_TABLES = new Set(['trips', 'trip_members', 'charter_shapes', 'decisions', 'options', 'compromises', 'agent_outputs', 'decision_log', 'chat_messages']);
const UNIQUE = {
  trip_invites: [['code']],
  trip_members: [['trip_id', 'user_id']],
  options: [['decision_id', 'round', 'label']]
};

const cmp = (a, b) => (a === b ? 0 : a === null || a === undefined ? -1 : b === null || b === undefined ? 1 : a < b ? -1 : 1);

function matches(row, where) {
  for (const [k, v] of Object.entries(where || {})) {
    const x = row[k] === undefined ? null : row[k];
    if (v === null) { if (x !== null) return false; continue; }
    if (Array.isArray(v)) { if (!v.includes(x)) return false; continue; }
    if (v && typeof v === 'object') {
      if ('gt' in v && !(x > v.gt)) return false;
      if ('gte' in v && !(x >= v.gte)) return false;
      if ('lt' in v && !(x < v.lt)) return false;
      if ('lte' in v && !(x <= v.lte)) return false;
      if ('neq' in v && (v.neq === null ? x === null : x === v.neq)) return false;
      if (v.notNull && x === null) return false;
      continue;
    }
    if (x !== v) return false;
  }
  return true;
}

export function createMemoryDb({ now = () => FIXED_NOW } = {}) {
  const tables = {};
  const users = new Map();
  const seqOf = new WeakMap();
  const log = [];
  let seq = 0;
  let idn = 0;
  let clock = now;
  const T = (n) => (tables[n] ??= []);
  const ts = () => new Date(clock()).toISOString();
  const fresh = (table, row) => {
    const r = { ...structuredClone(row) };
    if (UUID_TABLES.has(table) && !r.id) { idn += 1; r.id = `10000000-0000-4000-8000-${idn.toString(16).padStart(12, '0')}`; }
    if (table === 'agent_calls' && !r.id) { idn += 1; r.id = idn; }
    if (r.created_at === undefined && table !== 'trip_invites') r.created_at = ts();
    if (table === 'trip_members' && r.joined_at === undefined) r.joined_at = ts();
    if (table === 'trip_members' && r.removed_at === undefined) r.removed_at = null;
    if (table === 'trips') for (const [k, d] of Object.entries({ is_demo: false, charter_status: 'preferences', dates_outside_window: false })) if (r[k] === undefined) r[k] = d;
    if (table === 'decisions') for (const [k, d] of Object.entries({ status: 'queued', round: 1, urgent: false })) if (r[k] === undefined) r[k] = d;
    if (table === 'options') for (const [k, d] of Object.entries({ filtered: false, filter_reasons: [] })) if (r[k] === undefined) r[k] = d;
    if (table === 'agent_outputs' && r.published === undefined) r.published = true;
    seqOf.set(r, ++seq);
    return r;
  };
  const checkUnique = (table, row, ignore) => {
    for (const cols of UNIQUE[table] || []) {
      if (cols.some((c) => row[c] == null)) continue;
      if (T(table).some((x) => x !== ignore && cols.every((c) => x[c] === row[c]))) throw new DbError('23505');
    }
  };
  const out = (rows) => rows.map((r) => structuredClone(r));
  // Emulates the guard_trip_capacity trigger: at most 10 active members per trip, SQLSTATE GT010 'trip_full'.
  // Like the real trigger it runs on insert and on updates that make a member active in a (new) trip.
  const guardCapacity = (row, old) => {
    if (row.removed_at != null) return;
    if (old && old.removed_at == null && old.trip_id === row.trip_id) return;
    const n = T('trip_members').filter((m) => m.trip_id === row.trip_id && m.removed_at == null && m.id !== row.id).length;
    if (n >= 10) throw new DbError('GT010');
  };
  const db = {
    users,
    log,
    setClock(fn) { clock = fn; },
    async getUser(token) { return users.has(token) ? { id: users.get(token) } : null; },
    async select(table, { where = {}, order = null, limit = null } = {}) {
      let rows = T(table).filter((r) => matches(r, where));
      if (order) {
        rows = [...rows].sort((a, b) => {
          for (const [col, dir] of order) {
            const c = cmp(a[col], b[col]);
            if (c) return dir === 'desc' ? -c : c;
          }
          return dir0(order) === 'desc' ? seqOf.get(b) - seqOf.get(a) : seqOf.get(a) - seqOf.get(b);
        });
      }
      if (limit) rows = rows.slice(0, limit);
      return out(rows);
    },
    async count(table, where = {}) { return T(table).filter((r) => matches(r, where)).length; },
    async insert(table, rows) {
      const made = rows.map((r) => fresh(table, r));
      for (const r of made) checkUnique(table, r, null);
      if (table === 'trip_members') for (const r of made) { guardCapacity(r, null); T(table).push(r); }
      else T(table).push(...made);
      log.push({ table, op: 'insert' });
      return out(made);
    },
    async update(table, where, patch) {
      const hit = T(table).filter((r) => matches(r, where));
      if (table === 'trip_members') for (const r of hit) guardCapacity({ ...r, ...structuredClone(patch) }, r);
      for (const r of hit) Object.assign(r, structuredClone(patch));
      if (hit.length) log.push({ table, op: 'update' });
      return out(hit);
    },
    async upsert(table, rows, { onConflict } = {}) {
      const cols = onConflict ? onConflict.split(',') : ['id'];
      const result = [];
      for (const row of rows) {
        const existing = T(table).find((x) => cols.every((c) => x[c] === row[c]));
        if (existing) { Object.assign(existing, structuredClone(row)); result.push(existing); }
        else { const r = fresh(table, row); checkUnique(table, r, null); T(table).push(r); result.push(r); }
      }
      log.push({ table, op: 'upsert' });
      return out(result);
    },
    async remove(table, where) {
      const gone = T(table).filter((r) => matches(r, where));
      tables[table] = T(table).filter((r) => !gone.includes(r));
      if (gone.length) log.push({ table, op: 'delete' });
      return out(gone);
    },
    async rpc(fn, args) {
      if (fn === 'agent_quota_take') return quotaTake(args);
      if (fn === 'agent_quota_finish') return quotaFinish(args);
      if (fn !== 'demo_chat_take') throw new DbError('42883');
      const today = ts().slice(0, 10);
      const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
      tables.demo_chat_usage = T('demo_chat_usage').filter((r) => r.day >= cutoff);
      const row = (bucket) => {
        let r = T('demo_chat_usage').find((x) => x.day === today && x.bucket === bucket);
        if (!r) { r = { day: today, bucket, count: 0 }; T('demo_chat_usage').push(r); }
        return r;
      };
      const g = row('global');
      const v = row(args.p_bucket);
      if (g.count >= args.p_global) return { allowed: false, reason: 'global_cap', visitorCount: v.count };
      if (v.count >= args.p_per_visitor) return { allowed: false, reason: 'visitor_cap', visitorCount: v.count };
      g.count += 1; v.count += 1;
      return { allowed: true, visitorCount: v.count };
    }
  };
  const dir0 = (order) => order[0][1];

  // Same semantics as public.agent_quota_take / agent_quota_finish (supabase/setup/01_schema.sql). The body has no await, so like the
  // SQL advisory lock it is serialized: parallel calls can never pass the same stale count.
  const CHAT_FAMILY = ['chat', 'panel_reply', 'panel_summary'];
  function quotaTake({ p_user_id: userId, p_trip_id: tripId, p_task: task, p_hourly_cap: hourly, p_daily_cap: daily, p_global_daily_cap: global }) {
    if (!userId || !task || task.length > 64) throw new DbError('22023');
    if ([hourly, daily, global].some((c) => c == null || !Number.isInteger(c) || c < 0)) throw new DbError('22023');
    const nowMs = Date.parse(ts());
    const dayMs = Date.parse(`${ts().slice(0, 10)}T00:00:00Z`);
    for (const r of T('agent_calls')) if (r.status === 'pending' && Date.parse(r.created_at) < nowMs - 300000) r.status = 'timeout';
    const isChat = CHAT_FAMILY.includes(task);
    const inDay = T('agent_calls').filter((r) => Date.parse(r.created_at) >= dayMs);
    const vGlobal = inDay.length;
    const vDaily = inDay.filter((r) => r.user_id === userId).length;
    const hourRows = T('agent_calls').filter((r) => r.user_id === userId && CHAT_FAMILY.includes(r.task) && Date.parse(r.created_at) >= nowMs - 3600000);
    const vHourly = hourRows.length;
    const oldest = hourRows.length ? Math.min(...hourRows.map((r) => Date.parse(r.created_at))) : null;
    const toDayEnd = Math.ceil((dayMs + 86400000 - nowMs) / 1000);
    let reason = null;
    let retry = 0;
    if (vGlobal >= global) { reason = 'global_cap'; retry = toDayEnd; }
    if (vDaily >= daily && (reason === null || toDayEnd > retry)) { reason = 'daily_cap'; retry = toDayEnd; }
    if (isChat && vHourly >= hourly) {
      const r = oldest === null ? 3600 : Math.ceil((oldest + 3600000 - nowMs) / 1000);
      if (reason === null || r > retry) { reason = 'hourly_cap'; retry = r; }
    }
    if (reason) return { allowed: false, reason, retryAfterSeconds: Math.max(1, retry) };
    const row = fresh('agent_calls', { user_id: userId, trip_id: tripId, task, status: 'pending' });
    T('agent_calls').push(row);
    log.push({ table: 'agent_calls', op: 'insert' });
    return { allowed: true, callId: row.id, remaining: { hourly: isChat ? hourly - vHourly - 1 : null, daily: daily - vDaily - 1, global: global - vGlobal - 1 } };
  }
  function quotaFinish({ p_call_id: id, p_status: status, p_input_tokens: inTok, p_output_tokens: outTok }) {
    if (id == null || !['ok', 'refusal', 'invalid_output', 'timeout', 'upstream_error'].includes(status) || (inTok ?? 0) < 0 || (outTok ?? 0) < 0) throw new DbError('22023');
    const row = T('agent_calls').find((r) => r.id === id && ['pending', 'timeout'].includes(r.status));
    if (!row) return false;
    Object.assign(row, { status, input_tokens: inTok ?? null, output_tokens: outTok ?? null });
    return true;
  }
  return { db, tables };
}

export function createHarness({ now = () => FIXED_NOW } = {}) {
  let clockNow = now;
  const mem = createMemoryDb({ now: () => clockNow() });
  const repo = createRepo(mem.db);
  const logs = { info: [], warn: [], error: [] };
  let n = 0;
  let tripN = 0;
  const h = {
    db: mem.db, repo, tables: mem.tables, logs,
    setNow(ms) { clockNow = () => ms; },
    table: (name) => (mem.tables[name] ??= []),
    writes: () => [...mem.db.log],
    clearWrites: () => { mem.db.log.length = 0; },
    token(userId) { const t = `token-${userId}-abcdef`; mem.db.users.set(t, userId); return t; },
    deps({ claude = null, fetch = null, env = {}, extra = {} } = {}) {
      return {
        env: { SUPABASE_URL: 'https://example-project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_testkey', ...env },
        repo, db: mem.db, claude, fetch,
        now: () => clockNow(),
        log: { info: (o) => logs.info.push(o), warn: (o) => logs.warn.push(o), error: (o) => logs.error.push(o) },
        randomBytes,
        ...extra
      };
    },
    /** A user with a profile and a token. */
    async user(name = 'Test Traveler') {
      n += 1;
      const userId = `20000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
      await repo.upsertProfile(userId, name, new Date(clockNow()).toISOString());
      return { userId, token: h.token(userId), name };
    },
    /** Trip with an organizer and `travelers` more members, answers for everyone, ceilings optional. */
    async seedTrip({ travelers = 2, ceilings = [], charterStatus = 'preferences', answers = true, name = 'Test Trip' } = {}) {
      const org = await h.user('Test Traveler A');
      const trip = await repo.insertTrip({ name, charter_status: charterStatus });
      const members = [];
      const mk = async (u, role) => {
        const m = await repo.insertMember({ trip_id: trip.id, user_id: u.userId, display_name: u.name, role });
        members.push({ ...u, memberId: m.id });
        if (answers) {
          await mem.db.insert('charter_answers', [{ member_id: m.id, trip_id: trip.id, user_id: u.userId, trip_shape: 'one_base',
            window_start_month: 6, window_end_month: 8, length_min_days: 7, length_max_days: 10, budget_band: 'mid_range',
            vibes: ['relaxed', 'food'], vibe_note: null, non_negotiables: ['Step-free access'] }]);
        }
        return m;
      };
      const om = await mk(org, 'organizer');
      await repo.updateTrip(trip.id, { organizer_member_id: om.id });
      for (let i = 0; i < travelers; i++) await mk(await h.user(`Test Traveler ${String.fromCharCode(66 + i)}`), 'traveler');
      for (let i = 0; i < members.length && i < ceilings.length; i++) {
        await mem.db.insert('traveler_private', [{ member_id: members[i].memberId, trip_id: trip.id, user_id: members[i].userId, budget_ceiling_usd: ceilings[i] }]);
      }
      tripN += 1;
      const L = 'ABCDEFGHJKMNPQRSTUVWXYZ';
      await repo.upsertInvite(trip.id, `ABCD${L[tripN % L.length]}${L[Math.floor(tripN / L.length) % L.length]}EF`);
      return { tripId: trip.id, organizer: members[0], members, ceilings };
    }
  };
  return h;
}
