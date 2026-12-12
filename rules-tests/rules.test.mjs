// Security rules tests. Run with `npm run test:rules`, which starts the
// Firestore and Storage emulators under the offline project "demo-pottery".
import { after, before, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, setLogLevel } from 'firebase/firestore';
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
