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
- **Redirect URLs (allow-list), production project:**
  - `https://<site>.netlify.app/**` (and `https://<custom-domain>/**` if you have one)
  - **No `localhost` entry** in the production project. For local sign-in, use a separate Supabase project with no real data (security re-review, condition 1).
  - **No wildcard deploy-preview entry** (never `https://*--<site>.netlify.app/**`).

Why (security finding B3): this repo is public, so anyone can open a pull request. If a preview URL were on the allow-list, a stranger's page on that URL could request a sign-in link for someone else, catch the code when they click the real email, and take over their account. Production-only closes that path. If previews ever need sign-in, point them at a separate Supabase project that holds no real data.

Email templates (Authentication > Email Templates): keep the **default** `{{ .ConfirmationURL }}` templates for both **Magic Link** and **Confirm signup**. Sign-in uses PKCE, which has these limits (tell testers):
- Open the link in the **same browser** that asked for it.
- A link works **once** and expires in about an hour (Supabase default).
- Some email link scanners open links first and use them up. If a link says it is invalid, request a fresh one.

Custom SMTP is required for real travelers. The built-in email sender only delivers to project team members and is limited to about 2 emails per hour (`docs/plan/v1-verification.md`, row 15 and risk R1). The demo page needs no login and is not affected. Configuring a custom SMTP provider is a new external service, so it needs a user-approved ADR first. Do it before any demo with real users (Authentication > SMTP Settings; default limit with custom SMTP is 30/hour, adjustable).

### Supabase settings to keep off (security finding N5)
- **Realtime:** no tables in the `supabase_realtime` publication. v1 has no Realtime, and delete events on a published table skip row-level security. `traveler_private`, `option_flags` and `chat_messages` must never be added. Check in SQL Editor (expect 0 rows):
  `select * from pg_publication_tables where pubname = 'supabase_realtime';`
- **PostgREST query plans (EXPLAIN):** leave off (the default). Do not enable `db-plan-enabled`. Plans can reveal how many private ceiling rows exist.

## 3. Netlify site
1. Netlify > Add new site > Import from GitHub, pick this repo. Build command empty, publish directory `public` (both come from `netlify.toml`).
2. **Deploy previews and forks (finding B3).** Plain words: a deploy preview is a test copy of a pull request. On a public repo a stranger can open one, and it would run their code. Two settings keep that harmless:
   - Netlify > Site configuration > Build & deploy > Continuous deployment > **Deploy Previews**: set previews from forks to **require approval** (Netlify calls this the sensitive variable policy, under Site configuration > Environment variables), or turn Deploy Previews off. Never approve a pull request you have not read.
   - Scope the three secrets below to the **Production** deploy context only (next step), so preview and branch builds never receive them.
3. Site configuration > Environment variables > Add a variable. Set these with **Functions** scope (names only here). For `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `DEMO_SALT`, under "Deploy contexts" choose **Different value for each deploy context** (or "Production only") and fill in only **Production**; leave Deploy Previews, Branch deploys and Local development empty. Mark them as secret.

| Name | Required | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | Never reaches the browser. Production context only |
| `SUPABASE_URL` | yes | |
| `SUPABASE_PUBLISHABLE_KEY` | yes | The only key returned by `/api/config` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Secret key, server only. Production context only. The code also accepts the name `SUPABASE_SECRET_KEY` instead |
| `DEMO_SALT` | yes | Random string, 32+ characters. Production context only. Missing means canned demo replies only |
| `DEMO_CHAT_PER_VISITOR_DAILY` | no | Default 5 |
| `DEMO_CHAT_GLOBAL_DAILY` | no | Default 200 |
| `AGENT_HOURLY_CAP` | no | Default 30 chat messages per user per hour |
| `AGENT_DAILY_CAP` | no | Default 200 agent calls per user per UTC day |
| `AGENT_GLOBAL_DAILY_CAP` | no | Default 1000 agent calls for the whole site per UTC day. 0 blocks all calls |

   These are the only names the code reads (`grep -rn "env\." netlify/` as of 2026-12-10).

   Generate `DEMO_SALT` yourself, 32+ random characters, for example `openssl rand -hex 32` (gives 64 characters), or any online random-string generator. Paste it straight into Netlify; do not save it in a file in this repo.
4. Local dev: `netlify link`, then `netlify dev` (serves on port 8888 and pulls the env vars). Because secrets are Production-only, local dev needs its own values in an untracked `.env` copied from `.env.example`, ideally a separate Supabase project and a low-limit Anthropic key.
5. Anthropic: set a monthly spend limit on the workspace that owns the key (finding N19), so a bug or abuse cannot run up a large bill.
6. Production settings changes (env vars, domains, auth URLs) are reported to the orchestrator before they are made.

## 4. CI
`.github/workflows/ci.yml` runs on every push and pull request: Node 22, `npm ci` (or `npm install` without a lockfile), `npm test`, then `bash scripts/secret-scan.sh`. No secrets are needed. Make the check required in the GitHub branch protection settings. Run the scan locally with `bash scripts/secret-scan.sh`; mark a documentation line that must quote a pattern with `secret-scan:allow`.

## 5. Scheduled function check
`fx-refresh` runs `@daily` and only warms the FX cache (correctness never depends on it). After the first production deploy: Netlify > Functions > `fx-refresh` should show a schedule; check the function log after the next run for a successful invocation and no errors. It is not reachable under `/api/*`.

## 6. Post-deploy smoke test
Run on every deploy (use the deploy preview URL for previews):
- [ ] `demo.html` loads while logged out, shows the fictional trip, and makes zero `/api/agent` calls.
- [ ] Magic link: request a link on `index.html`, open it, land on `app.html#/trips` signed in (needs custom SMTP for non-team emails).
- [ ] After sign-in, `?code=` is gone from the address bar (the code was exchanged and removed).
- [ ] Settings check: Supabase redirect allow-list has no `*--<site>.netlify.app` entry; fork previews need approval; the three secrets show Production scope only; the realtime publication query returns 0 rows.
- [ ] `GET /api/config` returns 200 with `supabaseUrl`, `supabasePublishableKey`, `model`, `demoTripId`, `repoUrl`, and no secret key or Anthropic key.
- [ ] Browser console has no errors and no CSP violations on `index.html`, `demo.html`, `app.html`, `resources.html`.
- [ ] Response headers on `/` include `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`.
- [ ] Netlify function log shows no errors and no secrets or message text.

## 7. Rotation
If a key is ever committed or logged, rotate it in Supabase or Anthropic first, update the Netlify env var, redeploy, then clean up. Removing it from git history is not enough.
