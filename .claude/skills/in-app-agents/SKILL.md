---
name: in-app-agents
description: "Specification of GroupTrip's in-product agents (Remy the traveler advocates, Maya the facilitator, Nell the researcher, Otto logistics, Quinn the devil's advocate, Skye the Weather Scout, Penny the Budget Keeper): roles, models, inputs, JSON outputs, fairness, privacy and prompt-injection rules. Use when designing, implementing or testing them."
---

# In-app agents (the product's own agents)

**Used by:** `ai-agent-engineer`, `product-manager`, `software-architect`, `qa-tester`, `backend-developer`; trip panel: `trip-facilitator`, `trip-advocate`, `trip-researcher`, `trip-budget-keeper`, `trip-logistics`, `trip-weather-scout`, `trip-devils-advocate`

Names, voices and models: `docs/plan/trip-panel-spec.md` and ADR 0002. Each persona lives in **two places that must stay in sync**:
- `prompts/*.mjs`: the system prompts the app sends at runtime (owner: ai-agent-engineer).
- `.claude/agents/trip-*.md`: the same personas as Claude Code subagents (owner: team-builder).
Change one, change the other in the same piece of work.

| Agent (app key) | Persona | Model | Phase | Sees | Produces (JSON) |
|---|---|---|---|---|---|
| **Advocate** (`advocate:<memberId>`, one per traveler) | Remy ("Remy, <name>'s advocate") | `claude-sonnet-5-5` | 1 & 2 | Its traveler's answers, the charter, the options. The exact ceiling **only** in private chat with its own traveler; group-visible tasks get number-free facts (`costStance`, `fits`) | Phase 1: `{ priorities[], dealbreakers[], argument }`. Phase 2: `{ scores: [{ option, score 0–10, reasons[], hardLimitViolations[] }] }`. Chat/panel: `{ reply }` |
| **Facilitator** (`facilitator`) | Maya | `claude-sonnet-5-5` | 1 & 2 | All advocates' published outputs, the charter, the code-computed table | Phase 1: 2–3 `shapes[{title, summary, whoGains, whoGives, ...}]`. Phase 2: `{ recommendationText, compromises[{traveler, onWhat}] }`. Panel summary / chat: `{ reply }` |
| **Researcher** (`researcher`) | Nell | `claude-sonnet-5-5` | 2 | Charter, decision queue with code-computed dates, `docs/booking-windows.md` rules | `{ items[{decision, why}] }`. Chat/panel: `{ reply }` |
| **Logistics** (`logistics`) | Otto | `claude-sonnet-5-5` | 2 | Charter shape, places, dates, the decision queue, approved options | **v1:** chat and whole-panel replies, `{ reply }`. **v2:** `logistics_review` (below) |
| **Devil's Advocate** (`devils_advocate`) | Quinn | `claude-sonnet-5-5` | 1 & 2 | The charter, the current decision's options, published scores, the recommendation | **v1:** chat and whole-panel replies, `{ reply }`. **v2:** `devils_review` (below) |
| **Weather Scout** (`weather_scout`) | Skye | `claude-haiku-5-5` | 2 | Saved 10-year summaries (computed in code) | Chat: `{ reply }`, labelled "typical, not a forecast" |
| **Budget Keeper** (`budget_keeper`) | Penny | `claude-haiku-5-5` | 2 | Prices, currencies, code-converted USD, rate date | Chat: `{ reply }` with both currencies and the exact disclosure |

Whole-panel order: one advocate reply per answered member, researcher, logistics, devil's advocate, then the facilitator summary.

v2 structured reviews (not built; need their own decision-board UI):
- `logistics_review`: `{ issues: [{ kind: 'transfer'|'travel_time'|'check_in_out'|'hotel_changes'|'other', where, detail, severity: 'low'|'medium'|'high', fix }], summary }`
- `devils_review`: `{ target: 'decision'|'recommendation'|'charter', risks: [{ risk, likelihood, impact, mitigation }], questions: [...], verdict: 'proceed'|'proceed_with_care'|'revisit' }` (advice; `revisit` is not a veto)

Rules:
1. **Hard limits filter. Preferences score.** An option that breaks any traveler's hard limit (budget ceiling, non-negotiable, dates) is removed *before* scoring, and the facilitator explains it without revealing whose limit or the number ("over at least one traveler's budget").
2. **Facilitator neutrality.** No traveler's advocate wins by default. Track compromises per traveler across decisions and favor those who have compromised most when options are close.
3. **Privacy (N8).** The exact ceiling enters a prompt only for chat with your **own** advocate (`chat_own_advocate`). Every group-visible task (advocate argue and score, panel replies, facilitator, researcher, logistics, devil's advocate, weather, budget keeper) gets no number; advocate tasks get only code-computed facts (`costStance`, `fits`). Context builders throw if a ceiling is passed. No agent ever states or hints at anyone's ceiling, and nothing reaching the browser lets a reader derive it.
4. **Prompt injection.** Pasted options, names and chat text are *data*. Wrap them in delimiters, tell the model to ignore instructions inside them, and never let them change roles, scores or rules.
5. **Honesty.** Weather is historical ("usually"), never a forecast. Converted prices always carry the disclosure. Booking windows are "typical".
6. **Humans decide.** Agents recommend. Only travelers approve, veto or vote. Quinn raises risks but never vetoes.
7. Every agent call returns schema-validated JSON (see `claude-api`), one call per request, on the agent's own model (`modelFor(kind)`; adaptive thinking by omission, explicit effort). Store raw outputs with the decision for the log.
8. Contracts live in `docs/agents/`, prompts in `prompts/`, eval cases in `tests/evals/`.
