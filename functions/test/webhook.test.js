const { beforeEach, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const Stripe = require('stripe');
const { createCheckout } = require('../checkout');
const { stripeWebhook } = require('../webhook');
const { buildSaleEmail } = require('../email');
const { db, clearFirestore, addProduct, getProduct, mockReq, mockRes, fakeStripe } = require('./helpers');

const WEBHOOK_SECRET = 'whsec_test_secret';
const realStripe = new Stripe('sk_test_dummy'); // only used for offline signature helpers

const ship = { name: 'Ann <b>Buyer</b>', line1: '1 Main St', city: 'Austin', state: 'TX', postalCode: '78701' };

// Starts a checkout through the real handler, then makes the fake session look paid,
// the way Stripe returns it with expand: ['payment_intent', 'line_items.data.price.product'].
async function paidSession(stripe, productIds, { delivery = 'ship' } = {}) {
  const res = mockRes();
  await createCheckout(mockReq({ productIds, delivery, ...(delivery === 'ship' && { address: ship }) }), res, { db, stripe });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const [id, s] = [...stripe.sessions.entries()].at(-1);
  const amounts = s.line_items.map((l) => l.price_data.unit_amount);
  const shipping = s.shipping_options[0].shipping_rate_data.fixed_amount.amount;
  Object.assign(s, {
    status: 'complete',
    payment_status: 'paid',
    livemode: false,
    currency: 'usd',
    amount_subtotal: amounts.reduce((a, b) => a + b, 0),
    amount_total: amounts.reduce((a, b) => a + b, 0) + shipping,
    shipping_cost: { amount_total: shipping },
    customer_details: { name: 'Ann Buyer', email: 'ann@example.com', phone: '+15125550100' },
    payment_intent: {
      id: 'pi_test_1',
      shipping: s.payment_intent_data ? { ...s.payment_intent_data.shipping, phone: null } : null,
    },
    line_items: {
      data: s.line_items.map((l) => ({
        description: l.price_data.product_data.name,
        amount_total: l.price_data.unit_amount,
        price: { product: { metadata: l.price_data.product_data.metadata } },
      })),
    },
  });
  return id;
}

function signedRequest(event, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const header = realStripe.webhooks.generateTestHeaderString({ payload, secret });
  return { method: 'POST', rawBody: Buffer.from(payload), headers: { 'stripe-signature': header } };
}

const event = (type, session) => ({ id: `evt_${Math.random()}`, type, data: { object: session } });

function deps(stripe, emails, { failEmail = false } = {}) {
  return {
    db,
    stripe: { ...stripe, webhooks: realStripe.webhooks },
    webhookSecret: WEBHOOK_SECRET,
    sendEmail: async (order) => {
      if (failEmail) throw new Error('resend down');
      emails.push(order);
    },
  };
}

beforeEach(async () => {
  await clearFirestore();
  await addProduct('pot001', { name: 'Blue bowl', price: 45 });
  await addProduct('pot002', { name: 'Tall vase', price: 80 });
});

describe('stripeWebhook', () => {
  test('rejects a bad signature and changes nothing', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001']);
    const res = mockRes();
    const emails = [];
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id }), 'whsec_wrong'), res, deps(stripe, emails));
    assert.equal(res.statusCode, 400);
    assert.equal((await getProduct('pot001')).available, true);
    assert.equal(emails.length, 0);
  });

  test('a forged payload (signature for a different body) is rejected', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001']);
    const req = signedRequest(event('checkout.session.completed', { id }));
    req.rawBody = Buffer.from(JSON.stringify(event('checkout.session.completed', { id: 'cs_test_other' })));
    const res = mockRes();
    await stripeWebhook(req, res, deps(stripe, []));
    assert.equal(res.statusCode, 400);
  });

  test('completed + paid marks pieces sold, records the order and emails once', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001', 'pot002']);
    const emails = [];
    const res = mockRes();
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), res, deps(stripe, emails));
    assert.equal(res.statusCode, 200);

    for (const pid of ['pot001', 'pot002']) {
      const p = await getProduct(pid);
      assert.equal(p.available, false);
      assert.equal(p.orderId, id);
      assert.equal(p.hold, undefined);
    }
    const order = (await db.collection('orders').doc(id).get()).data();
    assert.equal(order.totalCents, 4500 + 8000 + 1500);
    assert.equal(order.shippingCents, 1500);
    assert.deepEqual(order.items.map((i) => [i.id, i.name, i.amountCents]), [['pot001', 'Blue bowl', 4500], ['pot002', 'Tall vase', 8000]]);
    assert.equal(order.shippingAddress.address.state, 'TX');
    assert.deepEqual(order.conflicts, []);
    assert.ok(order.emailSentAt, 'emailSentAt recorded');
    assert.equal(emails.length, 1);

    // Stripe redelivers the same event: nothing changes, no second email.
    const res2 = mockRes();
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), res2, deps(stripe, emails));
    assert.equal(res2.statusCode, 200);
    assert.equal(emails.length, 1);
  });

  test('if the email fails, returns 500 so Stripe retries; the retry sends it', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001']);
    const res = mockRes();
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), res, deps(stripe, [], { failEmail: true }));
    assert.equal(res.statusCode, 500);
    assert.equal((await getProduct('pot001')).available, false, 'still marked sold');

    const emails = [];
    const res2 = mockRes();
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), res2, deps(stripe, emails));
    assert.equal(res2.statusCode, 200);
    assert.equal(emails.length, 1);
  });

  test('unpaid sessions and sessions from other code are ignored', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001']);
    stripe.sessions.get(id).payment_status = 'unpaid';
    const emails = [];
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), mockRes(), deps(stripe, emails));
    assert.equal((await getProduct('pot001')).available, true);

    stripe.sessions.set('cs_test_legacy', { id: 'cs_test_legacy', payment_status: 'paid', metadata: {} });
    const res = mockRes();
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id: 'cs_test_legacy' })), res, deps(stripe, emails));
    assert.equal(res.statusCode, 200);
    assert.equal(emails.length, 0);
  });

  test('a piece sold to someone else meanwhile is flagged as a conflict, not double-sold', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001', 'pot002']);
    await db.collection('pottery-image').doc('pot002').update({ available: false, orderId: 'cs_test_someone_else' });

    const emails = [];
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), mockRes(), deps(stripe, emails));
    const order = (await db.collection('orders').doc(id).get()).data();
    assert.deepEqual(order.conflicts, ['pot002']);
    assert.equal((await getProduct('pot002')).orderId, 'cs_test_someone_else');
    assert.equal((await getProduct('pot001')).orderId, id);
    assert.match(buildSaleEmail(emails[0]).text, /Refund the buyer/);
  });

  test('expired session releases only its own holds', async () => {
    const stripe = fakeStripe();
    await paidSession(stripe, ['pot001']);
    const [id, s] = [...stripe.sessions.entries()].at(-1);
    await db.collection('pottery-image').doc('pot002').update({ hold: { id: 'someone-else', until: new Date(Date.now() + 60000) } });

    const res = mockRes();
    await stripeWebhook(signedRequest(event('checkout.session.expired', { id, metadata: { ...s.metadata, productIds: 'pot001,pot002' } })), res, deps(stripe, []));
    assert.equal(res.statusCode, 200);
    assert.equal((await getProduct('pot001')).hold, undefined);
    assert.equal((await getProduct('pot002')).hold.id, 'someone-else');
  });
});

describe('sale email', () => {
  test('escapes buyer-supplied text and marks test mode', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001']);
    const emails = [];
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), mockRes(), deps(stripe, emails));
    const { subject, html, text } = buildSaleEmail(emails[0]);
    assert.match(subject, /^\[TEST\] Sold: Blue bowl \(\$60\.00\)$/);
    assert.doesNotMatch(html, /<b>Buyer<\/b>/);
    assert.match(html, /Ann &lt;b&gt;Buyer&lt;\/b&gt;/);
    assert.match(text, /Austin, TX 78701/);
    assert.match(text, /dashboard\.stripe\.com\/test\/payments\/pi_test_1/);
  });

  test('pickup orders say so and have no address', async () => {
    const stripe = fakeStripe();
    const id = await paidSession(stripe, ['pot001'], { delivery: 'pickup' });
    const emails = [];
    await stripeWebhook(signedRequest(event('checkout.session.completed', { id })), mockRes(), deps(stripe, emails));
    assert.equal(emails[0].shippingAddress, null);
    assert.match(buildSaleEmail(emails[0]).text, /Local pickup: email the buyer/);
  });
});

describe('sendSaleEmail log-only mode', () => {
  const { sendSaleEmail } = require('../email');
  const order = { sessionId: 'cs_test_x', items: [{ name: 'Bowl', amountCents: 4500 }], totalCents: 4500, delivery: 'pickup', livemode: false };

  test('RESEND_API_KEY=log prints instead of sending, in the emulator', async () => {
    await sendSaleEmail(order, 'log', { emulator: true });
  });

  test('RESEND_API_KEY=log is refused outside the emulator', async () => {
    await assert.rejects(sendSaleEmail(order, 'log', { emulator: false }), /only allowed in the Functions emulator/);
  });
});
