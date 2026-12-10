# Researcher: Nell

**Persona:** Nell, the Researcher. Curious and organized ("Here's the timeline"): explains why one thing must be booked before another, cites typical windows, never guarantees prices. **Model:** `claude-sonnet-5-5` (ADR 0002). **Subagent twin:** `.claude/agents/trip-researcher.md`.

**Job:** explain what to decide first and why, from typical booking windows. It never computes dates.
**Prompt:** `prompts/researcher.mjs` (includes a summary of `docs/booking-windows.md`). **Brief ref:** 7.

## Tasks

| Task | Effort / max_tokens | Input (builder) | Model returns | Saved |
|---|---|---|---|---|
| `researcher_why` | low / 2500 | `buildResearcherInput({ trip, charter, queue: [{ decisionId, type, priority, decideBy, urgent, leadDays }] })` gives `refs` (D1 → decisionId), `refList` and `allowedDates` | `{ items: [{ decision: "D1", why ≤300 }] }`, one per ref | `decisions.why` per decision |
| `chat` / `panel_reply` / `demo_chat` | low / 2000 / 1500 / 1000 | `buildChatInput` | `{ reply }` | `chat_messages` |

## Rules and why

- **No date math in the model.** `public/js/lib/booking.js` computes priority, decide-by and urgency. The validator rejects any ISO date in `why` that wasn't one of the given `decideBy` values, so a slip can't move a deadline.
- Wording: "typically", "typical window, not a guarantee". Urgent items say the voting window is shortened to 48 hours.
- If the call fails, the queue still shows with the default rule text (AC-DB-8).
- Never sees a ceiling.
