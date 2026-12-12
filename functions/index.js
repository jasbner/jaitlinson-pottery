const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const Stripe = require('stripe');

const { ALLOWED_ORIGINS } = require('./config');
const checkout = require('./checkout');
const { stripeWebhook } = require('./webhook');
const { sendSaleEmail } = require('./email');

initializeApp();
const db = getFirestore();

const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const RESEND_API_KEY = defineSecret('RESEND_API_KEY');

// Keeps a burst of requests from scaling up costs.
const common = { maxInstances: 5 };

const stripeClient = () => new Stripe(STRIPE_SECRET_KEY.value());

// Starts a checkout: holds the pieces and returns a Stripe Checkout URL.
exports.createCheckout = onRequest(
  { ...common, secrets: [STRIPE_SECRET_KEY], cors: ALLOWED_ORIGINS },
  (req, res) => checkout.createCheckout(req, res, { db, stripe: stripeClient() })
);

// Cancels an unpaid checkout so its pieces are released right away.
exports.releaseCheckout = onRequest(
  { ...common, secrets: [STRIPE_SECRET_KEY], cors: ALLOWED_ORIGINS },
  (req, res) => checkout.releaseCheckout(req, res, { db, stripe: stripeClient() })
);

// Stripe webhook (checkout.session.completed / .expired). Called by Stripe, not browsers.
exports.stripeWebhook = onRequest(
  { ...common, secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY] },
  (req, res) =>
    stripeWebhook(req, res, {
      db,
      stripe: stripeClient(),
      webhookSecret: STRIPE_WEBHOOK_SECRET.value(),
      sendEmail: (order) => sendSaleEmail(order, RESEND_API_KEY.value()),
    })
);

// DEPRECATED: the old checkout, which trusted prices sent by the browser. Kept only so the
// currently deployed site keeps working until the new frontend is live; then delete it with
//   npx firebase functions:delete createCheckoutSession
exports.createCheckoutSession = onRequest(
  { secrets: [STRIPE_SECRET_KEY], cors: true },
  async (req, res) => {
    const stripe = require('stripe')(STRIPE_SECRET_KEY.value());
    if (req.method !== 'POST') {
      return res.status(405).send('Method Not Allowed');
    }
    try {
      const { items } = req.body;
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'No items provided' });
      }
      const lineItems = items.map((item) => ({
        price_data: {
          currency: 'usd',
          product_data: {
            name: item.name,
            description: item.description,
            images: [item.imageURL],
          },
          unit_amount: Math.round(item.price * 100),
        },
        quantity: 1,
      }));
      const origin = req.headers.origin || 'http://localhost:3000';
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: lineItems,
        mode: 'payment',
        success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/cancel`,
      });
      res.json({ sessionId: session.id });
    } catch (error) {
      console.error('Error creating checkout session:', error);
      res.status(500).json({ error: error.message });
    }
  }
);
