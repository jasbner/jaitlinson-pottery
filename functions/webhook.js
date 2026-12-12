// Stripe webhook: the only place that marks pieces sold and sends the sale email.
const { DELIVERY } = require('./config');
const inventory = require('./inventory');

// Builds the order record from the Checkout Session as Stripe reports it
// (amounts actually charged, buyer details, shipping address on the PaymentIntent).
function orderFromSession(session) {
  const meta = session.metadata || {};
  const productIds = meta.productIds ? meta.productIds.split(',') : [];
  const lineItems = (session.line_items && session.line_items.data) || [];
  const pi = typeof session.payment_intent === 'object' ? session.payment_intent : null;

  const items = productIds.map((id, i) => {
    const li =
      lineItems.find((l) => l.price && l.price.product && l.price.product.metadata &&
        l.price.product.metadata.productId === id) || lineItems[i] || {};
    return { id, name: li.description || id, amountCents: li.amount_total ?? null };
  });

  const delivery = DELIVERY[meta.delivery] ? meta.delivery : 'ship';
  const details = session.customer_details || {};
  return {
    sessionId: session.id,
    paymentIntentId: pi ? pi.id : session.payment_intent || null,
    livemode: Boolean(session.livemode),
    items,
    subtotalCents: session.amount_subtotal,
    shippingCents: (session.shipping_cost && session.shipping_cost.amount_total) || 0,
    totalCents: session.amount_total,
    currency: session.currency,
    delivery,
    deliveryLabel: DELIVERY[delivery].label,
    customer: {
      name: details.name || null,
      email: details.email || null,
      phone: details.phone || null,
    },
    shippingAddress: delivery === 'ship' && pi && pi.shipping
      ? { name: pi.shipping.name, address: pi.shipping.address, phone: pi.shipping.phone || null }
      : null,
  };
}

async function fulfillSession(sessionId, { db, stripe, sendEmail, now = Date.now }) {
  // Re-read the session from Stripe so we act on Stripe's data, not the event payload alone.
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['payment_intent', 'line_items.data.price.product'],
  });
  const meta = session.metadata || {};
  if (!meta.holdId) {
    console.log(`Ignoring session ${sessionId}: not created by createCheckout`);
    return null;
  }
  if (session.payment_status !== 'paid') {
    console.log(`Session ${sessionId} not paid yet (${session.payment_status})`);
    return null;
  }

  const { order } = await inventory.fulfill(db, {
    sessionId,
    holdId: meta.holdId,
    productIds: meta.productIds.split(','),
    order: orderFromSession(session),
    nowMs: now(),
  });

  if (!order.emailSentAt) {
    await sendEmail(order); // throws on failure -> 500 -> Stripe retries the event
    await inventory.markEmailSent(db, sessionId);
  }
  return order;
}

async function handleEvent(event, deps) {
  const session = event.data.object;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return fulfillSession(session.id, deps);
    case 'checkout.session.expired': {
      const { holdId, productIds } = session.metadata || {};
      if (holdId && productIds) await inventory.release(deps.db, productIds.split(','), holdId);
      return null;
    }
    default:
      return null;
  }
}

// HTTP entry point. Verifies the Stripe signature against the raw request body.
async function stripeWebhook(req, res, deps) {
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');
  let event;
  try {
    event = deps.stripe.webhooks.constructEvent(
      req.rawBody,
      req.headers['stripe-signature'],
      deps.webhookSecret
    );
  } catch (err) {
    console.warn('Rejected webhook with bad signature:', err.message);
    return res.status(400).send('Invalid signature');
  }
  try {
    await handleEvent(event, deps);
    return res.json({ received: true });
  } catch (err) {
    console.error(`Failed to handle ${event.type} ${event.id}:`, err);
    return res.status(500).send('Handler failed');
  }
}

module.exports = { stripeWebhook, handleEvent, fulfillSession, orderFromSession };
