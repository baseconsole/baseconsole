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

## Deploying: Cloudflare Pages connected to GitHub

1. Push this repo to GitHub (as always).
2. Cloudflare dashboard -> **Workers & Pages -> Create -> Pages ->
   Connect to Git** -> authorize GitHub -> select this repo.
3. Build settings:
   - **Root directory**: `website`
   - **Build command**: `npm run pages:build`
   - **Build output directory**: `.vercel/output/static`
   - Framework preset: Next.js (if offered; otherwise leave as above,
     the `@cloudflare/next-on-pages` adapter handles the Next-to-Pages
     translation regardless of preset detection).
4. Add every variable from `.env.example` under **Settings ->
   Environment variables**, for both Production and Preview
   environments (use test-mode Stripe keys for Preview).
5. Deploy. Every push to `main` after this redeploys automatically;
   every PR branch gets its own `*.pages.dev` preview URL.
6. Custom domain: Pages project -> **Custom domains -> Set up a custom
   domain** -> `baseconsole.dev`. Since the domain's DNS is already on
   Cloudflare, this is close to one click - Cloudflare adds the
   necessary DNS record for you rather than asking you to do it
   manually elsewhere.

### One compatibility thing worth checking before you rely on this

This scaffold was built against Next.js 16.5.3, which is very new.
`@cloudflare/next-on-pages` (the adapter that makes a Next.js app
deployable to Pages) has historically lagged a few weeks behind major
Next releases. Run `npm run pages:build` locally and confirm it
succeeds before wiring up the GitHub connection - if it fails on this
Next version, the fallback is either pinning Next to the adapter's last
verified-compatible version, or switching to Cloudflare Workers with
OpenNext's Cloudflare adapter instead (a different, more actively
maintained path for very new Next versions). This was not verified as
part of this scaffold - I did not have a way to run `npm install` /
`npm run build` in this environment (see the OneDrive note below), so
treat "it builds for Cloudflare" as unverified until you've run it.

## Important: move this out of OneDrive before you `npm install`

This folder is synced through OneDrive (`...\Desktop\BaseConsole`).
Node.js projects generate `node_modules` - tens of thousands of small
files - and OneDrive's real-time sync actively fights with npm's own
file operations on folders like that: installs can fail outright with
file-lock errors (`ENOTEMPTY`, `EBUSY`), or just become extremely slow,
and in the worst case corrupt the `node_modules` tree partway through
an install. This is a well-known failure mode for Node + OneDrive (the
same applies to Dropbox and Google Drive's sync clients), not specific
to anything done here.

Before running `npm install` yourself:

1. Either move the whole `baseconsole` working copy to a plain local
   folder outside OneDrive (e.g. `C:\dev\baseconsole`) and keep
   pushing/pulling from there, or
2. At minimum, right-click the `website` folder in OneDrive and choose
   to exclude it from sync (OneDrive's "Files On-Demand" settings, or
   pause sync entirely while you run `npm install`).

Option 1 is the one actually recommended for ongoing development - a
git working copy with a `node_modules` folder inside a cloud-sync
folder is a recurring source of exactly this kind of corruption, not a
one-time glitch. `git`, `node_modules`, and OneDrive's sync agent all
do their own file-locking and atomic-rename tricks, and they don't
coordinate with each other.
