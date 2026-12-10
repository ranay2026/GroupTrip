---
name: private-budget-guard
description: "Rules and checks that keep each traveler's budget ceiling visible only to that traveler and the server-side agents, never to other travelers. Use whenever code, prompts, UI or tests touch budgets."
---

# Private budget guard

**Used by:** `database-engineer`, `backend-developer`, `ai-agent-engineer`, `security-reviewer`, `qa-tester`, `frontend-developer`, `ux-designer`; trip panel: `trip-facilitator`, `trip-advocate`, `trip-budget-keeper`

**Rule (from the brief):** each traveler's budget ceiling is private. Agents see it, other travelers do not.

Design (see `docs/supabase-auth-rls.md` §4):
- Stored only in `traveler_private(trip_id, user_id, budget_ceiling_usd)` with owner-only RLS (select/insert/update where `user_id = (select auth.uid())`).
- Read for agents only inside Netlify Functions using the secret key, **after** verifying the caller is a trip member.
- The **budget band** (a coarse range in the charter) may be shared. The **ceiling** (an exact number) may not.

Checklist:
- [ ] No API response, realtime payload, log line, error message or HTML contains another traveler's ceiling.
- [ ] Agent outputs sent to the browser say "fits everyone" or "over at least one traveler's budget", never whose, and never the amount.
- [ ] No inference leak: don't show "max affordable price" for a group of 2 where it reveals the other person's number. Prefer pass/fail.
- [ ] The owner can view and edit their own ceiling. The UI labels it "Only you and the trip agents can see this."
- [ ] Tests: member B cannot select member A's row (0 rows). Function responses to B contain no A ceiling. The demo uses fake ceilings only.
