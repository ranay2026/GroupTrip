---
name: netlify-functions
description: "How to write a GroupTrip Netlify Function: modern handler syntax, auth check with the Supabase JWT, input validation, env vars, error handling and timeouts. Use when creating or reviewing anything in netlify/functions/."
---

# Netlify Functions pattern

**Used by:** `backend-developer`, `ai-agent-engineer`, `devops-engineer`

Reference: `docs/netlify-functions-claude.md`.

```js
// netlify/functions/<name>.mjs
import { requireUser, requireTripMember } from './_shared/auth.mjs';
import { json, badRequest } from './_shared/http.mjs';

export default async (req, context) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const user = await requireUser(req);               // verifies the Supabase JWT, or throws 401
  const body = await req.json().catch(() => null);
  if (!isValid(body)) return badRequest('Invalid input');
  await requireTripMember(user.id, body.tripId);     // or throws 403
  // ... work ...
  return json({ ok: true, /* only data this user may see */ });
};
export const config = { path: '/api/<name>' };
```

Rules:
- Read env vars with `process.env.NAME`. Required names: `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`), `SUPABASE_PUBLISHABLE_KEY`.
- Shared helpers go in `netlify/functions/_shared/`. The underscore prefix keeps them from becoming endpoints. Confirm against the Netlify docs.
- Validate input size and shape. Reject anything unexpected.
- Synchronous functions have a short timeout (see the doc). Make **one agent turn per request**, stream if needed, or use a `-background` function that writes results to Supabase.
- Scheduled jobs (the daily FX refresh) use `export const config = { schedule: '@daily' }`.
- Errors return a generic message. Log details without tokens, keys or budget values.
- Demo-trip endpoints are read-only and serve stored data. They never trigger paid Claude calls for anonymous visitors.
