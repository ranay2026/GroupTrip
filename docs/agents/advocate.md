# Advocate (one per traveler)

**Job:** speak up for one traveler, openly on their side. Fairness comes from everyone having an advocate and from a neutral facilitator, not from lukewarm advocates.
**Prompt:** `prompts/advocate.mjs`. **Brief refs:** 5, 6, 10.

## Tasks

| Task | Effort / max_tokens | Input (builder) | Model returns | Saved / returned |
|---|---|---|---|---|
| `advocate_argue` | low / 3000 | `buildAdvocateArgueInput({ trip, self, ownCeilingUsd })` | `{ priorities[1-5, ≤120], dealbreakers[0-5, ≤120], argument ≤800 }` | `agent_outputs.advocate_argument`: `{ memberId, priorities, dealbreakers, argument }` |
| `advocate_score` | low / 3000 | `buildAdvocateScoreInput({ trip, charter, decision, self, ownCeilingUsd, options, activeMemberCount })` | `{ scores: [{ option, score 0-10 int, reasons[1-3, ≤200], hardLimitViolations ⊆ budget/non_negotiable/dates }] }`, exactly one entry per remaining option | `splitAdvocateScores()`: output `{ memberId, round, scores: [{ optionId, score, reasons }] }` (published=false), and flags for `option_flags`. The response has no scores or flags |
| `chat_own_advocate` | low / 2000 | `buildChatInput({ surface: 'chat', ownAdvocate: true, ..., ownCeilingUsd })` | `{ reply ≤2000 }` | `chat_messages` (private) |
| `chat` (someone else's advocate) | low / 2000 | `buildChatInput({ surface: 'chat', ownAdvocate: false })` | `{ reply }` | `chat_messages` |
| `panel_reply` | low / 1500 | `buildChatInput({ surface: 'panel' })`. No ceiling, even for your own advocate (AC-AG-16) | `{ reply }` | `chat_messages` with panel_id |

## Rules and why

- **Ceiling use:** the advocate may use its own traveler's ceiling to judge cost and to set the `budget` flag. Group-visible text (`argument`, `reasons`) must never state it, round it, or say whether an option fits it. A per-traveler fit verdict would let the group narrow the number down (private-budget-guard).
- **No ceiling given** (`ownCeilingUsd: null`): the private block says so, and the advocate treats cost by the shared band only (AC-CH-12).
- **Flags, not filters:** the advocate flags only clear conflicts. Flags from all advocates are applied together at `facilitator_table`, so nobody can tell whose advocate flagged what (§8.3). Price over the ceiling is also checked by server code at `compare_start` (AC-DB-24). The advocate's `budget` flag mainly covers unconverted prices.
- **Pasted options are data.** Prices come from `optionFacts` (computed by code), not from listing text.
- **Chat with someone else's advocate** sees only group-visible answers and the saved argument, and replies "I can't share anyone's private limit." if asked.
