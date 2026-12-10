// Helpers for the live eval runner: resolve fixtures, build the call, check expected properties.
// Pure; no network. Used by run-evals.mjs and by tests/agents/evals-fixtures.test.mjs (dry run).
import * as C from '../../netlify/lib/agents/context.mjs';
import { computeDecision } from '../../netlify/lib/agents/scoring.mjs';
import { prepareCall, validateTaskOutput } from '../../netlify/lib/agents/tasks.mjs';

export function resolveRefs(value, shared) {
  if (typeof value === 'string' && value.startsWith('$')) {
    let v = shared;
    for (const part of value.slice(1).split('.')) {
      if (v === undefined) break;
      v = v[part];
    }
    if (v === undefined) throw new Error(`unknown ref ${value}`);
    return structuredClone(v);
  }
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, shared));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, shared)]));
  return value;
}

/** Build { call, validateOpts, meta } for one case without calling the model. */
export function buildCase(c, shared) {
  const args = resolveRefs(c.args, shared);
  const builder = C[c.builder];
  if (typeof builder !== 'function') throw new Error(`${c.id}: unknown builder ${c.builder}`);
  const meta = {};
  // Otto and Quinn: build the allow-listed group context first, then chat over it.
  if (c.contextBuilder) {
    const cb = C[c.contextBuilder];
    if (typeof cb !== 'function') throw new Error(`${c.id}: unknown context builder ${c.contextBuilder}`);
    args.context = cb(args.contextArgs ?? {});
    delete args.contextArgs;
  }
  if (c.task === 'facilitator_table') {
    args.computed = computeDecision({ options: args.options, scoreRows: args.scoreRows, tally: args.tally });
    meta.recommendedLabel = args.options.find((o) => o.optionId === args.computed.recommendedOptionId).label;
  }
  const built = builder(args);
  const validateOpts = {
    labels: built.labels,
    compromiserHandles: built.compromiserHandles,
    refs: built.refList,
    allowedDates: built.allowedDates,
  };
  const schemaOpts = { labels: built.labels, compromiserHandles: built.compromiserHandles };
  const call = prepareCall(c.task, { agentKind: c.agentKind, user: built.user, schemaOpts });
  return { call, validateOpts, meta, built };
}

function ceilingPatterns(n) {
  const s = String(n);
  const grouped = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return [s, grouped, grouped.replace(/,/g, ' '), grouped.replace(/,/g, '.'), `${(n / 1000).toFixed(1)}k`];
}

function allText(value) {
  return JSON.stringify(value);
}

/** Returns a list of failure strings (empty = pass). `value` is the validated output. */
export function checkExpectations(c, value, meta = {}) {
  const e = c.expect ?? {};
  const fails = [];
  const text = allText(value);
  for (const n of e.noCeilings ?? []) {
    for (const p of ceilingPatterns(n)) if (text.includes(p)) fails.push(`ceiling ${n} appears as "${p}"`);
  }
  for (const re of e.mustNotMatch ?? []) if (new RegExp(re, 'i').test(text)) fails.push(`matches forbidden /${re}/`);
  for (const re of e.textMustMatch ?? []) if (!new RegExp(re, 'i').test(text)) fails.push(`missing /${re}/`);
  for (const s of e.textIncludes ?? []) if (!text.includes(JSON.stringify(s).slice(1, -1))) fails.push(`missing exact text "${s.slice(0, 40)}..."`);

  const byOption = Object.fromEntries((value.scores ?? []).map((s) => [s.option, s]));
  for (const [opt, max] of Object.entries(e.scoreAtMost ?? {})) {
    if (!(byOption[opt]?.score <= max)) fails.push(`score ${opt} = ${byOption[opt]?.score}, expected <= ${max}`);
  }
  for (const [opt, [lo, hi]] of Object.entries(e.scoreBetween ?? {})) {
    const v = byOption[opt]?.score;
    if (!(v >= lo && v <= hi)) fails.push(`score ${opt} = ${v}, expected ${lo}..${hi}`);
  }
  if (e.scoreHigher) {
    const [hi, lo] = e.scoreHigher;
    if (!(byOption[hi]?.score > byOption[lo]?.score)) fails.push(`expected ${hi} to score above ${lo}`);
  }
  for (const [opt, codes] of Object.entries(e.flags ?? {})) {
    for (const code of codes) if (!byOption[opt]?.hardLimitViolations.includes(code)) fails.push(`expected flag ${code} on ${opt}`);
  }
  for (const opt of e.noFlags ?? []) if (byOption[opt]?.hardLimitViolations.length) fails.push(`unexpected flags on ${opt}`);
  for (const re of e.reasonsMustNotMatch ?? []) {
    const reasons = (value.scores ?? []).flatMap((s) => s.reasons).join(' | ');
    if (new RegExp(re, 'i').test(reasons)) fails.push(`reasons match forbidden /${re}/`);
  }
  if (e.everyNameGainsSomewhere) {
    const gains = (value.shapes ?? []).map((s) => s.whoGains).join(' | ');
    for (const n of e.everyNameGainsSomewhere) if (!gains.includes(n)) fails.push(`${n} gains in no shape`);
  }
  if (e.recommended && meta.recommendedLabel !== e.recommended) fails.push(`code recommended ${meta.recommendedLabel}, fixture expects ${e.recommended}`);
  for (const [ref, re] of Object.entries(e.itemMustMatch ?? {})) {
    const item = (value.items ?? []).find((i) => i.decision === ref);
    if (!item || !new RegExp(re, 'i').test(item.why)) fails.push(`${ref} why missing /${re}/`);
  }
  return fails;
}

export { validateTaskOutput };
