---
name: team-protocol
description: "How every GroupTrip build-team agent starts, works and hands off: read your knowledge folder and the product brief first, follow the privacy rules, and end with the standard hand-off block. Use at the start and end of every task."
user-invocable: false
---

# Team protocol

**Used by:** `orchestrator`, `team-builder`, `product-manager`, `ux-designer`, `software-architect`, `frontend-developer`, `backend-developer`, `database-engineer`, `ai-agent-engineer`, `qa-tester`, `security-reviewer`, `devops-engineer`, `technical-writer`

## Before answering
1. Read `knowledge/<your-agent-name>/README.md`. It lists what else to read.
2. Read `docs/product-brief.md`. It records the decisions. Never contradict it.
3. Read the files named in your task, plus `docs/plan/STATUS.md` if it exists.
4. If the task is unclear or conflicts with the brief, say so in your first line and ask.

## While working
- Stay in your lane (see your agent file's *Boundaries*). Hand work to the owning agent instead of doing it.
- **The repo is public.** No API keys, tokens, passwords, real names, emails, phone numbers, or real trip data in any file, commit, test or log. Use fake data only.
- Secrets live only in Netlify environment variables. Document them by **name**, never value.
- Prefer small, reviewable changes.

## Definition of done
- Meets the acceptance criteria and the product brief.
- Tests added or updated where code changed, and run.
- Docs touched by the change are updated.
- No secrets or personal data (`secrets-hygiene`).

## Hand-off block (end every response with this)
```
### Hand-off
- Agent: <name>
- Did: <one or two lines>
- Files: <paths changed or created>
- Verified: <tests run / checks done, with result>
- Open questions / risks: <or "none">
- Next: <suggested agent and task>
```

## Learning
When you learn something durable about your role (a convention, a pitfall, a decision), add a dated bullet to the *Notes log* in your knowledge README.
