// Adds sample products to the local Firestore emulator (never to the live database).
// Usage: start `npm run emulators`, then in another terminal `npm run seed`.
const PROJECT_ID = 'demo-pottery';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const placeholder = (label, color) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">` +
      `<rect width="400" height="400" fill="#f5f5f4"/>` +
      `<ellipse cx="200" cy="220" rx="120" ry="110" fill="${color}"/>` +
      `<text x="200" y="380" font-family="sans-serif" font-size="24" text-anchor="middle" fill="#57534e">${label}</text>` +
      `</svg>`
  );

const products = {
  pot001: {
    name: 'Sample bowl',
    description: 'Local test product (emulator only).',
    price: 45,
    available: true,
    imageURL: placeholder('Sample bowl', '#6b8fa3'),
  },
  pot002: {
    name: 'Sample vase',
    description: 'Local test product (emulator only).',
    price: 80,
    available: true,
    imageURL: placeholder('Sample vase', '#b0704f'),
  },
};

const toFirestoreValue = (v) => {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Number.isInteger(v)) return { integerValue: String(v) };
  if (typeof v === 'number') return { doubleValue: v };
  throw new Error(`Unsupported value: ${v}`);
};

for (const [id, data] of Object.entries(products)) {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toFirestoreValue(v)]));
  const url = `http://${HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/pottery-image/${id}`;
  // "Bearer owner" is the emulator's admin token: it bypasses security rules.
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    console.error(`Failed to seed ${id}: ${res.status} ${await res.text()}`);
    console.error('Is the emulator running? Start it with `npm run emulators`.');
    process.exit(1);
  }
  console.log(`Seeded pottery-image/${id}`);
}
