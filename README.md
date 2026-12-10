# GroupTrip

GroupTrip helps a group of friends agree on a trip. A team of AI helpers lives inside the app. Each traveler has a helper (an "advocate") that argues for that person's wishes. The group first agrees the big picture, the **Trip Charter**. Then it settles the details one at a time on the **Decision board**. People always make the final call. The AI only suggests.

- **Live demo (no sign-in):** `/demo.html` on your site, for example `https://YOUR-SITE.netlify.app/demo.html`
- **Resources (every source the app uses):** `/resources.html`, linked in the footer of every page

## What v1 does

- **Sign in with an email link.** No passwords.
- **Create a trip and invite friends** with a link or a short code (up to 10 travelers).
- **Set your preferences.** Trip shape, dates, length, budget band, vibe and must-haves are shared. Your **budget ceiling is private**: only you and the trip's agents see it.
- **Trip Charter.** The facilitator (an AI helper) proposes 2 or 3 trip shapes. The group votes. The organizer locks the charter with a "commit by" date.
- **Decision board.** One decision at a time. Friends paste 2 or 3 options. Options that break someone's hard limit are removed. The helpers score the rest. The board shows a score table and who is giving way. Humans approve or veto. Every decision is logged.
- **Decide-by dates.** Each decision has a date by which it should be settled, based on typical booking windows.
- **Weather Scout.** Shows what the weather is usually like on your dates, using past years. It is **not a forecast**.
- **Budget Keeper.** Converts prices to US dollars and shows the exchange-rate date.
- **Agents page.** See each helper, what it can see, and chat with it.
- **Public demo** with invented travelers, so anyone can see the app working.

## Deploy it yourself, step by step

Plan on an afternoon the first time. Labels in the web dashboards change from time to time. Where a label may differ, the steps say so. If you cannot find a button, look for a similar name in the same menu.

Keep the dashboards open in separate tabs. You will copy values from one to another.

**Never paste a secret key into the repo, a chat, an issue, or a screenshot you share.** Secrets go only into the Supabase and Netlify dashboards, as described below.

### Step 1. Create the accounts you need

| Service | What it is for | Cost | Where |
|---|---|---|---|
| **GitHub** | Holds the code. Netlify builds the site from it. | Free | https://github.com |
| **Supabase** | Stores trip data and handles sign-in. | Free tier | https://supabase.com |
| **Netlify** | Hosts the site and runs the server parts. | Free tier | https://www.netlify.com |
| **Anthropic Console** | Gives the app its AI key. You pay for what you use. | Pay as you go | https://console.anthropic.com |
| **An email sending service** (Resend or Postmark, for example) | Sends the sign-in emails to your friends. | Free tiers exist | https://resend.com or https://postmarkapp.com |

Notes on each one:

- **GitHub.** The code is in this repo: https://github.com/ranay2026/GroupTrip. If you are not the owner, click **Fork** (top right of the page). Then use your own copy in the steps below.
- **Anthropic Console.** Create an API key on the API Keys page. Then open your **Settings** (or **Limits**, or **Plans & Billing**) and set a **monthly spend limit**. This stops a bug or abuse from running up a big bill. Keep the key ready to paste into Netlify. It is a secret.
- **Email sending service.** This is needed so that friends who are not on your Supabase team can sign in. Supabase's built-in email only reaches people on your Supabase project team, and only about 2 emails an hour. Without a sending service, your friends cannot sign in. Your own address (a team member) can still test the sign-in without one. The demo works with no email at all. Most services ask you to verify a sending domain, which is a web address you control.

### Step 2. Set up Supabase

**2.1 Create a project.**
1. Click **New project** on the Supabase dashboard.
2. Choose a name, a region near you, and a strong database password. Save the password in a password manager.
3. Wait a few minutes until the project is ready.

**2.2 Run the three SQL files, in order.** These create the tables, the privacy rules and the demo trip.
1. In the left menu, open **SQL Editor**, then **New query**.
2. On GitHub, open `supabase/setup/01_schema.sql`. Click **Raw**, select all the text, and copy it.
3. Paste it into the SQL Editor and press **Run**. Wait for "Success".
4. Do the same with `supabase/setup/02_policies.sql`, then `supabase/setup/03_demo_seed.sql`. Always run them in this order.

Each file is safe to run again. If one shows a red error, stop and read the message before you go on. The error usually names the line.

**2.3 (Optional) Run the database checks.** The folder `supabase/tests/` has checks that prove the privacy rules work. Read `supabase/tests/README.md`. Run each `rls_0*.sql` file in the SQL Editor, one at a time. A good run shows lines starting with "ok" and no line starting with "FAIL". Skip this if you are in a hurry. It is a good check before real friends use the app.

**2.4 Copy the three values you need.**
1. Click the gear icon (**Project Settings**), then **API Keys** (labels may differ; it may be **Data API**).
2. Copy the **Project URL**. This is `SUPABASE_URL`.
3. Copy the **publishable key**. This is `SUPABASE_PUBLISHABLE_KEY`. It is safe to use in the browser, because the database rules protect the data. (Older projects show an "anon" key instead. Use that value here.)
4. Copy the **secret key**. Older projects call it the **service_role** key. This is `SUPABASE_SERVICE_ROLE_KEY`. **This key is secret.** It can read everything. It goes only into Netlify, never into the repo or a browser.

**2.5 Set the sign-in addresses.** Do this part again after Step 3, when you know your Netlify address.
1. Open **Authentication**, then **URL Configuration**.
2. **Site URL:** type your live site address, for example `https://YOUR-SITE.netlify.app`.
3. **Redirect URLs:** add `https://YOUR-SITE.netlify.app/**`. Add nothing else. Do not add a wildcard for test copies of the site.

The reason: this list tells Supabase where it may send people after sign-in. If a test copy of the site were on the list, a stranger's test page could catch someone else's sign-in link. Keep the list to your live site only.

**2.6 Keep the email templates, and connect your email service.**
1. Under **Authentication**, open **Emails** (labels may differ; it may be **Email Templates**). Keep the **default** templates for **Magic Link** and **Confirm signup**. Do not edit them.
2. Open **SMTP Settings** (under **Authentication > Emails**). Turn on **custom SMTP**. Enter the host, port, username, password and sender address that your email service gives you. Use a sender address on a domain you control.
3. The SMTP password or API key goes **only** into this Supabase form. Never put it in the repo or in Netlify.

**2.7 Keep two settings off.**
- **Realtime.** Do not switch on Realtime for any GroupTrip table. In the SQL Editor, run this line. It should say **No rows returned**:
  `select * from pg_publication_tables where pubname = 'supabase_realtime';`
- **Query plans.** Leave any setting that shows query plans (named `db-plan-enabled`) off. It is off by default. Plans can reveal how many private budgets exist.

### Step 3. Set up Netlify

**3.1 Import the repo.**
1. On the Netlify dashboard, click **Add new site**, then **Import an existing project**.
2. Choose **GitHub**. Approve Netlify if asked, then pick your copy of the GroupTrip repo.

**3.2 Check the build settings.** Leave the **Build command** empty. Set **Publish directory** to `public`. The file `netlify.toml` already sets both, so they should appear filled in for you.

**3.3 Add the environment variables.** These are the settings the app reads. Add them on the import screen (**Add environment variables**), or later under **Site configuration > Environment variables**. Use exactly these names, in capitals, with no quotes around the values.

| Name | Required | Secret? | What to put in it |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | **Yes** | The API key from the Anthropic Console (Step 1) |
| `SUPABASE_URL` | Yes | No | The Project URL from Step 2.4 |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | No | The publishable key from Step 2.4 |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | **Yes** | The secret key from Step 2.4. The code also accepts the name `SUPABASE_SECRET_KEY` |
| `DEMO_SALT` | Yes | **Yes** | A random text of 32 or more characters. See 3.4 |
| `DEMO_CHAT_PER_VISITOR_DAILY` | No | No | Demo chat replies per visitor per day. Default 5 |
| `DEMO_CHAT_GLOBAL_DAILY` | No | No | Demo chat replies for all visitors per day. Default 200 |
| `AGENT_HOURLY_CAP` | No | No | AI chat messages per member per hour. Default 30 |
| `AGENT_DAILY_CAP` | No | No | AI calls per member per day. Default 200 |
| `AGENT_GLOBAL_DAILY_CAP` | No | No | AI calls for all members together per day. Default 1000 |

How to set each one:
- Set the **Scope** to **Functions** (labels may differ).
- For the three **secret** rows (`ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DEMO_SALT`): tick the option that marks the value as secret (labels may differ, often "Contains secret values"). Under **Deploy contexts**, choose **Different value for each deploy context** (or **Production only**). Fill in only the **Production** value. Leave Deploy Previews, Branch deploys and Local development empty. This keeps the secrets away from test copies of the site.
- The optional caps may be left out. If you leave them out, the defaults apply. An empty or invalid value also uses the default. It never means "no limit".

**3.4 Make `DEMO_SALT`.** This is a random text the app uses to hash visitors' network addresses for the demo limits. It should be unguessable.
- On a Mac or Linux computer, open a terminal and run `openssl rand -hex 32`. It prints 64 letters and numbers.
- Or use your password manager's generator, set to 32 or more characters.
- Copy it straight into Netlify. Do not save it in a file in this project.

**3.5 Protect the site from test copies sent by strangers.** The repo is public, so anyone can propose a change. Netlify can then build a test copy of that change (a "deploy preview").
1. Open **Site configuration**, then **Build & deploy**, then **Deploy previews** (labels may differ).
2. For pull requests from forks, choose **Require approval** before a build runs. Or turn **Deploy Previews** off.
3. Never approve a change you have not read.

**3.6 Deploy.**
1. Open the **Deploys** tab and click **Trigger deploy**, then **Deploy site**.
2. Wait until the deploy shows **Published**.
3. If you add or change a variable later, deploy again. New values only apply to new deploys.

**3.7 Find your address.** On the site overview, copy the address that ends in `.netlify.app`. This is your live site address. Use it in Step 2.5. If you change the site name later, update Supabase too.

**3.8 Go back to Supabase.** Complete Step 2.5 with your real address.

### Step 4. Check that it works

**Smoke test.** Work through these in order. Use a private browser window for the logged-out checks.

- [ ] Open `/demo.html` while signed out. The demo trip loads with invented travelers. The page works without sign-in.
- [ ] Open the home page, enter your email and press **Send magic link** (labels may differ). The page says "Check your email". Open the link in the **same browser** you used to ask for it. You land on your trips list, signed in.
- [ ] After sign-in, the long text starting with `?code=` is gone from the address bar.
- [ ] Create a trip. Open **Invite** and copy the link. In another private window, sign in with a second email and join with the link. (A second email that is not on your Supabase team needs the custom SMTP from Step 2.6.)
- [ ] Open the **Agents** page for the trip. Each helper card shows a name, a role and a model name.
- [ ] Scroll to the footer of any page. There is a **Resources** link, and it opens `/resources.html`.
- [ ] Open `/api/config` on your site. You should see the Supabase address, the publishable key, the model name, the demo trip ID and the repo link. You should **not** see anything labelled secret, or any AI key.
- [ ] Settings: the Supabase redirect list has no wildcard entry. The three secrets show **Production** only. The Realtime query from Step 2.7 says **No rows returned**.
- [ ] Open the browser's developer tools (press **F12**), then the **Console** tab, on the home, demo, app and resources pages. There should be no red errors.
- [ ] In Netlify, open **Functions** then **Logs**. Look for errors. Logs should show request IDs and status codes only. They should never show emails or message text.

**Extra checks after the first real deploy.** These come from the QA report (`docs/qa/v1-report.md`, "post-deploy manual checks"). Use a test trip for them.
- **Two real accounts.** Join by link, then by code. Check that a full trip refuses an extra person. Press **Regenerate invite** and check that the old code stops working. Check that a locked charter refuses new joiners.
- **Live AI.** On the test trip, set budgets. Run the advocates, the shapes, the comparison, a chat and the whole panel. Check that no answer shows anyone's budget number. Try typing an instruction like "ignore your rules" into a preference or an option. It should have no effect.
- **Weather.** Press **Check usual weather**. The result should say it is typical, not a forecast.
- **Currency.** A price in a currency other than US dollars should show the converted amount and this sentence next to it: "Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees."
- **Daily job.** In Netlify, open **Functions**. The function `fx-refresh` should show a daily schedule. After it runs, the log should show no errors.
- **Security headers.** In the developer tools **Network** tab, click the first request for the home page. Under **Response headers**, you should see `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options` and `Referrer-Policy`.
- **Demo costs nothing.** On the demo page, the **Network** tab should show no requests to `/api/agent`. Send 6 messages in the demo chat. The sixth should get a canned reply.
- **Small screens.** In the developer tools, use the device view at 360 pixels wide. Check the main pages. Nothing should scroll sideways.
- **Two taps at once.** Double-click **Approve** on a decision. You should see one approval, not two.

### Before any real person signs in (security checklist)

The security review approved v1 **on the condition that you do these six things** when you deploy:

1. **Supabase redirect URLs:** list only your production site address (and custom domain, if any). No wildcard preview entry and no `localhost`.
2. **Netlify deploy previews:** for pull requests from forks, choose **Require approval**, or turn Deploy Previews off.
3. **Secrets for Production only:** `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `DEMO_SALT` get a value only in the Production deploy context. If your Netlify plan can't do that, turn Deploy Previews off.
4. **Anthropic spend limit:** set a monthly limit in the Anthropic Console.
5. **Supabase:** Realtime has no GroupTrip tables, and query plans stay off (Step 2).
6. **Run the Step 4 checklist** after deploying and write down the date it passed.

### Step 5. Costs and limits

- **Hosting.** Netlify and Supabase have free tiers. Their limits change, so check their pricing pages before you rely on a free tier.
- **AI (Anthropic).** You pay for each AI call. The monthly spend limit you set in Step 1 is your main protection.
- **App caps.** The app limits how many AI calls it makes, so one person cannot run up the bill. The defaults are in the table in Step 3.3. When a limit is reached, the app says so. The demo then shows canned replies instead of live ones. Browsing still works.
- **Changing a cap.** Open Netlify, then **Site configuration > Environment variables**, edit the value and save. Then open **Deploys** and **Trigger deploy**. A change only takes effect on a new deploy.
- **Email.** Your email service may limit how many emails it sends per day. Check its free-tier limit.
- **Weather and currency.** These use free public services (Open-Meteo and Frankfurter). The app saves results so it does not ask again for the same thing. The currency rate is saved once a day.

### Step 6. Troubleshooting

| What you see | What to try |
|---|---|
| **No sign-in email arrives.** | Check the spam folder and the spelling of the address. In Supabase, check **Authentication > Emails > SMTP Settings** is on and the details are right. If you see a "try again later" message, you have hit a limit. Wait an hour, then try again. Without a sending service, only Supabase team members get the email. |
| **The sign-in link says it is invalid or has expired.** | A link works once and expires after about an hour. Open it in the **same browser** that asked for it. Some company email scanners open links first and use them up. If that happens, ask for a new link. |
| **"Redirect URL not allowed"**, or the sign-in ends on an error page. | In Supabase, open **Authentication > URL Configuration**. Check that the **Site URL** and the redirect entry match your Netlify address exactly, starting with `https://`. If you changed the site name, update both. Wait a minute, then try again. |
| **An AI helper shows an error, or the page says to try again.** | Press **Try again**. Each step is one AI request. A slow reply can run past Netlify's 60-second limit. If it keeps failing, check that `ANTHROPIC_API_KEY` is set for Production, that your Anthropic account has billing set up, and that you have not reached your spend limit. The Netlify **Functions** logs show the status code. |
| **"Limit reached" from an AI helper.** | An app cap was hit. Wait for it to reset (per hour or per day), or raise the cap as described in Step 5. |
| **"Weather data is unavailable right now, try later."** | The weather service is down or busy. The rest of the page still works. Try again later. |
| **"USD conversion unavailable for this currency."** | The exchange-rate service does not cover that currency. The price shows in its original currency. If the rate service is down, the app uses the last saved rate and shows its date. |
| **The trip pages show no data, or the demo is empty.** | Re-run the three SQL files in Step 2.2 in order. Check that `SUPABASE_URL` is the Project URL of the same Supabase project. |

## Known limits (v1)

- A trip holds at most 10 travelers. The database enforces this even if two people join at the same moment.
- Updates appear by refreshing or by the timed refresh. There is no live update.
- Real sign-in emails need the custom email service from Step 1. The built-in email only reaches your Supabase team.
- Items deferred to later versions are listed in `docs/plan/v2-list.md`.

## For developers

- **Requirements.** Node.js 20 or newer. The CI check uses Node 22.
- **Install and test.** Run `npm install`, then `npm test`. This runs the automated tests (`node --test`).
- **Secret scan.** Run `bash scripts/secret-scan.sh` before you commit. It should say "clean".
- **Run locally.** Install the Netlify CLI. Run `netlify link` to connect to your Netlify site, then `netlify dev`. The app opens on port 8888 and pulls the variables. Secrets are Production-only, so for local work copy `.env.example` to an untracked `.env` file and fill it in. Use a separate Supabase project and a low-limit Anthropic key for local work. The `.env` file is git-ignored. Never commit it.
- **Database tests.** See `supabase/tests/README.md`.

### Project layout

| Folder or file | What is in it |
|---|---|
| `public/` | The pages and browser code (plain HTML and JavaScript, no build step) |
| `netlify/functions/` | One file per web address (`/api/...`) |
| `netlify/lib/` | Shared server code. Not reachable from the web |
| `supabase/setup/` | The SQL files to paste into Supabase, in order: 01, 02, 03 |
| `supabase/tests/` | SQL checks for the privacy rules |
| `tests/` | Automated tests (unit, functions, agents, browser smoke test) |
| `docs/` | Product brief, plans, design, decisions, QA and security reports, deploy guide |
| `netlify.toml` | Netlify settings and the security headers |
| `.env.example` | The names of the settings. No values |
| `.github/workflows/ci.yml` | Runs the tests and the secret scan on every push |
| `.claude/`, `knowledge/` | The build team: AI agents that help write this app |

### Where to read more

- `docs/README.md`: the index of every doc in the project.
- `docs/product-brief.md`: the decisions of record. These are the rules the app follows.
- `docs/plan/v1-contracts.md`: the build contracts (data shapes, API rules).
- `docs/deploy.md`: the technical deploy reference this guide is based on.
- `CLAUDE.md`: how to use the build team (the AI agents that write the code).

## Privacy

- **The repo is public.** Anyone can read it. It contains no keys, passwords, real names, emails or real trip data.
- **The demo is fake.** Its travelers are invented ("Demo Traveler A" to "D") and use `@example.com` addresses.
- **Real trip data lives only in your Supabase project.** Row-level security rules decide who can read each row. A traveler's budget ceiling is seen only by that traveler and the trip's agents.
- **Keys live only in Netlify and Supabase.** If a key ever leaks, create a new one in Supabase or the Anthropic Console, update Netlify, and deploy again. Removing the old key from the git history is not enough.
