# GroupTrip Docs

Research and decisions for GroupTrip, a group trip planning web app where a team of AI agents helps friends agree on a trip: first the big picture (Trip Charter), then the particulars (Decision board).

## Index

| File | What's in it |
|---|---|
| [product-brief.md](product-brief.md) | **Decisions of record**: stack, phases, agents, privacy |
| [group-trip-planning.md](group-trip-planning.md) | Common group conflicts, voting and consensus methods for small groups, how to avoid stalls |
| [booking-windows.md](booking-windows.md) | Typical booking windows for flights, hotels, rental cars, and limited-inventory stays. "Decide by" and priority-order rules |
| [open-meteo.md](open-meteo.md) | Open-Meteo Geocoding and Historical Weather APIs. How to summarize 10-year "usual weather" |
| [frankfurter.md](frankfurter.md) | Frankfurter exchange-rate API (latest and historical), daily caching, required disclosure |
| [supabase-auth-rls.md](supabase-auth-rls.md) | Magic-link login, row-level security, owner-only private budget, public demo trip |
| [netlify-functions-claude.md](netlify-functions-claude.md) | Netlify Functions calling the Claude API with the key in environment variables. Limits and security checklist |
| [expert-roster.md](expert-roster.md) | The build team: 13 agents, their skills, knowledge folders, and the skill × agent matrix. Also the 7-agent trip panel (`trip-*`) |
| [agent-brains.md](agent-brains.md) | Model choice and personality (name, voice, working style) for each agent, including the trip panel |
| [how-to-talk-to-your-experts.md](how-to-talk-to-your-experts.md) | How to start a session with the trip panel (`trip-*` in-app agents) or the build team, with example prompts |
| [build-log.md](build-log.md) | Prompts given to the coding agent and what each produced |

### Plans, design, architecture and decisions (v1)

| File | What's in it |
|---|---|
| [plan/STATUS.md](plan/STATUS.md) | Live status of the build: what is done, what is next. Kept current by the orchestrator |
| [plan/v1-plan.md](plan/v1-plan.md) | The v1 build plan: tasks, owners and order |
| [plan/v1-requirements.md](plan/v1-requirements.md) | v1 scope: user stories and every acceptance criterion (AC), with IDs |
| [plan/v1-contracts.md](plan/v1-contracts.md) | Build contracts: data shapes, API rules, agent output formats. The source of truth for the code |
| [plan/v1-verification.md](plan/v1-verification.md) | Checks of the items marked ⚠️ in the research docs, against the real APIs and docs |
| [plan/v2-list.md](plan/v2-list.md) | Deferred items, each with a one-line reason. Not in v1 |
| [design/v1-ux.md](design/v1-ux.md) | v1 UX spec: flows, states and copy |
| [adr/](adr/) | Architecture decision records. One file per decision. `0001-v1-architecture.md` is the v1 base |
| [architecture.md](architecture.md) | Overview of the system design. Decisions behind it are in `adr/` |

### In-app agents

| File | What's in it |
|---|---|
| [agents/README.md](agents/README.md) | Index of the in-app agents and how their contracts map to `plan/v1-contracts.md` |
| [agents/advocate.md](agents/advocate.md) | The advocate (one per traveler): role and rules |
| [agents/facilitator.md](agents/facilitator.md) | The facilitator: role and rules |
| [agents/researcher.md](agents/researcher.md) | The researcher: role and rules |
| [agents/weather-scout.md](agents/weather-scout.md) | The Weather Scout: role and rules (historical data, not forecasts) |
| [agents/budget-keeper.md](agents/budget-keeper.md) | The Budget Keeper: role and rules (USD conversion and disclosure) |
| [agents/logistics.md](agents/logistics.md) | Otto, Logistics: transfers, travel times, check-in/out, hotel changes |
| [agents/devils-advocate.md](agents/devils-advocate.md) | Quinn, the Devil's Advocate: stress-tests big decisions and the recommendation |
| [plan/trip-panel-spec.md](plan/trip-panel-spec.md) | Trip panel spec: names, voices, models, interfaces |
| [adr/0002-in-app-models-per-agent.md](adr/0002-in-app-models-per-agent.md) | ADR 0002: in-app agents use Sonnet or Haiku per agent, no Opus |

### Deploy, security and QA

| File | What's in it |
|---|---|
| [../README.md](../README.md) | The front page and step-by-step deploy guide for non-developers |
| [deploy.md](deploy.md) | Technical deploy reference: Supabase, Netlify, env var names, post-deploy smoke test |
| [qa/v1-report.md](qa/v1-report.md) | v1 QA report: pass or fail for every acceptance criterion, bug list, post-deploy manual checks |
| [security/2026-12-10-v1-app.md](security/2026-12-10-v1-app.md) | Security review of the whole v1 app: findings and fixes |
| [security/2026-12-10-v1-database.md](security/2026-12-10-v1-database.md) | Security review of the v1 database (part A of the audit) |

## Research caveats

- Research was done on 2026-12-10 through web search. This session's network policy blocked direct requests to open-meteo.com, frankfurter.dev, supabase.com, and docs.netlify.com, so API details come from search-result excerpts of the official docs plus prior knowledge. Each file marks unconfirmed details with ⚠️. **Verify those against the live docs before building on them.**
- Booking-window guidance comes from industry studies (Expedia, Google Flights, Kayak) and travel media, and the sources often disagree. The app treats the windows as conservative defaults, not guarantees.
- Group-planning guidance comes mostly from surveys and practitioner guides, not controlled studies.

## All sources

### Group trip planning
- https://www.experian.com/blogs/ask-experian/survey-financial-stress-of-traveling-with-friends/
- https://www.aol.com/5-biggest-financial-challenges-generation-160125766.html
- https://www.rte.ie/lifestyle/travel/2024/0303/1435863-how-to-make-group-holidays-fun-and-stress-free-for-everyone
- https://www.schwab.com/learn/story/how-to-avoid-awkward-money-moments-on-group-trip
- https://money.cnn.com/2017/09/08/pf/vacation-with-friends/index.html
- https://www.nasdaq.com/articles/7-secrets-to-surviving-group-travel-with-different-budgets
- https://extension.umn.edu/community/community-development/leadership-skill-building/best-methods-for-making-group-decisions
- https://www.mountaingoatsoftware.com/blog/four-quick-ways-to-gain-or-assess-team-consensus
- https://www.nngroup.com/articles/dot-voting/
- https://www.saltlakecounty.gov/globalassets/1-site-files/health/programs/coalitions/coalitions-lite/appendixavoting.pdf
- https://en.wikipedia.org/wiki/Dot-voting

### Booking windows
- https://www.deseret.com/lifestyle/2025/05/01/best-times-to-book-a-flight
- https://thriftytraveler.com/guides/best-time-to-book-flights
- https://thepointsguy.com/guide/best-time-to-book-a-flight
- https://www.kayak.com/news/how-far-in-advance-to-book-a-flight
- https://www.lonelyplanet.com/articles/best-time-to-book-a-flight
- https://cluballiance.aaa.com/the-extra-mile/advice/travel/ideal-times-to-book
- https://www.kayak.com/news/best-time-to-book-a-rental-car/
- https://www.nerdwallet.com/article/travel/best-time-to-rent-car
- https://www.booking.com/articles/tips-rent-car-lower-price.html
- https://aem.citi.com/credit-cards/travel-guide/how-far-out-can-you-book-hotel-room
- https://www.nasdaq.com/articles/best-time-book-vacation-rentals-2025
- https://www.yellowstonenationalparklodges.com/advanced-reservation-window/
- https://www.xanterra.com/stories/dos-and-donts-of-reserving-a-national-park-lodge/
- https://www.rei.com/blog/camp/how-to-get-national-park-reservations

### Open-Meteo
- https://open-meteo.com/en/docs/historical-weather-api
- https://open-meteo.com/en/docs/geocoding-api
- https://open-meteo.com/en/docs/climate-api
- https://github.com/open-meteo/open-meteo/blob/main/openapi_historical_weather_api.yml
- https://open-meteo.com/en/terms
- https://open-meteo.com/en/pricing
- https://search.r-project.org/CRAN/refmans/openmeteo/html/weather_history.html

### Frankfurter
- https://frankfurter.dev/
- https://frankfurter.dev/v1/
- https://github.com/lineofflight/frankfurter
- https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
- https://orthogonal.info/the-frankfurter-api-pull-ecb-exchange-rates-as-json-no-key-no-rate-limits/

### Supabase
- https://supabase.com/docs/guides/auth/auth-email-passwordless
- https://supabase.com/docs/reference/javascript/auth-signinwithotp
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/database/postgres/column-level-security
- https://supabase.com/docs/guides/api/api-keys
- https://supabase.github.io/splinter/0010_security_definer_view
- https://www.guardlayer.io/blog/supabase-column-level-security
- https://www.brevo.com/blog/supabase-magic-links/

### Netlify Functions + Claude API
- https://docs.netlify.com/build/functions/get-started/
- https://docs.netlify.com/build/functions/environment-variables
- https://docs.netlify.com/build/environment-variables/overview/
- https://docs.netlify.com/build/functions/overview/
- https://docs.netlify.com/build/functions/configuration/
- https://docs.netlify.com/build/functions/api
- https://www.netlify.com/knowledge-base/how-to-add-a-backend-api-endpoint-with-netlify-functions/
- https://answers.netlify.com/t/netlify-global-in-functions-v2/104887
- https://docs.anthropic.com/en/api/messages
- https://github.com/anthropics/anthropic-sdk-typescript

### Claude Code (build team)
- https://code.claude.com/docs/en/sub-agents
- https://code.claude.com/docs/en/skills

### Also used by the app (Resources page)
- Netlify scheduled functions: https://docs.netlify.com/build/functions/scheduled-functions/
- Netlify file-based configuration (`netlify.toml`): https://docs.netlify.com/build/configure-builds/file-based-configuration/
- Supabase JavaScript client reference: https://supabase.com/docs/reference/javascript/introduction
- Guide for this project: https://claude.ai/artifact/NTCut33EUofio3qY7ZNCXQ
- Project repository: https://github.com/ranay2026/GroupTrip
