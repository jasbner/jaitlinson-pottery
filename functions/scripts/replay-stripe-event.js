// Sends a real Stripe test-mode event for one Checkout Session to the LOCAL webhook (Functions emulator),
// signed with the local STRIPE_WEBHOOK_SECRET. Lets you test fulfilment without the Stripe CLI.
//
//   npm run stripe:replay -- cs_test_… [checkout.session.completed|checkout.session.expired]
//
// Reads keys from functions/.secret.local. Refuses live keys.
const fs = require('fs');
const path = require('path');
const Stripe = require('stripe');

const WEBHOOK_URL = 'http://127.0.0.1:5001/demo-pottery/us-central1/stripeWebhook';

function readSecrets() {
  const file = path.join(__dirname, '..', '.secret.local');
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

async function main() {
  const [sessionId, type = 'checkout.session.completed'] = process.argv.slice(2);
  if (!/^cs_test_/.test(sessionId || '')) throw new Error('Usage: replay-stripe-event.js cs_test_… [event type]');
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = readSecrets();
  if (!/^sk_test_|^rk_test_/.test(STRIPE_SECRET_KEY || '')) throw new Error('functions/.secret.local needs a test-mode STRIPE_SECRET_KEY');
  if (!STRIPE_WEBHOOK_SECRET) throw new Error('functions/.secret.local needs STRIPE_WEBHOOK_SECRET (any value, e.g. whsec_local_123)');

  const stripe = new Stripe(STRIPE_SECRET_KEY);
  const event = (await stripe.events.list({ type, limit: 100 })).data.find((e) => e.data.object.id === sessionId);
  if (!event) throw new Error(`No ${type} event found for ${sessionId} (events appear a few seconds after payment)`);

  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
  const res = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature },
    body: payload,
  });
  console.log(`${event.type} ${event.id} -> ${res.status} ${await res.text()}`);
  if (!res.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
