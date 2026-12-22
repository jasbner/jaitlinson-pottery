// Security rules tests. Run with `npm run test:rules`, which starts the
// Firestore and Storage emulators under the offline project "demo-pottery".
import { after, before, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, setLogLevel,
} from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const PROJECT_ID = 'demo-pottery';
const ADMIN_EMAIL = 'jasbner@gmail.com';

const product = {
  name: 'Blue bowl',
  description: 'Wheel-thrown stoneware',
  price: 45,
  available: true,
  images: [],
};

const token = (email, overrides = {}) => ({
  email,
  email_verified: true,
  firebase: { sign_in_provider: 'google.com' },
  ...overrides,
});

// Denied writes are the point of most tests; don't log each one.
setLogLevel('silent');

let env;

const admin = () => env.authenticatedContext('admin-uid', token(ADMIN_EMAIL));
const stranger = () => env.authenticatedContext('stranger-uid', token('someone@example.com'));
const anon = () => env.unauthenticatedContext();
// Signed in with Firebase anonymous auth, as Bucket vote's voters are.
const voter = (uid = 'voter-1') => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'pottery-image/pot001'), product);
    await setDoc(doc(ctx.firestore(), 'orders/cs_test_1'), { amountTotal: 6000 });
    await setDoc(doc(ctx.firestore(), 'bv_polls/open'), { q: 'Dinner?', opts: ['Tacos', 'Ramen', 'Pizza'], n: 3, closed: false, at: new Date() });
    await setDoc(doc(ctx.firestore(), 'bv_polls/shut'), { q: 'Lunch?', opts: ['A', 'B'], n: 2, closed: true, at: new Date() });
    await setDoc(doc(ctx.firestore(), 'bv_polls/open/ballots/voter-2'), { s: [1, 2, 3], at: new Date() });
    await uploadBytes(ref(ctx.storage(), 'products/pot001/a.jpg'), new Uint8Array([1, 2, 3]), {
      contentType: 'image/jpeg',
    });
  });
});

describe('Firestore: pottery-image', () => {
  test('anyone can read products', async () => {
    await assertSucceeds(getDoc(doc(anon().firestore(), 'pottery-image/pot001')));
  });

  test('anonymous users cannot write', async () => {
    const db = anon().firestore();
    await assertFails(setDoc(doc(db, 'pottery-image/new'), product));
    await assertFails(updateDoc(doc(db, 'pottery-image/pot001'), { price: 1 }));
    await assertFails(deleteDoc(doc(db, 'pottery-image/pot001')));
  });

  test('a signed-in non-admin cannot write', async () => {
    const db = stranger().firestore();
    await assertFails(setDoc(doc(db, 'pottery-image/new'), product));
    await assertFails(updateDoc(doc(db, 'pottery-image/pot001'), { price: 1 }));
    await assertFails(deleteDoc(doc(db, 'pottery-image/pot001')));
  });

  test('the admin email is refused without a verified Google sign-in', async () => {
    const unverified = env.authenticatedContext('x', token(ADMIN_EMAIL, { email_verified: false }));
    const password = env.authenticatedContext('y', token(ADMIN_EMAIL, { firebase: { sign_in_provider: 'password' } }));
    await assertFails(setDoc(doc(unverified.firestore(), 'pottery-image/new'), product));
    await assertFails(setDoc(doc(password.firestore(), 'pottery-image/new'), product));
  });

  test('the admin can create, update and delete', async () => {
    const db = admin().firestore();
    await assertSucceeds(setDoc(doc(db, 'pottery-image/new'), product));
    await assertSucceeds(updateDoc(doc(db, 'pottery-image/pot001'), { price: 50, available: false }));
    await assertSucceeds(deleteDoc(doc(db, 'pottery-image/pot001')));
  });

  test('the admin cannot save an invalid product', async () => {
    const db = admin().firestore();
    await assertFails(setDoc(doc(db, 'pottery-image/new'), { ...product, name: '' }));
    await assertFails(setDoc(doc(db, 'pottery-image/new'), { ...product, price: 0 }));
    await assertFails(setDoc(doc(db, 'pottery-image/new'), { ...product, price: '45' }));
    await assertFails(setDoc(doc(db, 'pottery-image/new'), { ...product, available: 'yes' }));
  });
});

describe('Firestore: orders and other collections', () => {
  test('only the admin can read orders', async () => {
    await assertFails(getDoc(doc(anon().firestore(), 'orders/cs_test_1')));
    await assertFails(getDoc(doc(stranger().firestore(), 'orders/cs_test_1')));
    await assertSucceeds(getDoc(doc(admin().firestore(), 'orders/cs_test_1')));
  });

  test('nobody can write orders from the client', async () => {
    await assertFails(setDoc(doc(admin().firestore(), 'orders/cs_test_2'), { amountTotal: 1 }));
  });

  test('unknown collections are closed', async () => {
    await assertFails(getDoc(doc(admin().firestore(), 'secrets/x')));
    await assertFails(setDoc(doc(admin().firestore(), 'secrets/x'), { a: 1 }));
  });
});

describe('Firestore: Bucket vote', () => {
  const poll = () => ({ q: 'Where to eat?', opts: ['Tacos', 'Ramen'], n: 4, closed: false, at: serverTimestamp() });
  const ballot = (s) => ({ s, at: serverTimestamp() });

  test('anonymous-auth voters get nothing in the shop', async () => {
    const db = voter().firestore();
    await assertFails(setDoc(doc(db, 'pottery-image/new'), product));
    await assertFails(getDoc(doc(db, 'orders/cs_test_1')));
  });

  test('only the admin creates decisions, and only valid ones', async () => {
    await assertFails(setDoc(doc(voter().firestore(), 'bv_polls/x'), poll()));
    await assertFails(setDoc(doc(stranger().firestore(), 'bv_polls/x'), poll()));
    const db = admin().firestore();
    await assertSucceeds(setDoc(doc(db, 'bv_polls/x'), poll()));
    await assertFails(setDoc(doc(db, 'bv_polls/y'), { ...poll(), opts: ['Only one'] }));
    await assertFails(setDoc(doc(db, 'bv_polls/y'), { ...poll(), opts: ['A', ''] }));
    await assertFails(setDoc(doc(db, 'bv_polls/y'), { ...poll(), n: 1 }));
    await assertFails(setDoc(doc(db, 'bv_polls/y'), { ...poll(), closed: true }));
    await assertFails(setDoc(doc(db, 'bv_polls/y'), { ...poll(), extra: 1 }));
  });

  test('anyone can open a decision by id, but only the admin can list them', async () => {
    await assertSucceeds(getDoc(doc(anon().firestore(), 'bv_polls/open')));
    await assertFails(getDocs(collection(voter().firestore(), 'bv_polls')));
    await assertSucceeds(getDocs(collection(admin().firestore(), 'bv_polls')));
  });

  test('only the admin closes or deletes, and closing changes nothing else', async () => {
    await assertFails(updateDoc(doc(voter().firestore(), 'bv_polls/open'), { closed: true }));
    await assertFails(deleteDoc(doc(voter().firestore(), 'bv_polls/open')));
    const db = admin().firestore();
    await assertFails(updateDoc(doc(db, 'bv_polls/open'), { closed: true, n: 9 }));
    await assertSucceeds(updateDoc(doc(db, 'bv_polls/open'), { closed: true }));
    await assertSucceeds(deleteDoc(doc(db, 'bv_polls/open')));
  });

  test('a voter writes and changes only their own ballot', async () => {
    const db = voter('voter-1').firestore();
    await assertSucceeds(setDoc(doc(db, 'bv_polls/open/ballots/voter-1'), ballot([9, 5, 0])));
    await assertSucceeds(setDoc(doc(db, 'bv_polls/open/ballots/voter-1'), ballot([3, 5, 10])));
    await assertFails(setDoc(doc(db, 'bv_polls/open/ballots/voter-2'), ballot([0, 0, 10])));
    await assertFails(deleteDoc(doc(db, 'bv_polls/open/ballots/voter-2')));
  });

  test('signed-in voters can read the ballots; signed-out visitors cannot', async () => {
    await assertSucceeds(getDocs(collection(voter().firestore(), 'bv_polls/open/ballots')));
    await assertFails(getDocs(collection(anon().firestore(), 'bv_polls/open/ballots')));
  });

  test('ballots must match the decision and it must be open', async () => {
    const db = voter('voter-1').firestore();
    const at = 'bv_polls/open/ballots/voter-1';
    await assertFails(setDoc(doc(db, at), ballot([1, 2])));        // wrong number of scores
    await assertFails(setDoc(doc(db, at), ballot([1, 2, 11])));    // above 10
    await assertFails(setDoc(doc(db, at), ballot([1, 2, -1])));    // below 0
    await assertFails(setDoc(doc(db, at), ballot([1, 2, 2.5])));   // not whole
    await assertFails(setDoc(doc(db, at), ballot([0, 0, 0])));     // nothing above 0
    await assertFails(setDoc(doc(db, at), { s: [1, 2, 3], at: new Date(0) })); // backdated
    await assertFails(setDoc(doc(db, 'bv_polls/shut/ballots/voter-1'), ballot([1, 2])));
    await assertFails(setDoc(doc(db, 'bv_polls/nope/ballots/voter-1'), ballot([1, 2])));
    await assertFails(setDoc(doc(anon().firestore(), at), ballot([1, 2, 3])));
  });
});

describe('Storage: product photos', () => {
  const jpeg = new Uint8Array([1, 2, 3]);

  test('anyone can view photos', async () => {
    await assertSucceeds(getBytes(ref(anon().storage(), 'products/pot001/a.jpg')));
  });

  test('anonymous users and non-admins cannot upload or delete', async () => {
    for (const ctx of [anon(), stranger()]) {
      await assertFails(uploadBytes(ref(ctx.storage(), 'products/pot001/b.jpg'), jpeg, { contentType: 'image/jpeg' }));
      await assertFails(deleteObject(ref(ctx.storage(), 'products/pot001/a.jpg')));
    }
  });

  test('the admin can upload images and delete them', async () => {
    const storage = admin().storage();
    await assertSucceeds(uploadBytes(ref(storage, 'products/pot001/b.jpg'), jpeg, { contentType: 'image/jpeg' }));
    await assertSucceeds(deleteObject(ref(storage, 'products/pot001/a.jpg')));
  });

  test('the admin cannot upload non-images, SVG, oversized files, or outside products/', async () => {
    const storage = admin().storage();
    await assertFails(uploadBytes(ref(storage, 'products/pot001/x.html'), jpeg, { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(storage, 'products/pot001/x.svg'), jpeg, { contentType: 'image/svg+xml' }));
    await assertSucceeds(uploadBytes(ref(storage, 'products/pot001/c.webp'), jpeg, { contentType: 'image/webp' }));
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    await assertFails(uploadBytes(ref(storage, 'products/pot001/big.jpg'), big, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage, 'other/a.jpg'), jpeg, { contentType: 'image/jpeg' }));
  });
});
