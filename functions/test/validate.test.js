const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { isAllowedOrigin, parseCheckoutRequest, parseSessionId } = require('../validate');

const address = { name: 'Ann Buyer', line1: '1 Main St', city: 'Austin', state: 'tx', postalCode: '78701' };

describe('isAllowedOrigin', () => {
  test('allows the shop, previews and localhost', () => {
    for (const o of ['https://jaitlinson.com', 'https://www.jaitlinson.com', 'https://jaitlinson-pottery.pages.dev',
      'https://secure-checkout.jaitlinson-pottery.pages.dev', 'http://localhost:3000', 'http://127.0.0.1:3001']) {
      assert.equal(isAllowedOrigin(o), true, o);
    }
  });
  test('refuses other sites and look-alikes', () => {
    for (const o of [undefined, '', 'null', 'https://evil.com', 'http://jaitlinson.com',
      'https://jaitlinson.com.evil.com', 'https://x.jaitlinson-pottery.pages.dev.evil.com',
      'https://evil.com/?https://jaitlinson.com', 'http://localhost.evil.com:3000']) {
      assert.equal(isAllowedOrigin(o), false, String(o));
    }
  });
});

describe('parseCheckoutRequest', () => {
  test('accepts pickup without an address and de-duplicates IDs', () => {
    const r = parseCheckoutRequest({ productIds: ['pot001', 'pot001', 'pot002'], delivery: 'pickup' });
    assert.deepEqual(r, { productIds: ['pot001', 'pot002'], delivery: 'pickup', address: null });
  });

  test('accepts a contiguous-US address and normalises it', () => {
    const r = parseCheckoutRequest({ productIds: ['pot001'], delivery: 'ship', address: { ...address, line1: '  1   Main St ' } });
    assert.equal(r.address.state, 'TX');
    assert.equal(r.address.line1, '1 Main St');
    assert.equal(r.address.line2, '');
  });

  test('ignores any price sent by the browser', () => {
    const r = parseCheckoutRequest({ productIds: ['pot001'], delivery: 'pickup', items: [{ id: 'pot001', price: 0.01 }], price: 1 });
    assert.deepEqual(Object.keys(r).sort(), ['address', 'delivery', 'productIds']);
  });

  for (const state of ['HI', 'AK', 'PR', 'GU', 'AA', 'AE', 'AP', 'XX', 'Texas']) {
    test(`refuses shipping to ${state}`, () => {
      assert.throws(() => parseCheckoutRequest({ productIds: ['pot001'], delivery: 'ship', address: { ...address, state } }),
        (e) => e.status === 400 && /contiguous US/.test(e.message));
    });
  }

  test('refuses bad input', () => {
    const bad = [
      undefined,
      {},
      { productIds: [], delivery: 'pickup' },
      { productIds: 'pot001', delivery: 'pickup' },
      { productIds: ['../orders/x'], delivery: 'pickup' },
      { productIds: [123], delivery: 'pickup' },
      { productIds: Array.from({ length: 11 }, (_, i) => `p${i}`), delivery: 'pickup' },
      { productIds: ['pot001'], delivery: 'drone' },
      { productIds: ['pot001'], delivery: 'toString' },
      { productIds: ['pot001'], delivery: 'ship' },
      { productIds: ['pot001'], delivery: 'ship', address: { ...address, postalCode: '7870' } },
      { productIds: ['pot001'], delivery: 'ship', address: { ...address, name: '   ' } },
      { productIds: ['pot001'], delivery: 'ship', address: { ...address, line1: 'x'.repeat(201) } },
    ];
    for (const body of bad) {
      assert.throws(() => parseCheckoutRequest(body), (e) => e.status === 400, JSON.stringify(body));
    }
  });
});

describe('parseSessionId', () => {
  test('accepts Stripe Checkout session IDs only', () => {
    assert.equal(parseSessionId({ sessionId: 'cs_test_a1B2' }), 'cs_test_a1B2');
    for (const sessionId of [undefined, '', 'pi_123', 'cs_test_', 'cs_test_../x', 'cs_prod_abc']) {
      assert.throws(() => parseSessionId({ sessionId }), (e) => e.status === 400, String(sessionId));
    }
  });
});
