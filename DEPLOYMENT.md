# Deployment

The site has two independently deployed parts:

| Part | What | Hosted on | How it deploys |
|------|------|-----------|----------------|
| Frontend | React app (Create React App) in `src/` + `public/` | Cloudflare Pages, project `jaitlinson-pottery` | Automatically on every push to GitHub |
| Backend | `createCheckoutSession` Cloud Function in `functions/` | Firebase, project `jaitlinson-pottery` | Manually with the Firebase CLI |

Product data lives in Firestore (collection `pottery-image`) in the same Firebase project and is edited directly in the Firebase console — no deploy needed.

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

Set in the Pages project under **Settings → Variables and Secrets** (none are in the repo):

- `REACT_APP_FIREBASE_API_KEY`, `REACT_APP_FIREBASE_AUTH_DOMAIN`, `REACT_APP_FIREBASE_PROJECT_ID`, `REACT_APP_FIREBASE_STORAGE_BUCKET`, `REACT_APP_FIREBASE_MESSAGING_SENDER_ID`, `REACT_APP_FIREBASE_APP_ID`, `REACT_APP_FIREBASE_MEASUREMENT_ID`
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`

These are baked into the JavaScript bundle at build time, so after changing one you must redeploy (push a commit, or *Retry deployment* in the dashboard). They are visible to anyone viewing the site — never put a secret key here.

For local development, copy `.env.example` to `.env.local` and fill in the same values — see [README.md](README.md#local-setup).

## Stripe: test mode vs. live

**As of December 2026 the live site uses Stripe test mode** (`pk_test_…`), so checkout on jaitlinson.com cannot take real payments. To go live, the publishable key and the secret key must be switched together, from the same Stripe account and mode:

1. In the Stripe dashboard, turn off *Test mode* and copy the live keys (`pk_live_…` and `sk_live_…`).
2. Backend: set the secret key and redeploy the function.
   ```bash
   firebase functions:secrets:set STRIPE_SECRET_KEY   # paste sk_live_…
   firebase deploy --only functions
   ```
3. Frontend: in Cloudflare Pages → **Settings → Variables and Secrets**, set `REACT_APP_STRIPE_PUBLISHABLE_KEY` to `pk_live_…` (Production environment), then redeploy.
4. Make a small real purchase and refund it from the Stripe dashboard to confirm.

The publishable key and secret key must be the same mode — a mismatched pair makes checkout fail. Because local runs and branch previews call the **same deployed function**, once it has the live secret key they also need the live publishable key, and checkout from them charges real cards. (Testing safely after going live would require a separate test-mode function; not set up today.)

## Backend (Firebase Cloud Functions)

`functions/index.js` defines one HTTPS function, `createCheckoutSession` (Node 24, region `us-central1`), which the frontend calls at
`https://us-central1-<projectId>.cloudfunctions.net/createCheckoutSession`.

Deploy manually from a machine logged in to Firebase:

```bash
npm install -g firebase-tools   # once
firebase login                  # once
cd functions
npm install
firebase deploy --only functions
```

The Stripe secret key is stored in Google Secret Manager, not in the repo:

```bash
firebase functions:secrets:set STRIPE_SECRET_KEY
firebase deploy --only functions   # redeploy to pick up a new secret value
```

Logs: `firebase functions:log` or the Firebase console.

## Checking what's live

```bash
# Which JS bundle production is serving (compare with a preview URL)
curl -s https://jaitlinson.com/ | grep -oE 'static/js/main\.[a-f0-9]+\.js'
```
