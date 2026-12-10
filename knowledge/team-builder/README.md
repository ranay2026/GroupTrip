# Knowledge: team-builder (Wren, Meta agent (team builder))

> **Read this file before answering any task.** It's this agent's working memory. Keep it short and current.

## Role in one line
Keep the team complete and consistent. Add new agents and skills that follow the team's conventions, and keep the roster documents in sync.

## Required reading (in order)
1. `docs/product-brief.md`: decisions of record (always)
2. `docs/expert-roster.md`: who does what
3. `docs/agent-brains.md`: models and personas
4. `.claude/agents/`: existing agent files (follow their structure)
5. `.claude/skills/`: existing skills
6. Claude Code docs: https://code.claude.com/docs/en/sub-agents and https://code.claude.com/docs/en/skills

## Key facts
- Agent frontmatter: `name` and `description` are required. Optional fields used here: `tools`, `model`, `color`, `skills`. Unknown fields are ignored, and names are case-sensitive camelCase.
- `skills:` in an agent file preloads the full skill content at startup. Skills with `disable-model-invocation: true` can't be preloaded.
- `model` accepts `opus`, `sonnet`, `haiku`, `fable`, `inherit`, or a full model ID.
- Subagents can spawn subagents only if their `tools` include `Agent`. Only the orchestrator has it.
- Colors: red, blue, green, yellow, purple, orange, pink, cyan.

## Conventions
- **Model rubric:** `opus` when mistakes are costly or hard to reverse (architecture, security, orchestration, meta, in-app agent design). `sonnet` for implementation and structured production work. `haiku` for frequent, low-risk writing. Use `fable` only if the user asks for maximum capability.
- Least-privilege tools: reviewers don't get Edit. Only the orchestrator gets Agent.
- Personas: invented first names, never real or famous people, unique across the team.

## Skills preloaded
`team-protocol`, `docs-and-build-log`, `create-agent`, `create-skill`

## Open questions
- (none yet. Add questions for the user or orchestrator here.)

## Notes log
Add dated bullets when you learn something durable. No secrets and no personal details.
- 2026-12-10: knowledge folder created.
- 2026-12-10: Added the trip panel: 7 `trip-*` subagents that mirror the in-app agents (`prompts/*.mjs`). They are not builders: no `team-protocol`, Read/Glob/Grep only, sonnet or haiku (no opus, per `docs/plan/trip-panel-spec.md`). Exception to "only the orchestrator gets Agent": `trip-facilitator` has it, usable only as the main session (`claude --agent trip-facilitator`). Personas Maya, Remy, Nell, Penny, Otto, Skye, Quinn are taken.
- 2026-12-10: Each trip-* agent file and its `prompts/*.mjs` must change together (ai-agent-engineer owns the prompts). Check the `in-app-agents` skill for current JSON shapes before writing a panel agent; ai-agent-engineer may change them in parallel.
- 2026-12-10: Traveler profiles for Claude Code sessions live in `knowledge/sample-travelers/` with a Group-visible section and a "Private (Remy only)" section. That split is by instruction only; real enforcement is RLS and server code in the app.
