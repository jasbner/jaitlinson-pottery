// Firestore reads and writes for the admin pages.
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, orderBy, query,
  runTransaction, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';

const PRODUCTS = 'pottery-image';
const ORDERS = 'orders';

// A product's photos as [{url, path}], including the two single-photo fields used before the
// admin existed (those have path: null because they weren't uploaded under products/).
export function photosOf(product) {
  const list = Array.isArray(product.images) ? product.images.filter((i) => i && i.url) : [];
  const legacy = [product.imageURL, product.imageURL2]
    .filter((u) => typeof u === 'string' && u && !list.some((i) => i.url === u))
    .map((url) => ({ url, path: null }));
  return [...list, ...legacy].map(({ url, path }) => ({ url, path: path || null }));
}

export async function listProducts() {
  const snap = await getDocs(collection(db, PRODUCTS));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getProduct(id) {
  const snap = await getDoc(doc(db, PRODUCTS, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// A new document reference, so photos can be uploaded under its ID before it's saved.
export const newProductRef = () => doc(collection(db, PRODUCTS));
export const productRef = (id) => doc(db, PRODUCTS, id);

// Validates the form values; returns an error message or null.
export function productProblem({ name, price, description }) {
  if (!name.trim()) return 'Give the piece a name.';
  if (name.trim().length > 200) return 'The name is too long (200 characters max).';
  if (description.length > 5000) return 'The description is too long (5000 characters max).';
  if (!/^\d+(\.\d{1,2})?$/.test(price.trim())) return 'Enter the price in dollars, like 45 or 45.50.';
  const n = Number(price);
  if (!(n > 0 && n < 100000)) return 'The price must be more than $0 and less than $100,000.';
  return null;
}

export class SoldWhileEditingError extends Error {
  constructor() {
    super('This piece sold while you were editing it. Reload to see the sale, then decide whether to put it back on sale.');
  }
}

// Creates or updates a product. `images` is the final ordered list of {url, path}.
// `loadedOrderId` is the product's orderId when the form was opened: if a sale happened since,
// the save is refused so an open form can't silently put a just-sold piece back on sale.
export async function saveProduct(productRef, { name, description, price, available, images }, { isNew, loadedOrderId = null }) {
  const data = {
    name: name.trim(),
    description: description.trim(),
    price: Math.round(Number(price) * 100) / 100,
    available,
    images,
    updatedAt: serverTimestamp(),
  };
  await runTransaction(db, async (tx) => {
    const current = await tx.get(productRef);
    if (isNew) {
      if (current.exists()) throw new Error('A product with this ID already exists.');
      tx.set(productRef, { ...data, createdAt: serverTimestamp() });
      return;
    }
    if (!current.exists()) throw new Error('This piece was deleted.');
    const now = current.data();
    if ((now.orderId || null) !== loadedOrderId) throw new SoldWhileEditingError();
    tx.update(productRef, {
      ...data,
      // The photos now all live in `images`.
      imageURL: deleteField(),
      imageURL2: deleteField(),
      // Putting a sold piece back on sale clears the sale marker (the order record keeps it).
      ...(available && now.orderId ? { soldAt: deleteField(), orderId: deleteField() } : {}),
    });
  });
}

export const deleteProduct = (id) => deleteDoc(doc(db, PRODUCTS, id));

export async function listOrders(max = 100) {
  const snap = await getDocs(query(collection(db, ORDERS), orderBy('createdAt', 'desc'), limit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
