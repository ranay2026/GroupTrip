---
name: peer-review
description: "Structured review of a GroupTrip change for correctness, simplicity, fit with the architecture and brief, tests and docs. Use when reviewing another agent's work before it is accepted."
argument-hint: "[files, diff or feature]"
---

# Peer review

**Used by:** `software-architect`, `security-reviewer`, `qa-tester`, `orchestrator`

Review the diff or files in $ARGUMENTS and report:

1. **Summary**: what the change does, in two lines.
2. **Blocking issues**: bugs, brief conflicts (`product-brief-guard`), privacy or security problems, missing tests for new logic.
3. **Non-blocking**: simplifications, naming, duplication, docs.
4. **Checks**: tests run (command and result), accessibility touched?, secrets scan clean?

Be specific: file:line, what is wrong, a suggested fix. Approve only when there are no blocking issues.
