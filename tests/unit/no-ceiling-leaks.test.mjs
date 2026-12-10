// Structural privacy checks (contract 8.1): the private budget table is read in one server module only,
// and no secret-looking value is committed in the code this task owns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'node_modules') walk(p, out); } else out.push(p);
  }
  return out;
}
const files = (sub, ext = /\.(m?js|json|html)$/) => walk(join(root, sub)).filter((f) => ext.test(f));
const rel = (f) => relative(root, f);

test('the ceilings table is named only in ceilings.mjs (netlify/) and data.js (public/js/)', () => {
  const offenders = [...files('netlify'), ...files('public/js')].filter((f) => {
    const r = rel(f);
    if (r === 'netlify/lib/ceilings.mjs' || r === 'public/js/data.js') return false;
    return readFileSync(f, 'utf8').includes('traveler_private');
  }).map(rel);
  assert.deepEqual(offenders, [], 'only ceilings.mjs may read the private budget table');
});

test('no endpoint file lives outside netlify/functions, and netlify/lib has no function config', () => {
  for (const f of files('netlify/lib')) assert.ok(!/export const config\s*=/.test(readFileSync(f, 'utf8')), `${rel(f)} must not declare a function config`);
  const fns = readdirSync(join(root, 'netlify/functions')).sort();
  assert.deepEqual(fns, ['agent.mjs', 'config.mjs', 'demo-chat.mjs', 'fx-refresh.mjs', 'fx.mjs', 'trip.mjs', 'weather.mjs']);
});

test('keys are read only from the environment: no key-like literals in code or tests', () => {
  const bad = /sk-ant-|sb_secret_|eyJhbGciOi|api[_-]?key\s*[:=]\s*['"][^'"]{12,}/i;
  for (const f of [...files('netlify'), ...files('public/js/lib'), ...files('tests/helpers'), ...files('tests/unit'), ...files('tests/functions')]) {
    if (/no-ceiling-leaks\.test\.mjs$|frontend-static\.test\.mjs$/.test(rel(f))) continue; // scanners that name the patterns
    assert.ok(!bad.test(readFileSync(f, 'utf8')), `${rel(f)} contains a key-like literal`);
  }
});

test('the Claude call never uses a model other than the constant, and never sends removed parameters', () => {
  const src = readFileSync(join(root, 'netlify/lib/claude.mjs'), 'utf8');
  assert.ok(src.includes('AGENT_MODELS'));
  assert.ok(!/claude-(opus|sonnet|haiku)-[0-9]/.test(src), 'model ids must come from constants.js');
  assert.ok(!/budget_tokens|temperature|tool_choice|prefill/.test(src.replace(/\/\/.*$/gm, '')));
});
