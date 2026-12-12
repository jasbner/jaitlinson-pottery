// Firestore logic for one-of-a-kind pieces: holding them during checkout,
// releasing holds, and marking them sold when payment succeeds.
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { HttpError } = require('./validate');
const { ORDERS_COLLECTION, PRODUCTS_COLLECTION } = require('./config');

const productRef = (db, id) => db.collection(PRODUCTS_COLLECTION).doc(id);

const isValidPrice = (p) => typeof p === 'number' && Number.isFinite(p) && p > 0 && p < 100000;

// True if someone else's checkout currently holds the piece.
function heldByOther(data, holdId, nowMs) {
  const hold = data && data.hold;
  return Boolean(hold && hold.id !== holdId && hold.until && hold.until.toMillis() > nowMs);
}

function firstHttpsImage(data) {
  const candidates = [
    ...(Array.isArray(data.images) ? data.images.map((i) => i && i.url) : []),
    data.imageURL,
    data.imageURL2,
  ];
  return candidates.find((u) => typeof u === 'string' && u.startsWith('https://')) || null;
}

// Reserves every piece for this checkout, or none of them. Throws a 409 whose `unavailable`
// lists every piece that can't be reserved; `held` is the subset that is only on hold in
// another open checkout (it may free up within HOLD_MINUTES), the rest are sold or gone.
async function reserve(db, productIds, { holdId, nowMs, holdMs }) {
  return db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...productIds.map((id) => productRef(db, id)));
    const unavailable = [];
    const held = [];
    for (const snap of snaps) {
      const d = snap.data();
      if (!snap.exists || d.available !== true || !isValidPrice(d.price)) {
        unavailable.push(snap.id);
      } else if (heldByOther(d, holdId, nowMs)) {
        unavailable.push(snap.id);
        held.push(snap.id);
      }
    }
    if (unavailable.length) {
      throw new HttpError(409, 'Some pieces were just reserved or sold', { unavailable, held });
    }
    const until = Timestamp.fromMillis(nowMs + holdMs);
    for (const snap of snaps) tx.update(snap.ref, { hold: { id: holdId, until } });

    return snaps.map((snap) => {
      const d = snap.data();
      return {
        id: snap.id,
        name: d.name,
        description: typeof d.description === 'string' ? d.description : '',
        priceCents: Math.round(d.price * 100),
        image: firstHttpsImage(d),
      };
    });
  });
}

// Removes this checkout's hold from the pieces (leaves other shoppers' holds alone).
async function release(db, productIds, holdId) {
  if (!holdId || !productIds.length) return;
  await db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(...productIds.map((id) => productRef(db, id)));
    for (const snap of snaps) {
      if (snap.exists && snap.get('hold.id') === holdId) {
        tx.update(snap.ref, { hold: FieldValue.delete() });
      }
    }
  });
}

// Marks the pieces sold and records the order, once per Checkout Session.
// Returns { order, created }. A piece that turns out to be sold or held by someone else
// is listed in order.conflicts (the buyer paid for it, so you need to refund).
async function fulfill(db, { sessionId, holdId, productIds, order, nowMs }) {
  const orderRef = db.collection(ORDERS_COLLECTION).doc(sessionId);
  return db.runTransaction(async (tx) => {
    const existing = await tx.get(orderRef);
    if (existing.exists) return { order: existing.data(), created: false };

    const snaps = await tx.getAll(...productIds.map((id) => productRef(db, id)));
    const conflicts = [];
    const soldAt = Timestamp.fromMillis(nowMs);
    for (const snap of snaps) {
      const d = snap.data();
      if (!snap.exists || d.available !== true || heldByOther(d, holdId, nowMs)) {
        conflicts.push(snap.id);
        continue;
      }
      tx.update(snap.ref, {
        available: false,
        soldAt,
        orderId: sessionId,
        hold: FieldValue.delete(),
      });
    }
    const record = { ...order, conflicts, createdAt: soldAt, emailSentAt: null };
    tx.create(orderRef, record);
    return { order: record, created: true };
  });
}

async function markEmailSent(db, sessionId) {
  await db.collection(ORDERS_COLLECTION).doc(sessionId).update({ emailSentAt: FieldValue.serverTimestamp() });
}

module.exports = { reserve, release, fulfill, markEmailSent, firstHttpsImage };
