const {
  ALLOWED_ORIGINS,
  DELIVERY,
  MAX_ITEMS_PER_CHECKOUT,
  SHIPPABLE_STATES,
} = require('./config');

class HttpError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function isAllowedOrigin(origin) {
  if (typeof origin !== 'string') return false;
  return ALLOWED_ORIGINS.some((o) => (o instanceof RegExp ? o.test(origin) : o === origin));
}

const PRODUCT_ID = /^[A-Za-z0-9_-]{1,40}$/;
const ZIP = /^\d{5}(-\d{4})?$/;
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{1,200}$/;

function text(value, field, { required = true, max = 100 } = {}) {
  const s = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && !s) throw new HttpError(400, `Missing ${field}`);
  if (s.length > max) throw new HttpError(400, `${field} is too long`);
  return s;
}

// Validates the body of a createCheckout request. Prices never come from the browser:
// it sends only product IDs and the delivery choice.
function parseCheckoutRequest(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid request');

  const { productIds, delivery, address } = body;
  if (!Array.isArray(productIds) || productIds.length === 0) {
    throw new HttpError(400, 'Your cart is empty');
  }
  if (productIds.length > MAX_ITEMS_PER_CHECKOUT) {
    throw new HttpError(400, `At most ${MAX_ITEMS_PER_CHECKOUT} pieces per order`);
  }
  if (!productIds.every((id) => typeof id === 'string' && PRODUCT_ID.test(id))) {
    throw new HttpError(400, 'Invalid product');
  }
  const ids = [...new Set(productIds)];

  if (!Object.prototype.hasOwnProperty.call(DELIVERY, delivery)) {
    throw new HttpError(400, 'Choose shipping or local pickup');
  }

  if (delivery === 'pickup') return { productIds: ids, delivery, address: null };

  if (!address || typeof address !== 'object') throw new HttpError(400, 'Missing shipping address');
  const state = text(address.state, 'state', { max: 40 }).toUpperCase();
  if (!SHIPPABLE_STATES.includes(state)) {
    throw new HttpError(400, 'We only ship within the contiguous US (not Hawaii, Alaska, territories or APO/FPO addresses). Local pickup is available.');
  }
  const postalCode = text(address.postalCode, 'ZIP code', { max: 10 });
  if (!ZIP.test(postalCode)) throw new HttpError(400, 'Invalid ZIP code');

  return {
    productIds: ids,
    delivery,
    address: {
      name: text(address.name, 'name'),
      line1: text(address.line1, 'street address', { max: 200 }),
      line2: text(address.line2, 'address line 2', { required: false, max: 200 }),
      city: text(address.city, 'city'),
      state,
      postalCode,
    },
  };
}

function parseSessionId(body) {
  const id = body && body.sessionId;
  if (typeof id !== 'string' || !SESSION_ID.test(id)) throw new HttpError(400, 'Invalid session');
  return id;
}

module.exports = { HttpError, isAllowedOrigin, parseCheckoutRequest, parseSessionId };
