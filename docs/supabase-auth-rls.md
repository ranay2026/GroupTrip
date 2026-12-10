# Supabase: Magic-Link Login and Row-Level Security

Supabase holds all real trip data and handles login. The public repo contains only schema, policies, and fake demo data.

> **Verification note (T4, 2026-12-10):** supabase.com can't be reached from the build container, so the one ⚠️ item (built-in email limits) was checked through web search results of the official docs and is now ✅ (corrected). Other statements come from earlier web research of the official docs. Full table: [plan/v1-verification.md](plan/v1-verification.md).

## 1. Keys: which goes where

| Key | Where | Power |
|---|---|---|
| **Publishable / anon key** (`sb_publishable_…`, or the legacy `anon` JWT) | Front end (fine in a public repo) | Acts as the `anon` role, or `authenticated` once a user logs in. **Fully constrained by RLS.** |
| **Secret / service_role key** (`sb_secret_…`, or the legacy `service_role` JWT) | **Netlify environment variables only** | Has `BYPASSRLS` and full access. Never ship it to the browser or commit it. |

Because the anon key is public, **RLS is the only thing protecting data**. Enable it on every table in the `public` schema.

## 2. Magic-link login

```js
const { error } = await supabase.auth.signInWithOtp({
  email,
  options: {
    emailRedirectTo: 'https://<site>.netlify.app/app.html',
    shouldCreateUser: true          // false = only existing users can log in
  }
});
```

- With `shouldCreateUser` left at its default, an unknown email is **signed up automatically**. Set it to `false` if trips should be invite-only.
- **Rate limit:** one magic-link request per email every **60 seconds**. Links **expire after 1 hour** by default (official docs; ignore blog posts that claim 24h).
- **Redirect allow-list:** Dashboard → Authentication → URL Configuration. Set **Site URL** (the fallback) and add the **Redirect URLs**: production only (for example `https://<site>.netlify.app/**`), plus `http://localhost:8888/**` for `netlify dev` if you need it. **Don't** add a deploy-preview wildcard: on a public repo, a pull request preview could hijack sign-ins (security finding B3, see `docs/deploy.md` §2). A URL that's not on the list falls back to the Site URL or fails.
- **Email sending:** ✅ (corrected) the built-in email provider is for testing only: it sends **only to addresses that are members of the Supabase project's team**, and is capped at **2 emails per hour** per project ([Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [changelog](https://github.com/orgs/supabase/discussions/29370)). So **magic links to any real traveler need custom SMTP**. With custom SMTP the default email limit is 30/hour, adjustable under Authentication → Rate Limits. Choosing an SMTP provider is a new external service, so it needs an ADR the user approves (see [plan/v1-verification.md](plan/v1-verification.md)). Note also: new free-tier projects on the default provider can't edit auth email templates ([changelog, 2026-06](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier)), which affects the 6-digit-code option below.
- The client library handles the session automatically when the user lands on the redirect URL (`detectSessionInUrl`). Listen with `supabase.auth.onAuthStateChange`.
- Magic link and email OTP share one implementation. Edit the email template to send a 6-digit code instead. Codes help when email scanners "click" links first.

## 3. Row-level security basics

```sql
alter table public.trips enable row level security;

-- membership helper, avoids recursive policies
create or replace function public.is_trip_member(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trip_members m
                 where m.trip_id = t and m.user_id = (select auth.uid()));
$$;
revoke execute on function public.is_trip_member(uuid) from public, anon;
grant execute on function public.is_trip_member(uuid) to authenticated;

create policy "members read trip" on public.trips
  for select to authenticated
  using ( public.is_trip_member(id) );
```

- `auth.uid()` returns the logged-in user's id. Wrap it as `(select auth.uid())` so Postgres evaluates it once per query, not once per row (performance tip in the docs).
- Use `to authenticated` on policies so `anon` matches nothing.
- With RLS enabled and **no policy**, a table returns nothing to clients (deny by default).
- `security definer` functions bypass RLS. Keep them small, set `search_path = ''`, check `auth.uid()` inside, and **revoke EXECUTE from `public`/`anon`**. Postgres grants execute to PUBLIC by default.
- **Views bypass RLS by default** (they run as their owner). Create views `with (security_invoker = on)` (Postgres 15+), or the Supabase advisor will warn about them.

## 4. Keeping a private budget visible only to its owner and the server

Requirement: each traveler's budget ceiling is seen by that traveler and by the agents (server-side Netlify Functions), and **never** by other travelers.

### Recommended: a separate owner-only table

Row-level security protects *rows*, not columns, so put the private value in its own table:

```sql
create table public.traveler_private (
  trip_id   uuid references public.trips(id) on delete cascade,
  user_id   uuid references auth.users(id)   on delete cascade,
  budget_ceiling_usd numeric(10,2),
  primary key (trip_id, user_id)
);
alter table public.traveler_private enable row level security;

create policy "owner reads own"   on public.traveler_private
  for select to authenticated using ( user_id = (select auth.uid()) );
create policy "owner inserts own" on public.traveler_private
  for insert to authenticated with check ( user_id = (select auth.uid()) );
create policy "owner updates own" on public.traveler_private
  for update to authenticated
  using ( user_id = (select auth.uid()) ) with check ( user_id = (select auth.uid()) );
-- no delete policy and no policy for other members: they get zero rows
```

- **Agents/server:** Netlify Functions read `traveler_private` with the **service_role / secret key**, which bypasses RLS. Before reading, the function must verify the caller's JWT (`supabase.auth.getUser(token)`) and confirm the caller is a member of that trip, so one user can't make the server leak another trip's data.
- **What agents may send back to the browser:** only derived, non-identifying results such as "Option B exceeds at least one traveler's ceiling" or "fits everyone". Never another person's number or "Sam's max is $1,500". Put this in the system prompt **and** strip it in code (never include other travelers' raw ceilings in the response JSON).
- Realtime subscriptions also respect RLS, so other members receive no change events for this table.

### Alternative: column privileges (not recommended here)

Postgres can `revoke select (budget) on trip_members from authenticated`. But:
- Supabase grants **table-level** SELECT to `anon`/`authenticated` by default. A column REVOKE does nothing while the table-level grant exists. You must `revoke select on table … from authenticated` and then `grant select (col1, col2, …)` on the allowed columns.
- After that, `select *` fails for that role. Every query must list columns.
- The owner *also* loses access to their own column, so you'd need a definer function to return it.

Column privileges hide a column from **everyone**, while RLS hides rows from **non-owners**. The separate-table design gives "owner + server only" directly.

## 5. Demo trip (public, read-only)

- Mark demo trips with `trips.is_demo = true`. Add a policy `for select to anon, authenticated using (is_demo)` on the trip tables, and **no** insert/update/delete policies for demo rows.
- Fake travelers in the demo don't need `auth.users` accounts. Use a `demo_travelers` table, or nullable `user_id` plus a `display_name`.
- Seed demo data from a SQL file in the repo containing only invented names and numbers.

## Sources

- Passwordless email login (magic link / OTP): https://supabase.com/docs/guides/auth/auth-email-passwordless
- `signInWithOtp` reference: https://supabase.com/docs/reference/javascript/auth-signinwithotp
- Redirect URLs: https://supabase.com/docs/guides/auth/redirect-urls
- Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Column Level Security: https://supabase.com/docs/guides/database/postgres/column-level-security
- API keys: https://supabase.com/docs/guides/api/api-keys
- Security definer view lint: https://supabase.github.io/splinter/0010_security_definer_view
- GuardLayer, column REVOKE gotcha with default grants: https://www.guardlayer.io/blog/supabase-column-level-security
- Brevo, Supabase magic links and SMTP: https://www.brevo.com/blog/supabase-magic-links/
