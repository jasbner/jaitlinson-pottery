// Shop settings used by the Cloud Functions. The server is the source of truth for
// prices, shipping and where we ship; src/config.js mirrors some of these for display.

// The shop's only admin, who receives sale emails. Keep in sync with
// firestore.rules, storage.rules and src/config.js.
const ADMIN_EMAIL = 'jasbner@gmail.com';

// jaitlinson.com is verified in Resend (DNS records in Cloudflare; see DEPLOYMENT.md), so
// any address on it can send. Nothing receives mail at it: replies go to the buyer.
const EMAIL_FROM = 'Jaitlinson Pottery <orders@jaitlinson.com>';

const PRODUCTS_COLLECTION = 'pottery-image';
const ORDERS_COLLECTION = 'orders';

const MAX_ITEMS_PER_CHECKOUT = 10;

// Stripe requires a Checkout Session to live at least 30 minutes. Holds last longer than
// the session, so a session that can still be paid always has its pieces reserved.
const SESSION_MINUTES = 31;
const HOLD_MINUTES = 40;

const DELIVERY = {
  ship: { label: 'Shipping (contiguous US)', amountCents: 1500 },
  pickup: { label: "Local pickup (we'll email you to arrange a time)", amountCents: 0 },
};

// The 48 contiguous states plus DC. Not Hawaii, Alaska, territories or military (AA/AE/AP).
const SHIPPABLE_STATES = [
  'AL', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'ID', 'IL', 'IN', 'IA', 'KS',
  'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM',
  'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA',
  'WA', 'WV', 'WI', 'WY',
];

// Browser origins allowed to start a checkout (also used for success/cancel URLs).
const ALLOWED_ORIGINS = [
  'https://jaitlinson.com',
  'https://www.jaitlinson.com',
  'https://jaitlinson-pottery.pages.dev',
  /^https:\/\/[a-z0-9-]+\.jaitlinson-pottery\.pages\.dev$/, // Cloudflare branch previews
  /^http:\/\/localhost:\d+$/,
  /^http:\/\/127\.0\.0\.1:\d+$/,
];

module.exports = {
  ADMIN_EMAIL,
  EMAIL_FROM,
  PRODUCTS_COLLECTION,
  ORDERS_COLLECTION,
  MAX_ITEMS_PER_CHECKOUT,
  SESSION_MINUTES,
  HOLD_MINUTES,
  DELIVERY,
  SHIPPABLE_STATES,
  ALLOWED_ORIGINS,
};
