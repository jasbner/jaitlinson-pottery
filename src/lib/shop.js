// Browser-side helpers: cart storage, product display, and calls to the checkout functions.
import { functionsBaseUrl } from '../firebase';

const CART_KEY = 'potteryCart';
const PENDING_KEY = 'potteryCheckoutSession';

// The cart is a list of product IDs. Older versions stored whole product objects.
export function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    const ids = saved.map((x) => (typeof x === 'string' ? x : x && x.id)).filter((x) => typeof x === 'string');
    return [...new Set(ids)];
  } catch {
    return [];
  }
}

export function saveCart(ids) {
  if (ids.length) localStorage.setItem(CART_KEY, JSON.stringify(ids));
  else localStorage.removeItem(CART_KEY);
}

export const getPendingSession = () => localStorage.getItem(PENDING_KEY);
export const setPendingSession = (id) => localStorage.setItem(PENDING_KEY, id);
export const clearPendingSession = () => localStorage.removeItem(PENDING_KEY);

export function clearCheckoutState() {
  saveCart([]);
  clearPendingSession();
}

export function productImages(p) {
  const fromList = Array.isArray(p.images) ? p.images.map((i) => i && i.url) : [];
  return [...fromList, p.imageURL, p.imageURL2].filter((u) => typeof u === 'string' && u);
}

export function isOnHold(p, nowMs = Date.now()) {
  const until = p.hold && p.hold.until;
  const ms = until && typeof until.toMillis === 'function' ? until.toMillis() : null;
  return ms !== null && ms > nowMs;
}

export const formatPrice = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;

export class CheckoutError extends Error {
  constructor(message, { status, unavailable = [], held = [] } = {}) {
    super(message);
    this.status = status;
    this.unavailable = unavailable;
    this.held = held; // subset of `unavailable` that is only on hold in another open checkout
  }
}

async function post(path, body) {
  let response;
  try {
    response = await fetch(`${functionsBaseUrl}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CheckoutError('Could not reach the shop. Check your connection and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new CheckoutError(data.error || 'Something went wrong. Please try again.', {
      status: response.status,
      unavailable: Array.isArray(data.unavailable) ? data.unavailable : [],
      held: Array.isArray(data.held) ? data.held : [],
    });
  }
  return data;
}

// Returns { url, sessionId } for Stripe Checkout. Prices are looked up on the server from the IDs.
export async function startCheckout({ productIds, delivery, address }) {
  return post('createCheckout', { productIds, delivery, address });
}

export async function releaseCheckout(sessionId) {
  return post('releaseCheckout', { sessionId });
}
