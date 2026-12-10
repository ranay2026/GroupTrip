// JWT verification and membership/role checks. Every non-demo path calls these before any write, upstream call or Claude call.
import { ApiError, getBearer, unauthorized, notFound, forbidden, invalidInput } from './http.mjs';
import { validUuid } from '../../public/js/lib/validate.js';

/** Verifies the Supabase access token. Returns { id }. The email is never read into our objects. */
export async function requireUser(deps, req) {
  const token = getBearer(req);
  if (!token) throw unauthorized();
  let user = null;
  try {
    user = await deps.repo.getUserFromToken(token);
  } catch {
    throw unauthorized();
  }
  if (!user || !user.id) throw unauthorized();
  return { id: user.id };
}

export function requireUuid(value, field) {
  const v = validUuid(value);
  if (!v.ok) throw invalidInput(field, 'That id is not valid.');
  return v.value;
}

/**
 * Loads the trip and the caller's active membership.
 * Missing trip and non-member both give the same 404. Demo trips are read-only: 403 demo_read_only.
 * Returns { trip, member }.
 */
export async function requireMember(deps, userId, tripId) {
  const trip = await deps.repo.getTrip(tripId);
  if (!trip) throw notFound();
  if (trip.is_demo) throw new ApiError(403, 'demo_read_only', 'The demo is read-only.');
  const member = await deps.repo.getMember(tripId, userId);
  if (!member) throw notFound();
  return { trip, member };
}

export function requireOrganizer(member) {
  if (member.role !== 'organizer') throw forbidden('Only the organizer can do that.');
}
