// Static scans of public/: the rules from CLAUDE.md and the contract that are cheap to check by grep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const PUBLIC = new URL('../../public/', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const all = walk(PUBLIC);
const own = all.filter((f) => !f.includes('/vendor/'));
const js = own.filter((f) => f.endsWith('.js'));
const html = own.filter((f) => f.endsWith('.html'));
const rel = (f) => relative(PUBLIC, f);

test('no innerHTML / outerHTML / insertAdjacentHTML / document.write / eval in our JS', () => {
  const bad = /\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\s*\(|\beval\s*\(|new Function\s*\(/;
  for (const f of js) assert.ok(!bad.test(readFileSync(f, 'utf8')), `unsafe DOM API in ${rel(f)}`);
});

test('no secrets or server-only names in public/ (service key, Anthropic key, api.anthropic.com)', () => {
  const bad = /ANTHROPIC_API_KEY|api\.anthropic\.com|SERVICE_ROLE|SUPABASE_SECRET|sb_secret_|service_role|x-api-key|sk-ant-/;
  for (const f of own) assert.ok(!bad.test(readFileSync(f, 'utf8')), `server-only name in ${rel(f)}`);
});

test('no hard-coded Supabase URL or keys: config comes from /api/config', () => {
  const bad = /https:\/\/[a-z0-9-]+\.supabase\.co|sb_publishable_|eyJ[A-Za-z0-9_-]{20,}/;
  for (const f of own) assert.ok(!bad.test(readFileSync(f, 'utf8')), `hard-coded Supabase config in ${rel(f)}`);
  assert.match(readFileSync(join(PUBLIC, 'js/config.js'), 'utf8'), /\/api\/config/);
});

test('the private ceiling table is named only in data.js', () => {
  for (const f of js) {
    const src = readFileSync(f, 'utf8');
    if (rel(f) === 'js/data.js') continue;
    assert.ok(!/traveler_private|budget_ceiling/.test(src), `ceiling table/column referenced in ${rel(f)}`);
  }
});

test('the browser never calls Claude: only same-origin /api/* fetches', () => {
  for (const f of js) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/fetch\(\s*['"`]([^'"`]+)['"`]/g)) assert.ok(m[1].startsWith('/api/'), `fetch to ${m[1]} in ${rel(f)}`);
  }
});

test('HTML: no inline scripts, inline styles or inline event handlers (CSP)', () => {
  for (const f of html) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      assert.match(m[1], /\bsrc=/, `inline <script> in ${rel(f)}`);
      assert.equal(m[2].trim(), '', `script body in ${rel(f)}`);
    }
    assert.ok(!/<style\b/i.test(src), `<style> in ${rel(f)}`);
    assert.ok(!/\sstyle=/i.test(src), `style attribute in ${rel(f)}`);
    assert.ok(!/\son[a-z]+\s*=/i.test(src), `inline handler in ${rel(f)}`);
  }
});

test('JS does not set inline styles or style attributes (CSP style-src self)', () => {
  for (const f of js) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/\.style\.[a-zA-Z]+\s*=|setAttribute\(\s*['"]style['"]/.test(src), `inline style in ${rel(f)}`);
  }
});

test('every page: lang, title, one h1 source, skip link, main landmark, footer with Resources, Demo, GitHub', () => {
  for (const f of html) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /<html lang="en">/, rel(f));
    assert.match(src, /<title>[^<]{5,}<\/title>/, rel(f));
    assert.match(src, /class="skip-link"/, rel(f));
    assert.match(src, /<main id="main"/, rel(f));
    assert.match(src, /<footer[\s\S]*href="resources\.html"[\s\S]*href="demo\.html"[\s\S]*https:\/\/github\.com\/ranay2026\/GroupTrip/, `footer links in ${rel(f)}`);
    assert.match(src, /aria-live="polite"/, `live region in ${rel(f)}`);
    assert.match(src, /<script src="vendor\/supabase\.js"><\/script>/, rel(f));
  }
});

test('vendor/supabase.js is the pinned 2.120.0 UMD build, byte for byte (when node_modules has it)', async () => {
  const { existsSync } = await import('node:fs');
  const nm = new URL('../../node_modules/@supabase/supabase-js/', import.meta.url).pathname;
  if (!existsSync(join(nm, 'package.json'))) return;
  const pkg = JSON.parse(readFileSync(join(nm, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '2.120.0');
  assert.ok(readFileSync(join(nm, 'dist/umd/supabase.js')).equals(readFileSync(join(PUBLIC, 'vendor/supabase.js'))));
});

test('CSS honours reduced motion and has visible focus styles', () => {
  const css = readFileSync(join(PUBLIC, 'css/main.css'), 'utf8');
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /:focus-visible/);
  assert.ok(!/outline:\s*none/.test(css.replace(/\[tabindex="-1"\]:focus \{[^}]*\}/, '')), 'no bare outline: none');
});

test('exact copy: ceiling privacy tag, disclosure source, "not a forecast"', () => {
  const prefs = readFileSync(join(PUBLIC, 'js/views/preferences.js'), 'utf8');
  assert.ok(prefs.includes('Only you and the trip agents can see this.'));
  const money = readFileSync(join(PUBLIC, 'js/lib/money.js'), 'utf8');
  assert.ok(money.includes('Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.'));
  const weather = readFileSync(join(PUBLIC, 'js/components/weather-card.js'), 'utf8');
  assert.ok(weather.includes('Not a forecast.') && weather.includes('Weather data by Open-Meteo.com'));
  for (const f of js) assert.ok(!/forecast for your trip/i.test(readFileSync(f, 'utf8')), rel(f));
});

test('N9: ceiling form carries the small-group inference note', () => {
  const prefs = readFileSync(join(PUBLIC, 'js/views/preferences.js'), 'utf8');
  assert.ok(prefs.includes('In small groups, others may be able to guess roughly whether an option fits your budget from what gets filtered out.'));
  assert.ok(prefs.includes('Only you and the trip agents can see this.'));
});

test('N14: invite code never goes into a query string or emailRedirectTo', () => {
  const auth = readFileSync(join(PUBLIC, 'js/auth.js'), 'utf8');
  assert.match(auth, /redactInvite\(safeNext\(returnHash\)\)/);
  assert.match(auth, /const next = redactInvite\(safeNext\(hash\)\)/);
  assert.match(auth, /clearPendingInvite/);
  const joinSrc = readFileSync(join(PUBLIC, 'js/views/join.js'), 'utf8');
  assert.match(joinSrc, /peekPendingInvite/);
});
