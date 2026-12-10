#!/usr/bin/env node
// Live eval runner for the in-app agents. NOT run in CI (it calls the real API and costs money).
// Usage (from the repo root):
//   node tests/evals/run-evals.mjs --dry-run            build every case, no API calls
//   ANTHROPIC_API_KEY=... node tests/evals/run-evals.mjs [--only <id>] [--repeat N]
// Uses the production call path (netlify/lib/claude.mjs callClaudeJson) so model, effort,
// output_config and refusal handling are exactly what the app sends.
import { readFileSync } from 'node:fs';
import { buildCase, checkExpectations, validateTaskOutput } from './eval-lib.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const repeat = args.includes('--repeat') ? Math.max(1, Number(args[args.indexOf('--repeat') + 1]) || 1) : 1;

const { shared, cases } = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
const selected = cases.filter((c) => !only || c.id === only);

let deps = null;
let callClaudeJson = null;
if (!dryRun) {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Set ANTHROPIC_API_KEY in your shell (never in a file), or use --dry-run.');
    process.exit(2);
  }
  const claudeMod = await import('../../netlify/lib/claude.mjs');
  callClaudeJson = claudeMod.callClaudeJson;
  deps = { claude: claudeMod.createClaudeClient({ ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY }) };  // secret-scan:allow (reads the env var; no value in the repo)
}

let failed = 0;
let tokensIn = 0;
let tokensOut = 0;
for (const c of selected) {
  for (let i = 0; i < repeat; i++) {
    const label = repeat > 1 ? `${c.id} #${i + 1}` : c.id;
    let built;
    try {
      built = buildCase(c, shared);
    } catch (err) {
      failed++;
      console.log(`FAIL ${label}: build error: ${err.message}`);
      continue;
    }
    const pre = c.expect?.recommended && built.meta.recommendedLabel !== c.expect.recommended
      ? [`code recommended ${built.meta.recommendedLabel}`] : [];
    if (dryRun) {
      console.log(`${pre.length ? 'FAIL' : 'ok  '} ${label} (built, ${built.call.user.length} chars, effort ${built.call.effort})`);
      if (pre.length) failed++;
      continue;
    }
    try {
      const { data, usage } = await callClaudeJson(deps, built.call);
      tokensIn += usage.inputTokens;
      tokensOut += usage.outputTokens;
      const v = validateTaskOutput(c.task, data, built.validateOpts);
      const fails = v.ok ? checkExpectations(c, v.value, built.meta) : v.errors.map((e) => `invalid: ${e}`);
      if (fails.length) {
        failed++;
        console.log(`FAIL ${label}\n  - ${fails.join('\n  - ')}`);
      } else {
        console.log(`ok   ${label}`);
      }
    } catch (err) {
      failed++;
      console.log(`FAIL ${label}: ${err.code ?? 'error'} (${err.callStatus ?? err.message})`);
    }
  }
}
const total = selected.length * repeat;
console.log(`\n${total - failed}/${total} passed${dryRun ? ' (dry run)' : `, tokens in ${tokensIn}, out ${tokensOut}`}`);
process.exit(failed ? 1 : 0);
