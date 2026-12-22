# BaseConsole website

The product site: landing page, pricing, GitHub-OAuth sign-in, and a
gated dashboard area. Lives alongside the Go control-plane server in
this repo but is a completely separate stack (Next.js) and deploy
pipeline (Cloudflare Pages, not the Go CI workflows).

## Status - read before assuming this works end to end

This is a working scaffold, not a finished product:

- **Landing page and pricing page**: real, static, ready to use.
- **GitHub sign-in**: wired up via Auth.js, needs a GitHub OAuth App's
  credentials to actually run (see Setup below).
- **Stripe Checkout**: wired up and will create real subscriptions once
  given real keys.
- **"Is this user on Pro?"**: this is the one piece that is honestly
  incomplete. There is no database. Plan state lives only in the
  signed-in session's JWT, set once right after a successful Checkout
  redirect. That means: upgrading works and is visible immediately in
  that browser session; a cancelled subscription or a payment failure
  reaching the Stripe webhook does **not** currently downgrade anyone,
  because the webhook has nowhere to persist that and no running
  session to push it into. See the comments in
  `src/app/api/stripe/webhook/route.ts` and `src/lib/auth.ts` for
  exactly where this needs a real data store (Cloudflare D1 is the
  natural fit next to Pages) before this is production-safe for
  billing. Don't advertise paid access as fully enforced until that's
  in.
- **Per-user API keys against the Go server**: not built yet. The
  dashboard has a placeholder panel for this. The control-plane API
  already supports a single shared bearer token
  (`BASECONSOLE_API_KEY`) - issuing one key per customer is a separate
  piece of work on top of that, probably also wanting the same data
  store as the plan state above.

## Local setup

```
cd website
npm install
cp .env.example .env.local   # fill in the values, see comments in that file
npm run dev
```

### GitHub OAuth App

1. github.com/settings/developers -> **New OAuth App**.
2. Homepage URL: `https://baseconsole.dev` (or `http://localhost:3000`
   for a separate dev-only app - OAuth Apps don't support multiple
   callback URLs, so most people make two: one for prod, one for local
   dev).
3. Callback URL: `<homepage>/api/auth/callback/github`.
4. Copy the Client ID and generate a Client Secret into
   `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET`.
5. `AUTH_SECRET`: generate with `npx auth secret`.

### Stripe

1. dashboard.stripe.com -> create a Product ("BaseConsole Pro") with a
   recurring Price -> copy the **Price ID** (`price_...`, not the
   product ID) into `STRIPE_PRICE_ID_PRO`.
2. Developers -> API keys -> `STRIPE_SECRET_KEY` (use a test-mode key
   until you're ready to charge real cards).
3. Developers -> Webhooks -> add endpoint
   `https://baseconsole.dev/api/stripe/webhook`, select
   `checkout.session.completed`, `customer.subscription.updated`,
   `customer.subscription.deleted` -> copy the signing secret into
   `STRIPE_WEBHOOK_SECRET`. For local testing, use the Stripe CLI
   (`stripe listen --forward-to localhost:3000/api/stripe/webhook`)
   instead, which gives you its own webhook secret for that session.

## Deploying: Cloudflare Workers via the OpenNext adapter

Earlier drafts of this README pointed at Cloudflare Pages with the
`@cloudflare/next-on-pages` adapter. That adapter is now deprecated
upstream and its last release caps out at Next.js 15.5.2 - it cannot
build this app on Next.js 16.5.3 at all (confirmed: `npm install`
fails with an unresolvable peer-dependency conflict on `next`). This
has been switched to Cloudflare's actively-maintained path instead:
Cloudflare Workers via the OpenNext adapter, `@opennextjs/cloudflare`.
This is what's now wired into `package.json`, `wrangler.toml` and the
new `open-next.config.ts` at the repo root of `website/`.

1. Push this repo to GitHub (as always).
2. Cloudflare dashboard -> **Workers & Pages -> Create -> Workers ->
   Connect to Git** (Cloudflare's GitHub-connected CI for Workers is
   called "Workers Builds") -> authorize GitHub -> select this repo.
3. Build settings:
   - **Root directory**: `website`
   - **Build command**: `npm run build:worker`
   - Cloudflare may also offer an automatic Next.js detection path
     (shows up in some docs as "vinext") that skips most manual
     config. If the dashboard offers that for this repo, it's worth
     trying first since it needs less upkeep than the explicit
     OpenNext config here - just confirm the deployed app actually
     signs in and gates `/dashboard` correctly before relying on it,
     since this wasn't verified against vinext specifically.
4. Add every variable from `.env.example` under **Settings ->
   Environment variables / Secrets**, for both Production and Preview.
   This now includes `RESEND_API_KEY` / `WAITLIST_NOTIFY_EMAIL` for the
   waitlist notification email (see `src/app/api/waitlist/route.ts`) -
   signups themselves still work without it, you just won't get emailed.
   `AUTH_SECRET`, `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` must be set
   here too - Cloudflare's production/preview Workers runtime doesn't
   read `.env.local` at all, same reason local preview needs `.dev.vars`
   (see below). Without `AUTH_SECRET` specifically, every request 500s,
   because `NextAuth({...})` (`src/lib/auth.ts`) throws at module init
   the moment the Worker cold-starts, and that module is pulled in by
   `middleware.ts`, which runs on every request.
4a. Create the waitlist's KV namespace (`wrangler kv namespace create
   WAITLIST_KV`), then uncomment and fill in the `[[kv_namespaces]]`
   block at the bottom of `wrangler.toml` with the id it prints. Without
   this, waitlist signups in production return a 503 rather than
   silently discarding them.
5. Deploy. Every push to `main` after this redeploys automatically.
6. Custom domain: Worker -> **Settings -> Domains & Routes -> Add** ->
   `baseconsole.dev`. Since the domain's DNS is already on Cloudflare,
   this is close to one click.

### Two compatibility things worth checking before you rely on this

- This scaffold targets Next.js 16.5.3, which is very new. Run
  `npm run build:worker` locally and confirm it succeeds before
  wiring up the GitHub connection. This was not verified as part of
  this scaffold - I did not have a way to run `npm install` / a full
  build here (see the note below), so treat "it builds for
  Cloudflare" as unverified until you've run it yourself.
- Next.js 16's **Cache Components** feature is OFF in
  `next.config.ts` (it was on initially), because it is not supported
  on Cloudflare Workers yet (tracked at
  https://github.com/opennextjs/opennextjs-cloudflare/pull/1318, and
  the build itself warns about this every run). Confirmed, not just
  theoretical: with it on, `next build` and the OpenNext bundling step
  both succeeded, the Worker started, but every request to a dynamic
  route (`/`, `/dashboard`, `/login`, ...) either 500'd or hung until
  Workers killed it, logging "Uncaught Error: ... your Worker's code
  had hung" and "This promise was created by a request that has since
  ended, so it can never settle." Cache Components works by
  constructing promises that deliberately never resolve as a sentinel
  during prerendering - fine in long-lived Node, fatal in Workers'
  per-request isolate model. Leave this off until that tracking issue
  closes. One consequence: `export const instant = false` (previously
  in `dashboard/page.tsx` and `login/page.tsx`) only exists as a route
  config when `cacheComponents` is on, and fails the build otherwise
  ("Route segment config \"instant\" requires nextConfig.cacheComponents
  to be enabled") - both lines were removed, since routes are dynamic
  by default again with Cache Components off.
- Next.js 16 renamed `middleware.ts` to `proxy.ts`. This repo uses
  `middleware.ts` (see `website/middleware.ts`), NOT `proxy.ts`,
  because `@opennextjs/cloudflare` does not yet recognize `proxy.ts`
  (tracked upstream as opennextjs/opennextjs-cloudflare issue #1277).
  This was confirmed, not just a rumor: with `proxy.ts`, `next build`
  succeeded but the `opennextjs-cloudflare build` bundling step then
  failed with "File server/middleware.js does not exist", because
  OpenNext's file-tracing step still looks for the old
  `middleware.ts` convention to locate and copy the compiled output
  into the Workers bundle. Separately, `proxy.ts` is locked to the
  Node.js runtime, which Cloudflare's `workerd` runtime doesn't
  support for middleware anyway. `middleware.ts` is deprecated in
  plain Next.js 16 (logs a warning) but still works, and is required
  for this specific adapter until it adds `proxy.ts` support -
  revisit this once opennextjs-cloudflare issue #1277 closes.

### Local Workers preview needs `.dev.vars`, not just `.env.local`

`npm run preview` (`opennextjs-cloudflare build && ... preview`) runs
the built app under `wrangler`/`workerd` - the real Workers runtime,
not Next's own dev server - and that runtime only reads `.dev.vars`
(gitignored, same as `.env.local`), never `.env.local`. This bit once:
`next build` and the OpenNext bundling step both succeeded, but every
page request came back as a 500 until `.dev.vars` existed with at
least `AUTH_SECRET` set, for the exact reason described in point 4
above. `.dev.vars` now exists with `AUTH_SECRET` (copied from
`.env.local`) plus placeholder `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET`
(sign-in itself still won't work until the real GitHub OAuth App
exists - see the GitHub OAuth App section above - but NextAuth no
longer throws on init). Keep `.dev.vars` in sync with `.env.local` by
hand when you add new vars.

## Run `npm install` from a normal local terminal, not through Claude

This folder (`C:\Users\user\baseconsole`) is a plain local folder, not
cloud-synced - an earlier version of this note wrongly blamed OneDrive
for the install failures seen while writing this scaffold; that was a
misdiagnosis and has been corrected here.

The real cause: `npm install` was attempted through Claude's remote
device bridge, which reads and writes this folder over a bridged
connection rather than local disk I/O. A Next.js install creates
`node_modules` - tens of thousands of small files - and that bridge is
documented to be slow for bulk file operations on Windows; in this
case it was slow enough to produce file-rename races (`ENOTEMPTY`)
partway through the install, not a sync-service conflict.

The fix is simple: just run `npm install` yourself in a normal
PowerShell/Command Prompt window on this machine, as you would for any
other Node project. Local disk I/O has none of the bridge's latency,
so this should be fast and uneventful. Only use the bridge (i.e. ask
Claude to run it) for occasional single-file edits here, not bulk
package installs.
