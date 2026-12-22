# Deployment

The site has three independently deployed parts:

| Part | What | Hosted on | How it deploys |
|------|------|-----------|----------------|
| Frontend | React app (Create React App) in `src/` + `public/` | Cloudflare Pages, project `jaitlinson-pottery` | Automatically on every push to GitHub |
| Backend | Cloud Functions `createCheckout`, `releaseCheckout`, `stripeWebhook` in `functions/` | Firebase, project `jaitlinson-pottery` | Manually with the Firebase CLI |
| Security rules | `firestore.rules`, `storage.rules` | Firebase, project `jaitlinson-pottery` | Manually with the Firebase CLI |
| Sign-in | `auth` block in `firebase.json`, `scripts/auth-domains.mjs` | Firebase Auth, project `jaitlinson-pottery` | Manually with the Firebase CLI (rarely changes) |
| Bucket vote | Static page in `vote/` | Cloudflare Pages, project `jaitlinson-vote` (https://vote.jaitlinson.com) | Automatically on every push that changes `vote/` (see *Bucket vote*) |

Product data lives in Firestore (collection `pottery-image`) in the same Firebase project and is managed at **https://jaitlinson.com/admin** (see *Admin and sign-in*), no deploy needed. Sold pieces are marked automatically (`available: false`, `soldAt`, `orderId`) by the webhook; orders are recorded in the `orders` collection.

## Frontend (Cloudflare Pages)

- **Production URLs:** https://jaitlinson.com, https://www.jaitlinson.com, https://jaitlinson-pottery.pages.dev
- **DNS:** `jaitlinson.com` is on Cloudflare nameservers; the custom domains are attached under the Pages project's *Custom domains* tab.
- **Dashboard:** Cloudflare → Workers & Pages → `jaitlinson-pottery`
- **Build:** `npm run build`, output directory `build/`
- **SPA routing:** `public/_redirects` (`/* /index.html 200`) makes deep links like `/success` and `/cancel` load the app.

### Releasing a change

1. Push a branch (anything other than `main`):
   ```bash
   git switch -c my-change
   git push -u origin my-change
   ```
   Cloudflare builds a **preview** at `https://<branch-name>.jaitlinson-pottery.pages.dev`
   (slashes become dashes, e.g. `chore/foo` → `chore-foo`). Builds take about 1–2 minutes.
2. Check the preview.
3. Merge to `main` and push. Cloudflare builds and promotes it to **production**:
   ```bash
   git switch main
   git merge --ff-only my-change
   git push origin main
   ```

Cloudflare does **not** post build status back to GitHub — check the *Deployments* tab in the dashboard to see build progress or failures.

### Rolling back

Deployments tab → `···` on an earlier deployment → **Rollback to this deployment**. This is instant and doesn't touch git; push a revert afterwards so `main` matches what's live.

### Environment variables

The browser settings are committed in [`.env`](.env), so every build (production and branch previews, plus `npm start` locally) gets the same values with no dashboard setup:

- `REACT_APP_FIREBASE_API_KEY`, `REACT_APP_FIREBASE_AUTH_DOMAIN`, `REACT_APP_FIREBASE_PROJECT_ID`, `REACT_APP_FIREBASE_STORAGE_BUCKET`, `REACT_APP_FIREBASE_MESSAGING_SENDER_ID`, `REACT_APP_FIREBASE_APP_ID`, `REACT_APP_FIREBASE_MEASUREMENT_ID`

The frontend has **no Stripe key**: checkout redirects to the URL the `createCheckout` function returns. (`REACT_APP_STRIPE_PUBLISHABLE_KEY` is no longer used; delete it from Cloudflare's Production variables.)

**The Firebase browser key is API-restricted** (Google Cloud → APIs & Services → Credentials, key `055e9ee6-…`) to Firestore, Storage, Identity Toolkit, Secure Token, Firebase Installations and App Check. If you add a Firebase feature that calls another Google API from the browser, add that API to the key or the browser gets `403 API_KEY_SERVICE_BLOCKED`:

```bash
~/google-cloud-sdk/bin/gcloud services api-keys describe 055e9ee6-3db9-4324-bdf5-3e8090e1c41a --project jaitlinson-pottery
```

These are baked into the JavaScript bundle at build time, so a change takes effect on the next build (push a commit). They are visible to anyone viewing the site, and the repo is public: never put a secret key in `.env`. Secrets live in Firebase Secret Manager.

**Precedence:** a variable set in Cloudflare → Pages → **Settings → Variables and Secrets** overrides `.env` for that environment. As of December 2026 the Production environment still has copies of these values from before `.env` existed (identical, so harmless). Delete them there to make `.env` the single source, or remember they win.

Per-machine overrides go in `.env.local` (gitignored) — see [README.md](README.md#local-setup).

## How a sale works

1. The shopper picks pieces, chooses **shipping** ($15, contiguous US only) or **local pickup** (free), and, for shipping, enters their address on our site. The browser sends only product IDs, the delivery choice and the address to `createCheckout`.
2. `createCheckout` checks the request's origin and the address, then in one Firestore transaction **puts a 40-minute hold** on every piece (all or none; a piece that is sold or held by someone else gets a 409 and the shop tells the shopper). Prices and names come from Firestore, never from the browser. It creates a Stripe Checkout Session that expires after 31 minutes and returns its URL.
3. The shopper pays on Stripe's page (card only; Stripe shows the fixed shipping line and the ship-to address).
4. Stripe calls `stripeWebhook` (`checkout.session.completed`). The webhook verifies Stripe's signature, then in one transaction marks the pieces sold and creates `orders/{sessionId}`. It then emails the owner through Resend. Delivery is idempotent: a repeat of the same event doesn't create a second order or email. If the email fails the webhook returns 500 so Stripe retries.
5. If the shopper backs out, the Cancel page calls `releaseCheckout`, which expires the session and frees the hold at once. Otherwise `checkout.session.expired` frees it after 31 minutes, and the hold lapses on its own after 40.

If the same piece is ever paid for twice (it shouldn't be possible), the second order is still recorded with a `conflicts` list and the email starts with **"Refund the buyer"**.

Shipping price, pickup wording and allowed states are in [`functions/config.js`](functions/config.js) (`DELIVERY`, `SHIPPABLE_STATES`); the shop's labels mirror them in [`src/config.js`](src/config.js). Change both, then deploy functions and push.

Known limitation: anyone can place holds without paying (a hold lasts 40 minutes at most). If that is ever abused, add Firebase App Check to `createCheckout`.

## Backend (Firebase Cloud Functions)

`functions/index.js` defines these HTTPS functions (Node 24, region `us-central1`, at `https://us-central1-jaitlinson-pottery.cloudfunctions.net/<name>`):

| Function | Called by | Does |
|---|---|---|
| `createCheckout` | the shop (CORS: jaitlinson.com, www, `*.jaitlinson-pottery.pages.dev`, localhost) | holds pieces, creates the Stripe Checkout Session |
| `releaseCheckout` | the Cancel page | expires an open session and frees its hold |
| `stripeWebhook` | Stripe | marks pieces sold, records the order, sends the sale email |

Deploy manually from a machine logged in to Firebase. The Firebase CLI is a dev dependency of this repo, so run it with `npx` from the repo root:

```bash
npm ci                          # once, installs the CLI
npx firebase login              # once
(cd functions && npm ci)
npm run test:functions          # tests against the Firestore emulator
npx firebase deploy --only functions
```

(The `firebase …` commands elsewhere in this file work the same way as `npx firebase …`.)

Logs: `npx firebase functions:log` (add `--only stripeWebhook` to narrow it).

### Secrets

Stored in Google Secret Manager, never in the repo. Set one with `npx firebase functions:secrets:set NAME` (it prompts for the value), then `npx firebase deploy --only functions` so the functions pick it up.

| Secret | What | Where it comes from |
|---|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_test_…` today) | Stripe → Developers → API keys |
| `STRIPE_WEBHOOK_SECRET` | signing secret of the webhook endpoint (`whsec_…`) | returned when the endpoint is created (below) |
| `RESEND_API_KEY` | Resend API key (`re_…`) | resend.com → API Keys |

All three must exist **before the first deploy** of these functions (the deploy fails, or stops to ask for the value, if one is missing). So: create the Resend key and the webhook endpoint (below), set all three secrets, then deploy. Read a value back with `npx firebase functions:secrets:access NAME`.

### Stripe webhook endpoint

Create it with the Stripe API (no dashboard needed). The response's `secret` is the `STRIPE_WEBHOOK_SECRET`:

```bash
SK=$(npx firebase functions:secrets:access STRIPE_SECRET_KEY)
curl -s https://api.stripe.com/v1/webhook_endpoints -u "$SK:" \
  -d url=https://us-central1-jaitlinson-pottery.cloudfunctions.net/stripeWebhook \
  -d "enabled_events[]=checkout.session.completed" \
  -d "enabled_events[]=checkout.session.async_payment_succeeded" \
  -d "enabled_events[]=checkout.session.expired" \
  -d description="jaitlinson.com orders" | grep -E '"(id|secret|livemode)"'
npx firebase functions:secrets:set STRIPE_WEBHOOK_SECRET   # paste the whsec_… value
npx firebase deploy --only functions
```

Test mode and live mode each need their own endpoint and secret. List endpoints and recent deliveries:

```bash
curl -s https://api.stripe.com/v1/webhook_endpoints -u "$SK:" | grep -E '"(id|url|status)"'
curl -s "https://api.stripe.com/v1/events?type=checkout.session.completed&limit=3" -u "$SK:" | grep -E '"(id|pending_webhooks)"'
```

`pending_webhooks` above 0 for long means deliveries are failing: check `npx firebase functions:log --only stripeWebhook`. Stripe retries a failed delivery for up to 3 days in live mode (only a few times over a few hours in test mode).

The webhook marks pieces sold **before** it sends the email, but it returns an error if the email fails so that Stripe retries the email. So a broken `RESEND_API_KEY` makes every delivery fail. Fix it promptly: Stripe emails the account owner about failing deliveries and, if they keep failing for days, **disables the endpoint**, after which new sales are no longer marked sold. Re-enable it with `curl https://api.stripe.com/v1/webhook_endpoints/we_… -u "$SK:" -d disabled=false`. In rare cases (a retry overlapping a slow first delivery) you may get the same sale email twice; that is expected.

### Sale email (Resend)

The webhook sends each sale to `ADMIN_EMAIL` (jasbner@gmail.com) from `EMAIL_FROM` in [`functions/config.js`](functions/config.js), with reply-to set to the buyer. Test-mode sales are prefixed **[TEST]**.

- Emails come from **`orders@jaitlinson.com`**. `jaitlinson.com` is verified in Resend (region us-east-1) with click and open tracking off. Nobody receives mail at that address; replying goes to the buyer.
- DNS records in Cloudflare (all DNS only, not proxied), created from the command line:
  - `TXT resend._domainkey`: DKIM signing key (from Resend).
  - `MX send` → `feedback-smtp.us-east-1.amazonses.com` (10) and `TXT send` → `v=spf1 include:amazonses.com ~all`: bounces and SPF for the sending subdomain.
  - `CNAME rsend` → `send.forge.rmta.net`: Resend's return path.
  - `TXT _dmarc` → `v=DMARC1; p=none;`: DMARC in monitor mode, which Gmail and Yahoo expect from senders.
  
  These live on subdomains, so they don't conflict with any mailbox you add for `jaitlinson.com` later. Remove or change them only together with the Resend domain.
- Three admin keys for doing this from the CLI live outside the repo, in `~/.config/jaitlinson/` (mode 600): `cloudflare-token` (Cloudflare API token, *Edit zone DNS* on jaitlinson.com only), `cloudflare-pages-token` (Cloudflare API token, *Cloudflare Pages: Edit* on the account, used for Bucket vote's Pages project) and `resend-admin-key` (Resend, full access). The functions use only the sending-only `RESEND_API_KEY` secret.
- Check the domain: `curl -s https://api.resend.com/domains -H "Authorization: Bearer $(cat ~/.config/jaitlinson/resend-admin-key)"`.

## Stripe: test mode vs. live

**Live since 12 December 2026.** Checkout on jaitlinson.com takes real payments.

| | Live (deployed) | Test (local only) |
|---|---|---|
| `STRIPE_SECRET_KEY` | version 2: restricted key `rk_live_…` named *jaitlinson-functions* (Checkout Sessions, Products, and Prices where listed: write; PaymentIntents: read; Webhook Endpoints: write). It cannot refund or move money: do refunds in the Stripe dashboard. | version 1 (`sk_test_…`), kept for switching back; also in `functions/.secret.local` |
| `STRIPE_WEBHOOK_SECRET` | version 2, for live endpoint `we_1Uluk52Ml4aUgA9jQoppdpzA` | version 1, for test endpoint `we_1UltLhRyrc5d48QosFWCWiNe` (**disabled**) |

The checklist below is how it was switched; keep it for reference, or for a new Stripe account.

Go-live checklist:

1. **Activate the Stripe account** (business details and bank account; dashboard only). Set the public business name and branding shown on the Checkout page, and turn on **customer email receipts** (Settings → Customer emails), since the shop sends the buyer no email of its own.
2. **Resend:** nothing to do; `jaitlinson.com` is verified (see *Sale email*).
3. **Live key:** in Stripe (test mode off) → *Developers → API keys* → create a key with **Custom permissions**: Checkout Sessions, Products (and Prices, where listed) **Write**; PaymentIntents **Read**; Webhook Endpoints **Write**; everything else None. Then `npx firebase functions:secrets:set STRIPE_SECRET_KEY` and paste the `rk_live_…` key. If it offers to destroy stale versions, answer **No** (that would delete the test key). Nothing changes until the deploy.
4. **Live webhook endpoint:** create it with that key and pipe its secret straight into Firebase, so it is never printed:
   ```bash
   SK=$(gcloud secrets versions access latest --secret STRIPE_SECRET_KEY --project jaitlinson-pottery)
   curl -s https://api.stripe.com/v1/webhook_endpoints -u "$SK:" \
     -d url=https://us-central1-jaitlinson-pottery.cloudfunctions.net/stripeWebhook \
     -d "enabled_events[]=checkout.session.completed" \
     -d "enabled_events[]=checkout.session.async_payment_succeeded" \
     -d "enabled_events[]=checkout.session.expired" \
     -d description="jaitlinson.com orders (live)" \
     | python3 -c "import json,sys; sys.stdout.write(json.load(sys.stdin)['secret'])" \
     | npx firebase functions:secrets:set STRIPE_WEBHOOK_SECRET --data-file -
   ```
5. **Deploy:** `npx firebase deploy --only functions`.
6. **Test with a real card:** buy a cheap piece on jaitlinson.com. Check that the email arrives (no [TEST] prefix), the piece shows **Sold**, and `orders/{sessionId}` has `livemode: true`. Refund it in the Stripe dashboard and re-list the piece (set `available: true` and delete `soldAt` and `orderId`).
7. Remember: **branch previews call the same deployed functions**, so after go-live a preview checkout charges real cards too. Local runs use the emulator and `functions/.secret.local`, so they stay in test mode as long as that file has a test key.

To go back to test mode: re-enable the test endpoint (`curl https://api.stripe.com/v1/webhook_endpoints/we_1UltLhRyrc5d48QosFWCWiNe -u "$TEST_SK:" -d disabled=false`), set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` back to their test values (`npx firebase functions:secrets:set …`; when it offers to destroy stale versions, answer **No**), then deploy functions.

## Admin and sign-in

`/admin` is where the owner adds, edits and removes pieces (with photos) and sees orders. It signs in **with Google** via Firebase Auth; only `jasbner@gmail.com` gets in. The page hides itself from other accounts, but what actually protects the data is the security rules below.

- **Photos** are resized in the browser to at most 2000 px, saved as JPEG (which also strips GPS/location data), and uploaded to Storage under `products/{productId}/`. Up to 12 per piece; the first is the main photo, and the shop shows the second on hover.
- **Deleting** a piece deletes its document and its uploaded photos. Orders keep their own copy of what was sold.
- **Putting a sold piece back on sale** (tick *For sale*) clears its sale marker. If a piece sells while its edit form is open, saving is refused so the form can't undo the sale.
- Photos from before the admin existed (the old `imageURL`/`imageURL2` fields, at the bucket root) are moved into the `images` list the first time the piece is saved; their files are left in Storage.

### Setting up sign-in (one time, CLI only)

```bash
npx firebase deploy --only auth     # turns on Firebase Auth with Google sign-in (the auth block in firebase.json)
npm run auth:domains                # allows sign-in on jaitlinson.com, www, jaitlinson-pottery.pages.dev, localhost
```

Sign-in only works on **authorized domains**, and Firebase doesn't allow wildcards, so a branch preview needs its own entry before you can sign in there:

```bash
npm run auth:domains -- my-branch   # allows https://my-branch.jaitlinson-pottery.pages.dev
```

The admin address appears in `firestore.rules`, `storage.rules`, `functions/config.js` and `src/config.js`. To change it, change all four, deploy rules and functions, and push.

## Security rules (Firestore + Storage)

`firestore.rules` and `storage.rules` control what browsers can do directly; Cloud Functions use the Admin SDK and bypass them.

- **Products** (`pottery-image`) and **product photos** (Storage `products/…`): anyone can read; only the admin can create, change or delete. Photo uploads must be JPEG, PNG, WebP or GIF images under 10 MB.
- **Orders** (`orders`): only the admin can read; only Cloud Functions write.
- **Bucket vote** (`bv_polls`, `bv_polls/{id}/ballots`): anyone can open a decision by its id; only the admin can list, create, close or delete them. Any signed-in browser (voters use anonymous sign-in) can read a decision's ballots and write only its own, while the decision is open.
- **Everything else**: closed.

"The admin" means a user signed in **with Google** as `jasbner@gmail.com` (verified email). That address is written in both rules files; change both together.

Test locally (starts the emulators under the offline project `demo-pottery`, needs Java 21+):

```bash
npm run test:rules
```

Deploy (Cloud Storage must be enabled in the Firebase console first: *Build → Storage → Get started*):

```bash
npx firebase deploy --only firestore:rules,storage
```

Rules take effect within a minute. To roll back, deploy an earlier version of the files, or use *Firestore → Rules* / *Storage → Rules* in the console, which keeps a history.

## Bucket vote (vote.jaitlinson.com)

A group-decision page in `vote/`: plain HTML and ES modules, Firebase JS SDK from Google's CDN, no build step. It shares this Firebase project but nothing else with the shop.

- **Organiser:** signs in with Google as the admin (same `isAdmin()` as the shop) on the home page to create a decision: a question, 2–6 choices and how many people will vote. Each decision lives at `vote.jaitlinson.com/?d=<id>`; the page has Copy link and Share buttons. Under *Organiser controls* on a decision: close voting early, or delete it.
- **Voters:** open the link. The page signs them in **anonymously** (Firebase anonymous auth: no prompt, no account, no name) so the rules can hold each browser to one ballot that only it can change. A second browser or a private window counts as a new voter; that's the trade-off for no sign-in.
- **Counting** (`vote/tally.js`, tested by `npm run test:vote`): each ballot is 100 drops split in proportion to its 0–10 sliders; if no choice holds more than half, the emptiest is knocked out and the drops re-poured, until one does. Results stay covered until the expected number of votes is in (or the organiser closes voting).
- **Limits:** the "covered until everyone's voted" rule is the page's, not the database's: a voter who knows how could read the ballots early from the browser console. Ballots don't carry names, but the organiser's own ballot is stored under their Google uid.
- **Data:** `bv_polls/{id}` (`q`, `opts`, `n`, `closed`, `at`) and `bv_polls/{id}/ballots/{uid}` (`s`: scores, `at`). Deleting a decision from the page deletes its ballots too.

### One-time setup (done 22 December 2026)

Everything was set up from the command line; nothing needs the dashboard.

1. **Rules and anonymous sign-in** (`"anonymous": true` in `firebase.json`; it passes none of the shop's checks, which all require the admin's Google account):
   ```bash
   npm run test:rules
   npx firebase deploy --only firestore:rules,auth
   npm run auth:domains     # adds vote.jaitlinson.com and jaitlinson-vote.pages.dev for the organiser's Google sign-in
   ```
2. **Cloudflare Pages project `jaitlinson-vote`**, created with the Pages API using `~/.config/jaitlinson/cloudflare-pages-token` (Account → Cloudflare Pages: Edit). It is connected to this GitHub repo like the shop's project:
   - production branch `main`, build command `exit 0`, output directory `vote`
   - build watch paths: include `vote/*` only. The shop's project (`jaitlinson-pottery`) excludes `vote/*` and `vote-tests/*`, so a vote change doesn't rebuild the shop and vice versa.
   - custom domain `vote.jaitlinson.com`, with a proxied `CNAME vote → jaitlinson-vote.pages.dev` made with the DNS token.

   To check or change it:
   ```bash
   ACC=$(curl -s -H "Authorization: Bearer $(cat ~/.config/jaitlinson/cloudflare-token)" "https://api.cloudflare.com/client/v4/zones?name=jaitlinson.com" | python3 -c "import json,sys; print(json.load(sys.stdin)['result'][0]['account']['id'])")
   T=$(cat ~/.config/jaitlinson/cloudflare-pages-token)
   curl -s -H "Authorization: Bearer $T" https://api.cloudflare.com/client/v4/accounts/$ACC/pages/projects/jaitlinson-vote
   # change settings: PATCH the same URL with JSON such as {"build_config": {...}} or {"source": {"type": "github", "config": {...}}}
   # (send the whole source.config back, edited: read it first)
   # redeploy main: curl -s -X POST -H "Authorization: Bearer $T" -F branch=main .../pages/projects/jaitlinson-vote/deployments
   ```
3. **Browser key:** anonymous sign-in uses the Identity Toolkit API, which the key already allows. If the key is ever restricted by website, add `vote.jaitlinson.com` and `jaitlinson-vote.pages.dev`.

Changes to `vote/` deploy like the shop's: a branch push gives a preview at `https://<branch>.jaitlinson-vote.pages.dev` (Google sign-in there needs that host added to `scripts/auth-domains.mjs` and `npm run auth:domains`); merging to `main` goes live.

### Running it locally

```bash
npm run emulators   # terminal 1
npm run vote        # terminal 2 → http://127.0.0.1:5050
```

On localhost the page talks to the emulators (project `demo-pottery`); the emulator's Google sign-in lets you pick `jasbner@gmail.com` without a real account. Add `?live` to the URL to use live data instead.

## Checking what's live

```bash
# Which JS bundle production is serving (compare with a preview URL)
curl -s https://jaitlinson.com/ | grep -oE 'static/js/main\.[a-f0-9]+\.js'
```
