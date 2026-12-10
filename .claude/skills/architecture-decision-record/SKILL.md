---
name: architecture-decision-record
description: "Write a short Architecture Decision Record (ADR) in docs/adr/ for a significant, hard-to-reverse technical decision. Use when choosing between technical options."
argument-hint: "[decision title]"
---

# Architecture Decision Record

**Used by:** `software-architect`, `orchestrator`, `devops-engineer`

Create `docs/adr/NNNN-kebab-title.md` (next number, zero-padded):

```
# NNNN. <Title>
Date: YYYY-MM-DD · Status: proposed | accepted | superseded by NNNN
## Context
## Options considered (with cost / benefit for each)
## Decision
## Consequences (good, bad, follow-ups)
## Brief check (which product-brief decisions this touches)
```

Keep it under one page. If a decision would change the product brief, mark it **proposed** and escalate to the user via the orchestrator.
