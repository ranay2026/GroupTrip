// Reads (and the two allowed direct writes) through supabase-js. RLS decides what each caller can see.
// This is the ONLY browser module that touches the private-ceiling table, and only for the caller's own row.
import { getSupabase } from './supabase.js';

let demoMode = false;
export function setDemoMode(on) {
  demoMode = Boolean(on);
}

export class DataError extends Error {
  constructor(error) {
    super(error?.message || 'data_error');
    this.name = 'DataError';
    this.code = error?.code || 'data_error';
  }
}

const db = () => getSupabase({ demo: demoMode });

async function run(builder) {
  const { data, error } = await builder;
  if (error) throw new DataError(error);
  return data;
}

async function myUserId() {
  const sb = await db();
  const { data } = await sb.auth.getSession();
  return data?.session?.user?.id || null;
}

export async function loadProfile() {
  const sb = await db();
  return run(sb.from('profiles').select('user_id, display_name').maybeSingle());
}

export async function listMyTrips() {
  const sb = await db();
  const uid = await myUserId();
  const trips = await run(sb.from('trips').select('*').eq('is_demo', false).order('created_at', { ascending: false }));
  if (!trips.length) return [];
  const ids = trips.map((t) => t.id);
  const [members, decisions] = await Promise.all([
    run(sb.from('trip_members').select('id, trip_id, user_id, role, removed_at').in('trip_id', ids)),
    run(sb.from('decisions').select('id, trip_id').in('trip_id', ids)),
  ]);
  const mine = members.filter((m) => m.user_id === uid && !m.removed_at);
  const answers = mine.length
    ? await run(sb.from('charter_answers').select('member_id').in('member_id', mine.map((m) => m.id)))
    : [];
  const answered = new Set(answers.map((a) => a.member_id));
  return trips.map((t) => {
    const me = mine.find((m) => m.trip_id === t.id);
    return {
      ...t,
      travelerCount: members.filter((m) => m.trip_id === t.id && !m.removed_at).length,
      iHaveAnswers: me ? answered.has(me.id) : false,
      isOrganizer: me ? me.role === 'organizer' : false,
      hasDecisions: decisions.some((d) => d.trip_id === t.id),
    };
  });
}

export async function loadTrip(tripId) {
  const sb = await db();
  return run(sb.from('trips').select('*').eq('id', tripId).maybeSingle());
}

export async function loadMembers(tripId) {
  const sb = await db();
  return run(sb.from('trip_members').select('*').eq('trip_id', tripId).order('joined_at', { ascending: true }));
}

export async function loadInvite(tripId) {
  const sb = await db();
  const row = await run(sb.from('trip_invites').select('code').eq('trip_id', tripId).maybeSingle());
  return row ? row.code : null;
}

export async function loadAnswers(tripId) {
  const sb = await db();
  return run(sb.from('charter_answers').select('*').eq('trip_id', tripId));
}

/** The caller's own ceiling (RLS returns nothing for anyone else's row). null = no ceiling given. */
export async function loadMyCeiling(memberId) {
  if (demoMode) return null; // never loaded in the demo
  const sb = await db();
  const row = await run(sb.from('traveler_private').select('budget_ceiling_usd').eq('member_id', memberId).maybeSingle());
  return row ? row.budget_ceiling_usd : null;
}

export async function saveMyAnswers(row) {
  const sb = await db();
  const uid = await myUserId();
  return run(sb.from('charter_answers').upsert({ ...row, user_id: uid }, { onConflict: 'member_id' }));
}

export async function saveMyCeiling({ memberId, tripId, budgetCeilingUsd }) {
  const sb = await db();
  const uid = await myUserId();
  return run(sb.from('traveler_private').upsert({
    member_id: memberId,
    trip_id: tripId,
    user_id: uid,
    budget_ceiling_usd: budgetCeilingUsd,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'member_id' }));
}

export async function loadShapes(tripId) {
  const sb = await db();
  return run(sb.from('charter_shapes').select('*').eq('trip_id', tripId).order('position', { ascending: true }));
}

export async function loadMyVote(tripId, memberId) {
  const sb = await db();
  return run(sb.from('shape_votes').select('*').eq('trip_id', tripId).eq('member_id', memberId).maybeSingle());
}

export async function loadVotes(tripId) {
  const sb = await db();
  return run(sb.from('shape_votes').select('*').eq('trip_id', tripId));
}

export async function loadCommitments(tripId) {
  const sb = await db();
  return run(sb.from('commitments').select('*').eq('trip_id', tripId));
}

/** Counts only (members voted, approvals, vetoes), never names. */
export async function loadTallies(tripId) {
  const sb = await db();
  return run(sb.rpc('trip_tallies', { t: tripId }));
}

export async function loadDecisions(tripId) {
  const sb = await db();
  return run(sb.from('decisions').select('*').eq('trip_id', tripId).order('priority', { ascending: true }));
}

export async function loadOptions(decisionId) {
  const sb = await db();
  return run(sb.from('options').select('*').eq('decision_id', decisionId).order('round', { ascending: true }).order('label', { ascending: true }));
}

export async function loadDecisionVotes(decisionId) {
  const sb = await db();
  return run(sb.from('decision_votes').select('*').eq('decision_id', decisionId));
}

/** Saved, browser-safe agent results. Newest first; callers pick the current one per key. */
export async function loadOutputs(tripId, { kind, decisionId, round } = {}) {
  const sb = await db();
  let q = sb.from('agent_outputs').select('*').eq('trip_id', tripId);
  if (kind) q = q.eq('kind', kind);
  if (decisionId) q = q.eq('decision_id', decisionId);
  if (round !== undefined && round !== null) q = q.eq('round', round);
  return run(q.order('created_at', { ascending: false }).limit(200));
}

export async function loadCompromises(tripId) {
  const sb = await db();
  return run(sb.from('compromises').select('*').eq('trip_id', tripId));
}

export async function loadLog(tripId) {
  const sb = await db();
  return run(sb.from('decision_log').select('*').eq('trip_id', tripId).order('created_at', { ascending: false }));
}

/** Last 20 one-to-one messages with an agent (oldest first). Own messages only (RLS). */
export async function loadChat(tripId, agentKey) {
  const sb = await db();
  const rows = await run(sb.from('chat_messages').select('*').eq('trip_id', tripId).eq('agent_key', agentKey)
    .is('panel_id', null).order('created_at', { ascending: false }).limit(20));
  return rows.reverse();
}

/** Panel questions with their saved replies, newest first. Own rows only (RLS). */
export async function loadPanels(tripId) {
  const sb = await db();
  const rows = await run(sb.from('chat_messages').select('*').eq('trip_id', tripId)
    .or('agent_key.eq.panel,panel_id.not.is.null').order('created_at', { ascending: true }).limit(300));
  return rows;
}
