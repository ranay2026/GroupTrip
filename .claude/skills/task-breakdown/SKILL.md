---
name: task-breakdown
description: "Break a feature or request into sequenced tasks, each with an owner agent, inputs, outputs, dependencies and acceptance criteria. Use when planning a feature, sprint or multi-layer fix."
argument-hint: "[feature or request]"
---

# Task breakdown

**Used by:** `orchestrator`, `product-manager`, `software-architect`

Produce a table and save it to `docs/plan/<feature>.md`:

| # | Task | Owner agent | Depends on | Inputs (files/docs) | Output | Acceptance criteria |
|---|------|-------------|-----------|---------------------|--------|--------------------|

Rules:
- One owner per task. Use agent names from `docs/expert-roster.md`.
- Tasks are at most about half a day each. Split anything larger.
- Order: stories → UX → architecture/contracts → DB → functions/agents → front end → QA → security → deploy → docs.
- Every task touching auth, RLS, budgets, prompts or secrets gets a follow-up `security-reviewer` task.
- Every code task gets a `qa-tester` task, unless the coding task includes its own tests and QA only needs to verify them.
- End with a "Risks / unknowns" list.

Arguments: $ARGUMENTS
