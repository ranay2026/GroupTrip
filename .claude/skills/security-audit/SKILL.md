---
name: security-audit
description: "GroupTrip security and privacy review checklist covering auth, RLS, secrets, XSS, prompt injection, cost abuse and personal data in the public repo. Use before merging sensitive changes or for periodic audits."
---

# Security audit

**Used by:** `security-reviewer`, `devops-engineer`, `orchestrator`

Threat model in one line: **the repo and the publishable key are public, and attackers can call every endpoint.**

Checklist (mark each ✅ / ❌ with file:line):
- **Secrets:** run `secrets-hygiene`. No keys in code, config, tests, docs or history.
- **Auth:** every non-demo function verifies the Supabase JWT and trip membership. Magic-link redirect URLs are an allow-list.
- **RLS:** enabled on every table. No `using (true)` except demo select. Definer functions have `search_path` set and EXECUTE revoked from public. Views use `security_invoker`.
- **Private budgets:** `private-budget-guard` checklist passes.
- **XSS:** no `innerHTML` with untrusted data. Content-Security-Policy set in `netlify.toml` headers.
- **Prompt injection:** pasted options are delimited and treated as data. Agent outputs are schema-validated. Agents can't take actions, only recommend.
- **Cost abuse:** anonymous traffic can't trigger Claude calls. Per-user rate limits. Input size caps.
- **Personal data:** none in the repo, logs or test fixtures. Demo data is fictional.
- **Dependencies:** pinned versions, and no unnecessary packages.

Write findings to `docs/security/<YYYY-MM-DD>-<topic>.md`: severity (blocking / non-blocking), location, risk, fix, and owner agent.
