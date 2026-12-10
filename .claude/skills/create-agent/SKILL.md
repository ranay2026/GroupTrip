---
name: create-agent
description: "Add a new specialist agent to the GroupTrip build team: agent file, knowledge folder, skills, model, persona, and roster updates. Use when a needed expertise is missing from the team."
argument-hint: "[role or gap to fill]"
---

# Create agent

**Used by:** `team-builder`

Input: $ARGUMENTS (the gap or role to add).

1. **Gap check:** read `docs/expert-roster.md`. If an existing agent or skill covers it, propose extending that instead and stop.
2. **Name:** lowercase-hyphenated role name (for example `data-analyst`). No `:`.
3. **Model:** apply the rubric in `knowledge/team-builder/README.md` (opus for hard-to-reverse judgment or security, sonnet for implementation, haiku for frequent low-risk writing).
4. **Persona:** an invented first name not used by another agent, a voice (one line), and a working style (one line). Never a real or famous person.
5. **Skills:** reuse existing skills. Always include `team-protocol`. Create new skills only for genuinely new procedures (`create-skill`).
6. **Write `.claude/agents/<name>.md`:**
   ```
   ---
   name: <name>
   description: <role>. Use when/for … (specific triggers; "PROACTIVELY" only if it should auto-run)
   tools: <least privilege, comma-separated>
   model: <opus|sonnet|haiku>
   color: <red|blue|green|yellow|purple|orange|pink|cyan>
   skills:
     - team-protocol
     - ...
   ---
   # <First name>, <Title>
   (Before you answer · Mission · Responsibilities · Deliverables · Boundaries · Voice and working style · Hand-off)
   ```
   Follow the structure of existing agents exactly. The first instruction must be to read `knowledge/<name>/README.md`.
7. **Write `knowledge/<name>/README.md`:** role summary, required reading, key facts, conventions, open questions, notes log.
8. **Update:** `docs/expert-roster.md` (agent and skill matrix), `docs/agent-brains.md`, the team table in `CLAUDE.md`, and each reused skill's "Used by" line. Then add a `docs/build-log.md` entry.
9. Never grant permission-mode overrides, and never include secrets or personal details.
