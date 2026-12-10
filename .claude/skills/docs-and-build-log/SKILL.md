---
name: docs-and-build-log
description: "Update GroupTrip documentation and add a build-log entry recording a prompt and what it produced. Use after any change that alters behavior, setup, decisions, or the team."
---

# Docs and build log

**Used by:** `technical-writer`, `orchestrator`, `product-manager`, `team-builder`

**Build-log entry** (append to `docs/build-log.md`):
```
## Entry N: <short title> (YYYY-MM-DD)
### Prompt
> <the prompt, verbatim, quoted>
### What was produced
| File | Contents |
### Notes
- <caveats, unverified items, follow-ups>
```

**Docs rules**
- One topic per file. Update `docs/README.md`'s index when adding a file.
- `docs/product-brief.md` changes only when the user changes a decision. Log it.
- Plain language, short sentences. Name env vars, never values. No personal details.
