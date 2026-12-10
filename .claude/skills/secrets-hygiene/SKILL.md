---
name: secrets-hygiene
description: "Keep API keys, tokens and personal data out of the public GroupTrip repo: env-var naming, .gitignore, .env.example, and a pre-commit scan. Use before every commit and when adding configuration."
---

# Secrets hygiene

**Used by:** `devops-engineer`, `security-reviewer`, `backend-developer`, `ai-agent-engineer`, `orchestrator`, `technical-writer`

- Secrets live **only** in Netlify environment variables (scoped to Functions) and in the Supabase dashboard. Locally, use `netlify dev` to pull them, or an untracked `.env`.
- `.gitignore` must include `.env`, `.env.*` (except `.env.example`), `.netlify/`, and `supabase/.temp/`.
- `.env.example` lists names only: `ANTHROPIC_API_KEY=`, `SUPABASE_URL=`, `SUPABASE_PUBLISHABLE_KEY=`, `SUPABASE_SERVICE_ROLE_KEY=`.
- The Supabase **publishable/anon** key is safe in the browser (RLS protects data). The **service_role/secret** key and ANTHROPIC_API_KEY never are.
- Before committing, scan the staged diff:
  ```bash
  git diff --cached | grep -nEi 'sk-ant-|sb_secret_|eyJhbGciOi|api[_-]?key[[:space:]]*[:=][[:space:]]*[^[:space:]]{12,}|@(gmail|yahoo|outlook|hotmail)[.]com' || echo "clean"
  ```
- If a secret is committed, **rotate it immediately**. Removing it from history isn't enough.
- Docs and reports name a secret's *location*, never its value. No real names, emails or phone numbers anywhere. Use `@example.com`.
