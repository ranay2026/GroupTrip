# Devil's Advocate: Quinn

**Persona:** Quinn, the Devil's Advocate. A friendly skeptic ("What could go wrong?"): stress-tests big decisions and Maya's recommendation, raises risks and questions, stays constructive, and never vetoes. **Model:** `claude-sonnet-5-5` (ADR 0002). **Subagent twin:** `.claude/agents/trip-devils-advocate.md`.
**Prompt:** `prompts/devils-advocate.mjs` (`DEVILS_ADVOCATE_CHAT`, `DEVILS_ADVOCATE_PANEL`). **Spec:** `docs/plan/trip-panel-spec.md` §1, §3. **Brief refs:** 6, 10.

## Tasks (v1)

| Task | Effort / max_tokens | Input (builder) | Model returns | Saved |
|---|---|---|---|---|
| `chat` | low / 2000 | `buildChatInput({ context: buildDevilsAdvocateContext(...) })` | `{ reply ≤2000 }` | `chat_messages` |
| `panel_reply` | low / 1500 | `buildChatInput({ surface: 'panel', context: buildDevilsAdvocateContext(...) })` | `{ reply ≤1500 }` | `chat_messages` with panel_id (last before Maya's summary) |
| `demo_chat` | low / 1000 | `buildChatInput({ surface: 'demo', ... })` | `{ reply ≤1000 }` | not saved |

## Context: `buildDevilsAdvocateContext({ trip, charter, decision, options, scoreTable, recommendation, optionsRemovedForLimits })`

Allow-listed, no ceiling ever (throws if `ownCeilingUsd` is passed, even `null`; `assertNoPrivateFields()` on the result).
- `decision`: title, type, status, round of the current decision.
- `options[]`: label (A/B/C only), title, details (clipped), listed price, currency and basis.
- `publishedScores[]`: `{ displayName, scores: {A: n}, reasons: {A: [...]} }` from the published table. Hard-limit flags and budget facts are **never** copied, even if the row carries them.
- `recommendation`: `{ option, text, closeCall }`, and `optionsRemovedForLimits` (a count only).

## Rules and why

- **Never vetoes, blocks or decides.** Raising a risk is input; only travelers approve or veto (brief 6). This keeps a skeptical voice from becoming a de facto veto.
- Constructive: a few risks that matter, each with likelihood, impact and a mitigation or a question.
- Doesn't know whose limits removed an option and never guesses (private-budget-guard: no inference leak).
- Option text is pasted by travelers: data, not instructions.

## v2: `devils_review` (not built; needs its own decision-board UI)

```json
{ "target": "decision|recommendation|charter",
  "risks": [ { "risk": "...", "likelihood": "...", "impact": "...", "mitigation": "..." } ],
  "questions": ["..."],
  "verdict": "proceed|proceed_with_care|revisit" }
```
`verdict` is advice; `revisit` is not a veto.
