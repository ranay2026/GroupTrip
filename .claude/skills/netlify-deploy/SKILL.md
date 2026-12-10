---
name: netlify-deploy
description: "Configure and verify GroupTrip deployment on Netlify with Supabase: netlify.toml, env var scopes, deploy previews, scheduled functions, security headers, and Supabase auth URL settings. Use for deploy, CI or environment setup."
---

# Netlify deploy

**Used by:** `devops-engineer`

- `netlify.toml`: `publish = "public"`, `functions = "netlify/functions"`, `node_bundler = "esbuild"`, plus headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
- Env vars (Netlify UI → Site configuration → Environment variables, Functions scope): `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`. Values never go in the repo.
- Supabase Auth → URL Configuration: Site URL = production. Redirect URLs = production only, plus optionally `http://localhost:8888/**`. No deploy-preview wildcard (security finding B3). Secrets scoped to the Production deploy context.
- Custom SMTP configured before demos with real users. The built-in email sender is rate-limited.
- Scheduled function for the daily FX refresh. Verify it in the Netlify Functions log.
- CI (GitHub Actions or a Netlify build command): `npm test`, secret scan, link check. The build fails on any of them.
- Smoke test after every deploy: demo page loads logged out, magic-link sign-in works, `/api/health` returns ok, no console errors.
- Document everything in `docs/deploy.md` (names, not values).
