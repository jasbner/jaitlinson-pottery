// Shared test helpers. Tests run inside `npm run test:functions`, which starts the
// Firestore emulator (project demo-pottery) and sets FIRESTORE_EMULATOR_HOST.
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const PROJECT_ID = 'demo-pottery';

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Run these tests with `npm run test:functions` (needs the Firestore emulator).');
}
if (!getApps().length) initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

async function clearFirestore() {
  const url = `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
  const res = await fetch(url, { method: 'DELETE' });
  if (!res.ok) throw new Error(`clear failed: ${res.status}`);
}

async function addProduct(id, data = {}) {
  await db.collection('pottery-image').doc(id).set({
    name: `Piece ${id}`,
    description: 'Stoneware',
    price: 45,
    available: true,
    imageURL: `https://example.com/${id}.jpg`,
    ...data,
  });
}

const getProduct = async (id) => (await db.collection('pottery-image').doc(id).get()).data();

// Minimal Express-style response recorder.
function mockRes() {
  const res = { statusCode: 200, body: undefined };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.send = (b) => { res.body = b; return res; };
  return res;
}

const ORIGIN = 'https://jaitlinson.com';
const mockReq = (body, { origin = ORIGIN, method = 'POST', headers = {} } = {}) => ({
  method,
  body,
  headers: { origin, ...headers },
});

// Fake Stripe client recording calls. Sessions live in memory.
function fakeStripe({ failCreate = false } = {}) {
  const sessions = new Map();
  let n = 0;
  const stripe = {
    calls: [],
    sessions,
    checkout: {
      sessions: {
        async create(params) {
          stripe.calls.push(['create', params]);
          if (failCreate) throw new Error('stripe down');
          const id = `cs_test_fake${++n}`;
          const session = { id, url: `https://checkout.stripe.com/c/pay/${id}`, status: 'open', ...params };
          sessions.set(id, session);
          return session;
        },
        async retrieve(id, opts) {
          stripe.calls.push(['retrieve', id, opts]);
          const s = sessions.get(id);
          if (!s) {
            const e = new Error('No such checkout.session');
            e.type = 'StripeInvalidRequestError';
            throw e;
          }
          return s;
        },
        async expire(id) {
          stripe.calls.push(['expire', id]);
          const s = sessions.get(id);
          s.status = 'expired';
          return s;
        },
      },
    },
  };
  return stripe;
}

module.exports = { db, clearFirestore, addProduct, getProduct, mockReq, mockRes, fakeStripe, ORIGIN };
