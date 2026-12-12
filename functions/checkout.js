// HTTP handlers for starting and cancelling a Stripe Checkout.
const crypto = require('node:crypto');
const { DELIVERY, HOLD_MINUTES, SESSION_MINUTES } = require('./config');
const { HttpError, isAllowedOrigin, parseCheckoutRequest, parseSessionId } = require('./validate');
const inventory = require('./inventory');

function sendError(res, err) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong starting checkout. Please try again.' });
}

function requirePostFromAllowedOrigin(req) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin)) throw new HttpError(403, 'Origin not allowed');
  return origin;
}

function addressSummary(a) {
  return [a.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.postalCode}`].filter(Boolean).join(', ');
}

// POST { productIds, delivery: 'ship' | 'pickup', address? } -> { url, sessionId }
async function createCheckout(req, res, { db, stripe, now = Date.now }) {
  try {
    const origin = requirePostFromAllowedOrigin(req);
    const { productIds, delivery, address } = parseCheckoutRequest(req.body);

    const nowMs = now();
    const holdId = crypto.randomUUID();
    const products = await inventory.reserve(db, productIds, {
      holdId,
      nowMs,
      holdMs: HOLD_MINUTES * 60 * 1000,
    });

    const option = DELIVERY[delivery];
    let session;
    try {
      session = await stripe.checkout.sessions.create({
        mode: 'payment',
        payment_method_types: ['card'], // includes Apple Pay / Google Pay; no delayed methods
        line_items: products.map((p) => ({
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: p.priceCents,
            product_data: {
              name: p.name,
              ...(p.description ? { description: p.description.slice(0, 500) } : {}),
              ...(p.image ? { images: [p.image] } : {}),
              metadata: { productId: p.id },
            },
          },
        })),
        shipping_options: [
          {
            shipping_rate_data: {
              type: 'fixed_amount',
              display_name: option.label,
              fixed_amount: { amount: option.amountCents, currency: 'usd' },
            },
          },
        ],
        ...(address && {
          payment_intent_data: {
            shipping: {
              name: address.name,
              address: {
                line1: address.line1,
                ...(address.line2 ? { line2: address.line2 } : {}),
                city: address.city,
                state: address.state,
                postal_code: address.postalCode,
                country: 'US',
              },
            },
          },
        }),
        phone_number_collection: { enabled: true },
        custom_text: {
          submit: {
            message: address ? `Ships to: ${addressSummary(address)}` : option.label,
          },
        },
        metadata: { holdId, productIds: productIds.join(','), delivery },
        expires_at: Math.floor(nowMs / 1000) + SESSION_MINUTES * 60,
        success_url: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/cancel?session_id={CHECKOUT_SESSION_ID}`,
      });
    } catch (err) {
      await inventory.release(db, productIds, holdId).catch((e) => console.error('release failed', e));
      throw err;
    }

    return res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    return sendError(res, err);
  }
}

// POST { sessionId } -> { released: true }. Called by the Cancel page so pieces free up
// right away instead of when the session expires.
async function releaseCheckout(req, res, { db, stripe }) {
  try {
    requirePostFromAllowedOrigin(req);
    const sessionId = parseSessionId(req.body);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const { holdId, productIds } = session.metadata || {};
    if (!holdId) throw new HttpError(400, 'Not a checkout from this shop');

    if (session.status === 'open') {
      await stripe.checkout.sessions.expire(sessionId);
    }
    if (session.status !== 'complete') {
      await inventory.release(db, productIds.split(','), holdId);
    }
    return res.json({ released: session.status !== 'complete' });
  } catch (err) {
    if (err && err.type === 'StripeInvalidRequestError') {
      return res.status(400).json({ error: 'Invalid session' });
    }
    return sendError(res, err);
  }
}

module.exports = { createCheckout, releaseCheckout };
