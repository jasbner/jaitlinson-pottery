# Jaitlinson Pottery

Source for https://jaitlinson.com — a small shop built with React (Create React App + Tailwind). Products are stored in Firestore, and checkout goes through Stripe via a Firebase Cloud Function.

- **Frontend** (`src/`, `public/`): deployed to Cloudflare Pages automatically on every push to `main`.
- **Checkout function** (`functions/`): deployed to Firebase manually.

See [DEPLOYMENT.md](DEPLOYMENT.md) for how releases, rollbacks, and secrets work.

## Local setup

### 1. Install Node and npm

Node 22 or newer. On Ubuntu:

```bash
sudo apt install npm
```

(`functions/` declares Node 24, which only matters if you run the functions locally with the Firebase emulator — use [nvm](https://github.com/nvm-sh/nvm) for that.)

### 2. Install dependencies

```bash
npm ci
cd functions && npm ci   # only needed when working on the checkout function
```

### 3. Create `.env.local`

```bash
cp .env.example .env.local
```

Fill in the values from Cloudflare → Workers & Pages → `jaitlinson-pottery` → **Settings → Variables and Secrets**. These are public browser settings (Firebase web config and the Stripe *publishable* key), not secrets. `.env.local` is gitignored.

> If the page says **"No pottery items found in database"**, `.env.local` is most likely missing or incomplete — not an empty database.

### 4. Run it

```bash
npm start
```

Opens at http://localhost:3000. The dev server reads `.env.local` only at startup, so **restart it after editing that file**.

Local runs use the **live** Firestore data and the deployed checkout function, so be careful when testing anything that writes.

### Testing checkout

Stripe is currently in **test mode**. Use card `4242 4242 4242 4242`, any future expiry date, and any CVC — no real charge is made.

## Other commands

| Command | What it does |
|---------|--------------|
| `npm test` | Run tests in watch mode |
| `npm run build` | Production build into `build/` (what Cloudflare runs) |
