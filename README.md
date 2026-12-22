# Jaitlinson Pottery

Source for https://jaitlinson.com — a small shop for one-of-a-kind pottery, built with React (Create React App + Tailwind). Products are stored in Firestore. Checkout goes through Stripe via Firebase Cloud Functions, which price the order server-side, hold each piece while the buyer pays, mark it sold and email the owner.

- **Frontend** (`src/`, `public/`): deployed to Cloudflare Pages automatically on every push to `main`.
- **Checkout functions** (`functions/`): deployed to Firebase manually.
- **Security rules** (`firestore.rules`, `storage.rules`): deployed to Firebase manually.
- **Admin** at `/admin`: sign in with Google as the shop owner to add, edit and remove pieces and see orders.
- **Bucket vote** (`vote/`, for https://vote.jaitlinson.com): a separate group-decision page that shares this Firebase project. The organiser signs in with Google to start a decision; everyone with the link rates each choice on a slider, anonymously, and the winner is revealed once all the votes are in. Plain HTML and JavaScript, no build step. See [DEPLOYMENT.md](DEPLOYMENT.md#bucket-vote-votejaitlinsoncom).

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
cd functions && npm ci   # needed to run the functions locally or test them
```

### 3. Settings (nothing to do)

The site's public browser settings (Firebase web config) are committed in [`.env`](.env). They are not secrets: they're compiled into the JavaScript every visitor downloads. Never put a secret there.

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

To test **checkout** against the emulators, create `functions/.secret.local` (gitignored) once:

```bash
STRIPE_SECRET_KEY=sk_test_…        # Stripe test secret key: npx firebase functions:secrets:access STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET=whsec_local  # any value; only used to sign replayed events locally
RESEND_API_KEY=log                 # prints the sale email in the emulator log instead of sending it
```

Then buy something at http://localhost:3000 with the test card below. Stripe can't reach your machine, so deliver the payment event to the local webhook yourself (the session ID is on the success page):

```bash
npm run stripe:replay -- cs_test_…                            # checkout.session.completed
npm run stripe:replay -- cs_test_… checkout.session.expired   # optional
```

The piece shows **Sold**, the order appears in the Emulator UI (Firestore → `orders`), and the sale email is printed in the emulators' terminal. Put a real Resend key in `RESEND_API_KEY` to actually send it.

**Against live data.** Plain `npm start` reads the **live** Firestore and calls the deployed functions, so be careful when testing anything that writes.

**The admin page locally:** open http://localhost:3000/admin. Against the emulators, use **Sign in as (emulator)** with `jasbner@gmail.com` (no real Google account involved; any other address shows "Not authorized"). Uploaded photos go to the Storage emulator and vanish when it stops.

Either way it opens at http://localhost:3000. The dev server reads `.env` and `.env.local` only at startup, so **restart it after editing them**.

### Testing checkout

**jaitlinson.com and every branch preview take real payments** (they share the live backend). Test checkout **locally** against the emulators instead: `functions/.secret.local` holds a test key, so there you can use card `4242 4242 4242 4242`, any future expiry date, any CVC and any ZIP, and no real charge is made. Shipping is only offered to the contiguous US; pick local pickup to skip the address.

## Other commands

| Command | What it does |
|---------|--------------|
| `npm test` | Run the frontend tests in watch mode (`CI=true npm test` runs once) |
| `npm run test:rules` | Test `firestore.rules` and `storage.rules` against the emulators |
| `npm run test:vote` | Test Bucket vote's counting rule (`vote/tally.js`) |
| `npm run vote` | Serve Bucket vote at http://127.0.0.1:5050 (it uses the emulators on localhost: run `npm run emulators` too; add `?live` to the URL for live data) |
| `npm run test:functions` | Test the checkout and webhook functions against the Firestore emulator |
| `npm run stripe:replay -- cs_test_…` | Send a Stripe test event for that session to the local webhook |
| `npm run auth:domains [-- branch]` | Allow Google sign-in on the site's domains (and a branch preview) |
| `python3 scripts/make-icons.py` | Rebuild the tab, phone and header icons from `design/logo-source.png` (needs Pillow) |
| `npm run emulators` | Start the local Firebase emulators (project `demo-pottery`) |
| `npm run seed` | Add sample products to the running Firestore emulator |
| `npm run build` | Production build into `build/` (what Cloudflare runs) |

The `test:rules` and `test:functions` commands start their own emulators, so stop `npm run emulators` first (or they fail with "port taken").
