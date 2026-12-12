import React, { useCallback, useEffect, useState } from 'react';
import { ShoppingCart, Plus, Check } from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db, missingConfig } from '../firebase';
import CartDrawer from '../components/CartDrawer';
import {
  clearPendingSession,
  formatPrice,
  getPendingSession,
  isOnHold,
  loadCart,
  productImages,
  releaseCheckout,
  saveCart,
  setPendingSession,
  startCheckout,
} from '../lib/shop';

const NO_ITEMS = 'No pottery items found in database';

const fetchPotteryFromFirebase = async () => {
  if (missingConfig) {
    console.error('This build has no Firebase settings (REACT_APP_FIREBASE_* were not set at build time).');
    throw new Error(process.env.NODE_ENV === 'development'
      ? 'This build has no Firebase settings (REACT_APP_FIREBASE_*), so products cannot load.'
      : 'The shop is temporarily unavailable. Please try again later.');
  }
  const snapshot = await getDocs(collection(db, 'pottery-image'));
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
};

const millis = (ts) => (ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0);

// Pieces for sale first, then sold ones; newest first within each group.
const shopOrder = (a, b) =>
  Number(Boolean(b.available)) - Number(Boolean(a.available)) || millis(b.createdAt) - millis(a.createdAt);

const listNames = (names) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

export default function Home() {
  const [pottery, setPottery] = useState([]);
  const [cartIds, setCartIds] = useState(loadCart);
  const [loading, setLoading] = useState(true);
  const [showCart, setShowCart] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);

  useEffect(() => saveCart(cartIds), [cartIds]);

  const loadPottery = useCallback(async () => {
    try {
      const items = await fetchPotteryFromFirebase();
      if (items.length === 0) {
        setError(NO_ITEMS);
      } else {
        setPottery(items);
        setError(null);
      }
      return items;
    } catch (err) {
      setError(err.message);
      console.error('Load error:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPottery();
  }, [loadPottery]);

  // Drop pieces from the cart that have sold or been removed since they were added.
  useEffect(() => {
    if (!pottery.length) return;
    setCartIds((ids) => {
      const gone = ids.filter((id) => !pottery.some((p) => p.id === id && p.available));
      if (!gone.length) return ids;
      const names = gone.map((id) => pottery.find((p) => p.id === id)?.name).filter(Boolean);
      setNotice(names.length
        ? `${listNames(names)} sold and ${names.length === 1 ? 'was' : 'were'} removed from your cart.`
        : 'A piece in your cart is no longer available and was removed.');
      return ids.filter((id) => !gone.includes(id));
    });
  }, [pottery]);

  // Coming back from Stripe with the browser's Back button can restore this page from cache.
  useEffect(() => {
    const onPageShow = (e) => { if (e.persisted) setCheckoutBusy(false); };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const addToCart = (item) => {
    setCartIds((ids) => (ids.includes(item.id) ? ids : [...ids, item.id]));
  };

  const removeFromCart = (itemId) => {
    setCartIds((ids) => ids.filter((id) => id !== itemId));
  };

  const handleCheckout = async ({ delivery, address }) => {
    if (!cartIds.length) return;
    setCheckoutBusy(true);
    setCheckoutError(null);
    const attempt = () => startCheckout({ productIds: cartIds, delivery, address });
    try {
      let result;
      try {
        result = await attempt();
      } catch (err) {
        // Our own earlier, abandoned checkout may still be holding these pieces
        // (e.g. the shopper used Back from Stripe). Release it and try once more.
        const pending = getPendingSession();
        if (err.status !== 409 || !pending) throw err;
        await releaseCheckout(pending).catch(() => {});
        clearPendingSession();
        result = await attempt();
      }
      setPendingSession(result.sessionId);
      window.location.assign(result.url);
    } catch (err) {
      if (err.status === 409 && err.unavailable?.length) {
        const nameOf = (id) => pottery.find((p) => p.id === id)?.name || 'A piece';
        const held = err.unavailable.filter((id) => err.held.includes(id));
        const gone = err.unavailable.filter((id) => !err.held.includes(id));
        const messages = [];
        if (gone.length) {
          messages.push(`${listNames(gone.map(nameOf))} just sold and ${gone.length === 1 ? 'was' : 'were'} removed from your cart.`);
          setCartIds((ids) => ids.filter((id) => !gone.includes(id)));
        }
        if (held.length) {
          messages.push(`${listNames(held.map(nameOf))} ${held.length === 1 ? 'is' : 'are'} reserved in another open checkout right now (maybe yours, in another tab). Try again in a few minutes, or remove ${held.length === 1 ? 'it' : 'them'} to check out without.`);
        }
        setCheckoutError(messages.join(' '));
        loadPottery();
      } else {
        setCheckoutError(err.message);
      }
      setCheckoutBusy(false);
    }
  };

  const cartItems = cartIds.map((id) => pottery.find((p) => p.id === id)).filter(Boolean);

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <div className="text-stone-600">Loading pottery...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="bg-white shadow-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="flex items-center gap-3 whitespace-nowrap font-display text-base font-medium uppercase tracking-[0.3em] text-ink max-[359px]:gap-2 max-[359px]:text-sm max-[359px]:tracking-[0.15em]">
            <img src="/logo-mark.png" alt="" width="32" height="32" className="w-8 h-8" />
            Jaitlinson Pottery
          </h1>
          <button
            onClick={() => setShowCart(!showCart)}
            className="relative p-2 hover:bg-stone-100 rounded-lg transition"
            aria-label={`Cart (${cartItems.length} items)`}
          >
            <ShoppingCart className="w-6 h-6 text-stone-700" />
            {cartItems.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-stone-800 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center">
                {cartItems.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {showCart && (
        <CartDrawer
          items={cartItems}
          onRemove={removeFromCart}
          onClose={() => setShowCart(false)}
          onCheckout={handleCheckout}
          busy={checkoutBusy}
          error={checkoutError}
        />
      )}

      <main className="max-w-7xl mx-auto px-4 py-8">
        {notice && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-8 text-sm text-amber-900 flex justify-between gap-4">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="underline">Dismiss</button>
          </div>
        )}

        {error && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 mb-8">
            <h3 className="font-medium text-yellow-900 mb-2">⚠️ {error}</h3>
            {error === NO_ITEMS && (
              <p className="text-sm text-yellow-800">
                Make sure you've added pottery items to your "pottery-image" collection in Firestore.
              </p>
            )}
          </div>
        )}

        {pottery.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[...pottery].sort(shopOrder).map((item) => {
              const inCart = cartIds.includes(item.id);
              const onHold = item.available && !inCart && isOnHold(item);
              const [photo, secondPhoto] = productImages(item);
              return (
                <div key={item.id} className="group bg-white rounded-lg shadow-sm overflow-hidden hover:shadow-md transition">
                  <div className="relative aspect-square overflow-hidden bg-stone-100">
                    {photo && (
                      <img
                        src={photo}
                        alt={item.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    )}
                    {secondPhoto && (
                      <img
                        src={secondPhoto}
                        alt=""
                        loading="lazy"
                        className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 group-hover:scale-105 transition duration-300"
                      />
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="font-display text-lg font-medium text-ink mb-1">{item.name}</h3>
                    <p className="text-sm text-stone-600 mb-3">{item.description}</p>
                    <div className="flex justify-between items-center">
                      <span className="text-xl font-medium text-stone-800">{formatPrice(item.price)}</span>
                      {!item.available ? (
                        <span className="text-stone-400 text-sm">Sold</span>
                      ) : inCart ? (
                        <span className="text-stone-600 text-sm flex items-center gap-1"><Check className="w-4 h-4" />In cart</span>
                      ) : onHold ? (
                        <span className="text-amber-700 text-sm" title="Someone is checking out with this piece">On hold</span>
                      ) : (
                        <button
                          onClick={() => addToCart(item)}
                          className="bg-stone-800 text-white px-4 py-2 rounded-lg hover:bg-stone-700 transition flex items-center gap-2"
                        >
                          <Plus className="w-4 h-4" />
                          Add to Cart
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : !error && (
          <div className="text-center py-12 text-stone-500">
            <p>No pottery items to display yet.</p>
          </div>
        )}
      </main>
    </div>
  );
}
