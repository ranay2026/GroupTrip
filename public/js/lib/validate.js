// Field validators shared by the browser and Netlify Functions. Pure, no DOM.
// Single-field validators return { ok: true, value } or { ok: false, error: '<code>' } (value is normalized).
// validAnswers returns { ok, errors: { field: code }, value } and accepts snake_case (DB) or camelCase keys.
import { BUDGET_BAND_CODES, VIBES, TRIP_SHAPES, DECISION_TYPES, PRICE_BASES } from './constants.js';
import { LIMITS } from './limits.js';
import { isIsoDate } from './booking.js';

const ok = (value) => ({ ok: true, value });
const bad = (error) => ({ ok: false, error });
const CONTROL = /[\u0000-\u001f\u007f]/;

function cleanText(s, { min = 1, max, multiline = false } = {}) {
  if (typeof s !== 'string') return bad('required');
  const v = s.trim();
  if (v.length < min) return bad('too_short');
  if (v.length > max) return bad('too_long');
  if (!multiline && CONTROL.test(v)) return bad('invalid_characters');
  if (multiline && /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)) return bad('invalid_characters');
  return ok(v);
}

export const validDisplayName = (s) => cleanText(s, { min: 1, max: LIMITS.displayName });
export const validTripName = (s) => cleanText(s, { min: 1, max: LIMITS.tripName });
export const validText = (s, max, { min = 1, multiline = true } = {}) => cleanText(s, { min, max, multiline });
export const validVetoReason = (s) => cleanText(s, { min: LIMITS.vetoReasonMin, max: LIMITS.vetoReasonMax, multiline: true });

export function validEmail(s) {
  if (typeof s !== 'string') return bad('required');
  const v = s.trim();
  if (v.length > 254) return bad('too_long');
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(v) ? ok(v) : bad('invalid_email');
}

/** Whole dollars, 1 to 1,000,000. Empty / null means "no ceiling" and is valid (value null). */
export function validCeiling(v) {
  if (v === null || v === undefined || v === '') return ok(null);
  const n = typeof v === 'string' ? (/^\d{1,7}$/.test(v.trim()) ? Number(v.trim()) : NaN) : v;
  if (typeof n !== 'number' || !Number.isInteger(n)) return bad('not_whole_number');
  if (n <= 0) return bad('must_be_positive');
  if (n > 1000000) return bad('too_large');
  return ok(n);
}

/** Positive amount with at most 2 decimals (AC-FX-5). Accepts a number or a numeric string. */
export function validAmount(v) {
  let n;
  if (typeof v === 'string') {
    if (!/^\d+(\.\d{1,2})?$/.test(v.trim())) return bad(/^-?\d+(\.\d+)?$/.test(v.trim()) ? 'invalid_amount' : 'not_a_number');
    n = Number(v.trim());
  } else if (typeof v === 'number' && Number.isFinite(v)) {
    n = v;
  } else {
    return bad('not_a_number');
  }
  if (n <= 0) return bad('must_be_positive');
  if (n >= 1e10) return bad('too_large');
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return bad('too_many_decimals');
  return ok(Math.round(n * 100) / 100);
}

export function validCurrency(s) {
  if (typeof s !== 'string') return bad('required');
  const v = s.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(v) ? ok(v) : bad('invalid_currency');
}

export function validPriceBasis(s) { return PRICE_BASES.includes(s) ? ok(s) : bad('invalid_price_basis'); }
export function validUuid(s) {
  return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? ok(s.toLowerCase()) : bad('invalid_id');
}
export function validIsoDate(s) { return typeof s === 'string' && isIsoDate(s) ? ok(s) : bad('invalid_date'); }
export function validDecisionType(s) { return DECISION_TYPES.includes(s) ? ok(s) : bad('invalid_type'); }

/** A place chosen from geocoding, stored on a decision. */
export function validPlace(p) {
  if (!p || typeof p !== 'object') return bad('required');
  const name = cleanText(p.name, { min: 1, max: 100 });
  const country = cleanText(p.country, { min: 1, max: 100 });
  if (!name.ok || !country.ok) return bad('invalid_place');
  let admin1 = null;
  if (p.admin1 != null && p.admin1 !== '') {
    const a = cleanText(p.admin1, { min: 1, max: 100 });
    if (!a.ok) return bad('invalid_place');
    admin1 = a.value;
  }
  const tz = cleanText(p.timezone, { min: 1, max: 64 });
  const lat = p.latitude;
  const lon = p.longitude;
  if (!tz.ok || typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)
    || lat < -90 || lat > 90 || lon < -180 || lon > 180) return bad('invalid_place');
  return ok({ name: name.value, admin1, country: country.value, latitude: lat, longitude: lon, timezone: tz.value });
}

const get = (row, snake, camel) => (row[snake] !== undefined ? row[snake] : row[camel]);
const isMonth = (n) => Number.isInteger(n) && n >= 1 && n <= 12;

/** Validates a charter_answers row (ranges per contract 4.1). The ceiling is NOT part of this row. */
export function validAnswers(row) {
  const errors = {};
  const r = row && typeof row === 'object' ? row : {};
  if (!TRIP_SHAPES.includes(get(r, 'trip_shape', 'tripShape'))) errors.trip_shape = 'invalid';
  if (!isMonth(get(r, 'window_start_month', 'windowStartMonth'))) errors.window_start_month = 'invalid';
  if (!isMonth(get(r, 'window_end_month', 'windowEndMonth'))) errors.window_end_month = 'invalid';
  const lo = get(r, 'length_min_days', 'lengthMinDays');
  const hi = get(r, 'length_max_days', 'lengthMaxDays');
  const dayOk = (n) => Number.isInteger(n) && n >= 1 && n <= 60;
  if (!dayOk(lo)) errors.length_min_days = 'invalid';
  if (!dayOk(hi)) errors.length_max_days = 'invalid';
  if (dayOk(lo) && dayOk(hi) && lo > hi) errors.length_min_days = 'min_over_max';
  if (!BUDGET_BAND_CODES.includes(get(r, 'budget_band', 'budgetBand'))) errors.budget_band = 'invalid';
  const vibes = get(r, 'vibes', 'vibes');
  if (!Array.isArray(vibes) || vibes.some((v) => !VIBES.includes(v)) || new Set(vibes).size !== vibes.length) errors.vibes = 'invalid';
  const note = get(r, 'vibe_note', 'vibeNote');
  if (note != null && (typeof note !== 'string' || note.length > 200)) errors.vibe_note = 'too_long';
  const nn = get(r, 'non_negotiables', 'nonNegotiables');
  if (!Array.isArray(nn) || nn.length < 1 || nn.length > 10) errors.non_negotiables = 'count';
  else if (nn.some((x) => typeof x !== 'string' || x.trim().length < 1 || x.length > 200)) errors.non_negotiables = 'invalid_item';
  return { ok: Object.keys(errors).length === 0, errors };
}
