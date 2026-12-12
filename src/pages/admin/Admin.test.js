import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminPage from './AdminPage';
import { photosOf, productProblem } from '../../admin/products';

// Auth state for each test: undefined = no user yet set.
let mockCurrentUser = null;
const mockSignIn = jest.fn();

jest.mock('../../firebase', () => ({ db: {}, app: {}, useEmulators: false }));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth, cb) => { cb(mockCurrentUser); return () => {}; },
  signInWithPopup: (...args) => mockSignIn(...args),
  signOut: () => Promise.resolve(),
  signInWithCredential: () => Promise.reject(new Error('emulator only')),
  GoogleAuthProvider: { credential: () => ({}) },
}));
jest.mock('../../admin/firebase', () => ({ auth: {}, googleProvider: {} }));
jest.mock('../../admin/photos', () => ({
  MAX_PHOTOS: 12,
  resizePhoto: jest.fn(),
  uploadPhoto: jest.fn(),
  deletePhotos: () => Promise.resolve(),
}));

const ts = (ms) => ({ toDate: () => new Date(ms), toMillis: () => ms });
const mockProducts = [
  { id: 'a', name: 'Blue bowl', price: 45, available: true, images: [{ url: 'https://img.test/a.jpg', path: 'products/a/1.jpg' }], createdAt: ts(2000) },
  { id: 'b', name: 'Tall vase', price: 80, available: false, orderId: 'cs_test_1', soldAt: ts(Date.UTC(2026, 11, 1)), imageURL: 'https://img.test/b.jpg', createdAt: ts(1000) },
  { id: 'c', name: 'Mug', price: 20, available: true, hold: { id: 'h', until: ts(Date.now() + 60000) } },
];
const mockSave = jest.fn();
jest.mock('../../admin/products', () => {
  const actual = jest.requireActual('../../admin/products.js');
  return {
    ...actual,
    listProducts: () => Promise.resolve(mockProducts.map((p) => ({ ...p }))),
    getProduct: (id) => Promise.resolve(mockProducts.find((p) => p.id === id) || null),
    newProductRef: () => ({ id: 'new1' }),
    productRef: (id) => ({ id }),
    saveProduct: (...args) => mockSave(...args),
    deleteProduct: () => Promise.resolve(),
    listOrders: () => Promise.resolve([]),
  };
});
jest.mock('firebase/firestore', () => ({}));

const admin = { email: 'jasbner@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] };

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/admin/*" element={<AdminPage />} /></Routes>
    </MemoryRouter>
  );
}

afterEach(() => jest.restoreAllMocks());

beforeEach(() => {
  mockCurrentUser = null;
  mockSignIn.mockReset().mockResolvedValue({});
  mockSave.mockReset().mockResolvedValue();
});

test('signed out: offers Google sign-in (and no emulator shortcut on the real site)', async () => {
  renderAt('/admin');
  expect(screen.queryByText(/emulator/i)).toBeNull();
  userEvent.click(screen.getByRole('button', { name: /sign in with google/i }));
  await waitFor(() => expect(mockSignIn).toHaveBeenCalled());
});

test('a different Google account is not let in', () => {
  mockCurrentUser = { email: 'someone@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] };
  renderAt('/admin');
  expect(screen.getByText(/not authorized/i)).toBeInTheDocument();
  expect(screen.queryByText(/products/i)).toBeNull();
});

test('the admin check needs a verified Google sign-in, not just the email', () => {
  mockCurrentUser = { ...admin, providerData: [{ providerId: 'password' }] };
  renderAt('/admin');
  expect(screen.getByText(/not authorized/i)).toBeInTheDocument();
});

test('the admin sees every product with its status, newest first', async () => {
  mockCurrentUser = admin;
  renderAt('/admin');
  const rows = await screen.findAllByRole('listitem');
  expect(rows.map((r) => within(r).getByText(/blue bowl|tall vase|mug/i).textContent)).toEqual(['Blue bowl', 'Tall vase', 'Mug']);
  expect(within(rows[0]).getByText('For sale')).toBeInTheDocument();
  expect(within(rows[1]).getByText(/^Sold /)).toBeInTheDocument();
  expect(within(rows[2]).getByText(/on hold/i)).toBeInTheDocument();
});

test('adding a piece checks the price and saves trimmed values', async () => {
  mockCurrentUser = admin;
  jest.spyOn(window, 'confirm').mockReturnValue(true); // "save without a photo?"
  renderAt('/admin/new');
  userEvent.type(screen.getByLabelText('Name'), '  Speckled cup ');
  userEvent.type(screen.getByLabelText(/price/i), '12.345');
  userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/price in dollars/i);
  expect(mockSave).not.toHaveBeenCalled();

  userEvent.clear(screen.getByLabelText(/price/i));
  userEvent.type(screen.getByLabelText(/price/i), '12.50');
  userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  const [ref, values, opts] = mockSave.mock.calls[0];
  expect(ref).toEqual({ id: 'new1' });
  expect(values).toEqual({ name: '  Speckled cup ', description: '', price: '12.50', available: true, images: [] });
  expect(opts).toEqual({ isNew: true, loadedOrderId: null });
});

test('editing a sold piece keeps its order ID so a sale during editing is detected', async () => {
  mockCurrentUser = admin;
  renderAt('/admin/edit/b');
  expect(await screen.findByDisplayValue('Tall vase')).toBeInTheDocument();
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(screen.getAllByRole('img')).toHaveLength(1); // legacy imageURL shown as a photo
  userEvent.click(screen.getByRole('checkbox')); // put it back on sale
  userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  const [, values, opts] = mockSave.mock.calls[0];
  expect(values.available).toBe(true);
  expect(values.images).toEqual([{ url: 'https://img.test/b.jpg', path: null }]);
  expect(opts).toEqual({ isNew: false, loadedOrderId: 'cs_test_1' });
});

describe('product helpers', () => {
  test('photosOf merges the old single-photo fields after the images list', () => {
    expect(photosOf({ images: [{ url: 'u1', path: 'p1' }], imageURL: 'u0', imageURL2: 'u1' })).toEqual([
      { url: 'u1', path: 'p1' },
      { url: 'u0', path: null },
    ]);
  });

  test.each([
    [{ name: '', price: '10', description: '' }, /name/],
    [{ name: 'x', price: '0', description: '' }, /more than \$0/],
    [{ name: 'x', price: '100000', description: '' }, /less than/],
    [{ name: 'x', price: '$10', description: '' }, /dollars/],
    [{ name: 'x', price: '10.5', description: '' }, null],
  ])('productProblem(%o)', (input, expected) => {
    const result = productProblem(input);
    if (expected) expect(result).toMatch(expected); else expect(result).toBeNull();
  });
});

test('deleting a piece that is mid-checkout warns about a refund', async () => {
  mockCurrentUser = admin;
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  renderAt('/admin');
  userEvent.click(await screen.findByRole('button', { name: 'Delete Mug' }));
  expect(confirm.mock.calls[0][0]).toMatch(/paying for this piece right now/);
  userEvent.click(screen.getByRole('button', { name: 'Delete Blue bowl' }));
  expect(confirm.mock.calls[1][0]).not.toMatch(/paying/);
});
