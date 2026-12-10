import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, matchRoute, tripHref, safeNext, redactInvite, inviteFromHash, isDefiniteJoinRefusal } from '../../public/js/lib/route-match.js';
import { safeUrl } from '../../public/js/lib/dom.js';
import { RESOURCES, groupResources } from '../../public/js/lib/resources.js';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_MODELS } from '../../public/js/lib/constants.js';
import { agentCards, chatPrivacyNote, modelRows } from '../../public/js/lib/agents-info.js';

test('matchRoute extracts params and rejects other shapes', () => {
  assert.deepEqual(matchRoute('/trip/:id/board/:decisionId', '#/trip/t1/board/d9'), { id: 't1', decisionId: 'd9' });
  assert.equal(matchRoute('/trip/:id', '#/trip/t1/board'), null);
  assert.deepEqual(matchRoute('/', '#/'), {});
  assert.deepEqual(matchRoute('/join/:code', '#/join/ABCD-EFGH'), { code: 'ABCD-EFGH' });
  assert.equal(parseHash('#/a/b?x=1&y=two').query.y, 'two');
});

test('tripHref builds app and demo links', () => {
  assert.equal(tripHref(false, 't1', 'board'), '#/trip/t1/board');
  assert.equal(tripHref(false, 't1'), '#/trip/t1');
  assert.equal(tripHref(true, 'ignored', 'board', 'd1'), '#/board/d1');
  assert.equal(tripHref(true, 'ignored'), '#/');
});

test('safeNext only allows hash routes (no open redirects)', () => {
  assert.equal(safeNext('#/join/ABCD-EFGH'), '#/join/ABCD-EFGH');
  assert.equal(safeNext('https://evil.example.com'), null);
  assert.equal(safeNext('//evil.example.com'), null);
  assert.equal(safeNext('#/x"onload=1'), null);
  assert.equal(safeNext(undefined), null);
});

test('safeUrl allows https only', () => {
  assert.equal(safeUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeUrl('http://example.com'), null);
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('https://'), null);
  assert.equal(safeUrl('  HTTPS://example.com  '), 'https://example.com/');
  assert.equal(safeUrl(42), null);
});

test('resources: https only, unique, grouped, no secrets, required sources present', () => {
  const urls = RESOURCES.map((r) => r.url);
  assert.equal(new Set(urls).size, urls.length, 'no duplicate links');
  for (const r of RESOURCES) {
    assert.ok(safeUrl(r.url), `well-formed https: ${r.url}`);
    assert.ok(r.title && !/click here/i.test(r.title), 'meaningful link text');
    assert.ok(!/[?&](key|token|apikey|secret|password)=|@|sb_(secret|publishable)/i.test(r.url), 'no credentials in URLs');
  }
  const need = [
    'https://github.com/ranay2026/GroupTrip',
    'https://claude.ai/artifact/NTCut33EUofio3qY7ZNCXQ',
    'https://open-meteo.com/en/docs/historical-weather-api',
    'https://open-meteo.com/en/docs/geocoding-api',
    'https://open-meteo.com/en/terms',
    'https://frankfurter.dev/',
    'https://code.claude.com/docs/en/sub-agents',
    'https://code.claude.com/docs/en/skills',
  ];
  for (const u of need) assert.ok(urls.includes(u), `missing ${u}`);
  const groups = groupResources().map((g) => g.group);
  for (const g of ['Weather', 'Currency', 'Login and data', 'Hosting and functions', 'AI']) assert.ok(groups.includes(g));
});

test('agent cards: spec display names, own advocate first, per-agent models, ceiling text private', () => {
  const members = [{ id: 'm1', display_name: 'Test Traveler A' }, { id: 'm2', display_name: 'Test Traveler B' }];
  const models = { facilitator: 'claude-sonnet-5-5', advocate: 'claude-sonnet-5-5', researcher: 'claude-sonnet-5-5',
    logistics: 'claude-sonnet-5-5', devils_advocate: 'claude-sonnet-5-5', budget_keeper: 'claude-haiku-5-5', weather_scout: 'claude-haiku-5-5' };
  const cards = agentCards(members, 'm2', models);
  assert.equal(cards[0].name, 'Remy, your advocate');
  assert.match(cards[0].sees, /Other travelers never see it/);
  assert.equal(cards[1].name, "Remy, Test Traveler A's advocate");
  assert.match(cards[1].sees, /never shows anyone's budget ceiling/);
  assert.deepEqual(cards.slice(-6).map((c) => c.name), ['Maya, the Facilitator', 'Nell, the Researcher', 'Otto, Logistics',
    "Quinn, the Devil's Advocate", 'Skye, the Weather Scout', 'Penny, the Budget Keeper']);
  const byKey = Object.fromEntries(cards.map((c) => [c.key, c.model]));
  assert.equal(byKey.facilitator, 'claude-sonnet-5-5');
  assert.equal(byKey.weather_scout, 'claude-haiku-5-5');
  assert.equal(byKey.budget_keeper, 'claude-haiku-5-5');
  assert.equal(byKey.logistics, 'claude-sonnet-5-5');
  assert.equal(byKey.devils_advocate, 'claude-sonnet-5-5');
  assert.ok(cards.every((c) => c.model && !/opus/.test(c.model)));
  assert.equal(agentCards(members, null).filter((c) => c.own).length, 0);
  assert.equal(agentCards(members, null).find((c) => c.key === 'weather_scout').model, AGENT_MODELS.weather_scout, 'falls back to AGENT_MODELS');
  assert.equal(agentCards(members, null, {}).find((c) => c.key === 'budget_keeper').model, AGENT_MODELS.budget_keeper);
  assert.match(chatPrivacyNote(cards[1]), /won't share anyone's budget ceiling/);
});

test('modelRows lists every agent once with its own model', () => {
  const rows = modelRows();
  assert.equal(rows.length, 7);
  assert.equal(rows.find((r) => r.kind === 'budget_keeper').model, 'claude-haiku-5-5');
  assert.equal(rows.find((r) => r.kind === 'facilitator').model, 'claude-sonnet-5-5');
});

test('no Opus model id anywhere in public/', () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const root = fileURLToPath(new URL('../../public', import.meta.url));
  for (const f of walk(root).filter((x) => /\.(js|html|css|json)$/.test(x))) {
    assert.ok(!/claude-opus/i.test(readFileSync(f, 'utf8')), `${f} mentions claude-opus`);
  }
});

test('N14: invite codes are redacted from URLs that servers see', () => {
  assert.equal(redactInvite('#/join/ABCD-EFGH'), '#/join');
  assert.equal(redactInvite('#/trips'), '#/trips');
  assert.equal(inviteFromHash('#/join/ABCD-EFGH'), 'ABCD-EFGH');
  assert.equal(inviteFromHash('#/join'), null);
  assert.equal(inviteFromHash('#/trip/abc'), null);
});

test('OBS-6: stored invite is kept on network/5xx/429/401 and dropped on definite refusals', () => {
  for (const status of [0, 500, 503, 429, 401, 408]) assert.equal(isDefiniteJoinRefusal({ status }), false, String(status));
  for (const status of [400, 403, 404, 409, 422]) assert.equal(isDefiniteJoinRefusal({ status }), true, String(status));
  assert.equal(isDefiniteJoinRefusal(new Error('x')), false);
});
