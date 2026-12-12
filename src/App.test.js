import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

// No real Firebase in unit tests: Home reads products through these mocks.
// (Plain functions, not jest.fn(): CRA's Jest config resets jest.fn() mocks before each test.)
jest.mock('./firebase', () => ({ db: {}, missingConfig: false, functionsBaseUrl: 'https://functions.test' }));
jest.mock('firebase/firestore', () => ({
  collection: () => ({}),
  getDocs: async () => ({
    docs: [
      { id: 'pot001', data: () => ({ name: 'Blue bowl', description: 'Stoneware', price: 45, available: true, imageURL: 'https://img.test/1.jpg' }) },
      { id: 'pot002', data: () => ({ name: 'Tall vase', description: 'Porcelain', price: 80, available: false }) },
    ],
  }),
}));

const realLocation = window.location;
afterEach(() => { window.location = realLocation; });

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, '', '/');
  global.fetch = jest.fn();
  // Keep a real-looking URL for the router; only stub navigation to Stripe.
  const { href, origin, protocol, host, hostname, port, pathname, search, hash } = window.location;
  delete window.location;
  window.location = { href, origin, protocol, host, hostname, port, pathname, search, hash, assign: jest.fn() };
});

test('lists products and marks sold pieces', async () => {
  render(<App />);
  expect(await screen.findByText('Blue bowl')).toBeInTheDocument();
  expect(screen.getByText('Tall vase')).toBeInTheDocument();
  expect(screen.getByText('Sold')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /add to cart/i })).toHaveLength(1);
});

test('checkout sends only product IDs and delivery, then redirects to Stripe', async () => {
  global.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ url: 'https://checkout.stripe.com/c/pay/cs_test_1', sessionId: 'cs_test_1' }),
  });
  render(<App />);
  userEvent.click(await screen.findByRole('button', { name: /add to cart/i }));
  expect(screen.getByText('In cart')).toBeInTheDocument();

  userEvent.click(screen.getByRole('button', { name: /cart \(1 items\)/i }));
  const cart = screen.getByRole('dialog', { name: /your cart/i });
  userEvent.click(within(cart).getByLabelText(/local pickup/i));
  expect(within(cart).getAllByText('$45')).toHaveLength(3); // item, subtotal, total (pickup is free)
  userEvent.click(within(cart).getByRole('button', { name: /continue to payment/i }));

  await screen.findByText(/starting checkout/i);
  expect(global.fetch).toHaveBeenCalledWith('https://functions.test/createCheckout', expect.objectContaining({ method: 'POST' }));
  const body = JSON.parse(global.fetch.mock.calls[0][1].body);
  expect(body).toEqual({ productIds: ['pot001'], delivery: 'pickup', address: null });
  await new Promise((r) => setTimeout(r, 0));
  expect(window.location.assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_1');
  expect(localStorage.getItem('potteryCheckoutSession')).toBe('cs_test_1');
});

test('shipping needs a contiguous-US address; Hawaii is not offered', async () => {
  render(<App />);
  userEvent.click(await screen.findByRole('button', { name: /add to cart/i }));
  userEvent.click(screen.getByRole('button', { name: /cart \(1 items\)/i }));
  const cart = screen.getByRole('dialog', { name: /your cart/i });
  const state = within(cart).getByLabelText('State');
  expect(within(state).queryByText('Hawaii')).toBeNull();
  expect(within(state).queryByText('Alaska')).toBeNull();
  expect(within(state).getByText('Texas')).toBeInTheDocument();
  expect(within(cart).getByText('$60')).toBeInTheDocument(); // $45 + $15 shipping
  userEvent.click(within(cart).getByRole('button', { name: /continue to payment/i }));
  expect(within(cart).getByRole('alert')).toHaveTextContent(/full name/i);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('an old cart format (whole product objects) still loads, and sold pieces are dropped', async () => {
  localStorage.setItem('potteryCart', JSON.stringify([{ id: 'pot001', price: 0.01 }, { id: 'pot002' }]));
  render(<App />);
  expect(await screen.findByText(/tall vase sold and was removed/i)).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('potteryCart'))).toEqual(['pot001']);
});

test('a piece held in another checkout stays in the cart; a sold one is removed', async () => {
  localStorage.setItem('potteryCart', JSON.stringify(['pot001']));
  global.fetch.mockResolvedValue({
    ok: false,
    status: 409,
    json: async () => ({ error: 'Some pieces were just reserved or sold', unavailable: ['pot001'], held: ['pot001'] }),
  });
  render(<App />);
  userEvent.click(await screen.findByRole('button', { name: /cart \(1 items\)/i }));
  const cart = screen.getByRole('dialog', { name: /your cart/i });
  userEvent.click(within(cart).getByLabelText(/local pickup/i));
  userEvent.click(within(cart).getByRole('button', { name: /continue to payment/i }));
  expect(await within(cart).findByRole('alert')).toHaveTextContent(/blue bowl is reserved in another open checkout/i);
  expect(JSON.parse(localStorage.getItem('potteryCart'))).toEqual(['pot001']);
  expect(window.location.assign).not.toHaveBeenCalled();
});
