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
