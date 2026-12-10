// Front-end smoke check. NOT part of `node --test` (needs a browser). Run: node tests/e2e/frontend-smoke.mjs
// Serves public/ on a local port, stubs /api/* and the Supabase REST host, loads every page in Chromium,
// and asserts: no console errors, key text present, privacy and read-only rules hold.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, extname } from 'node:path';
import { tables, privateTables, T, PT, PT2, PT3, PT4, ME_USER, ids } from './frontend-fixtures.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PUBLIC = new URL('../../public/', import.meta.url).pathname;
const SB = 'https://stub.supabase.co';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures += 1;
};

const apiCalls = [];
const apiLog = []; // { path, name, body }
let demoChatCount = 0;
// Stubbed answers for /api/trip and /api/agent, by action or task name. A function may throw by returning { __status }.
const apiStub = {
  compare_start: () => ({ ok: true, remainingOptionIds: ['x'], filteredOptionIds: [], scoringMemberIds: ['00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a2'] }),
  advocate_score: (b) => ({ memberId: b.memberId, done: true }),
  facilitator_table: () => ({ status: 'voting', output: {} }),
  advocate_argue: (b) => ({ memberId: b.memberId, output: {} }),
  panel_start: () => ({ panelId: 'p-1', steps: [
    { index: 0, agentKey: 'advocate:00000000-0000-4000-8000-0000000001a1', label: 'Remy, your advocate', kind: 'reply' },
    { index: 1, agentKey: 'advocate:00000000-0000-4000-8000-0000000001a2', label: 'Remy, Test Traveler B\'s advocate', kind: 'reply' },
    { index: 2, agentKey: 'researcher', label: 'Nell, the Researcher', kind: 'reply' },
    { index: 3, agentKey: 'logistics', label: 'Otto, Logistics', kind: 'reply' },
    { index: 4, agentKey: 'devils_advocate', label: "Quinn, the Devil's Advocate", kind: 'reply' },
    { index: 5, agentKey: 'facilitator', label: 'Maya, the Facilitator (last)', kind: 'summary' } ] }),
  panel_reply: (b) => (b.agentKey === 'researcher' ? { __status: 502 } : { agentKey: b.agentKey, status: 'done', reply: `Reply from ${b.agentKey}` }),
  panel_summary: () => ({ agentKey: 'facilitator', status: 'done', reply: 'Panel summary text', answered: 2, missing: ['researcher'] }),
  setup_decisions: () => ({ ok: true, decisions: [], datesOutsideWindow: false }),
  researcher_why: () => ({ __status: 502 }),
  add_option: () => ({ ok: true, optionId: 'n', label: 'C' }),
};

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/config') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ supabaseUrl: SB, supabasePublishableKey: 'stub-publishable-key', models: { facilitator: 'claude-sonnet-5-5', advocate: 'claude-sonnet-5-5', researcher: 'claude-sonnet-5-5', logistics: 'claude-sonnet-5-5', devils_advocate: 'claude-sonnet-5-5', budget_keeper: 'claude-haiku-5-5', weather_scout: 'claude-haiku-5-5' }, demoTripId: T, repoUrl: 'https://github.com/ranay2026/GroupTrip' }));
  }
  if (url.pathname === '/api/demo-chat') {
    apiCalls.push(`${req.method} ${url.pathname}`);
    demoChatCount += 1;
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ reply: 'Sample facilitator reply.', canned: false, reason: null, remainingToday: 5 - demoChatCount, perVisitorLimit: 5 }));
  }
  if (url.pathname.startsWith('/api/')) {
    apiCalls.push(`${req.method} ${url.pathname}`);
    res.setHeader('content-type', 'application/json');
    let raw = '';
    req.on('data', (c) => { raw += c; });
    return req.on('end', () => {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
      const name = body.task || body.action || '';
      if (url.pathname === '/api/fx') return res.end(JSON.stringify({ base: 'USD', rateDate: '2026-12-09', rates: { EUR: 0.9312 }, supported: ['EUR', 'GBP', 'JPY'], unsupported: [], stale: false }));
      apiLog.push({ path: url.pathname, name, body, auth: req.headers.authorization || '' });
      const fn = apiStub[name];
      const out = fn ? fn(body) : { ok: true };
      if (out.__status) { res.statusCode = out.__status; return res.end(JSON.stringify({ error: { code: 'agent_invalid_output', message: 'Stub failure.' } })); }
      return res.end(JSON.stringify(out));
    });
  }
  const file = join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(PUBLIC) || !existsSync(file)) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('content-type', MIME[extname(file)] || 'application/octet-stream');
  return res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

function applyFilters(rows, params) {
  let out = rows;
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'or', 'offset'].includes(k)) continue;
    if (v.startsWith('eq.')) out = out.filter((r) => String(r[k]) === v.slice(3));
    else if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(','); out = out.filter((r) => set.includes(String(r[k]))); }
    else if (v === 'is.null') out = out.filter((r) => r[k] === null || r[k] === undefined);
  }
  return out;
}

async function stubSupabase(context, data) {
  await context.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const m = url.pathname.match(/^\/rest\/v1\/(.+)$/);
    if (!m) return route.fulfill({ status: 404, headers: cors, body: '{}' });
    if (m[1] === 'rpc/trip_tallies') {
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ membersActive: 3, charterVoters: 3, decision: null }) });
    }
    const rows = applyFilters(data[m[1]] || [], url.searchParams);
    if (req.method() === 'GET') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(rows) });
    return route.fulfill({ status: 201, headers: cors, body: '[]' });
  });
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });

async function newPage(data, { signedIn = false } = {}) {
  const context = await browser.newContext({ locale: 'en-US' });
  if (signedIn) {
    await context.addInitScript(({ user }) => {
      const session = {
        access_token: 'stub.access.token', refresh_token: 'stub-refresh', token_type: 'bearer',
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: user, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
      };
      localStorage.setItem('sb-stub-auth-token', JSON.stringify(session));
    }, { user: ME_USER });
  }
  await stubSupabase(context, data);
  const page = await context.newPage();
  const problems = [];
  // A stubbed 502 (a deliberately failing agent step) is logged by the browser as a console error. That is expected.
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 502/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
  return { page, problems, context };
}

const text = async (page) => (await page.locator('body').innerText());

async function visit(page, path, waitFor) {
  await page.goto(`${base}${path}`);
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 8000 });
}

// ---------- index ----------
{
  const { page, problems, context } = await newPage(tables);
  await visit(page, '/index.html', '#signin-h');
  const t = await text(page);
  check(t.includes('Plan a trip your whole group can agree on'), 'index: heading');
  check(t.includes('Send magic link') || (await page.locator('#send-btn').count()) === 1, 'index: sign-in form');
  await page.fill('#email', 'not-an-email');
  await page.click('#send-btn');
  check((await text(page)).includes('Enter a valid email address, like name@example.com.'), 'index: invalid email message, no request');
  for (const l of ['Resources', 'Demo', 'GitHub (source code)']) check((await page.locator('footer a', { hasText: l }).count()) >= 1, `footer link: ${l}`);
  check((await page.locator('[style]').count()) === 0, 'index: no inline style attributes');
  check(problems.length === 0, `index: no console errors ${problems.join(' | ')}`);
  await context.close();
}

// ---------- resources ----------
{
  const { page, problems, context } = await newPage(tables);
  await visit(page, '/resources.html', '#resources-root h2');
  const t = await text(page);
  check(t.includes('typical, not a guarantee') && t.includes('historical, not a forecast'), 'resources: caveats');
  const hrefs = await page.$$eval('#resources-root a', (as) => as.map((a) => a.href));
  check(hrefs.length > 20 && hrefs.every((h) => h.startsWith('https://')), `resources: ${hrefs.length} https links`);
  check(hrefs.includes('https://github.com/ranay2026/GroupTrip') && hrefs.includes('https://claude.ai/artifact/NTCut33EUofio3qY7ZNCXQ'), 'resources: repo and guide links');
  check(t.includes('Maya, the Facilitator: claude-sonnet-5-5') && t.includes('Penny, the Budget Keeper: claude-haiku-5-5') && t.includes('Skye, the Weather Scout: claude-haiku-5-5') && !t.includes('claude-opus'), 'resources: per-agent models from /api/config');
  check(problems.length === 0, `resources: no console errors ${problems.join(' | ')}`);
  await context.close();
}

// ---------- demo ----------
{
  const { page, problems, context } = await newPage(tables);
  await visit(page, '/demo.html#/', 'h1#page-title');
  let t = await text(page);
  check(t.includes('Demo trip with sample travelers'), 'demo: banner');
  check(t.includes('Demo: Seaside week (sample)'), 'demo: trip name');
  check((await page.locator('[aria-label="Demo notice"]').count()) === 1, 'demo: banner is a labelled region');
  check((await page.locator('button:has-text("Remove"), button:has-text("Regenerate")').count()) === 0, 'demo overview: no write controls in the DOM');

  await visit(page, '/demo.html#/preferences', 'h1#page-title');
  t = await text(page);
  check(t.includes('Hidden from other travelers'), 'demo preferences: ceiling hidden');
  check((await page.locator('#f-ceiling, input[name="ceiling"]').count()) === 0, 'demo preferences: no ceiling input');

  await page.goto(`${base}/demo.html#/charter`);
  await page.waitForSelector('#our-charter');
  t = await text(page);
  check(t.includes('Our charter') && t.includes('Demo is read-only.'), 'demo charter: locked summary and read-only note');
  check((await page.locator('#run-advocates, #propose, #lock-btn, #commit-save').count()) === 0, 'demo charter: no run/propose/lock/commit controls');
  const full = await page.locator('main').evaluate((n) => n.textContent);
  check(full.includes('Most approved') && full.includes('Approved by: Demo Traveler A') && full.includes('Who approved which shape'), 'demo charter: vote results with names (inside the collapsed vote section)');

  await page.goto(`${base}/demo.html#/board`);
  await page.waitForSelector('#queue-h');
  t = await text(page);
  check(t.includes('Queue (priority order)') && t.includes('Rental car') && t.includes('Waiting'), 'demo board: queue');
  check((await page.locator('button:has-text("Start"), button:has-text("Skip decision")').count()) === 0, 'demo board: no start/skip controls');
  check(!/Overdue/.test(t), 'demo board: no overdue banner (sample dates)');
  check(t.includes('(sample date)'), 'demo board: sample dates labelled');

  await page.goto(`${base}/demo.html#/board/${ids.D(1)}`);
  await page.waitForSelector('#score-h');
  t = await text(page);
  check(/Converted using the .* reference rate from Frankfurter\. Your bank or card may use a slightly different rate and add fees\./.test(t), 'demo decision: exact disclosure sentence');
  check(t.includes('€800') && t.includes('≈ US$859'), 'demo decision: both currencies (€800 (≈ US$859))');
  if (process.env.SMOKE_SHOTS) {
    await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/demo-decision-desktop.png`, fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/demo-decision-mobile.png`, fullPage: true });
    await page.setViewportSize({ width: 1024, height: 800 });
  }
  check(t.includes('Typical for these dates') && t.includes('Not a forecast.') && t.includes('Weather data by Open-Meteo.com'), 'demo decision: weather card with attribution');
  check(t.includes("Over at least one traveler's budget"), 'demo decision: generic filter reason');
  check(!t.includes('4,000'), 'demo decision: filtered option shows no price or number, only the generic reason');
  check(t.includes('Vetoed by Demo Traveler B: Too many layovers for our non-negotiables.'), 'demo decision: veto reason visible after round closed');
  check(t.includes('Who compromises') && t.includes('Demo Traveler C gives way on flight times'), 'demo decision: who compromises');
  check(t.includes('Recommendation. Humans decide.') && (await page.locator('th:has-text("Recommended")').count()) >= 1, 'demo decision: recommendation label and Recommended column');
  check((await page.locator('table.score-table caption').count()) === 1 && (await page.locator('table.score-table th[scope="col"]').count()) >= 3, 'demo decision: score table caption and th scope');
  check((await page.locator('script', { hasText: 'alert' }).count()) === 0 && t.includes('Pasted <script>alert(1)</script> text'), 'demo decision: pasted text rendered as plain text');
  check((await page.locator('a[href="http://insecure.example.com"]').count()) === 0, 'demo decision: non-https link not rendered as a link');
  check((await page.locator('#add-option, #compare, #submit-vote, #close-round').count()) === 0, 'demo decision: no write controls');

  await page.goto(`${base}/demo.html#/log`);
  await page.waitForSelector('article');
  t = await text(page);
  check(t.includes("Newest first. Entries can't be edited or deleted.") && t.includes('Charter'), 'demo log: entries');
  check(/Converted using the .* reference rate from Frankfurter/.test(t), 'demo log: disclosure under converted price');

  await page.goto(`${base}/demo.html#/agents`);
  await page.waitForSelector('#agent-facilitator');
  t = await text(page);
  check(t.includes('Model: claude-sonnet-5-5') && t.includes('Model: claude-haiku-5-5') && !t.includes('claude-opus'), 'demo agents: cards with models');
  check(['Maya, the Facilitator', 'Nell, the Researcher', 'Penny, the Budget Keeper', 'Otto, Logistics', 'Skye, the Weather Scout', "Quinn, the Devil's Advocate"].every((n) => t.includes(n)), 'demo agents: display names incl. Logistics and Devil\'s Advocate');
  check((await page.locator('section:has(#agent-weather_scout)').innerText()).includes('Model: claude-haiku-5-5') && (await page.locator('section:has(#agent-facilitator)').innerText()).includes('Model: claude-sonnet-5-5'), 'demo agents: per-card models');
  check(t.includes('Whole panel is for signed-in trips.'), 'demo agents: panel disabled');
  const callsBefore = apiCalls.filter((c) => c.includes('/api/agent')).length;
  await page.click('#chat-btn-facilitator');
  await page.fill('#chat-input', 'Who gives way most?');
  await page.click('#chat-send');
  await page.waitForSelector('.msg.assistant');
  t = await text(page);
  check(t.includes('4 of 5 free demo replies left today.'), 'demo chat: remaining count from server');
  check(t.includes('Sample facilitator reply.'), 'demo chat: reply shown');
  check(apiCalls.filter((c) => c.includes('/api/agent')).length === callsBefore && !apiCalls.some((c) => c.includes('/api/trip')), 'demo: zero /api/agent and /api/trip calls');
  check((await page.locator('[style]').count()) === 0, 'demo: no inline style attributes');
  const heads = await page.$$eval('h1', (h) => h.length);
  check(heads === 1, 'demo agents: exactly one h1');
  check(problems.length === 0, `demo: no console errors ${problems.join(' | ')}`);
  await context.close();
}

// ---------- app: signed out ----------
{
  const { page, problems, context } = await newPage(privateTables);
  await page.goto(`${base}/app.html#/trips`);
  await page.waitForURL(/index\.html\?next=/, { timeout: 8000 });
  check(page.url().includes('next=%23%2Ftrips'), 'app signed out: redirected to sign-in with next');
  check((await text(page)).includes('Sign in to see your trips.'), 'app signed out: note');
  await page.goto(`${base}/app.html#/join/ABCD2345`);
  await page.waitForURL(/index\.html\?next=/, { timeout: 8000 });
  check(!page.url().includes('ABCD2345') && page.url().includes('next=%23%2Fjoin'), 'N14: invite code not in the sign-in query string');
  check(await page.evaluate(() => (sessionStorage.getItem('gt.pendingInvite') || '').includes('ABCD2345')), 'N14: code kept in storage for after sign-in');
  check(problems.length === 0, `app signed out: no console errors ${problems.join(' | ')}`);
  await context.close();
}

// ---------- app: signed in ----------
{
  const { page, problems, context } = await newPage(privateTables, { signedIn: true });
  await page.goto(`${base}/app.html#/trips`);
  await page.waitForSelector('h1#page-title');
  let t = await text(page);
  check(t.includes('My trips') && t.includes('Test Trip'), 'app trips: list');
  check(!t.includes('Demo: Seaside'), 'app trips: demo trip not listed');

  await page.goto(`${base}/app.html#/trip/${PT}`);
  await page.waitForSelector('#next-h');
  t = await text(page);
  check(t.includes('Fill in your preferences') || t.includes('Your next step'), 'app overview: next step');
  check(t.includes('ABCD-EFGH') === false && t.includes('ABCD-2345'), 'app overview: invite code shown as XXXX-XXXX');
  check(!/1,?500/.test(t), 'app overview: no ceiling number anywhere');
  check((await page.locator('button:has-text("Remove")').count()) === 1, 'app overview: organizer can remove the other traveler only');

  await page.goto(`${base}/app.html#/trip/${PT}/preferences`);
  await page.waitForSelector('#f-ceiling');
  t = await text(page);
  check(t.includes('Only you and the trip agents can see this.'), 'preferences: exact privacy tag');
  check(t.includes('others may be able to guess roughly whether an option fits your budget'), 'preferences: N9 small-group note');
  check((await page.inputValue('#f-ceiling')) === '1500', 'preferences: own ceiling loaded for its owner');
  await page.fill('#f-ceiling', '12x');
  await page.click('#save-btn');
  await page.waitForSelector('#error-summary');
  t = await text(page);
  check(t.includes('Fix ') && t.includes('things to save:') && t.includes('Budget ceiling must be a whole number above 0.') && t.includes('Choose a trip shape.'), 'preferences: error summary lists the bad fields');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'error-summary'), 'preferences: focus moves to the error summary');
  check(!(await page.title()).includes('1500') && !page.url().includes('1500'), 'preferences: ceiling not in title or URL');
  check(await page.evaluate(() => !JSON.stringify({ ...localStorage }).includes('1500') && !JSON.stringify({ ...sessionStorage }).includes('1500')), 'preferences: ceiling not in web storage');

  await page.goto(`${base}/app.html#/trip/${PT}/charter`);
  await page.waitForSelector('#adv-h');
  t = await text(page);
  check(t.includes("Advocates argue for each traveler. They never reveal anyone's budget ceiling."), 'charter: advocates note');
  check(t.includes('At least 2 travelers need to finish their preferences first.'), 'charter: needs-2 guard');

  await page.goto(`${base}/app.html#/trip/${PT}/board`);
  await page.waitForSelector('h1');
  check((await text(page)).includes('The board opens when the charter is locked.'), 'board: not locked message');

  await page.goto(`${base}/app.html#/trip/${PT}/agents`);
  await page.waitForSelector('#agent-facilitator');
  t = await text(page);
  check(t.includes('Remy, your advocate') && t.includes("Remy, Test Traveler B's advocate"), 'agents: own and other advocates');
  check(t.includes('Your answers and your private budget ceiling. Other travelers never see it.'), 'agents: own advocate can-see text');
  check(t.includes('AI agents can make mistakes. People decide.'), 'agents: note');
  await page.click('#mode-panel');
  check((await page.locator('#ask-panel').count()) === 1, 'agents: whole panel form');

  // ---- route change moves focus to the h1; confirm dialog: Escape cancels, confirm sends, focus returns ----
  await page.goto(`${base}/app.html#/trip/${PT}`);
  await page.waitForSelector('#regen');
  check(await page.evaluate(() => document.activeElement && document.activeElement.tagName === 'H1'), 'a11y: focus moves to the page heading after the view loads');
  apiLog.length = 0;
  await page.click('#regen');
  await page.waitForSelector('dialog[open] h2');
  check((await page.locator('dialog[open] h2').innerText()) === 'Make a new invite?', 'dialog: regenerate confirm title');
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog', { state: 'detached' });
  check(!apiLog.some((c) => c.name === 'regenerate_invite') && await page.evaluate(() => document.activeElement && document.activeElement.id === 'regen'), 'dialog: Escape cancels, nothing sent, focus returns to the button');
  await page.click('#regen');
  await page.click('dialog button:has-text("Make new invite")');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('New invite ready'), null, { timeout: 8000 });
  check(apiLog.some((c) => c.name === 'regenerate_invite' && c.body.tripId === PT), 'dialog: confirm sends regenerate_invite');

  // ---- charter: run advocates (client-driven, one request per advocate, in join order) ----
  await page.goto(`${base}/app.html#/trip/${PT4}/charter`);
  await page.waitForSelector('#run-advocates:not([disabled])');
  apiLog.length = 0;
  await page.click('#run-advocates');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('2 of 2 advocates done'), null, { timeout: 8000 });
  const adv = apiLog.filter((c) => c.name === 'advocate_argue');
  check(adv.length === 2 && adv[0].body.memberId === ids.M(1) && adv[1].body.memberId === ids.M(2), 'charter run: advocate_argue once per member, in join order');
  check(adv.every((c) => c.auth === 'Bearer stub.access.token' && c.body.tripId === PT4), 'charter run: Authorization Bearer header and tripId sent');

  // ---- whole panel: advocates, researcher, facilitator last; a failed reply does not stop the run ----
  await page.goto(`${base}/app.html#/trip/${PT4}/agents`);
  await page.waitForSelector('#mode-panel');
  await page.click('#mode-panel');
  await page.fill('#panel-q', 'Where should we go?');
  apiLog.length = 0;
  await page.click('#ask-panel');
  await page.waitForSelector('text=Summary from the facilitator', { timeout: 8000 });
  const seq = apiLog.filter((c) => c.path === '/api/agent').map((c) => c.name === 'panel_reply' ? `reply:${c.body.agentKey.replace(/.*0000000001/, '')}` : c.name);
  check(JSON.stringify(seq) === JSON.stringify(['panel_start', 'reply:a1', 'reply:a2', 'reply:researcher', 'reply:logistics', 'reply:devils_advocate', 'panel_summary']), `panel: sequence is start, replies in order, summary last (${seq.join(' > ')})`);
  t = await text(page);
  check(t.includes('No answer') && t.includes('Panel summary text') && t.includes('Saved for you only.'), 'panel: failed reply shows "No answer", summary still arrives');

  // ---- board setup (organizer) incl. the outside-window warning ----
  await page.goto(`${base}/app.html#/trip/${PT3}/board`);
  await page.waitForSelector('#setup-btn');
  await page.fill('#trip-start', '2099-09-10');
  await page.fill('#trip-end', '2099-09-17');
  await page.click('#setup-btn');
  await page.waitForSelector('#outside-warning:not([hidden])');
  check((await text(page)).includes('These dates are outside the time-of-year window the group chose. You can still save.'), 'board setup: outside-window warning');
  apiLog.length = 0;
  await page.click('#save-anyway');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Decisions are ready'), null, { timeout: 8000 });
  const setup = apiLog.filter((c) => ['setup_decisions', 'researcher_why'].includes(c.name));
  check(setup.length === 2 && setup[0].name === 'setup_decisions' && setup[1].name === 'researcher_why' && setup[0].body.types[0] === 'international_flight', 'board setup: setup_decisions then researcher_why (its failure is ignored)');

  // ---- decision: prices, add option, compare run ----
  await page.goto(`${base}/app.html#/trip/${PT2}/board`);
  await page.waitForSelector('#cur-h');
  check((await page.locator('button:has-text("Start")').count()) === 0, 'board: no Start while a decision is active');
  await page.goto(`${base}/app.html#/trip/${PT2}/board/${ids.D9}`);
  await page.waitForSelector('#add-option');
  t = await text(page);
  check(/€800 \(≈ US\$859\)/.test(t) && /Converted using the December 9, 2026 reference rate from Frankfurter\. Your bank or card may use a slightly different rate and add fees\./.test(t), 'decision: live-rate price "€800 (≈ US$859)" with the exact disclosure under it');
  check((await page.locator('.price-block .disclosure').count()) === 1, 'decision: disclosure only under the converted price, not the USD one');
  await page.click('#add-option');
  await page.waitForSelector('#opt-title');
  check((await page.locator('#opt-currency option[value="EUR"]').count()) === 1 && (await page.locator('#opt-currency option[value="OTHER"]').count()) === 1, 'add option: supported currencies plus "Other"');
  await page.fill('#opt-title', 'Option three');
  await page.fill('#opt-amount', '12.345');
  await page.click('dialog button[type="submit"]');
  check((await page.locator('#opt-error').innerText()).includes('Enter an amount above 0 with up to 2 decimals.'), 'add option: amount validation message');
  await page.fill('#opt-amount', '650');
  apiLog.length = 0;
  await page.click('dialog button[type="submit"]');
  await page.waitForSelector('dialog', { state: 'detached' });
  const add = apiLog.find((c) => c.name === 'add_option');
  check(add && add.body.priceAmount === 650 && add.body.priceCurrency === 'USD' && add.body.priceBasis === 'per_person' && add.body.decisionId === ids.D9, 'add option: request body');
  check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'add-option'), 'add option: focus returns to the opener');
  apiLog.length = 0;
  await page.click('#compare');
  await page.waitForFunction(() => document.body.innerText.includes('Checking limits') || document.body.innerText.includes('Facilitator: building'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('#cmp-h') || document.getElementById('status').textContent.includes('score table is ready'), null, { timeout: 8000 });
  const cmp = apiLog.filter((c) => ['compare_start', 'advocate_score', 'facilitator_table'].includes(c.name)).map((c) => c.name);
  check(JSON.stringify(cmp) === JSON.stringify(['compare_start', 'advocate_score', 'advocate_score', 'facilitator_table']), `compare: compare_start, one advocate_score per scoring member, then facilitator_table (${cmp.join(' > ')})`);

  // ---- 320 px: no horizontal page scroll; stacked score cards replace the wide table ----
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of [`/app.html#/trip/${PT}`, `/app.html#/trip/${PT}/preferences`, `/app.html#/trip/${PT2}/board/${ids.D9}`, `/app.html#/trip/${PT4}/agents`]) {
    await page.goto(`${base}${path}`);
    await page.waitForSelector('h1');
    await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(over <= 0, `320px: no horizontal page scroll on ${path.replace(/[0-9a-f-]{36}/g, '{id}')} (overflow ${over}px)`);
  }
  await page.setViewportSize({ width: 1024, height: 800 });

  await page.goto(`${base}/app.html#/trip/00000000-0000-4000-8000-0000000000ff`);
  await page.waitForSelector('[role="alert"]');
  check((await text(page)).includes("We can't find that trip."), 'app: unknown trip shows the not-found text');
  check(problems.length === 0, `app signed in: no console errors ${problems.join(' | ')}`);
  await context.close();
}

await browser.close();
server.close();
console.log(failures === 0 ? '\nALL SMOKE CHECKS PASSED' : `\n${failures} SMOKE CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
