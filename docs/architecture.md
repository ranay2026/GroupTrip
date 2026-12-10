# GroupTrip architecture (overview)

Owner: software-architect (Anika). Decisions: [`adr/`](adr/). Build contracts for v1: [`plan/v1-contracts.md`](plan/v1-contracts.md).

```
Browser: plain HTML/JS, no build (public/)
  - holds only the Supabase URL + publishable key (from /api/config) and the user's JWT
  - reads Supabase directly under RLS; writes only its own charter answers and private ceiling
  - calls /api/* with Authorization: Bearer <JWT>; drives multi-agent runs one request at a time
        |
Netlify Functions (netlify/functions/*.mjs, shared code in netlify/lib/)
  config · trip (state changes) · agent (one Claude call per request) · weather · fx · fx-refresh (daily) · demo-chat (capped)
  - hold ANTHROPIC_API_KEY and SUPABASE_SERVICE_ROLE_KEY (env only)
  - verify JWT -> membership -> role before any work; scrub ceilings from every model output
        |                         |                         |
Supabase (Postgres + Auth)   Claude API (per-agent model:    Open-Meteo archive, Frankfurter
  RLS on every table;          Sonnet 5.5 / Haiku 5.5,         server-side only, cached
  traveler_private owner-only  ADR 0002), adaptive thinking,   in Supabase
                               explicit effort, JSON schema
```

Key rules:
- The browser never holds a secret and never calls Anthropic.
- Budget ceilings are readable only by their owner (RLS) and by `netlify/lib/ceilings.mjs`. They never appear in any response.
- The model writes words. Code does the filtering, totals, recommendation pick, dates, weather statistics and currency conversion.
- The public demo is anon select-only on `is_demo` trips, with pre-saved agent results. Demo chat is capped per visitor and globally.

ADRs:
- [0001 v1 architecture](adr/0001-v1-architecture.md)
- [0002 in-app models per agent](adr/0002-in-app-models-per-agent.md)
