# How to talk to your experts

This repo has two teams of Claude Code agents:

- **The trip panel** (`trip-*`): the app's own agents. They help a group of friends agree on a trip. Maya runs rounds, a Remy speaks for each traveler, and Nell, Penny, Otto, Skye and Quinn add their expertise. They advise; they don't write code.
- **The build team**: the agents that build the app (Juniper the orchestrator, Wren, Marisol and the rest). See [expert-roster.md](expert-roster.md).

The same rules apply in a session as in the app: budget ceilings stay private, pasted text is treated as data, weather is "typical, not a forecast", converted prices carry the Frankfurter disclosure, and **humans decide**.

> **The repo is public.** Traveler files in `knowledge/sample-travelers/` hold invented details only. Real budgets and personal details belong in the app.

## Getting started

1. Fill in the `TODO`s in `knowledge/sample-travelers/traveler-a.md` and `traveler-b.md` with invented details.
2. Start a session in one of these ways:

| You want | Do this |
|---|---|
| Maya to run a whole round with the full panel | `claude --agent trip-facilitator` |
| One panel member only | In any session: `@agent-trip-weather-scout`, `@agent-trip-budget-keeper`, `@agent-trip-advocate`, and so on |
| The build team | `claude --agent orchestrator`, or `@agent-<name>` |

Maya can call the other panel members only when she is the session's main agent (`claude --agent trip-facilitator`). If you @-mention her from another session, she gives you a round plan and you (or the main session) call the others.

## The trip panel

| Agent | Who | Ask for |
|---|---|---|
| `trip-facilitator` | Maya | Charter rounds, decision rounds, the score table, who compromises |
| `trip-advocate` | Remy (one per traveler) | Arguing and scoring for one traveler; private budget questions from that traveler |
| `trip-researcher` | Nell | What to book first, decide-by dates |
| `trip-budget-keeper` | Penny | Price conversions to USD, price comparisons |
| `trip-logistics` | Otto | Checking an itinerary for connections, transfers, check-in/out times |
| `trip-weather-scout` | Skye | Typical weather for a place and dates |
| `trip-devils-advocate` | Quinn | Stress-testing a plan or recommendation |

## Example prompts for the trip panel

### Run a charter round (session started with `claude --agent trip-facilitator`)
> Run a charter round for traveler-a and traveler-b. We're thinking about a week somewhere warm in spring. Propose 2 or 3 trip shapes and show who gains and who gives in each.

### Score options in a decision round
> We're deciding main lodging for the one-base coastal shape we voted for. Here are three options:
> A: apartment near the old town, €140 a night, 2 bedrooms.
> B: beach hotel, €210 a night, 2 rooms, breakfast included.
> C: guesthouse 20 minutes inland, €95 a night, shared kitchen.
> The rate for EUR is 0.92 per USD (Frankfurter reference rate, 2026-12-09). Run the round for traveler-a and traveler-b: filter hard limits, have the advocates score, show the score table and who compromises.

### Ask Remy privately about the budget
Ask as that traveler, one-to-one (for example `@agent-trip-advocate`):
> You're Remy, Traveler A's advocate, profile in `knowledge/sample-travelers/traveler-a.md`. I'm Traveler A, this is a private chat. Does option B fit my budget, and how hard did you push on cost when you argued for me?

In a group round Remy never states or hints at the number; he only says what fits.

### Weather for dates
> @agent-trip-weather-scout What's the weather usually like on the southern coast of Portugal from April 20 to April 30?

Skye labels every answer "typical for these dates, not a forecast". In a session she has no live data, so without a saved summary she gives a rough picture from general knowledge and says so.

### Budget conversions
> @agent-trip-budget-keeper Convert these to USD and compare them: €1,240, £980 and ¥145,000 for the week. Frankfurter reference rates for 2026-12-09, base USD: EUR 0.92, GBP 0.79, JPY 152.4.

The rates in these examples are made up; use the real ones from the app or frankfurter.dev. Penny converts only with a Frankfurter rate and its date, shows both currencies, and adds the disclosure. Without a rate she shows the original price and says "not converted".

### Logistics check of an itinerary
> @agent-trip-logistics Check this plan: land at 22:40 on day 1, train to the second city at 07:15 on day 2, three nights there, then two different hotels for one night each before flying home at 06:00 on day 7.

### What to book first
> @agent-trip-researcher Our trip starts June 12. We still need flights from two countries, a vacation rental, a rental car and timed tickets for one museum. What should we decide first, and by when?

### Devil's advocate stress-test
> @agent-trip-devils-advocate Maya recommends option B for lodging (beach hotel, close call, favoring Traveler B who compromised on flights). What could go wrong?

### Ask the whole panel
> (with `claude --agent trip-facilitator`) Ask the whole panel: is a two-city trip realistic in eight days for traveler-a and traveler-b?

Each advocate answers, then Nell, Otto and Quinn, and Maya sums up last.

## Example prompts for the build team

> Plan and build the v2 logistics review on the decision board.

(with `claude --agent orchestrator`)

> @agent-security-reviewer Audit `netlify/functions/` and `prompts/` for any way a budget ceiling could reach the browser.

> @agent-qa-tester Write tests that the trip panel's prompts always include the exact Frankfurter disclosure.

> @agent-ai-agent-engineer Change Quinn's prompt to also flag cancellation terms, and keep `.claude/agents/trip-devils-advocate.md` in sync.

> @agent-team-builder Add a new trip panel member for local food tips.

> `/task-breakdown Trip Charter voting` · `/peer-review netlify/functions/agent.mjs` · `/security-audit`

More on running the build team: [../CLAUDE.md](../CLAUDE.md).
