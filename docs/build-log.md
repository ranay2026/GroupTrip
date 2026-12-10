# Build Log

A record of each prompt given to the AI coding agent and what it produced.

---

## Entry 1: Research docs and product brief (2026-12-10)

### Prompt

> This repo is a class project: a group trip planning web app where a team of AI agents lives inside the product and helps a group of friends agree on a trip, first the big picture, then the particulars.
>
> Step 1: Research these topics and save them in a docs/ folder, one markdown file per topic plus a README index with sources:
> - How groups plan trips together: common conflicts (budget, pace, interests), consensus and voting methods that work for small groups, and how to keep planning from stalling
> - Typical booking windows for flights, hotels, car rentals, and limited-inventory stays (unique or historic lodging), so the app can set "decide by" dates and priority order
> - Open-Meteo: the Historical Weather API and the Geocoding API (free, no key), and how to summarize "usual weather" for a date window from the past 10 years, including temperature, rain and cloud cover
> - Frankfurter (https://frankfurter.dev, free, no key): latest and historical exchange rates
> - Supabase: magic-link login and row-level security, including how to keep one column (a private budget) visible only to its owner and the server
> - Netlify Functions calling the Claude API with the key kept in environment variables
>
> Step 2: Create docs/product-brief.md that records these decisions exactly:
> - Stack: plain HTML/JS front end, Netlify Functions for all Claude API calls (ANTHROPIC_API_KEY only in Netlify environment variables), Supabase for data and magic-link login.
> - Phase 1, Trip Charter: each traveler states trip shape (multi-city vs one base), time-of-year window, trip length, budget band, vibe, and non-negotiables. Each traveler's advocate agent argues for them, the facilitator proposes 2–3 trip shapes, the group votes, and the charter locks with a commitment deadline.
> - Phase 2, Decision board: one decision at a time, checked against the charter. Travelers paste 2–3 candidate options. Options that break a hard limit are filtered out, advocates score the rest, the facilitator shows a score table and who compromises, humans approve or veto, and decisions are logged. Each decision has a "decide by" date; the researcher sets priority order from typical booking windows.
> - Weather Scout uses Open-Meteo historical data for usual expectations for the chosen dates, not forecasts.
> - Budget Keeper uses Frankfurter to convert prices to USD, shows both currencies, caches the rate once a day in Supabase, and shows this disclosure wherever converted prices appear: "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees."
> - Each traveler's budget ceiling is private: agents see it, other travelers do not.
> - A public, read-only demo trip with fake sample travelers so anyone can see the app working without logging in.
> - Privacy: the repo is public. No real personal data in the repo; real trip data lives only in Supabase behind row-level security.
>
> Step 3: Create docs/build-log.md and log this prompt and what you produced.
>
> Push everything to the main branch.

### What was produced

| File | Contents |
|---|---|
| `docs/README.md` | Index of all docs, research caveats, and the full source list grouped by topic |
| `docs/group-trip-planning.md` | Table of conflicts (budget, pace, interests, dates, workload, silent members). Practices that reduce conflict. Comparison of approval, score, ranked-choice, dot, fist-to-five and consensus methods. Recommended combination: approval vote plus fist-to-five for the charter, filter, score, then approve/veto for decisions. Anti-stall tactics (one decision at a time, decide-by defaults, commitment deadline, small option sets). |
| `docs/booking-windows.md` | Booking-window table (limited-inventory stays, vacation rentals, international and domestic flights, hotels, rental cars, timed tickets, campsites), the decision priority order, and a "decide by" formula with default lead times |
| `docs/open-meteo.md` | Geocoding API (`/v1/search`) and Historical Weather API (`/v1/archive`) parameters and daily variables. Method for pooling 10 years of data into typical highs and lows, rain chance, cloud-cover buckets and sunshine. Caching, limits, and CC BY 4.0 attribution. |
| `docs/frankfurter.md` | v1 endpoints (latest, historical, time series, currencies), v1 vs. v2, weekend/holiday behavior, unsupported currencies, a daily `fx_rates` cache table design, and the exact disclosure text |
| `docs/supabase-auth-rls.md` | Publishable vs. secret keys, `signInWithOtp` magic-link setup (60 s rate limit, 1 h expiry, redirect allow-list, SMTP), RLS patterns and pitfalls (definer functions, views). **Private budget design:** a separate owner-only `traveler_private` table that the server reads with the service key, plus why column privileges are a poor fit. Demo-trip policies. |
| `docs/netlify-functions-claude.md` | Env-var setup, a modern Function example calling the Claude Messages API, timeout limits and the one-agent-turn-per-request pattern, background and scheduled functions, and a security checklist |
| `docs/product-brief.md` | The decisions above, recorded as stated |
| `docs/build-log.md` | This log |

### Notes

- This session's network policy blocked direct requests to open-meteo.com, frankfurter.dev, supabase.com and docs.netlify.com, so API details come from web-search excerpts of the official docs plus prior knowledge. Unconfirmed details are marked ⚠️ in each file and should be checked before implementation.
- No application code was written in this step.

---

## Entry 2: Build team of agents and skills (2026-12-10)

### Prompt

> I'm going to build real software, and I want a team of agents that builds it for me. Using the research and documents in the docs folder (especially docs/product-brief.md), give me the list of agents a professional software team would need for this project (for example: product manager, UX designer, software architect, front-end developer, back-end developer, QA tester, security reviewer, DevOps). Include an orchestrator agent that runs the team and a meta agent that can add new agents. For each agent, define its skills (skills can be shared, so show which agents use each), give it a knowledge folder at knowledge/<agent-name>/ with a README that it reads before answering, pick the right model, and give it a personality (first name, voice, working style). Save the roster to docs/expert-roster.md and the model and personality table to docs/agent-brains.md. Read the official docs first (https://code.claude.com/docs/en/sub-agents and https://code.claude.com/docs/en/skills), build every agent in .claude/agents/ and every skill in .claude/skills/<skill-name>/SKILL.md, add a CLAUDE.md that explains the team and how to use it, add this prompt and its results to docs/build-log.md, and push everything to main. Do not put any API keys, real names or personal details in the repo.

### What was produced

| File(s) | Contents |
|---|---|
| `.claude/agents/*.md` (13) | `orchestrator`, `team-builder` (meta), `product-manager`, `ux-designer`, `software-architect`, `frontend-developer`, `backend-developer`, `database-engineer`, `ai-agent-engineer`, `qa-tester`, `security-reviewer`, `devops-engineer`, `technical-writer`. Each has frontmatter (`name`, `description`, least-privilege `tools`, `model`, `color`, preloaded `skills`) and a system prompt: read the knowledge folder first, then mission, responsibilities, deliverables, boundaries, voice and working style, and a hand-off block. Only the orchestrator has the `Agent` tool. |
| `.claude/skills/*/SKILL.md` (25) | Shared skills, each with a "Used by" line: `team-protocol`, `product-brief-guard`, `task-breakdown`, `user-stories`, `architecture-decision-record`, `ux-flows`, `accessibility-check`, `vanilla-frontend`, `netlify-functions`, `claude-api`, `in-app-agents`, `supabase-rls`, `private-budget-guard`, `weather-scout-data`, `currency-conversion`, `booking-priority`, `demo-trip-data`, `test-writing`, `security-audit`, `secrets-hygiene`, `netlify-deploy`, `peer-review`, `docs-and-build-log`, `create-agent`, `create-skill` |
| `knowledge/<agent-name>/README.md` (13) | Per-agent working memory: role, required reading list, key facts from the research docs, conventions, preloaded skills, open questions, notes log |
| `docs/expert-roster.md` | Roster table, team workflow diagram, per-agent details, skill list, and skill × agent matrix |
| `docs/agent-brains.md` | Model rubric (opus 5, sonnet 7, haiku 1) and a table of model, rationale, persona name, voice and working style per agent |
| `CLAUDE.md` | Ground rules, team table, where things live, how to run the team (`claude --agent orchestrator`, by name, @-mention, skills as slash commands), standard pipeline, build team vs. in-app agents |
| `.gitignore`, `.env.example` | Keep `.env` and local secrets out of the repo. `.env.example` lists variable names only. |
| `docs/netlify-functions-claude.md` | Example updated to the current default model (`claude-opus-5-5`), `effort`, refusal check, and text-block handling |
| `docs/README.md` | Index entries for the roster and brains docs, plus the Claude Code doc sources |

### Notes

- The two Claude Code doc pages were read through a fetch tool that returned the first ~40,000 characters verbatim and a summary of the rest. Frontmatter fields used (`name`, `description`, `tools`, `model`, `color`, `skills`; skill `name`, `description`, `argument-hint`, `user-invocable`) were confirmed in the verbatim parts.
- Persona names are invented first names. The repo contains no keys, real names or personal details.
- No application code was written yet. The next step is to run `claude --agent orchestrator` and plan milestone M0/M1.

---

## Entry 3: Version 1 of the app, built by the agent team (2026-12-10)

### Prompt

> @agent-orchestrator Have the team build version 1 of the app described in docs/product-brief.md. Keep v1 small and reliable; anything that risks that goes on a version 2 list instead.
>
> Order of work:
> 1. The product manager writes v1 requirements and acceptance criteria first (docs/plan/v1-requirements.md). v1 must include: magic-link login; creating a trip and inviting travelers; Phase 1 Trip Charter (each traveler states preferences, advocates argue, the facilitator proposes 2–3 trip shapes, the group votes, the charter locks); Phase 2 Decision board (travelers paste 2–3 options, hard limits filter, advocates score, score table with who compromises, approve/veto, decision log, decide-by dates from docs/booking-windows.md); Weather Scout usual-weather summary from Open-Meteo historical data; Budget Keeper USD conversion with Frankfurter, the daily cached rate, and the exact disclosure sentence; private budget ceilings; and a page where users can see each in-app agent (name, role, model) and chat with them, plus a "whole panel" mode run by the facilitator.
> 2. The architect picks the simplest setup that deploys on Netlify with plain HTML/JS, Netlify Functions and Supabase, and writes the database setup as SQL files I can paste into Supabase.
> 3. Before coding, verify every item marked ⚠️ in docs/ against the official docs and fix the docs.
> 4. Developers build it. All Claude API calls go through Netlify Functions; ANTHROPIC_API_KEY and the Supabase service key only ever come from environment variables.
> 5. Build a public, read-only demo trip with invented sample travelers that works without logging in. Show saved agent results, and limit any live agent chat on the demo so strangers can't run up my API bill.
> 6. QA tests every feature against the acceptance criteria. The security reviewer checks that no keys, private budgets or personal data can leak, including through the browser.
>
> Run experts in parallel whenever their inputs are ready, and only wait when one needs another's output. Add a Resources page listing every link the project relies on (official docs for each library and API, the GitHub repo, and the guide https://claude.ai/artifact/NTCut33EUofio3qY7ZNCXQ), linked from the footer. Add a netlify.toml and a README with step-by-step deploy instructions written for a non-developer, including the Supabase setup and which Netlify environment variables to add. Log this prompt and the results in docs/build-log.md, push everything to main, and tell me in plain language what was built, what I need to do to deploy it, and what is left for version 2.

### How the work ran

The orchestrator agent, run as a subagent, couldn't start other agents itself, so it wrote the plan (`docs/plan/v1-plan.md`) and the main session ran the waves, calling each specialist directly:

| Wave | Agents (parallel where possible) | Output |
|---|---|---|
| A | product-manager | `docs/plan/v1-requirements.md` (189 acceptance criteria), `docs/plan/v2-list.md` |
| B | software-architect (⚠️ check), ux-designer, software-architect (design) | `docs/plan/v1-verification.md` + corrected research docs, `docs/design/v1-ux.md`, `docs/adr/0001-v1-architecture.md`, `docs/architecture.md`, `docs/plan/v1-contracts.md` |
| C | database-engineer, backend-developer, ai-agent-engineer, frontend-developer, devops-engineer | SQL setup, Netlify Functions, in-app agent prompts and logic, front end, `netlify.toml` / CI / secret scan |
| D | security-reviewer (database, then full app), qa-tester, software-architect (review of deviations) | `docs/security/*.md`, `docs/qa/v1-report.md`, contract §15 |
| E | database-engineer, backend-developer, ai-agent-engineer, frontend-developer, devops-engineer | Fixes for every blocking finding, then re-test by qa-tester and re-review by security-reviewer |
| F | technical-writer, main session | `README.md` deploy guide, docs index, this entry |

Decisions the main session made along the way are recorded in `docs/plan/v1-requirements.md` → "Resolved for v1" (for example: no automatic approval after a decide-by date, the organizer decides; budget bands; advocates in group-visible tasks get "fits / doesn't fit" facts instead of the exact ceiling).

### What was produced

| Area | Files |
|---|---|
| Database (paste into Supabase in order) | `supabase/setup/01_schema.sql`, `02_policies.sql`, `03_demo_seed.sql`; policy tests `supabase/tests/rls_01`–`rls_07` + README |
| Server | 7 Netlify Functions in `netlify/functions/` (`config`, `trip`, `agent`, `weather`, `fx`, `fx-refresh` daily, `demo-chat`); shared code in `netlify/lib/` (auth, quotas, ceilings, privacy scrub, Claude calls, weather, currency, demo) |
| In-app agents | `netlify/lib/agents/` (tasks, schemas, validation, context builders, scoring), `prompts/`, `docs/agents/`, eval cases in `tests/evals/` |
| Front end | `public/index.html`, `app.html`, `demo.html`, `resources.html`, `public/js/**`, `public/css/main.css`, `public/vendor/supabase.js` (pinned) |
| Deploy | `netlify.toml` (security headers, CSP), `.env.example` (names only), `.github/workflows/ci.yml`, `scripts/secret-scan.sh`, `docs/deploy.md`, `README.md` |
| Plans and reviews | `docs/plan/*`, `docs/design/v1-ux.md`, `docs/adr/`, `docs/qa/v1-report.md`, `docs/security/2026-12-10-v1-database.md`, `docs/security/2026-12-10-v1-app.md` |

### Results

- `npm test`: **305 pass, 0 fail, 0 todo** (unit, function, agent tests; no real network calls).
- Front-end smoke test (Playwright, Supabase and `/api/*` stubbed): **all checks pass**.
- SQL policy tests on a local PostgreSQL 16 stand-in for Supabase: setup files run twice cleanly; **318 checks, 0 fail**.
- `scripts/secret-scan.sh`: **clean**. Git history scan: no real keys.
- Acceptance criteria: **164 pass, 24 partial (need a live deploy to finish checking), 1 not testable here (the magic-link email), 0 fail**, out of 189.
- Security: **approved with conditions.** No path found for keys, another traveler's budget ceiling or personal data to reach the browser. The conditions are six deploy-time settings, listed in `README.md` → "Before any real person signs in".
- Bugs found and fixed during review included: a demo-chat cap that failed open when unset, a race that let parallel requests bypass Claude call limits, a deploy-preview setup that could hijack sign-ins, a race that let a trip exceed 10 travelers, and an organizer path that could approve an option before budget filtering.

### Notes

- **Not run against live services.** This build environment had no access to Supabase, Netlify, Claude, Open-Meteo or Frankfurter. All behavior with them is tested with fakes. The first real check is the post-deploy checklist.
- **⚠️ items:** of 18, 6 verified, 4 corrected, 1 partly verified, 7 still unverified. Each unverified item has a safe fallback in code (`docs/plan/v1-verification.md`).
- **Login emails** need a custom email provider (Supabase's built-in email only reaches your Supabase team members, about 2 per hour). The demo works without it.
- **The guide's dashboard menu names** (Netlify, Supabase, Anthropic) are written from documentation, not checked in the live dashboards.
- **Personal data note:** one commit author field in the repo's history (the first commit, made through GitHub) shows a personal email address. No file contains it. Turning on GitHub's email privacy setting prevents this in future commits.
- Remaining non-blocking items are in `docs/plan/v2-list.md`.

---

## Entry 4: Trip panel, the in-app agents as trip-* subagents (2026-12-10)

### Prompt

> First pull the latest from main. The builder team is done; do not rename or change the existing builder agents. Now build the trip panel, the agents that live inside the product, as real project subagents using the spec in .claude/skills/in-app-agents/SKILL.md and docs/product-brief.md.
>
> Create these in .claude/agents/, file names starting with trip-:
> - trip-facilitator: the panel's orchestrator. Runs charter and decision rounds, combines the other agents' work, shows the score table and who compromises, never decides for the group.
> - trip-advocate: one template instantiated per traveler from that traveler's profile; argues for that traveler's interests and knows their private budget ceiling. Keep the v1 security rule: the advocate uses the exact ceiling only in a private chat with its own traveler; in anything the group sees (charter arguments, option scores) it works only from "fits / doesn't fit" budget facts and never states or hints at the number.
> - trip-researcher: booking windows, decide-by dates, priority order.
> - trip-budget-keeper: Frankfurter conversions, private budget checks, the disclosure text.
> - trip-logistics: transfers, travel times between stops, check-in/out timing, too many hotel changes.
> - trip-weather-scout: Open-Meteo historical usual weather, always labelled typical, not a forecast.
> - trip-devils-advocate: stress-tests big decisions and the facilitator's recommendation.
>
> For each trip agent: a first name, a voice and a working style that suit a friendly travel app; a knowledge folder at knowledge/<agent-name>/ with a README, read before answering; and a model chosen to keep costs low on my API key (haiku for budget keeper and weather scout, sonnet for the rest including the facilitator; no opus inside the app). Update the claude-api skill so in-app calls use each trip agent's model instead of defaulting to opus, and log that change as an ADR.
>
> Update the v1 code to match the new models: the per-task model settings in netlify/lib/agents/tasks.mjs (and anywhere else the model is chosen, e.g. netlify/lib/claude.mjs), the model names shown on the Agents page and in the demo (including the saved demo results in supabase/setup/03_demo_seed.sql if they show a model), and docs/plan/v1-contracts.md. Then rerun npm test and the front-end smoke test and make sure everything passes.
>
> Keep the live app's agent prompts in sync with the trip-* agent files: update prompts/*.mjs (and the agent info shown on the Agents page) so the in-app agents use the same names, voices and rules as the trip-* files. Add logistics and devil's advocate to the app only if it can be done small and reliably (new prompt + JSON schema + tests); otherwise add them to docs/plan/v2-list.md and say so.
>
> Update in-app-agents/SKILL.md to point to the trip-* agent files and add the logistics and devil's advocate roles with their JSON outputs. Add the trip panel to CLAUDE.md, docs/agent-brains.md and docs/expert-roster.md as a separate section, and add example prompts for talking to the panel to docs/how-to-talk-to-your-experts.md (create it if missing). Note in CLAUDE.md that to have the facilitator run the whole panel, the session should be started with `claude --agent trip-facilitator`.
>
> Create knowledge/sample-travelers/ with traveler-a.md and traveler-b.md as TODO templates: name, home airport, budget ceiling, dealbreakers, must-dos, energy level, food needs, lodging preferences. I will fill them in. Add a warning at the top of each that the repo is public, so only invented or non-identifying details should go in them; real budgets and personal details belong in the app (Supabase), not in these files.
>
> Log this step in docs/build-log.md and push everything to main.

### How the work ran

Main was already up to date. The main session wrote a shared spec (`docs/plan/trip-panel-spec.md`: names, voices, models, code interfaces) so five specialists could work in parallel on separate files. Then QA and security reviewed, and small fixes followed.

| Agent | Did |
|---|---|
| team-builder | 7 `trip-*` subagents, `knowledge/trip-*/` READMEs, `knowledge/sample-travelers/`, panel sections in CLAUDE.md, agent-brains, expert-roster, `docs/how-to-talk-to-your-experts.md` |
| ai-agent-engineer | Prompts synced with the personas; per-task model in `tasks.mjs`; Otto and Quinn added (prompts, context builders, tests, evals); `in-app-agents` skill; `docs/agents/*` |
| backend-developer | `AGENT_MODELS` / `modelFor` / `AGENT_NAMES` in `constants.js`; `claude.mjs` requires a listed model (no Opus); handlers save the model used; panel order; `/api/config` returns `models`; Otto/Quinn/Maya contexts by label, no ids |
| frontend-developer | Agents page names and per-agent models, panel order, Resources model list, tests |
| software-architect | ADR 0002, `claude-api` skill, v1-contracts §15.2 |
| qa-tester | `tests/functions/trip-panel.test.mjs` (contexts, panel order, models, demo caps) |
| security-reviewer | Review: app code approved. One blocking item in Penny's subagent file plus 5 smaller items, all fixed except N5 (moved to v2) |

### The panel

| Agent | Persona | Model |
|---|---|---|
| trip-facilitator | Maya | Sonnet 5.5 |
| trip-advocate (per traveler) | Remy | Sonnet 5.5 |
| trip-researcher | Nell | Sonnet 5.5 |
| trip-budget-keeper | Penny | Haiku 5.5 |
| trip-logistics | Otto | Sonnet 5.5 |
| trip-weather-scout | Skye | Haiku 5.5 |
| trip-devils-advocate | Quinn | Sonnet 5.5 |

### Results
- `npm test`: **328 pass, 0 fail.** Front-end smoke test: **all checks pass.** `scripts/secret-scan.sh`: **clean.**
- No code path can call Opus for an in-app agent: `claude.mjs` rejects any model not in `AGENT_MODELS`, and tests enforce this.
- **Logistics and Devil's Advocate are in the app** in a small form: chat on the Agents page and replies in "whole panel" mode, with their own prompts, the chat JSON schema and tests. Their structured reviews (`logistics_review`, `devils_review`) are specified in the skill and listed for v2.
- **Demo seed unchanged:** saved demo results store `model = 'seed'`, and the UI doesn't display that column.

### Decisions made during the step
- **Penny never gets budget data.** If asked "does this fit my budget?", she points the traveler to their own Remy (the stricter rule, same in the app and the subagent file).
- **Maya's tools** are limited to the six other `trip-*` agents (`Agent(...)` syntax, effective when run with `claude --agent trip-facilitator`).
- **Sample traveler files** are tracked templates with a public-repo warning. A git-ignored `knowledge/sample-travelers/private/` folder is there for copies you don't want committed.
- **Not run live:** the new models haven't been tried against the real API here. The live evals (`tests/evals/run-evals.mjs`) are the check after deploy (ADR 0002).
