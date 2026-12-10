// Scrubs every model output before it is saved or returned (defense in depth, contract 8.2).
import { FILTER_REASONS, FILTER_REASON_ORDER } from '../../public/js/lib/constants.js';

export const FILTER_REASON_TEXT = FILTER_REASONS;
export const HIDDEN = '[hidden]';

/** Stable order and de-duplication for reason codes. Text never varies with any number. */
export function sortReasons(codes) {
  return FILTER_REASON_ORDER.filter((c) => codes.includes(c));
}

// A number token: grouped (2,400 / 2 400 / 2.400 / 2,400.50) or plain (2400 / 2.4), with an optional k suffix.
const TOKEN = /(?<![\d.,])(\d{1,3}(?:[   ,.]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?)(?:\s?([kK])(?![A-Za-z]))?/g;
const GROUPED = /^(\d{1,3}(?:[   ,.]\d{3})+)(?:[.,](\d{1,2}))?$/;

function candidates(text, kilo) {
  const out = [];
  const m = GROUPED.exec(text);
  if (m) {
    out.push(Number(m[1].replace(/[^\d]/g, '')) + (m[2] ? Number(`0.${m[2]}`) : 0));
    if (/^\d{1,3}[.,]\d{3}$/.test(text)) out.push(Number(text.replace(',', '.')));
  } else {
    out.push(Number(text.replace(',', '.')));
  }
  return kilo ? out.map((v) => v * 1000) : out;
}

function scrubString(s, values) {
  let redactions = 0;
  const out = s.replace(TOKEN, (match, num, k) => {
    const hit = candidates(num, Boolean(k)).some((c) => Number.isFinite(c) && values.some((x) => Math.abs(c - x) <= 1));
    if (hit) { redactions += 1; return HIDDEN; }
    return match;
  });
  return { out, redactions };
}

/**
 * Walks every string in `value` and replaces numbers that equal (within 1) any ceiling except allowMemberId's.
 * `ceilings` is a Map<memberId, number> (or an array of numbers). Returns { value, redactions } with a deep copy.
 * Limit: spelled-out numbers ("twenty-four hundred") cannot be caught; prompts also forbid them.
 */
export function scrubCeilings(value, ceilings, { allowMemberId = null } = {}) {
  const values = [];
  if (ceilings instanceof Map) {
    for (const [id, n] of ceilings) if (id !== allowMemberId) values.push(Number(n));
  } else if (Array.isArray(ceilings)) {
    values.push(...ceilings.map(Number));
  }
  let redactions = 0;
  const walk = (v) => {
    if (typeof v === 'string') {
      if (!values.length) return v;
      const r = scrubString(v, values);
      redactions += r.redactions;
      return r.out;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { value: walk(value), redactions };
}
