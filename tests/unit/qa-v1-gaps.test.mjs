// QA (Mateo) v1 gap-fillers for static and config rules. Fake data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { RESOURCES } from '../../public/js/lib/resources.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const walk = (dir, exts) => (existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir)).flatMap((f) => {
  const rel = join(dir, f);
  return statSync(join(ROOT, rel)).isDirectory() ? walk(rel, exts) : exts.some((e) => f.endsWith(e)) ? [rel] : [];
}) : []);

test('AC-RS-3: every Resources link is cited in a doc under docs/', () => {
  const docs = walk('docs', ['.md']).map(read).join('\n');
  const missing = RESOURCES.map((r) => r.url).filter((u) => !docs.includes(u.replace(/\/$/, '')));
  assert.deepEqual(missing, []);
});

test('AC-RS-4/5: Resources link text is descriptive, and no link is a dashboard or a key-bearing URL', () => {
  for (const r of RESOURCES) {
    assert.ok(r.title.length >= 8, `descriptive text: ${r.title}`);
    assert.doesNotMatch(r.url, /dashboard|app\.supabase\.com\/project|app\.netlify\.com|console\.anthropic\.com\/settings/i);
  }
});

test('AC-WX-3: no code path can reach an Open-Meteo forecast endpoint or the keyed API host', () => {
  for (const f of [...walk('netlify', ['.mjs']), ...walk('public/js', ['.js'])]) {
    const src = read(f);
    assert.doesNotMatch(src, /(?<![\w-])api\.open-meteo\.com/, `${f} uses the forecast host`);
    assert.doesNotMatch(src, /\/v1\/forecast/, `${f} uses the forecast path`);
    assert.doesNotMatch(src, /customer-api\.open-meteo/, `${f} uses the commercial host`);
  }
});

test('AC-WX-2: no UI or prompt text promises a forecast for the trip', () => {
  for (const f of [...walk('public', ['.html', '.js']), ...walk('prompts', ['.md', '.txt', '.mjs'])]) {
    for (const line of read(f).split('\n')) {
      if (/forecast/i.test(line)) assert.match(line, /not a forecast|never a forecast|no forecast|historical|forecast endpoint|not forecasts?|isn't a forecast|forecast\b.*never|never.*forecast/i, `${f}: ${line.trim()}`);
    }
  }
});

test('AC-OP-4: .env.example lists the variable names with empty values', () => {
  const lines = read('.env.example').split('\n').filter((l) => /^[A-Z_]+=/.test(l));
  const names = lines.map((l) => l.split('=')[0]);
  for (const n of ['ANTHROPIC_API_KEY', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'DEMO_SALT', 'DEMO_CHAT_PER_VISITOR_DAILY', 'DEMO_CHAT_GLOBAL_DAILY']) assert.ok(names.includes(n), n);
  for (const l of lines) assert.equal(l.split('=').slice(1).join('='), '', `${l.split('=')[0]} must have no value`);
});

test('AC-OP-17 / AC-OP-20: CSP allows scripts only from the site, no unsafe-*, and HSTS is on', () => {
  const toml = read('netlify.toml');
  const csp = /Content-Security-Policy\s*=\s*"([^"]+)"/.exec(toml)[1];
  const dir = (name) => (csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(name + ' ')) || '');
  assert.equal(dir('script-src'), "script-src 'self'");
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*\s|http:/);
  assert.match(dir('connect-src'), /^connect-src 'self' https:\/\/\*\.supabase\.co$/);
  assert.match(dir('frame-ancestors'), /'none'/);
  assert.match(toml, /Strict-Transport-Security\s*=\s*"max-age=\d{7,}/);
});

test('AC-OP-1: no key-shaped strings in public/, netlify/, prompts/, supabase/ or tests/', () => {
  // Built from fragments so this file does not itself look like a key to the other scanners.
  const patterns = [new RegExp(['sk', 'ant', '[A-Za-z0-9_-]{10,}'].join('-')), new RegExp(['sb', 'secret', '[A-Za-z0-9_-]{10,}'].join('_')),
    new RegExp('e' + 'yJ[A-Za-z0-9_-]{20,}\\.[A-Za-z0-9_-]{20,}\\.')];
  const files = ['public', 'netlify', 'prompts', 'supabase', 'tests'].flatMap((d) => walk(d, ['.js', '.mjs', '.html', '.css', '.sql', '.md', '.json', '.txt']))
    .filter((f) => !f.includes('vendor/'));
  for (const f of files) for (const p of patterns) assert.doesNotMatch(read(f), p, `${f} has a key-shaped string`);
});

test('NF-11: demo seed and fixtures use only invented people and example.com emails', () => {
  const emails = (read('supabase/setup/03_demo_seed.sql').match(/[\w.+-]+@[\w.-]+\.\w+/g) || []);
  for (const e of emails) assert.match(e, /@example\.(com|org|net)$/, e);
});

test('AC-AU-1: no password field exists in any page or script', () => {
  for (const f of [...walk('public', ['.html']), ...walk('public/js', ['.js'])]) {
    assert.doesNotMatch(read(f), /type=["']password["']|type:\s*['"]password['"]|autocomplete=["'](current|new)-password/, f);
  }
});

test('NF-6: text and UI colours in main.css meet WCAG AA contrast on their backgrounds', () => {
  const css = read('public/css/main.css');
  const v = Object.fromEntries([...css.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const need = [['text', 'bg', 4.5], ['text', 'surface', 4.5], ['muted', 'bg', 4.5], ['muted', 'surface', 4.5], ['muted', 'head-bg', 4.5], ['primary', 'surface', 4.5],
    ['primary', 'bg', 4.5], ['success', 'success-bg', 4.5], ['warning-text', 'warning-bg', 4.5], ['danger', 'danger-bg', 4.5], ['danger', 'surface', 4.5],
    ['primary', 'info-bg', 4.5], ['border', 'surface', 3], ['focus', 'surface', 3]];
  for (const [fg, bg, min] of need) {
    assert.ok(v[fg] && v[bg], `${fg}/${bg} defined`);
    assert.ok(ratio(v[fg], v[bg]) >= min, `${fg} on ${bg} is ${ratio(v[fg], v[bg]).toFixed(2)}, needs ${min}`);
  }
});
