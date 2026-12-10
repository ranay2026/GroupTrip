import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConfigHandler } from '../../netlify/lib/handlers/config.mjs';
import { createHarness } from '../helpers/fake-repo.mjs';
import { get, call, makeRequest } from '../helpers/request.mjs';
import { assertNoSecrets } from '../helpers/assert-privacy.mjs';
import { AGENT_MODELS, DEMO_TRIP_ID, REPO_URL } from '../../public/js/lib/constants.js';

const SERVICE = 'service-role-secret-value-for-test';
const ANTHROPIC = 'anthropic-secret-value-for-test';
const env = { SUPABASE_URL: 'https://example-project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_testkey',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE, ANTHROPIC_API_KEY: ANTHROPIC, DEMO_SALT: 'x'.repeat(40) };

test('config returns only the allow-list, with the shared constants, and never a secret', async () => {
  const h = createHarness();
  const handler = createConfigHandler(h.deps({ env }));
  const res = await get(handler, '/api/config', null);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['demoTripId', 'models', 'repoUrl', 'supabasePublishableKey', 'supabaseUrl']);
  assert.deepEqual(res.body.models, AGENT_MODELS);
  assert.ok(!('model' in res.body));
  assert.equal(res.body.demoTripId, DEMO_TRIP_ID);
  assert.equal(res.body.repoUrl, REPO_URL);
  assert.equal(res.body.supabasePublishableKey, 'sb_publishable_testkey');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
  assertNoSecrets(res.text, [SERVICE, ANTHROPIC, env.DEMO_SALT]);
});

test('config is public (no token needed), GET only, and fails closed when not configured', async () => {
  const h = createHarness();
  const handler = createConfigHandler(h.deps({ env }));
  assert.equal((await call(handler, makeRequest({ method: 'POST', path: '/api/config', body: {} }))).status, 405);
  const empty = createConfigHandler(h.deps({ env: { SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '' } }));
  const res = await get(empty, '/api/config', null);
  assert.equal(res.status, 500);
  assert.equal(res.body.error.code, 'internal');
});
