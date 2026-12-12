const { beforeEach, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { createCheckout, releaseCheckout } = require('../checkout');
const { db, clearFirestore, addProduct, getProduct, mockReq, mockRes, fakeStripe, ORIGIN } = require('./helpers');

const ship = { name: 'Ann Buyer', line1: '1 Main St', city: 'Austin', state: 'TX', postalCode: '78701' };

beforeEach(async () => {
  await clearFirestore();
  await addProduct('pot001', { price: 45 });
  await addProduct('pot002', { price: 80.5 });
});

describe('createCheckout', () => {
  test('prices come from Firestore, holds the pieces, returns the Stripe URL', async () => {
    const stripe = fakeStripe();
    const res = mockRes();
    await createCheckout(
      mockReq({ productIds: ['pot001', 'pot002'], delivery: 'ship', address: ship, items: [{ id: 'pot001', price: 0.01 }] }),
      res,
      { db, stripe }
    );
    assert.equal(res.statusCode, 200);
    assert.match(res.body.url, /^https:\/\/checkout\.stripe\.com\//);
    assert.match(res.body.sessionId, /^cs_test_/);

    const params = stripe.calls[0][1];
    assert.deepEqual(params.line_items.map((l) => l.price_data.unit_amount), [4500, 8050]);
    assert.equal(params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 1500);
    assert.equal(params.payment_intent_data.shipping.address.state, 'TX');
    assert.equal(params.payment_intent_data.shipping.address.country, 'US');
    assert.equal(params.success_url, `${ORIGIN}/success?session_id={CHECKOUT_SESSION_ID}`);
    assert.equal(params.metadata.productIds, 'pot001,pot002');

    const p = await getProduct('pot001');
    assert.equal(p.hold.id, params.metadata.holdId);
    assert.ok(p.hold.until.toMillis() > Date.now() + 35 * 60 * 1000);
    assert.equal(p.available, true);
  });

  test('pickup costs nothing and sends no address', async () => {
    const stripe = fakeStripe();
    const res = mockRes();
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), res, { db, stripe });
    const params = stripe.calls[0][1];
    assert.equal(params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 0);
    assert.equal(params.payment_intent_data, undefined);
  });

  test('a second shopper cannot check out a held piece', async () => {
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), mockRes(), { db, stripe: fakeStripe() });
    const stripe = fakeStripe();
    const res = mockRes();
    await createCheckout(mockReq({ productIds: ['pot001', 'pot002'], delivery: 'pickup' }), res, { db, stripe });
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body.unavailable, ['pot001']);
    assert.deepEqual(res.body.held, ['pot001'], 'reported as held, not sold');
    assert.equal(stripe.calls.length, 0);
    assert.equal((await getProduct('pot002')).hold, undefined, 'nothing held when any piece is unavailable');
  });

  test('two shoppers racing for the same piece: exactly one gets it', async () => {
    const results = await Promise.all([1, 2, 3].map(async () => {
      const res = mockRes();
      await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), res, { db, stripe: fakeStripe() });
      return res.statusCode;
    }));
    assert.deepEqual(results.sort(), [200, 409, 409]);
  });

  test('an expired hold no longer blocks checkout', async () => {
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), mockRes(), {
      db, stripe: fakeStripe(), now: () => Date.now() - 41 * 60 * 1000,
    });
    const res = mockRes();
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), res, { db, stripe: fakeStripe() });
    assert.equal(res.statusCode, 200);
  });

  test('sold, missing and badly priced pieces are refused', async () => {
    await addProduct('sold', { available: false });
    await addProduct('noprice', { price: '45' });
    const res = mockRes();
    await createCheckout(mockReq({ productIds: ['sold', 'missing', 'noprice'], delivery: 'pickup' }), res, { db, stripe: fakeStripe() });
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body.unavailable.sort(), ['missing', 'noprice', 'sold']);
    assert.deepEqual(res.body.held, []);
  });

  test('refuses other origins and non-POST', async () => {
    let res = mockRes();
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }, { origin: 'https://evil.com' }), res, { db, stripe: fakeStripe() });
    assert.equal(res.statusCode, 403);
    res = mockRes();
    await createCheckout(mockReq(undefined, { method: 'GET' }), res, { db, stripe: fakeStripe() });
    assert.equal(res.statusCode, 405);
    assert.equal((await getProduct('pot001')).hold, undefined);
  });

  test('releases the hold if Stripe fails', async () => {
    const res = mockRes();
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), res, { db, stripe: fakeStripe({ failCreate: true }) });
    assert.equal(res.statusCode, 500);
    assert.doesNotMatch(JSON.stringify(res.body), /stripe down/, 'internal errors are not leaked');
    assert.equal((await getProduct('pot001')).hold, undefined);
  });
});

describe('releaseCheckout', () => {
  test('expires the open session and frees the pieces', async () => {
    const stripe = fakeStripe();
    const res1 = mockRes();
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), res1, { db, stripe });
    const sessionId = [...stripe.sessions.keys()][0];

    const res = mockRes();
    await releaseCheckout(mockReq({ sessionId }), res, { db, stripe });
    assert.equal(res.statusCode, 200);
    assert.equal(stripe.sessions.get(sessionId).status, 'expired');
    assert.equal((await getProduct('pot001')).hold, undefined);
  });

  test('does nothing to a completed session', async () => {
    const stripe = fakeStripe();
    await createCheckout(mockReq({ productIds: ['pot001'], delivery: 'pickup' }), mockRes(), { db, stripe });
    const sessionId = [...stripe.sessions.keys()][0];
    stripe.sessions.get(sessionId).status = 'complete';

    const res = mockRes();
    await releaseCheckout(mockReq({ sessionId }), res, { db, stripe });
    assert.equal(res.body.released, false);
    assert.ok((await getProduct('pot001')).hold);
  });

  test('rejects unknown and malformed sessions', async () => {
    let res = mockRes();
    await releaseCheckout(mockReq({ sessionId: 'cs_test_nope' }), res, { db, stripe: fakeStripe() });
    assert.equal(res.statusCode, 400);
    res = mockRes();
    await releaseCheckout(mockReq({ sessionId: 'pi_123' }), res, { db, stripe: fakeStripe() });
    assert.equal(res.statusCode, 400);
  });
});
