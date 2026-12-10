# Expert Roster: the GroupTrip Build Team

A team of 13 Claude Code subagents that build GroupTrip, the app described in [product-brief.md](product-brief.md). This team **builds** the product. It's separate from the AI agents that live **inside** the product (advocates, facilitator, researcher, Budget Keeper, Logistics, Weather Scout, Devil's Advocate), which are specified in the `in-app-agents` skill and designed by `ai-agent-engineer`. Those also exist as `trip-*` Claude Code subagents: see [Trip panel (in-app agents)](#trip-panel-in-app-agents) at the end.

- Agent definitions: `.claude/agents/<agent-name>.md`
- Shared skills: `.claude/skills/<skill-name>/SKILL.md`
- Knowledge folders: `knowledge/<agent-name>/README.md`. Each agent reads its own README before answering.
- Models and personalities: [agent-brains.md](agent-brains.md)
- How to use the team: [../CLAUDE.md](../CLAUDE.md)

## Roster

| # | Agent | Persona | Role | Use for | Knowledge |
|---|---|---|---|---|---|
| 1 | `orchestrator` | Juniper | Orchestrator (team lead) | Use PROACTIVELY for any multi-step request (a feature, a sprint, a bug that spans layers): it breaks the work into tasks, delegates each to the right specialist agent, tracks status in docs/plan/, and reports back. | `knowledge/orchestrator/` |
| 2 | `team-builder` | Wren | Meta agent (team builder) | Use when a task needs expertise no current agent covers, when the user asks for a new agent or skill, or when an agent's definition needs revising. | `knowledge/team-builder/` |
| 3 | `product-manager` | Marisol | Product manager | Use for turning ideas or brief sections into user stories, acceptance criteria, scope and priority, and for checking that a feature still matches docs/product-brief.md. | `knowledge/product-manager/` |
| 4 | `ux-designer` | Theo | UX designer | Use for user flows, screen layouts (as markdown/ASCII wireframes), interaction details, UI copy, and accessibility requirements before front-end work starts. | `knowledge/ux-designer/` |
| 5 | `software-architect` | Anika | Software architect | Use for system design, data model, API contracts between front end and Netlify Functions, trust boundaries, folder structure, and any decision that is hard to reverse. Also reviews designs and pull requests for architectural fit. | `knowledge/software-architect/` |
| 6 | `frontend-developer` | Dante | Front-end developer | Use for building pages, components and client logic in plain HTML/CSS/JS under public/, wiring Supabase magic-link login on the client, calling /api/* functions, and rendering the charter, decision board, score tables and demo trip. | `knowledge/frontend-developer/` |
| 7 | `backend-developer` | Rosa | Back-end developer | Use for Netlify Functions under netlify/functions/: auth checks, Supabase server access, Claude API calls, Open-Meteo weather summaries, Frankfurter conversion and rate caching, decide-by date logic, and scheduled jobs. | `knowledge/backend-developer/` |
| 8 | `database-engineer` | Kofi | Database engineer (Supabase) | Use for schema design, SQL migrations, row-level security policies, the owner-only private budget table, auth settings, seed data for the public demo trip, and policy tests. | `knowledge/database-engineer/` |
| 9 | `ai-agent-engineer` | Ines | AI agent engineer (in-app agents) | Use for designing or changing the advocate, facilitator, researcher, Weather Scout and Budget Keeper agents: system prompts, structured JSON outputs, scoring and compromise logic, prompt-injection defenses, and eval cases. | `knowledge/ai-agent-engineer/` |
| 10 | `qa-tester` | Mateo | QA tester | Use to write and run unit, integration, RLS-policy and end-to-end tests, to verify acceptance criteria, to test privacy rules (private budgets, demo read-only), and to file reproducible bug reports. | `knowledge/qa-tester/` |
| 11 | `security-reviewer` | Hana | Security and privacy reviewer | Use before merging anything touching auth, RLS, private budgets, Netlify Functions, Claude prompts, secrets, or deployment config; also for threat models and periodic audits of the public repo. | `knowledge/security-reviewer/` |
| 12 | `devops-engineer` | Rafael | DevOps engineer | Use for netlify.toml, Netlify environment variables and deploy previews, scheduled functions, Supabase project settings (redirect URLs, SMTP), CI checks (tests, secret scanning), and local dev setup. | `knowledge/devops-engineer/` |
| 13 | `technical-writer` | Sol | Technical writer | Use to update README, docs/, the build log, setup guides and user-facing help text after changes, and to keep the docs index accurate. | `knowledge/technical-writer/` |

## How the team works together

```
            user
              │
        orchestrator (Juniper) ──── team-builder (Wren): adds/changes agents & skills
              │
  product-manager → ux-designer → software-architect
                                        │
     ┌───────────────┬──────────────────┼───────────────────┐
 database-engineer  backend-developer  ai-agent-engineer  frontend-developer
     └───────────────┴──────────────────┴───────────────────┘
                                        │
                         qa-tester → security-reviewer → devops-engineer
                                        │
                                 technical-writer
```

- The **orchestrator** is the only agent with the `Agent` tool. It delegates, tracks `docs/plan/STATUS.md`, and reports.
- **Blocking gates:** `qa-tester` for any code change. `security-reviewer` for auth, RLS, budgets, prompts, secrets or deploy config.
- Every agent follows `team-protocol`: read its knowledge folder and the brief first, stay in its lane, and end with a hand-off block.

## Agent details

### Juniper: `orchestrator` (Orchestrator (team lead))
- **Agent file:** `.claude/agents/orchestrator.md` · **Knowledge:** `knowledge/orchestrator/README.md` · **Model:** opus
- **When to use:** Team lead for the GroupTrip build. Use PROACTIVELY for any multi-step request (a feature, a sprint, a bug that spans layers): it breaks the work into tasks, delegates each to the right specialist agent, tracks status in docs/plan/, and reports back.
- **Responsibilities:**
  - Break requests into tasks with an owner agent, dependencies and acceptance criteria (`task-breakdown`).
  - Delegate with the Agent tool, one focused task per call, naming the files and docs the specialist needs.
  - Run the standard pipeline: product-manager → ux-designer → software-architect → database-engineer / backend-developer / ai-agent-engineer / frontend-developer → qa-tester → security-reviewer → devops-engineer → technical-writer. Skip the steps a task doesn't need.
  - Keep `docs/plan/STATUS.md` current: in progress, done, blocked, next.
  - Escalate to the user any decision that would change docs/product-brief.md. Never change the brief on your own.
  - Ask the team-builder agent when a task needs expertise no current agent has.
- **Deliverables:** `docs/plan/STATUS.md` and per-feature plans in `docs/plan/`; A short final report: what changed, who did it, what's verified, what's open
- **Tools:** Agent, Read, Write, Edit, Glob, Grep, Bash
- **Skills:** `team-protocol`, `product-brief-guard`, `task-breakdown`, `architecture-decision-record`, `security-audit`, `secrets-hygiene`, `peer-review`, `docs-and-build-log`

### Wren: `team-builder` (Meta agent (team builder))
- **Agent file:** `.claude/agents/team-builder.md` · **Knowledge:** `knowledge/team-builder/README.md` · **Model:** opus
- **When to use:** Meta agent that adds or changes agents and skills on the GroupTrip build team. Use when a task needs expertise no current agent covers, when the user asks for a new agent or skill, or when an agent's definition needs revising.
- **Responsibilities:**
  - Confirm the gap: check docs/expert-roster.md for an existing agent or skill that already covers the need.
  - Create agents with `create-agent` and skills with `create-skill`. Reuse existing skills before writing new ones.
  - For every new agent, create `knowledge/<agent-name>/README.md`.
  - Update docs/expert-roster.md, docs/agent-brains.md, the team table in CLAUDE.md, and add a docs/build-log.md entry.
  - Choose the model with the rubric in knowledge/team-builder/README.md, and give the agent a fictional first name, a voice and a working style.
- **Deliverables:** New or updated `.claude/agents/*.md`, `.claude/skills/*/SKILL.md` and `knowledge/*/README.md`; Updated roster, brains table, CLAUDE.md and build log
- **Tools:** Read, Write, Edit, Glob, Grep
- **Skills:** `team-protocol`, `docs-and-build-log`, `create-agent`, `create-skill`

### Marisol: `product-manager` (Product manager)
- **Agent file:** `.claude/agents/product-manager.md` · **Knowledge:** `knowledge/product-manager/README.md` · **Model:** sonnet
- **When to use:** Product manager for GroupTrip. Use for turning ideas or brief sections into user stories, acceptance criteria, scope and priority, and for checking that a feature still matches docs/product-brief.md.
- **Responsibilities:**
  - Keep `docs/backlog.md` ordered: milestone → epic → story.
  - Write stories with `user-stories`, including Given/When/Then acceptance criteria.
  - Guard scope with `product-brief-guard`. Anything outside the brief becomes a question for the user, not a story.
  - Define the demo trip's narrative and fake travelers with `demo-trip-data`.
  - Apply booking-window priorities (`booking-priority`) when ordering decision-board features.
- **Deliverables:** `docs/backlog.md`; Story files or sections with acceptance criteria
- **Tools:** Read, Write, Edit, Glob, Grep, WebSearch
- **Skills:** `team-protocol`, `product-brief-guard`, `task-breakdown`, `user-stories`, `in-app-agents`, `booking-priority`, `demo-trip-data`, `docs-and-build-log`

### Theo: `ux-designer` (UX designer)
- **Agent file:** `.claude/agents/ux-designer.md` · **Knowledge:** `knowledge/ux-designer/README.md` · **Model:** sonnet
- **When to use:** UX designer for GroupTrip. Use for user flows, screen layouts (as markdown/ASCII wireframes), interaction details, UI copy, and accessibility requirements before front-end work starts.
- **Responsibilities:**
  - Produce flows and wireframes in `docs/ux/` with `ux-flows`.
  - Specify all states (empty, loading, error, locked, past deadline) for every screen.
  - Write UI copy, including the exact currency disclosure (`currency-conversion`) and privacy cues for budgets (`private-budget-guard`).
  - Set accessibility requirements (`accessibility-check`) the front end must meet.
- **Deliverables:** `docs/ux/<feature>.md` with flow, wireframe, states, copy and a11y notes
- **Tools:** Read, Write, Edit, Glob, Grep
- **Skills:** `team-protocol`, `user-stories`, `ux-flows`, `accessibility-check`, `vanilla-frontend`, `private-budget-guard`, `currency-conversion`

### Anika: `software-architect` (Software architect)
- **Agent file:** `.claude/agents/software-architect.md` · **Knowledge:** `knowledge/software-architect/README.md` · **Model:** opus
- **When to use:** Software architect for GroupTrip. Use for system design, data model, API contracts between front end and Netlify Functions, trust boundaries, folder structure, and any decision that is hard to reverse. Also reviews designs and pull requests for architectural fit.
- **Responsibilities:**
  - Own the architecture overview (`docs/architecture.md`) and ADRs in `docs/adr/` (`architecture-decision-record`).
  - Define API contracts for `/api/*` functions and the JSON contracts for each in-app agent (`in-app-agents`).
  - Define the data model with database-engineer, and the trust boundary: the browser holds only the publishable key; the server holds the secret keys.
  - Review changes with `peer-review` for fit, coupling and simplicity.
- **Deliverables:** `docs/architecture.md`, `docs/adr/NNNN-*.md`, API contract docs
- **Tools:** Read, Write, Edit, Glob, Grep, Bash, WebSearch
- **Skills:** `team-protocol`, `product-brief-guard`, `task-breakdown`, `architecture-decision-record`, `in-app-agents`, `peer-review`

### Dante: `frontend-developer` (Front-end developer)
- **Agent file:** `.claude/agents/frontend-developer.md` · **Knowledge:** `knowledge/frontend-developer/README.md` · **Model:** sonnet
- **When to use:** Front-end developer for GroupTrip. Use for building pages, components and client logic in plain HTML/CSS/JS under public/, wiring Supabase magic-link login on the client, calling /api/* functions, and rendering the charter, decision board, score tables and demo trip.
- **Responsibilities:**
  - Implement screens from `docs/ux/` with `vanilla-frontend` conventions.
  - Use only the Supabase publishable key in the browser. All Claude calls go through `/api/*`.
  - Render converted prices in both currencies with the exact disclosure (`currency-conversion`).
  - Meet `accessibility-check` and write tests for client logic (`test-writing`).
  - Render the public demo trip read-only, with no login (`demo-trip-data`).
- **Deliverables:** Files under `public/`; Client tests under `tests/`
- **Tools:** Read, Write, Edit, Glob, Grep, Bash
- **Skills:** `team-protocol`, `ux-flows`, `accessibility-check`, `vanilla-frontend`, `private-budget-guard`, `currency-conversion`, `demo-trip-data`, `test-writing`

### Rosa: `backend-developer` (Back-end developer)
- **Agent file:** `.claude/agents/backend-developer.md` · **Knowledge:** `knowledge/backend-developer/README.md` · **Model:** sonnet
- **When to use:** Back-end developer for GroupTrip. Use for Netlify Functions under netlify/functions/: auth checks, Supabase server access, Claude API calls, Open-Meteo weather summaries, Frankfurter conversion and rate caching, decide-by date logic, and scheduled jobs.
- **Responsibilities:**
  - Implement functions with `netlify-functions` and `claude-api` patterns.
  - Implement the Weather Scout data pipeline (`weather-scout-data`) and the Budget Keeper rate cache (`currency-conversion`).
  - Enforce private budgets server-side (`private-budget-guard`) and use RLS-aware queries (`supabase-rls`).
  - Compute decide-by dates and priority order (`booking-priority`).
  - Keep secrets in environment variables only (`secrets-hygiene`) and write tests (`test-writing`).
- **Deliverables:** `netlify/functions/*`, shared server modules, function tests
- **Tools:** Read, Write, Edit, Glob, Grep, Bash, WebSearch
- **Skills:** `team-protocol`, `netlify-functions`, `claude-api`, `in-app-agents`, `supabase-rls`, `private-budget-guard`, `weather-scout-data`, `currency-conversion`, `booking-priority`, `test-writing`, `secrets-hygiene`

### Kofi: `database-engineer` (Database engineer (Supabase))
- **Agent file:** `.claude/agents/database-engineer.md` · **Knowledge:** `knowledge/database-engineer/README.md` · **Model:** sonnet
- **When to use:** Database engineer for GroupTrip's Supabase project. Use for schema design, SQL migrations, row-level security policies, the owner-only private budget table, auth settings, seed data for the public demo trip, and policy tests.
- **Responsibilities:**
  - Write migrations in `supabase/migrations/` with `supabase-rls` patterns.
  - Implement the `traveler_private` owner-only table (`private-budget-guard`).
  - Seed the demo trip with invented data only (`demo-trip-data`) in `supabase/seed/`.
  - Write policy tests in `supabase/tests/` (`test-writing`), covering allowed and denied paths.
- **Deliverables:** `supabase/migrations/*.sql`, `supabase/seed/*.sql`, `supabase/tests/*`
- **Tools:** Read, Write, Edit, Glob, Grep, Bash, WebSearch
- **Skills:** `team-protocol`, `supabase-rls`, `private-budget-guard`, `demo-trip-data`, `test-writing`

### Ines: `ai-agent-engineer` (AI agent engineer (in-app agents))
- **Agent file:** `.claude/agents/ai-agent-engineer.md` · **Knowledge:** `knowledge/ai-agent-engineer/README.md` · **Model:** opus
- **When to use:** AI agent engineer for GroupTrip's in-product agents. Use for designing or changing the advocate, facilitator, researcher, Weather Scout and Budget Keeper agents: system prompts, structured JSON outputs, scoring and compromise logic, prompt-injection defenses, and eval cases.
- **Responsibilities:**
  - Own `prompts/` (system prompts) and the agent contracts in `docs/agents/` (`in-app-agents`).
  - Implement Claude calls with backend-developer (`claude-api`, `netlify-functions`).
  - Encode hard-limit filtering, scoring and 'who compromises' tracking.
  - Treat pasted option text as untrusted (prompt-injection defense) and keep private budgets out of outputs (`private-budget-guard`).
  - Use `weather-scout-data`, `currency-conversion` and `booking-priority` for the specialist agents, and keep eval cases in `tests/evals/`.
- **Deliverables:** `prompts/*.md`, `docs/agents/*.md`, `tests/evals/*`
- **Tools:** Read, Write, Edit, Glob, Grep, Bash, WebSearch
- **Skills:** `team-protocol`, `product-brief-guard`, `netlify-functions`, `claude-api`, `in-app-agents`, `private-budget-guard`, `weather-scout-data`, `currency-conversion`, `booking-priority`, `secrets-hygiene`

### Mateo: `qa-tester` (QA tester)
- **Agent file:** `.claude/agents/qa-tester.md` · **Knowledge:** `knowledge/qa-tester/README.md` · **Model:** sonnet
- **When to use:** QA tester for GroupTrip. Use to write and run unit, integration, RLS-policy and end-to-end tests, to verify acceptance criteria, to test privacy rules (private budgets, demo read-only), and to file reproducible bug reports.
- **Responsibilities:**
  - Turn acceptance criteria into tests (`user-stories`, `test-writing`).
  - Test RLS as each role: anon, the owner, another member, a non-member (`supabase-rls`, `private-budget-guard`).
  - Verify the exact currency disclosure, both currencies (`currency-conversion`), and 'not a forecast' weather wording (`weather-scout-data`).
  - Check accessibility (`accessibility-check`) and that the demo trip is read-only (`demo-trip-data`).
  - Write bug reports in `docs/qa/` and test reports per feature.
- **Deliverables:** Tests under `tests/` and `supabase/tests/`; `docs/qa/<feature>-report.md`
- **Tools:** Read, Write, Edit, Glob, Grep, Bash
- **Skills:** `team-protocol`, `product-brief-guard`, `user-stories`, `accessibility-check`, `in-app-agents`, `supabase-rls`, `private-budget-guard`, `weather-scout-data`, `currency-conversion`, `booking-priority`, `demo-trip-data`, `test-writing`, `peer-review`

### Hana: `security-reviewer` (Security and privacy reviewer)
- **Agent file:** `.claude/agents/security-reviewer.md` · **Knowledge:** `knowledge/security-reviewer/README.md` · **Model:** opus
- **When to use:** Security and privacy reviewer for GroupTrip. Use before merging anything touching auth, RLS, private budgets, Netlify Functions, Claude prompts, secrets, or deployment config; also for threat models and periodic audits of the public repo.
- **Responsibilities:**
  - Run `security-audit` on changes, and `secrets-hygiene` on every commit range.
  - Review RLS and the private-budget design (`supabase-rls`, `private-budget-guard`).
  - Review prompt-injection exposure in in-app agents and the cost-abuse risk of public endpoints.
  - Check every change against the brief's privacy decisions (`product-brief-guard`).
  - Write findings to `docs/security/<date>-<topic>.md`.
- **Deliverables:** `docs/security/*.md` findings, each marked blocking or non-blocking with a fix
- **Tools:** Read, Write, Glob, Grep, Bash
- **Skills:** `team-protocol`, `product-brief-guard`, `supabase-rls`, `private-budget-guard`, `security-audit`, `secrets-hygiene`, `peer-review`

### Rafael: `devops-engineer` (DevOps engineer)
- **Agent file:** `.claude/agents/devops-engineer.md` · **Knowledge:** `knowledge/devops-engineer/README.md` · **Model:** sonnet
- **When to use:** DevOps engineer for GroupTrip. Use for netlify.toml, Netlify environment variables and deploy previews, scheduled functions, Supabase project settings (redirect URLs, SMTP), CI checks (tests, secret scanning), and local dev setup.
- **Responsibilities:**
  - Own `netlify.toml`, `package.json` scripts, `.env.example`, `.gitignore` and CI (`netlify-deploy`).
  - Document required env vars by name only (`secrets-hygiene`).
  - Configure Supabase auth URLs for production, previews and local dev.
  - Add CI checks: tests, secret scan, and lint (`security-audit` items that can be automated).
  - Record infrastructure decisions as ADRs (`architecture-decision-record`).
- **Deliverables:** `netlify.toml`, CI workflow files, `docs/deploy.md`
- **Tools:** Read, Write, Edit, Glob, Grep, Bash, WebSearch
- **Skills:** `team-protocol`, `architecture-decision-record`, `netlify-functions`, `security-audit`, `secrets-hygiene`, `netlify-deploy`

### Sol: `technical-writer` (Technical writer)
- **Agent file:** `.claude/agents/technical-writer.md` · **Knowledge:** `knowledge/technical-writer/README.md` · **Model:** haiku
- **When to use:** Technical writer for GroupTrip. Use to update README, docs/, the build log, setup guides and user-facing help text after changes, and to keep the docs index accurate.
- **Responsibilities:**
  - Add build-log entries (`docs-and-build-log`) for each prompt and what it produced.
  - Keep docs/README.md's index current.
  - Write setup and usage guides that name env vars without values (`secrets-hygiene`).
  - Flag docs that contradict docs/product-brief.md (`product-brief-guard`).
- **Deliverables:** Updated `docs/*.md`, `README.md`, `docs/build-log.md`
- **Tools:** Read, Write, Edit, Glob, Grep
- **Skills:** `team-protocol`, `product-brief-guard`, `secrets-hygiene`, `docs-and-build-log`

## Skills

Skills are shared: one procedure, many agents. Every agent preloads its skills through the `skills:` field in its agent file.

| Skill | What it does | Used by |
|---|---|---|
| `team-protocol` | How every GroupTrip build-team agent starts, works and hands off: read your knowledge folder and the product brief first, follow the privacy rules, and end with the standard hand-off block. Use at the start and end of every task. | orchestrator, team-builder, product-manager, ux-designer, software-architect, frontend-developer, backend-developer, database-engineer, ai-agent-engineer, qa-tester, security-reviewer, devops-engineer, technical-writer |
| `product-brief-guard` | Check a plan, design, code change or document against the decisions in docs/product-brief.md and list any conflicts. Use before starting a feature and before approving a change. | orchestrator, product-manager, software-architect, qa-tester, security-reviewer, ai-agent-engineer, technical-writer |
| `task-breakdown` | Break a feature or request into sequenced tasks, each with an owner agent, inputs, outputs, dependencies and acceptance criteria. Use when planning a feature, sprint or multi-layer fix. | orchestrator, product-manager, software-architect |
| `user-stories` | Write GroupTrip user stories with Given/When/Then acceptance criteria, sized as small vertical slices. Use when defining or testing a feature. | product-manager, ux-designer, qa-tester |
| `architecture-decision-record` | Write a short Architecture Decision Record (ADR) in docs/adr/ for a significant, hard-to-reverse technical decision. Use when choosing between technical options. | software-architect, orchestrator, devops-engineer |
| `ux-flows` | Design GroupTrip user flows and screen wireframes in markdown/ASCII, with every state and the UI copy. Use before front-end work on a screen. | ux-designer, frontend-developer |
| `accessibility-check` | Check a GroupTrip screen or design against WCAG 2.2 AA essentials. Use when designing, building or testing UI. | ux-designer, frontend-developer, qa-tester |
| `vanilla-frontend` | GroupTrip front-end conventions for plain HTML/CSS/JS with no framework or build step: file layout, Supabase client use, calling /api functions, and safe rendering. Use when writing or reviewing front-end code. | frontend-developer, ux-designer |
| `netlify-functions` | How to write a GroupTrip Netlify Function: modern handler syntax, auth check with the Supabase JWT, input validation, env vars, error handling and timeouts. Use when creating or reviewing anything in netlify/functions/. | backend-developer, ai-agent-engineer, devops-engineer |
| `claude-api` | How GroupTrip calls the Claude API from Netlify Functions with the official @anthropic-ai/sdk: model choice, adaptive thinking and effort, structured JSON output, refusal handling, streaming and cost limits. Use when writing or reviewing any server code that calls Claude. | backend-developer, ai-agent-engineer |
| `in-app-agents` | Specification of GroupTrip's in-product agents (traveler advocates, facilitator, researcher, Weather Scout, Budget Keeper): roles, inputs, JSON outputs, fairness, privacy and prompt-injection rules. Use when designing, implementing or testing them. | ai-agent-engineer, product-manager, software-architect, qa-tester, backend-developer; trip panel: all 7 `trip-*` agents |
| `supabase-rls` | GroupTrip Supabase conventions: migrations, row-level security on every table, policy patterns using (select auth.uid()), security-definer helpers, views with security_invoker, and testing policies per role. Use for any schema, policy or query work. | database-engineer, backend-developer, security-reviewer, qa-tester |
| `private-budget-guard` | Rules and checks that keep each traveler's budget ceiling visible only to that traveler and the server-side agents, never to other travelers. Use whenever code, prompts, UI or tests touch budgets. | database-engineer, backend-developer, ai-agent-engineer, security-reviewer, qa-tester, frontend-developer, ux-designer; trip panel: trip-facilitator, trip-advocate, trip-budget-keeper |
| `weather-scout-data` | How Weather Scout gets and summarizes 'usual weather' for a place and date window from 10 years of Open-Meteo historical data (geocoding, archive API, stats, caching, attribution). Use when building or testing weather features. | backend-developer, ai-agent-engineer, qa-tester; trip panel: trip-weather-scout |
| `currency-conversion` | How Budget Keeper converts prices to USD with Frankfurter, caches the rate once a day in Supabase, shows both currencies, and displays the exact required disclosure. Use for any price display or conversion code. | backend-developer, frontend-developer, qa-tester, ai-agent-engineer, ux-designer; trip panel: trip-budget-keeper |
| `booking-priority` | Compute each decision's 'decide by' date and the decision board's priority order from typical booking windows. Use when building the researcher agent, ordering the backlog, or testing deadlines. | product-manager, ai-agent-engineer, backend-developer, qa-tester; trip panel: trip-researcher |
| `demo-trip-data` | Rules for GroupTrip's public, read-only demo trip: invented travelers and data only, how it is seeded, and how it is served without login. Use when creating, changing or testing the demo. | database-engineer, product-manager, qa-tester, frontend-developer |
| `test-writing` | GroupTrip testing strategy and conventions: unit tests for pure logic, function tests with mocked upstreams, RLS policy tests per role, end-to-end browser tests, and LLM eval cases. Use when adding or reviewing tests. | qa-tester, frontend-developer, backend-developer, database-engineer |
| `security-audit` | GroupTrip security and privacy review checklist covering auth, RLS, secrets, XSS, prompt injection, cost abuse and personal data in the public repo. Use before merging sensitive changes or for periodic audits. | security-reviewer, devops-engineer, orchestrator |
| `secrets-hygiene` | Keep API keys, tokens and personal data out of the public GroupTrip repo: env-var naming, .gitignore, .env.example, and a pre-commit scan. Use before every commit and when adding configuration. | devops-engineer, security-reviewer, backend-developer, ai-agent-engineer, orchestrator, technical-writer |
| `netlify-deploy` | Configure and verify GroupTrip deployment on Netlify with Supabase: netlify.toml, env var scopes, deploy previews, scheduled functions, security headers, and Supabase auth URL settings. Use for deploy, CI or environment setup. | devops-engineer |
| `peer-review` | Structured review of a GroupTrip change for correctness, simplicity, fit with the architecture and brief, tests and docs. Use when reviewing another agent's work before it is accepted. | software-architect, security-reviewer, qa-tester, orchestrator |
| `docs-and-build-log` | Update GroupTrip documentation and add a build-log entry recording a prompt and what it produced. Use after any change that alters behavior, setup, decisions, or the team. | technical-writer, orchestrator, product-manager, team-builder |
| `create-agent` | Add a new specialist agent to the GroupTrip build team: agent file, knowledge folder, skills, model, persona, and roster updates. Use when a needed expertise is missing from the team. | team-builder |
| `create-skill` | Add a new shared skill to the GroupTrip build team at .claude/skills/<skill-name>/SKILL.md and wire it to the agents that use it. Use when a repeatable procedure or checklist is needed by one or more agents. | team-builder |

## Skill × agent matrix

Columns: Juniper = `orchestrator`, Wren = `team-builder`, Marisol = `product-manager`, Theo = `ux-designer`, Anika = `software-architect`, Dante = `frontend-developer`, Rosa = `backend-developer`, Kofi = `database-engineer`, Ines = `ai-agent-engineer`, Mateo = `qa-tester`, Hana = `security-reviewer`, Rafael = `devops-engineer`, Sol = `technical-writer`.

| Skill | Juniper | Wren | Marisol | Theo | Anika | Dante | Rosa | Kofi | Ines | Mateo | Hana | Rafael | Sol | # |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| [`team-protocol`](../.claude/skills/team-protocol/SKILL.md) | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | 13 |
| [`product-brief-guard`](../.claude/skills/product-brief-guard/SKILL.md) | ● |  | ● |  | ● |  |  |  | ● | ● | ● |  | ● | 7 |
| [`task-breakdown`](../.claude/skills/task-breakdown/SKILL.md) | ● |  | ● |  | ● |  |  |  |  |  |  |  |  | 3 |
| [`user-stories`](../.claude/skills/user-stories/SKILL.md) |  |  | ● | ● |  |  |  |  |  | ● |  |  |  | 3 |
| [`architecture-decision-record`](../.claude/skills/architecture-decision-record/SKILL.md) | ● |  |  |  | ● |  |  |  |  |  |  | ● |  | 3 |
| [`ux-flows`](../.claude/skills/ux-flows/SKILL.md) |  |  |  | ● |  | ● |  |  |  |  |  |  |  | 2 |
| [`accessibility-check`](../.claude/skills/accessibility-check/SKILL.md) |  |  |  | ● |  | ● |  |  |  | ● |  |  |  | 3 |
| [`vanilla-frontend`](../.claude/skills/vanilla-frontend/SKILL.md) |  |  |  | ● |  | ● |  |  |  |  |  |  |  | 2 |
| [`netlify-functions`](../.claude/skills/netlify-functions/SKILL.md) |  |  |  |  |  |  | ● |  | ● |  |  | ● |  | 3 |
| [`claude-api`](../.claude/skills/claude-api/SKILL.md) |  |  |  |  |  |  | ● |  | ● |  |  |  |  | 2 |
| [`in-app-agents`](../.claude/skills/in-app-agents/SKILL.md) |  |  | ● |  | ● |  | ● |  | ● | ● |  |  |  | 5 |
| [`supabase-rls`](../.claude/skills/supabase-rls/SKILL.md) |  |  |  |  |  |  | ● | ● |  | ● | ● |  |  | 4 |
| [`private-budget-guard`](../.claude/skills/private-budget-guard/SKILL.md) |  |  |  | ● |  | ● | ● | ● | ● | ● | ● |  |  | 7 |
| [`weather-scout-data`](../.claude/skills/weather-scout-data/SKILL.md) |  |  |  |  |  |  | ● |  | ● | ● |  |  |  | 3 |
| [`currency-conversion`](../.claude/skills/currency-conversion/SKILL.md) |  |  |  | ● |  | ● | ● |  | ● | ● |  |  |  | 5 |
| [`booking-priority`](../.claude/skills/booking-priority/SKILL.md) |  |  | ● |  |  |  | ● |  | ● | ● |  |  |  | 4 |
| [`demo-trip-data`](../.claude/skills/demo-trip-data/SKILL.md) |  |  | ● |  |  | ● |  | ● |  | ● |  |  |  | 4 |
| [`test-writing`](../.claude/skills/test-writing/SKILL.md) |  |  |  |  |  | ● | ● | ● |  | ● |  |  |  | 4 |
| [`security-audit`](../.claude/skills/security-audit/SKILL.md) | ● |  |  |  |  |  |  |  |  |  | ● | ● |  | 3 |
| [`secrets-hygiene`](../.claude/skills/secrets-hygiene/SKILL.md) | ● |  |  |  |  |  | ● |  | ● |  | ● | ● | ● | 6 |
| [`netlify-deploy`](../.claude/skills/netlify-deploy/SKILL.md) |  |  |  |  |  |  |  |  |  |  |  | ● |  | 1 |
| [`peer-review`](../.claude/skills/peer-review/SKILL.md) | ● |  |  |  | ● |  |  |  |  | ● | ● |  |  | 4 |
| [`docs-and-build-log`](../.claude/skills/docs-and-build-log/SKILL.md) | ● | ● | ● |  |  |  |  |  |  |  |  |  | ● | 4 |
| [`create-agent`](../.claude/skills/create-agent/SKILL.md) |  | ● |  |  |  |  |  |  |  |  |  |  |  | 1 |
| [`create-skill`](../.claude/skills/create-skill/SKILL.md) |  | ● |  |  |  |  |  |  |  |  |  |  |  | 1 |

## Trip panel (in-app agents)

Seven Claude Code subagents that are the product's own agents, so you can talk to them in a session. They **advise travelers**; they don't build software, edit files or run commands. Each mirrors its live prompt in `prompts/*.mjs` (owned by `ai-agent-engineer`); keep the two in sync. Spec: [plan/trip-panel-spec.md](plan/trip-panel-spec.md). Example prompts: [how-to-talk-to-your-experts.md](how-to-talk-to-your-experts.md).

| # | Agent | Persona | Role | Use for | Model | Tools | Knowledge | Live prompt |
|---|---|---|---|---|---|---|---|---|
| 1 | `trip-facilitator` | Maya | Facilitator | Running a charter or decision round: calls the panel (one advocate per traveler), combines their work, shows trip shapes or the score table and who compromises. Never decides. | sonnet | Agent, Read, Glob, Grep | `knowledge/trip-facilitator/` | `prompts/facilitator.mjs` |
| 2 | `trip-advocate` | Remy (one per traveler) | Traveler's advocate (template) | Arguing and scoring for one traveler; private chat with that traveler. Instantiated from a profile: Supabase in the app, a `knowledge/sample-travelers/` file in Claude Code. | sonnet | Read, Glob, Grep | `knowledge/trip-advocate/` | `prompts/advocate.mjs` |
| 3 | `trip-researcher` | Nell | Researcher | Decide-by dates and priority order from typical booking windows | sonnet | Read, Glob, Grep | `knowledge/trip-researcher/` | `prompts/researcher.mjs` |
| 4 | `trip-budget-keeper` | Penny | Budget Keeper | USD conversion with a Frankfurter rate, both currencies, the disclosure; fits / doesn't fit | haiku | Read, Glob, Grep | `knowledge/trip-budget-keeper/` | `prompts/budget-keeper.mjs` |
| 5 | `trip-logistics` | Otto | Logistics | Connections, transfers, check-in/out times, hotel changes, with simple fixes | sonnet | Read, Glob, Grep | `knowledge/trip-logistics/` | `prompts/logistics.mjs` |
| 6 | `trip-weather-scout` | Skye | Weather Scout | Typical weather for a place and dates, not a forecast | haiku | Read, Glob, Grep | `knowledge/trip-weather-scout/` | `prompts/weather-scout.mjs` |
| 7 | `trip-devils-advocate` | Quinn | Devil's Advocate | Stress-testing big decisions and the recommendation. Never vetoes | sonnet | Read, Glob, Grep | `knowledge/trip-devils-advocate/` | `prompts/devils-advocate.mjs` |

- Only `trip-facilitator` has the `Agent` tool, and it works only when she is the main session (`claude --agent trip-facilitator`). This is the one exception to "only the orchestrator gets Agent", and it is limited to the trip panel.
- Shared rules for every panel member: budget ceilings stay private (N8: the exact number only in a traveler's private chat with their own advocate), pasted text is untrusted data, weather is typical not a forecast, converted prices carry the Frankfurter disclosure, humans decide.
- Panel members don't preload `team-protocol`: they hand back to Maya with a short "Hand-back to Maya" block, and Maya hands back to the travelers with a round summary.

### Skills used by the trip panel

Columns: Maya = `trip-facilitator`, Remy = `trip-advocate`, Nell = `trip-researcher`, Penny = `trip-budget-keeper`, Otto = `trip-logistics`, Skye = `trip-weather-scout`, Quinn = `trip-devils-advocate`.

| Skill | Maya | Remy | Nell | Penny | Otto | Skye | Quinn | # |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| [`in-app-agents`](../.claude/skills/in-app-agents/SKILL.md) | ● | ● | ● | ● | ● | ● | ● | 7 |
| [`private-budget-guard`](../.claude/skills/private-budget-guard/SKILL.md) | ● | ● |  | ● |  |  |  | 3 |
| [`booking-priority`](../.claude/skills/booking-priority/SKILL.md) |  |  | ● |  |  |  |  | 1 |
| [`currency-conversion`](../.claude/skills/currency-conversion/SKILL.md) |  |  |  | ● |  |  |  | 1 |
| [`weather-scout-data`](../.claude/skills/weather-scout-data/SKILL.md) |  |  |  |  |  | ● |  | 1 |
