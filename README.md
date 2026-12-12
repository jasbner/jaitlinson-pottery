# Jaitlinson Pottery

Source for https://jaitlinson.com — a small shop built with React (Create React App + Tailwind). Products are stored in Firestore, and checkout goes through Stripe via a Firebase Cloud Function.

- **Frontend** (`src/`, `public/`): deployed to Cloudflare Pages automatically on every push to `main`.
- **Checkout function** (`functions/`): deployed to Firebase manually.
- **Security rules** (`firestore.rules`, `storage.rules`): deployed to Firebase manually.

See [DEPLOYMENT.md](DEPLOYMENT.md) for how releases, rollbacks, and secrets work.

## Local setup

### 1. Install Node and npm

Node 22 or newer. On Ubuntu:

```bash
sudo apt install npm
```

(`functions/` declares Node 24. The Functions emulator runs them on your local Node with a warning; that's fine for testing.)

The Firebase emulators also need **Java 21 or newer** (`sudo apt install openjdk-21-jre-headless`).

The Firebase CLI is a dev dependency, so after `npm ci` run it as `npx firebase …` — no global install needed.

### 2. Install dependencies

```bash
npm ci
cd functions && npm ci   # only needed when working on the checkout function
```

### 3. Settings (nothing to do)

The site's public browser settings (Firebase web config and the Stripe *publishable* key) are committed in [`.env`](.env). They are not secrets: they're compiled into the JavaScript every visitor downloads. Never put a secret there.

For per-machine overrides, create `.env.local` (gitignored); it takes precedence over `.env`. The main use is `REACT_APP_USE_EMULATORS=true`.

> If the page says **"This build has no Firebase settings"**, `.env` is missing values, or the dev server was started before you changed them. (Production builds show visitors "The shop is temporarily unavailable" instead and log the detail to the browser console.)

### 4. Run it

There are two ways to run the site locally.

**Against local emulators (use this for anything that writes data).** The app talks to the Firebase Emulator Suite under the offline project `demo-pottery`, so it can never touch live data:

```bash
npm run emulators            # terminal 1: Firestore, Auth, Storage, Functions + UI at http://localhost:4000
npm run seed                 # terminal 2, once per emulator start: adds two sample products
REACT_APP_USE_EMULATORS=true npm start   # terminal 2
```

(Or put `REACT_APP_USE_EMULATORS=true` in `.env.local`.) Emulator data is wiped when the emulators stop.

Checkout does not work against the emulators yet (the local function has no Stripe key); use a live-data run to test checkout.

**Against live data.** Plain `npm start` reads the **live** Firestore and calls the deployed functions, so be careful when testing anything that writes.

Either way it opens at http://localhost:3000. The dev server reads `.env` and `.env.local` only at startup, so **restart it after editing them**.

### Testing checkout

Stripe is currently in **test mode**. Use card `4242 4242 4242 4242`, any future expiry date, and any CVC — no real charge is made.

## Other commands

| Command | What it does |
|---------|--------------|
| `npm test` | Run tests in watch mode |
| `npm run test:rules` | Test `firestore.rules` and `storage.rules` against the emulators |
| `npm run emulators` | Start the local Firebase emulators (project `demo-pottery`) |
| `npm run seed` | Add sample products to the running Firestore emulator |
| `npm run build` | Production build into `build/` (what Cloudflare runs) |
