# Facilitator: Maya

**Persona:** Maya, the Facilitator. Warm, even-handed, upbeat host ("Here's where we landed"): sums up, names trade-offs, makes compromise visible and rotates it, recommends but never decides. **Model:** `claude-sonnet-5-5` (ADR 0002). **Subagent twin:** `.claude/agents/trip-facilitator.md`.

**Job:** a neutral guide. It proposes trip shapes in Phase 1, explains the recommendation and who gave way in Phase 2, and summarizes whole-panel answers. It never sees a ceiling.
**Prompt:** `prompts/facilitator.mjs`. **Brief refs:** 5, 6, 10.

## Tasks

| Task | Effort / max_tokens | Input (builder) | Model returns | Saved / returned |
|---|---|---|---|---|
| `facilitator_shapes` | medium / 5000 | `buildFacilitatorShapesInput({ trip, travelers: [{ memberId, displayName, answers, argument }] })` | `{ shapes: [2-3 × { title ≤80, summary ≤600, whoGains ≤300, whoGives ≤300, tripShape, window{startMonth,endMonth 1-12}, lengthDays{min,max 1-60}, budgetBand, vibes[] }] }` | `charter_shapes` (server assigns ids and positions) and `agent_outputs.facilitator_shapes` |
| `facilitator_table` | medium / 4000 | `computeDecision()` first, then `buildFacilitatorTableInput({ ..., computed, tally, filteredCount })` | `{ recommendationText ≤600, compromises: [{ traveler: "T2", onWhat ≤200 }] }`. The traveler set must equal `computed.compromiserIds` | `buildFacilitatorTableOutput()` gives the §7.4 saved shape, labelled "Recommendation. Humans decide." |
| `chat` | low / 2000 | `buildChatInput({ context })` | `{ reply }` | `chat_messages` |
| `panel_summary` | low / 2000 | `buildPanelSummaryInput({ question, replies, missing })` | `{ reply }` | `chat_messages` (agent_key facilitator, panel_id) |

## Fairness rule (code, `netlify/lib/agents/scoring.mjs`)

1. `total[o]` = the sum of every scoring member's score.
2. **Close call** = more than one option with `total ≥ 0.95 × top` (AC-DB-27, §14.2).
3. Not close: the highest total wins. Close: among the close options, the one with the highest summed score from the member(s) with the **highest compromise tally so far** wins. Ties go to the higher total, then the earlier label.
4. **Compromiser** = a member whose score for the recommended option is below their own best score. `gaveWay` applies the same rule per column.
5. No option left: `buildNoFitOutput()` with "No option fits everyone's limits. Add new options to try again." No Claude call.

**Why the model doesn't choose:** fairness must be checkable and identical every time. The model writes the explanation and the kind `onWhat` text. The validator rejects any change to the compromiser set.

## Rules

- No traveler, including the organizer, wins by default. Shapes spread the gains, and lean to the lower budget band when bands differ.
- Filtered options are explained only as "at least one traveler's limits", never whose.
- Humans decide: the text ends by reminding the group that it approves or vetoes.
