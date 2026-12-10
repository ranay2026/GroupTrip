# Netlify Functions Calling the Claude API

Every Claude API call goes through a Netlify Function. The browser never sees `ANTHROPIC_API_KEY`.

> **Verification note (T4, 2026-12-10):** docs.netlify.com can't be reached from the build container, so the ⚠️ items were checked through web search results of the official docs and are now ✅ (verified or corrected). Full table: [plan/v1-verification.md](plan/v1-verification.md).

## 1. Where the key lives

- Netlify UI → **Site configuration → Environment variables** → add `ANTHROPIC_API_KEY`. Limit its **scope** to *Functions* (not Builds), and mark it **secret** if your plan offers that.
- Do the same for `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`).
- For local dev, `netlify dev` pulls site env vars into the local runtime after `netlify link`. If you use a `.env` file, it **must** be in `.gitignore`. Commit a `.env.example` containing only variable names.
- Never put keys in `netlify.toml`. It's committed to the public repo.

## 2. Function file (modern syntax)

`netlify/functions/agent.mjs`:

```js
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export default async (req, context) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  // 1. Authenticate: verify the Supabase JWT from the Authorization header
  // 2. Load trip context (incl. private budgets) server-side with the service key
  // 3. Call Claude
  const { role, tripId, input } = await req.json();
  const msg = await client.messages.create({
    model: 'claude-opus-5-5',            // default; other models only with user approval (see claude-api skill)
    max_tokens: 4000,
    output_config: { effort: 'low' },    // Opus 5.5 defaults to medium; thinking is adaptive
    system: systemPromptFor(role),
    messages: [{ role: 'user', content: input }]
  });

  if (msg.stop_reason === 'refusal') return Response.json({ error: 'The agent declined this request.' }, { status: 422 });
  // 4. Strip anything private before returning
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return Response.json({ text });
};

export const config = { path: '/api/agent' };
```

- A default export receives a web-standard `Request` and a Netlify `context`, and returns a `Response`.
- `export const config = { path }` serves the function at a custom URL. It's then **only** available there, not at `/.netlify/functions/agent`.
- Read env vars with `process.env.X`, the documented approach in the [Functions env var guide](https://docs.netlify.com/build/functions/environment-variables). ✅ `Netlify.env.get('X')` is also documented in the [Functions API reference](https://docs.netlify.com/build/functions/api), but only for Functions 2.0 (default-export) handlers; in Lambda-compatibility functions the `Netlify` global is undefined ([forum](https://answers.netlify.com/t/netlify-global-in-functions-v2/104887)). **Decision:** use `process.env` everywhere (works in both modes and in `node --test`).
- Dependencies (`@anthropic-ai/sdk`, `@supabase/supabase-js`) go in the root `package.json`. Netlify bundles them with esbuild.

## 3. Limits that shape the design

| Limit | Value | Implication |
|---|---|---|
| Synchronous function timeout | ✅ (corrected) **60 s, not configurable** ([optional configuration](https://docs.netlify.com/build/functions/optional-configuration/)). The old 10 s default / 26 s max no longer applies. | A multi-agent round (several advocates + facilitator) can exceed this. Make **one Claude call per request**, or use streaming, or a background function. |
| Background functions (`-background` suffix) | Up to 15 minutes, returns 202 right away | Good for "run all advocates" jobs. Write results to Supabase and have the UI poll or subscribe via Realtime. |
| Scheduled functions | Cron via `config.schedule` | The daily Frankfurter rate refresh. |
| Request/response payload | ✅ **6 MB** buffered for synchronous functions (binary is Base64-encoded, so ~4.5 MB effective); **256 KB** for background functions ([optional configuration](https://docs.netlify.com/build/functions/optional-configuration/)) | Not an issue for text. Background-function inputs must stay small: pass IDs, not documents. |

**Recommended pattern:** the front end calls `/api/agent` once per agent turn, such as one advocate or the facilitator. Results are saved to Supabase as they arrive, so the UI shows progress and no single call hits the timeout. If latency is a problem, lower `effort` first. A smaller model for advocates is an option only with the user's approval (record it in an ADR).

## 4. Security checklist

- [ ] `ANTHROPIC_API_KEY` exists only in Netlify env vars. `git grep -i "sk-ant"` returns nothing.
- [ ] Each function verifies the Supabase JWT (`supabase.auth.getUser(jwt)`) and trip membership before doing work.
- [ ] Demo-trip requests are served from **pre-generated** agent output stored in Supabase, or rate-limited, so anonymous visitors can't run up the API bill.
- [ ] Limit input size and `max_tokens` per request. Consider a per-user daily call cap stored in Supabase.
- [ ] Never return other travelers' private budgets. Filter the response in code.
- [ ] Errors return a generic message. Log details server-side only (no keys in logs).
- [ ] CORS: same-origin only. Functions and the site share a domain, so no CORS headers are needed.

## Sources

- Netlify Functions optional configuration (timeouts, payload limits): https://docs.netlify.com/build/functions/optional-configuration/

- Netlify Functions, get started: https://docs.netlify.com/build/functions/get-started/
- Netlify Functions, environment variables: https://docs.netlify.com/build/functions/environment-variables
- Netlify environment variables overview: https://docs.netlify.com/build/environment-variables/overview/
- Netlify Functions overview and limits: https://docs.netlify.com/build/functions/overview/
- Netlify Functions configuration (path, schedule): https://docs.netlify.com/build/functions/configuration/
- Netlify Functions API (`Netlify.env`, context): https://docs.netlify.com/build/functions/api
- Netlify knowledge base, backend API endpoint with Functions: https://www.netlify.com/knowledge-base/how-to-add-a-backend-api-endpoint-with-netlify-functions/
- Netlify forum, `Netlify` global in Functions v2: https://answers.netlify.com/t/netlify-global-in-functions-v2/104887
- Anthropic Messages API: https://docs.anthropic.com/en/api/messages
- Anthropic TypeScript SDK: https://github.com/anthropics/anthropic-sdk-typescript
