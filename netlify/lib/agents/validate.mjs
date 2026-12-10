// Hand-written validators for agent outputs (docs/plan/v1-contracts.md §7).
// Owner: ai-agent-engineer.
//
// The API's structured outputs guarantee shape. These add what the schema can't say:
// ranges, lengths, item counts, exact coverage of options and compromisers, and the
// researcher's "no invented dates" check. Any failure means 502 agent_invalid_output and
// nothing is saved (claude.mjs / the handler decide that; this module only reports).
//
// Every validator returns { ok: true, value } or { ok: false, errors: [string] }.
// `value` is the input with strings trimmed; nothing else is changed.

import { TRIP_SHAPES, BUDGET_BAND_CODES, VIBES, HARD_LIMIT_CODES } from './schemas.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v);

function hasOnlyKeys(o, keys, path, errors) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) errors.push(`${path}: unexpected key ${k}`);
  for (const k of keys) if (!(k in o)) errors.push(`${path}: missing ${k}`);
}

function text(v, path, min, max, errors) {
  if (typeof v !== 'string') { errors.push(`${path}: not a string`); return v; }
  const t = v.trim();
  if (t.length < min) errors.push(`${path}: shorter than ${min}`);
  if (t.length > max) errors.push(`${path}: longer than ${max}`);
  return t;
}

function textList(v, path, minItems, maxItems, maxLen, errors) {
  if (!Array.isArray(v)) { errors.push(`${path}: not an array`); return v; }
  if (v.length < minItems) errors.push(`${path}: fewer than ${minItems} items`);
  if (v.length > maxItems) errors.push(`${path}: more than ${maxItems} items`);
  return v.map((s, i) => text(s, `${path}[${i}]`, 1, maxLen, errors));
}

function done(value, errors) {
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

// §7.2
export function validateAdvocateArgue(out) {
  const errors = [];
  if (!isObj(out)) return { ok: false, errors: ['output: not an object'] };
  hasOnlyKeys(out, ['priorities', 'dealbreakers', 'argument'], 'output', errors);
  const value = {
    priorities: textList(out.priorities, 'priorities', 1, 5, 120, errors),
    dealbreakers: textList(out.dealbreakers, 'dealbreakers', 0, 5, 120, errors),
    argument: text(out.argument, 'argument', 1, 800, errors),
  };
  return done(value, errors);
}

function month(v, path, errors) {
  if (!isInt(v) || v < 1 || v > 12) errors.push(`${path}: month must be an integer 1-12`);
}

// §7.3
export function validateFacilitatorShapes(out) {
  const errors = [];
  if (!isObj(out)) return { ok: false, errors: ['output: not an object'] };
  hasOnlyKeys(out, ['shapes'], 'output', errors);
  if (!Array.isArray(out.shapes)) return { ok: false, errors: [...errors, 'shapes: not an array'] };
  if (out.shapes.length < 2 || out.shapes.length > 3) errors.push('shapes: must have exactly 2 or 3 items');
  const shapes = out.shapes.map((s, i) => {
    const p = `shapes[${i}]`;
    if (!isObj(s)) { errors.push(`${p}: not an object`); return s; }
    hasOnlyKeys(s, ['title', 'summary', 'whoGains', 'whoGives', 'tripShape', 'window', 'lengthDays', 'budgetBand', 'vibes'], p, errors);
    if (!TRIP_SHAPES.includes(s.tripShape)) errors.push(`${p}.tripShape: invalid`);
    if (!BUDGET_BAND_CODES.includes(s.budgetBand)) errors.push(`${p}.budgetBand: invalid`);
    if (!isObj(s.window)) errors.push(`${p}.window: not an object`);
    else { month(s.window.startMonth, `${p}.window.startMonth`, errors); month(s.window.endMonth, `${p}.window.endMonth`, errors); }
    if (!isObj(s.lengthDays)) errors.push(`${p}.lengthDays: not an object`);
    else {
      const { min, max } = s.lengthDays;
      if (!isInt(min) || !isInt(max) || min < 1 || max > 60 || min > max) errors.push(`${p}.lengthDays: need 1 <= min <= max <= 60`);
    }
    if (!Array.isArray(s.vibes)) errors.push(`${p}.vibes: not an array`);
    else {
      if (s.vibes.some((v) => !VIBES.includes(v))) errors.push(`${p}.vibes: invalid vibe`);
      if (new Set(s.vibes).size !== s.vibes.length) errors.push(`${p}.vibes: duplicates`);
    }
    return {
      title: text(s.title, `${p}.title`, 1, 80, errors),
      summary: text(s.summary, `${p}.summary`, 1, 600, errors),
      whoGains: text(s.whoGains, `${p}.whoGains`, 1, 300, errors),
      whoGives: text(s.whoGives, `${p}.whoGives`, 1, 300, errors),
      tripShape: s.tripShape,
      window: s.window,
      lengthDays: s.lengthDays,
      budgetBand: s.budgetBand,
      vibes: s.vibes,
    };
  });
  return done({ shapes }, errors);
}

// §7.4 advocate. opts.labels = the remaining option labels, e.g. ['A','C'].
export function validateAdvocateScore(out, { labels } = {}) {
  const errors = [];
  if (!Array.isArray(labels) || labels.length === 0) return { ok: false, errors: ['opts.labels: required'] };
  if (!isObj(out)) return { ok: false, errors: ['output: not an object'] };
  hasOnlyKeys(out, ['scores'], 'output', errors);
  if (!Array.isArray(out.scores)) return { ok: false, errors: [...errors, 'scores: not an array'] };
  const seen = new Set();
  const scores = out.scores.map((s, i) => {
    const p = `scores[${i}]`;
    if (!isObj(s)) { errors.push(`${p}: not an object`); return s; }
    hasOnlyKeys(s, ['option', 'score', 'reasons', 'hardLimitViolations'], p, errors);
    if (!labels.includes(s.option)) errors.push(`${p}.option: not a remaining option`);
    else if (seen.has(s.option)) errors.push(`${p}.option: duplicate ${s.option}`);
    seen.add(s.option);
    if (!isInt(s.score) || s.score < 0 || s.score > 10) errors.push(`${p}.score: must be an integer 0-10`);
    const v = s.hardLimitViolations;
    if (!Array.isArray(v) || v.some((c) => !HARD_LIMIT_CODES.includes(c)) || new Set(v).size !== v.length) {
      errors.push(`${p}.hardLimitViolations: must be a unique subset of ${HARD_LIMIT_CODES.join(',')}`);
    }
    return {
      option: s.option,
      score: s.score,
      reasons: textList(s.reasons, `${p}.reasons`, 1, 3, 200, errors),
      hardLimitViolations: Array.isArray(v) ? [...v] : v,
    };
  });
  for (const l of labels) if (!seen.has(l)) errors.push(`scores: missing option ${l}`);
  return done({ scores }, errors);
}

// §7.4 facilitator. opts.compromiserHandles = the computed set, e.g. ['T2','T4'].
export function validateFacilitatorTable(out, { compromiserHandles } = {}) {
  const errors = [];
  if (!Array.isArray(compromiserHandles)) return { ok: false, errors: ['opts.compromiserHandles: required'] };
  if (!isObj(out)) return { ok: false, errors: ['output: not an object'] };
  hasOnlyKeys(out, ['recommendationText', 'compromises'], 'output', errors);
  const recommendationText = text(out.recommendationText, 'recommendationText', 1, 600, errors);
  if (!Array.isArray(out.compromises)) return { ok: false, errors: [...errors, 'compromises: not an array'] };
  const seen = new Set();
  const compromises = out.compromises.map((c, i) => {
    const p = `compromises[${i}]`;
    if (!isObj(c)) { errors.push(`${p}: not an object`); return c; }
    hasOnlyKeys(c, ['traveler', 'onWhat'], p, errors);
    if (seen.has(c.traveler)) errors.push(`${p}.traveler: duplicate ${c.traveler}`);
    seen.add(c.traveler);
    return { traveler: c.traveler, onWhat: text(c.onWhat, `${p}.onWhat`, 1, 200, errors) };
  });
  const expected = new Set(compromiserHandles);
  const same = seen.size === expected.size && [...expected].every((h) => seen.has(h));
  if (!same) errors.push('compromises: traveler set must equal the computed compromisers');
  return done({ recommendationText, compromises }, errors);
}

const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;

// §7.5. opts.refs = ['D1','D2',...]; opts.allowedDates = the decideBy strings given.
export function validateResearcherWhy(out, { refs, allowedDates = [] } = {}) {
  const errors = [];
  if (!Array.isArray(refs) || refs.length === 0) return { ok: false, errors: ['opts.refs: required'] };
  if (!isObj(out)) return { ok: false, errors: ['output: not an object'] };
  hasOnlyKeys(out, ['items'], 'output', errors);
  if (!Array.isArray(out.items)) return { ok: false, errors: [...errors, 'items: not an array'] };
  const allowed = new Set(allowedDates);
  const seen = new Set();
  const items = out.items.map((it, i) => {
    const p = `items[${i}]`;
    if (!isObj(it)) { errors.push(`${p}: not an object`); return it; }
    hasOnlyKeys(it, ['decision', 'why'], p, errors);
    if (!refs.includes(it.decision)) errors.push(`${p}.decision: unknown ref`);
    else if (seen.has(it.decision)) errors.push(`${p}.decision: duplicate ${it.decision}`);
    seen.add(it.decision);
    const why = text(it.why, `${p}.why`, 1, 300, errors);
    if (typeof why === 'string') {
      for (const d of why.match(ISO_DATE) ?? []) if (!allowed.has(d)) errors.push(`${p}.why: date ${d} not in input`);
    }
    return { decision: it.decision, why };
  });
  for (const r of refs) if (!seen.has(r)) errors.push(`items: missing ${r}`);
  return done({ items }, errors);
}

// §7.6. opts.maxChars defaults to 2000 (the contract's limit for every chat-like task).
export function validateChatReply(out, { maxChars = 2000 } = {}) {
  const errors = [];
  if (!isObj(out)) return { ok: false, errors: ['output: not an object'] };
  hasOnlyKeys(out, ['reply'], 'output', errors);
  return done({ reply: text(out.reply, 'reply', 1, maxChars, errors) }, errors);
}

const BY_NAME = {
  advocateArgue: validateAdvocateArgue,
  facilitatorShapes: validateFacilitatorShapes,
  advocateScore: validateAdvocateScore,
  facilitatorTable: validateFacilitatorTable,
  researcherWhy: validateResearcherWhy,
  chatReply: validateChatReply,
};

export const VALIDATORS = BY_NAME;
