---
name: ux-flows
description: "Design GroupTrip user flows and screen wireframes in markdown/ASCII, with every state and the UI copy. Use before front-end work on a screen."
---

# UX flows

**Used by:** `ux-designer`, `frontend-developer`

Write `docs/ux/<feature>.md` containing:
1. **Flow**: numbered steps or a mermaid `flowchart`, from entry to outcome, including vetoes and deadlines.
2. **Wireframe** per screen (ASCII box layout, mobile width first, then desktop notes).
3. **States**: empty, loading, error, partial (some travelers haven't answered), locked, past deadline, demo (read-only).
4. **Copy**: exact strings for headings, buttons, helper text and errors. Plain, friendly, short.
5. **Privacy cues**: show "Only you and the trip agents can see this" next to the budget ceiling field. Other travelers see only aggregate results such as "fits everyone" or "over someone's limit".
6. **Accessibility notes** (from `accessibility-check`).

Key GroupTrip screens: sign-in (magic link), trip home, charter form, charter proposals and vote, decision board (options, score table, compromise view, approve/veto), decision log, demo trip.
