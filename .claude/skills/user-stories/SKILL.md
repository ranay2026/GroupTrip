---
name: user-stories
description: "Write GroupTrip user stories with Given/When/Then acceptance criteria, sized as small vertical slices. Use when defining or testing a feature."
---

# User stories

**Used by:** `product-manager`, `ux-designer`, `qa-tester`

Format each story as:

```
### <ID> <short title>
As a <traveler | trip organizer | demo visitor>, I want <capability> so that <group benefit>.
Priority: <milestone> · Size: S/M/L · Brief refs: <decision numbers from product-brief-guard>
Acceptance criteria:
- Given … When … Then …
Privacy check: <what must NOT be visible to whom>
Out of scope: …
```

Guidelines:
- Personas: *traveler* (any group member), *organizer* (created the trip), *demo visitor* (not logged in).
- Each story must be demo-able end to end, however thinly.
- Always include at least one negative criterion (what must not happen), especially for budgets, vetoes and deadlines.
- IDs: `CH-n` charter, `DB-n` decision board, `WX-n` weather, `FX-n` currency, `AU-n` auth, `DM-n` demo, `OP-n` ops.
