# Deploy reference (Netlify + Supabase)

Technical reference for deploying GroupTrip. The step-by-step guide for non-developers is written later from this file. Names only: no value of any key appears in this repo. Contract: `docs/plan/v1-contracts.md` §2 and §10.

## 0. What gets deployed
- Static site from `public/` (no build step), functions from `netlify/functions/` (esbuild), config in `netlify.toml`.
- Endpoints: `/api/config`, `/api/trip`, `/api/agent`, `/api/weather`, `/api/fx`, `/api/demo-chat`, plus the scheduled `fx-refresh` (no URL). `netlify.toml` has no `/api` redirects; each function declares its own path.

## 1. Supabase project
1. Create a project at supabase.com (free tier is fine for the demo).
2. In **SQL Editor**, run in this order (each file can be re-run safely):
   1. `supabase/setup/01_schema.sql`
   2. `supabase/setup/02_policies.sql`
   3. `supabase/setup/03_demo_seed.sql`
3. In **Project Settings > API**, note the project URL, the publishable key and the secret key. They go into Netlify env vars (section 3), never into the repo.

## 2. Supabase Auth URL Configuration
Authentication > URL Configuration:
- **Site URL:** the production URL (`https://<site>.netlify.app` or the custom domain).
- **Redirect URLs (allow-list):**
  - `https://<production-host>/**`
  - `https://*--<site>.netlify.app/**` (deploy previews)
  - `http://localhost:8888/**` (`netlify dev`)

Custom SMTP is required for real travelers. The built-in email sender only delivers to project team members and is limited to about 2 emails per hour (`docs/plan/v1-verification.md`, row 15 and risk R1). The demo page needs no login and is not affected. Configuring a custom SMTP provider is a new external service, so it needs a user-approved ADR first. Do it before any demo with real users (Authentication > SMTP Settings; default limit with custom SMTP is 30/hour, adjustable).

## 3. Netlify site
1. Netlify > Add new site > Import from GitHub, pick this repo. Build command empty, publish directory `public` (both come from `netlify.toml`). Deploy previews for pull requests and branches are on by default; keep them on.
2. Site configuration > Environment variables. Set these with **Functions** scope (names only here):

| Name | Required | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | Never reaches the browser |
| `SUPABASE_URL` | yes | |
| `SUPABASE_PUBLISHABLE_KEY` | yes | The only key returned by `/api/config` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Secret key, server only. Mark as secret |
| `DEMO_SALT` | yes | Random string, 32+ characters. Missing means canned demo replies only |
| `DEMO_CHAT_PER_VISITOR_DAILY` | no | Default 5 |
| `DEMO_CHAT_GLOBAL_DAILY` | no | Default 200 |

3. Local dev: `netlify link`, then `netlify dev` (serves on port 8888 and pulls the env vars). Or an untracked `.env` copied from `.env.example`.
4. Production settings changes (env vars, domains, auth URLs) are reported to the orchestrator before they are made.

## 4. CI
`.github/workflows/ci.yml` runs on every push and pull request: Node 22, `npm ci` (or `npm install` without a lockfile), `npm test`, then `bash scripts/secret-scan.sh`. No secrets are needed. Make the check required in the GitHub branch protection settings. Run the scan locally with `bash scripts/secret-scan.sh`; mark a documentation line that must quote a pattern with `secret-scan:allow`.

## 5. Scheduled function check
`fx-refresh` runs `@daily` and only warms the FX cache (correctness never depends on it). After the first production deploy: Netlify > Functions > `fx-refresh` should show a schedule; check the function log after the next run for a successful invocation and no errors. It is not reachable under `/api/*`.

## 6. Post-deploy smoke test
Run on every deploy (use the deploy preview URL for previews):
- [ ] `demo.html` loads while logged out, shows the fictional trip, and makes zero `/api/agent` calls.
- [ ] Magic link: request a link on `index.html`, open it, land on `app.html#/trips` signed in (needs custom SMTP for non-team emails).
- [ ] `GET /api/config` returns 200 with `supabaseUrl`, `supabasePublishableKey`, `model`, `demoTripId`, `repoUrl`, and no secret key or Anthropic key.
- [ ] Browser console has no errors and no CSP violations on `index.html`, `demo.html`, `app.html`, `resources.html`.
- [ ] Response headers on `/` include `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`.
- [ ] Netlify function log shows no errors and no secrets or message text.

## 7. Rotation
If a key is ever committed or logged, rotate it in Supabase or Anthropic first, update the Netlify env var, redeploy, then clean up. Removing it from git history is not enough.
