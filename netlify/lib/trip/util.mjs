// Small helpers shared by the /api/trip action modules.
import { ApiError, invalidInput, wrongState } from '../http.mjs';
import { validIsoDate, validUuid } from '../../../public/js/lib/validate.js';

export const isoNow = (ctx) => new Date(ctx.now).toISOString();

export function uuidField(body, field) {
  const v = validUuid(body[field]);
  if (!v.ok) throw invalidInput(field, 'That id is not valid.');
  return v.value;
}

export function dateField(body, field, { optional = false } = {}) {
  const raw = body[field];
  if (optional && (raw === undefined || raw === null || raw === '')) return null;
  const v = validIsoDate(raw);
  if (!v.ok) throw invalidInput(field, 'Use a date like 2027-06-30.');
  return v.value;
}

export function enumField(body, field, allowed) {
  if (!allowed.includes(body[field])) throw invalidInput(field, 'That choice is not valid.');
  return body[field];
}

export const demoGuard = (trip) => {
  if (trip.is_demo) throw new ApiError(403, 'demo_read_only', 'The demo is read-only.');
};

export { wrongState };

/** 8 characters from the invite alphabet, crypto random with rejection sampling (no modulo bias). */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newInviteCode(randomBytes) {
  let out = '';
  const limit = 256 - (256 % INVITE_ALPHABET.length);
  for (let attempt = 0; out.length < 8; attempt++) {
    if (attempt > 20) throw new Error('random source failed');
    for (const b of randomBytes(16)) {
      if (b < limit && out.length < 8) out += INVITE_ALPHABET[b % INVITE_ALPHABET.length];
    }
  }
  return out;
}

export function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  const c = raw.toUpperCase().replace(/[\s-]/g, '');
  return new RegExp(`^[${INVITE_ALPHABET}]{8}$`).test(c) ? c : null;
}

/**
 * Appends a log row unless a matching one exists (retries after a failed write must not duplicate it).
 * `same(existingRow)` narrows the match (for example the same round). A unique-index conflict (23505) also counts as "exists".
 * decision_log is append-only, so this is check-then-insert: two simultaneous first writers could both pass the check,
 * (partial unique indexes on decision_log close that race; a 23505 counts as "exists").
 */
export async function logOnce(repo, row, same = () => true) {
  const existing = await repo.listLogs(row.trip_id, row.kind, row.decision_id);
  if (existing.some(same)) return false;
  try {
    await repo.insertLog(row);
  } catch (err) {
    if (err && err.code === '23505') return false;
    throw err;
  }
  return true;
}
