---
name: create-skill
description: "Add a new shared skill to the GroupTrip build team at .claude/skills/<skill-name>/SKILL.md and wire it to the agents that use it. Use when a repeatable procedure or checklist is needed by one or more agents."
argument-hint: "[procedure to capture]"
---

# Create skill

**Used by:** `team-builder`

Input: $ARGUMENTS (the procedure to capture).

1. Check `docs/expert-roster.md`'s skill matrix for an existing skill to extend instead.
2. Name: lowercase-hyphenated, verb- or noun-phrase (`rate-limit-check`). Don't reuse built-in names such as `security-review`, `code-review`, `simplify`, `init` or `run`.
3. Write `.claude/skills/<name>/SKILL.md`:
   ```
   ---
   name: <name>
   description: <what it does>. Use when <triggers>.   (≤ ~300 chars, specific)
   ---
   # <Title>
   **Used by:** <agent list>
   <steps / checklist / template. Concise, under 500 lines. Supporting files next to SKILL.md.>
   ```
   Add `user-invocable: false` for protocol-only skills. Don't set `disable-model-invocation: true` on a skill that agents preload: it would then be skipped.
4. Add the skill to each using agent's `skills:` list.
5. Update the skill matrix in `docs/expert-roster.md` and add a build-log entry.
