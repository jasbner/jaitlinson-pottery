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
