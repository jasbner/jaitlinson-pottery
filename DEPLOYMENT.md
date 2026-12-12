# Deployment

The site has three independently deployed parts:

| Part | What | Hosted on | How it deploys |
|------|------|-----------|----------------|
| Frontend | React app (Create React App) in `src/` + `public/` | Cloudflare Pages, project `jaitlinson-pottery` | Automatically on every push to GitHub |
| Backend | `createCheckoutSession` Cloud Function in `functions/` | Firebase, project `jaitlinson-pottery` | Manually with the Firebase CLI |
| Security rules | `firestore.rules`, `storage.rules` | Firebase, project `jaitlinson-pottery` | Manually with the Firebase CLI |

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

The browser settings are committed in [`.env`](.env), so every build (production and branch previews, plus `npm start` locally) gets the same values with no dashboard setup:

- `REACT_APP_FIREBASE_API_KEY`, `REACT_APP_FIREBASE_AUTH_DOMAIN`, `REACT_APP_FIREBASE_PROJECT_ID`, `REACT_APP_FIREBASE_STORAGE_BUCKET`, `REACT_APP_FIREBASE_MESSAGING_SENDER_ID`, `REACT_APP_FIREBASE_APP_ID`, `REACT_APP_FIREBASE_MEASUREMENT_ID`
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`

These are baked into the JavaScript bundle at build time, so a change takes effect on the next build (push a commit). They are visible to anyone viewing the site, and the repo is public: never put a secret key in `.env`. Secrets live in Firebase Secret Manager.

**Precedence:** a variable set in Cloudflare → Pages → **Settings → Variables and Secrets** overrides `.env` for that environment. As of December 2026 the Production environment still has copies of these values from before `.env` existed (identical, so harmless). Delete them there to make `.env` the single source, or remember they win.

Per-machine overrides go in `.env.local` (gitignored) — see [README.md](README.md#local-setup).

## Stripe: test mode vs. live

**As of December 2026 the live site uses Stripe test mode** (`pk_test_…`), so checkout on jaitlinson.com cannot take real payments. To go live, the publishable key and the secret key must be switched together, from the same Stripe account and mode:

1. In the Stripe dashboard, turn off *Test mode* and copy the live keys (`pk_live_…` and `sk_live_…`).
2. Backend: set the secret key and redeploy the function.
   ```bash
   firebase functions:secrets:set STRIPE_SECRET_KEY   # paste sk_live_…
   firebase deploy --only functions
   ```
3. Frontend: set `REACT_APP_STRIPE_PUBLISHABLE_KEY` to `pk_live_…` in `.env` and push (if the Cloudflare Production environment still has its own copy of this variable, that copy wins: update or delete it).
4. Make a small real purchase and refund it from the Stripe dashboard to confirm.

The publishable key and secret key must be the same mode — a mismatched pair makes checkout fail. Because local runs and branch previews call the **same deployed function**, once it has the live secret key they also need the live publishable key, and checkout from them charges real cards. (Testing safely after going live would require a separate test-mode function; not set up today.)

## Backend (Firebase Cloud Functions)

`functions/index.js` defines one HTTPS function, `createCheckoutSession` (Node 24, region `us-central1`), which the frontend calls at
`https://us-central1-<projectId>.cloudfunctions.net/createCheckoutSession`.

Deploy manually from a machine logged in to Firebase. The Firebase CLI is a dev dependency of this repo, so run it with `npx` from the repo root:

```bash
npm ci                          # once, installs the CLI
npx firebase login              # once
(cd functions && npm ci)
npx firebase deploy --only functions
```

(The `firebase …` commands elsewhere in this file work the same way as `npx firebase …`.)

The Stripe secret key is stored in Google Secret Manager, not in the repo:

```bash
firebase functions:secrets:set STRIPE_SECRET_KEY
firebase deploy --only functions   # redeploy to pick up a new secret value
```

Logs: `firebase functions:log` or the Firebase console.

## Security rules (Firestore + Storage)

`firestore.rules` and `storage.rules` control what browsers can do directly; Cloud Functions use the Admin SDK and bypass them.

- **Products** (`pottery-image`) and **product photos** (Storage `products/…`): anyone can read; only the admin can create, change or delete. Photo uploads must be JPEG, PNG, WebP or GIF images under 10 MB.
- **Orders** (`orders`): only the admin can read; only Cloud Functions write.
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

## Checking what's live

```bash
# Which JS bundle production is serving (compare with a preview URL)
curl -s https://jaitlinson.com/ | grep -oE 'static/js/main\.[a-f0-9]+\.js'
```
