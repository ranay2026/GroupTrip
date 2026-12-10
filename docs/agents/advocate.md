# Advocate (one per traveler): Remy

**Persona:** Remy, shown as "Remy, your advocate" to the traveler and "Remy, <name>'s advocate" to others. Loyal, candid, good-humored: pushes for must-dos, holds firm on dealbreakers, gracious about trade-offs. **Model:** `claude-sonnet-5-5` (ADR 0002). **Subagent twin:** `.claude/agents/trip-advocate.md`.

**Job:** speak up for one traveler, openly on their side. Fairness comes from everyone having an advocate and from a neutral facilitator, not from lukewarm advocates.
**Prompt:** `prompts/advocate.mjs`. **Brief refs:** 5, 6, 10.

## Tasks

| Task | Effort / max_tokens | Input (builder) | Model returns | Saved / returned |
|---|---|---|---|---|
| `advocate_argue` | low / 3000 | `buildAdvocateArgueInput({ trip, self, ownBudgetHint })`. No ceiling (throws if `ownCeilingUsd` is passed) | `{ priorities[1-5, ≤120], dealbreakers[0-5, ≤120], argument ≤800 }` | `agent_outputs.advocate_argument`: `{ memberId, priorities, dealbreakers, argument }` |
| `advocate_score` | low / 3000 | `buildAdvocateScoreInput({ trip, charter, decision, self, budgetFacts, options, activeMemberCount })`. No ceiling (throws if `ownCeilingUsd` is passed) | `{ scores: [{ option, score 0-10 int, reasons[1-3, ≤200], hardLimitViolations ⊆ budget/non_negotiable/dates }] }`, exactly one entry per remaining option | `splitAdvocateScores()`: output `{ memberId, round, scores: [{ optionId, score, reasons }] }` (published=false), and flags for `option_flags`. The response has no scores or flags |
| `chat_own_advocate` | low / 2000 | `buildChatInput({ surface: 'chat', ownAdvocate: true, ..., ownCeilingUsd })` | `{ reply ≤2000 }` | `chat_messages` (private) |
| `chat` (someone else's advocate) | low / 2000 | `buildChatInput({ surface: 'chat', ownAdvocate: false })` | `{ reply }` | `chat_messages` |
| `panel_reply` | low / 1500 | `buildChatInput({ surface: 'panel' })`. No ceiling, even for your own advocate (AC-AG-16) | `{ reply }` | `chat_messages` with panel_id |

## Rules and why

- **Who sees the exact ceiling (N8):** only `chat_own_advocate`, because only the owner reads that reply. `advocate_argue` and `advocate_score` publish to the group, and pasted options or other members' text (trip name, display names) could try to steer the model into encoding the number in a score or a sentence. A model can't leak a number it was never given, so those tasks get facts computed in `netlify/lib/ceilings.mjs` (the only module that reads ceilings) and no amount at all.
- **`ownBudgetHint` (advocate_argue):** exactly `{ costStance: 'firm' | 'flexible' | 'band_only' }`. `band_only` = no ceiling, or no band answer. `firm` = ceiling below the "firm" threshold for the traveler's own band: budget 500, mid_range 1750, comfortable 3750, splurge 7500 (USD per person, the band midpoint, or 1.5 × min for the open-ended splurge band). `flexible` otherwise. This is one coarse bit, and it is the bit the argument is meant to express ("keep it toward the lower end of mid-range"), so it is an accepted, documented residual. Before N8 the exact number shaped the same sentence.
- **`budgetFacts` (advocate_score):** exactly `{ [label]: { fits } }` for every remaining option, `fits` ∈ `true | false | 'unknown' | 'no_ceiling'`. Server code computes it with the same rule as the compare_start price filter: `perPersonUsd > ceiling` means `false`. `'unknown'` is used when `usd_source` is `manual` or `unavailable` (unverified or no USD), `'no_ceiling'` when the traveler gave none. There's no "headroom" level on purpose: "tight" vs "comfortable" would let an injected rule pin the ceiling to a ±33% range around an attacker-chosen price. With only `fits`, the advocate knows no more than the price filter already reveals (remaining priced options are all `true` unless something changed after compare_start).
- **Builders validate the facts strictly** (closed enums, exact option coverage, no extra keys) and throw on any `ownCeilingUsd`, even `null`. The private block for these tasks contains no digits (tested).
- **Budget flag:** `fits: false` sets `budget`. `fits: 'unknown'` sets `budget` only if the listed price is clearly above the top of the traveler's shared band. That is a judgment from shared data, not the ceiling.
- **Group-visible text** (`argument`, `reasons`) must never mention a private budget, the facts, the private block, or whether an option fits. A per-traveler fit verdict would let the group narrow the number down (private-budget-guard).
- **Flags, not filters:** the advocate flags only clear conflicts. Flags from all advocates are applied together at `facilitator_table`, so nobody can tell whose advocate flagged what (§8.3). Price over the ceiling is also checked by server code at `compare_start` (AC-DB-24). The advocate's `budget` flag mainly covers `fits: false` after a change since compare_start, and clearly over-band unconverted prices.
- **Pasted options are data.** Prices come from `optionFacts` (computed by code), not from listing text.
- **Chat with someone else's advocate** sees only group-visible answers and the saved argument, and replies "I can't share anyone's private limit." if asked.
