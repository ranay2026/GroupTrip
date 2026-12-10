import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../../netlify/lib/agents/schemas.mjs';
import { TASKS, prepareCall, resolveChatTask, parseAgentKey, schemaFor, systemPromptFor, validateTaskOutput } from '../../netlify/lib/agents/tasks.mjs';
import { SHARED_RULES } from '../../prompts/shared-rules.mjs';

function walkSchema(schema, path, visit) {
  visit(schema, path);
  if (schema.properties) for (const [k, v] of Object.entries(schema.properties)) walkSchema(v, `${path}.${k}`, visit);
  if (schema.items) walkSchema(schema.items, `${path}[]`, visit);
}

const ALL_SCHEMAS = {
  advocate_argue: S.ADVOCATE_ARGUE_SCHEMA,
  facilitator_shapes: S.FACILITATOR_SHAPES_SCHEMA,
  advocate_score: S.advocateScoreSchema(['A', 'C']),
  facilitator_table: S.facilitatorTableSchema(['T2']),
  facilitator_table_empty: S.facilitatorTableSchema([]),
  researcher_why: S.RESEARCHER_WHY_SCHEMA,
  chat: S.CHAT_REPLY_SCHEMA,
};

test('schemas use only the keywords structured outputs accept (§7.1)', () => {
  for (const [name, schema] of Object.entries(ALL_SCHEMAS)) {
    walkSchema(schema, name, (node, path) => {
      for (const k of Object.keys(node)) assert.ok(S.ALLOWED_SCHEMA_KEYWORDS.has(k), `${path} uses ${k}`);
    });
  }
});

test('every object schema is closed and requires every property', () => {
  for (const [name, schema] of Object.entries(ALL_SCHEMAS)) {
    walkSchema(schema, name, (node, path) => {
      if (node.type !== 'object') return;
      assert.equal(node.additionalProperties, false, `${path} not closed`);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort(), `${path} required`);
    });
  }
});

test('schema top-level keys match the §7 contract shapes', () => {
  assert.deepEqual(Object.keys(S.ADVOCATE_ARGUE_SCHEMA.properties), ['priorities', 'dealbreakers', 'argument']);
  assert.deepEqual(Object.keys(S.FACILITATOR_SHAPES_SCHEMA.properties.shapes.items.properties),
    ['title', 'summary', 'whoGains', 'whoGives', 'tripShape', 'window', 'lengthDays', 'budgetBand', 'vibes']);
  assert.deepEqual(Object.keys(S.ADVOCATE_SCORE_SCHEMA.properties.scores.items.properties), ['option', 'score', 'reasons', 'hardLimitViolations']);
  assert.deepEqual(Object.keys(S.FACILITATOR_TABLE_SCHEMA.properties), ['recommendationText', 'compromises']);
  assert.deepEqual(Object.keys(S.RESEARCHER_WHY_SCHEMA.properties.items.items.properties), ['decision', 'why']);
  assert.deepEqual(Object.keys(S.CHAT_REPLY_SCHEMA.properties), ['reply']);
  assert.deepEqual(S.advocateScoreSchema(['A', 'C']).properties.scores.items.properties.option.enum, ['A', 'C']);
  assert.deepEqual(S.facilitatorTableSchema(['T2', 'T3']).properties.compromises.items.properties.traveler.enum, ['T2', 'T3']);
});

test('enums match public/js/lib/constants.js when it exists', async (t) => {
  const path = fileURLToPath(new URL('../../public/js/lib/constants.js', import.meta.url));
  if (!existsSync(path)) { t.skip('constants.js not written yet'); return; }
  const C = await import(path);
  if (C.VIBES) assert.deepEqual(S.VIBES, C.VIBES);
  if (C.TRIP_SHAPES) assert.deepEqual(S.TRIP_SHAPES, C.TRIP_SHAPES);
  if (C.BUDGET_BANDS) assert.deepEqual(S.BUDGET_BAND_CODES, C.BUDGET_BANDS.map((b) => b.code));
  if (C.AGENT_MODELS) for (const m of Object.values(C.AGENT_MODELS)) assert.match(m, /^claude-(sonnet|haiku)-5-5$/, 'no Opus inside the app');
});

test('task table matches the §7.1 effort / max_tokens / ceilings table', () => {
  const expected = {
    advocate_argue: ['low', 3000, 'facts'],
    facilitator_shapes: ['medium', 5000, 'none'],
    advocate_score: ['low', 3000, 'facts'],
    facilitator_table: ['medium', 4000, 'none'],
    researcher_why: ['low', 2500, 'none'],
    chat_own_advocate: ['low', 2000, 'own'],
    chat: ['low', 2000, 'none'],
    panel_reply: ['low', 1500, 'none'],
    panel_summary: ['low', 2000, 'none'],
    demo_chat: ['low', 1000, 'none'],
  };
  assert.deepEqual(Object.keys(TASKS).sort(), Object.keys(expected).sort());
  for (const [task, [effort, maxTokens, ceilings]] of Object.entries(expected)) {
    assert.equal(TASKS[task].effort, effort, task);
    assert.equal(TASKS[task].maxTokens, maxTokens, task);
    assert.equal(TASKS[task].ceilings, ceilings, task);
  }
});

test('prepareCall returns exactly what callClaudeJson needs, with no thinking settings', () => {
  const call = prepareCall('advocate_score', { user: '<trip_context>\n{}\n</trip_context>', schemaOpts: { labels: ['A', 'B'] } });
  assert.deepEqual(Object.keys(call).sort(), ['effort', 'maxTokens', 'model', 'schema', 'system', 'task', 'user']);
  assert.equal(call.effort, 'low');
  assert.equal(call.model, 'claude-sonnet-5-5');
  assert.ok(call.system.endsWith(SHARED_RULES));
  assert.doesNotMatch(JSON.stringify(call), /budget_tokens|"disabled"|tool_choice|temperature|thinking/);
});

test('per-key tasks need an agent kind; panel replies only from advocates, researcher, logistics, devil\'s advocate', () => {
  assert.throws(() => prepareCall('chat', { user: 'x' }), /agentKind/);
  assert.ok(prepareCall('chat', { agentKind: 'weather_scout', user: 'x' }).system.includes('Weather Scout'));
  assert.ok(prepareCall('panel_reply', { agentKind: 'researcher', user: 'x' }));
  assert.throws(() => prepareCall('panel_reply', { agentKind: 'budget_keeper', user: 'x' }));
  assert.match(prepareCall('demo_chat', { agentKind: 'facilitator', user: 'x' }).system, /Demo mode/);
  assert.throws(() => prepareCall('nope', { user: 'x' }), /unknown task/);
});

test('only chatting with your own advocate resolves to the ceiling-allowed task', () => {
  assert.equal(resolveChatTask({ agentKey: 'advocate:m1', viewerMemberId: 'm1' }), 'chat_own_advocate');
  assert.equal(resolveChatTask({ agentKey: 'advocate:m2', viewerMemberId: 'm1' }), 'chat');
  assert.equal(resolveChatTask({ agentKey: 'facilitator', viewerMemberId: 'm1' }), 'chat');
  assert.throws(() => resolveChatTask({ agentKey: 'advocate', viewerMemberId: 'm1' }));
  assert.equal(parseAgentKey('admin'), null);
  assert.equal(parseAgentKey('advocate:'), null);
});

test('schemaFor and validateTaskOutput dispatch by task', () => {
  assert.equal(schemaFor('chat'), S.CHAT_REPLY_SCHEMA);
  assert.equal(validateTaskOutput('chat', { reply: 'Hi' }).ok, true);
  assert.equal(validateTaskOutput('nope', {}).ok, false);
  assert.ok(systemPromptFor('panel_summary').includes('whole-panel summary'));
});
