---
name: product-brief-guard
description: "Check a plan, design, code change or document against the decisions in docs/product-brief.md and list any conflicts. Use before starting a feature and before approving a change."
---

# Product brief guard

**Used by:** `orchestrator`, `product-manager`, `software-architect`, `qa-tester`, `security-reviewer`, `ai-agent-engineer`, `technical-writer`

Read `docs/product-brief.md` in full, then check the work against every decision below. Report each as ✅ consistent, ⚠️ unclear, or ❌ conflicts (with file and line).

| # | Decision (summary. The brief's wording wins) |
|---|---|
| 1 | Front end is plain HTML/JS. |
| 2 | All Claude API calls go through Netlify Functions. ANTHROPIC_API_KEY exists only in Netlify environment variables. |
| 3 | Supabase for data and magic-link login. |
| 4 | Phase 1 Trip Charter inputs: trip shape (multi-city vs one base), time-of-year window, trip length, budget band, vibe, non-negotiables. |
| 5 | Each traveler has an advocate agent. The facilitator proposes 2–3 trip shapes. The group votes. The charter locks with a commitment deadline. |
| 6 | Phase 2: one decision at a time, checked against the charter. Travelers paste 2–3 options. Hard-limit violations are filtered out. Advocates score. The facilitator shows a score table and who compromises. Humans approve or veto. Decisions are logged. |
| 7 | Every decision has a "decide by" date. The researcher sets priority order from typical booking windows. |
| 8 | Weather Scout uses Open-Meteo **historical** data for usual expectations, **not forecasts**. |
| 9 | Budget Keeper converts to USD with Frankfurter, shows both currencies, caches the rate once a day in Supabase, and shows the exact disclosure wherever converted prices appear. |
| 10 | A traveler's budget ceiling is private: agents see it, other travelers do not. |
| 11 | There is a public, read-only demo trip with fake travelers, viewable without login. |
| 12 | The repo is public. No real personal data in the repo. Real trip data lives only in Supabase behind RLS. |

If anything is ❌, stop and escalate to the orchestrator. Only the user can change the brief.
