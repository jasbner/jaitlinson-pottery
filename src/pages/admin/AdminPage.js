// /admin: the shop owner's pages. Loaded on demand (see App.js), so shoppers never download it.
import React, { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useParams } from 'react-router-dom';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from '../../admin/firebase';
import { isAdminUser } from '../../admin/access';
import { useEmulators } from '../../firebase';
import { ADMIN_EMAIL } from '../../config';
import ProductList from './ProductList';
import ProductForm from './ProductForm';
import Orders from './Orders';

// A fresh form per piece, so state never carries over from one piece (or "new") to another.
function EditProduct() {
  const { id } = useParams();
  return <ProductForm key={id} />;
}

const navClass = ({ isActive }) =>
  `px-3 py-2 rounded-md text-sm ${isActive ? 'bg-stone-800 text-white' : 'text-stone-700 hover:bg-stone-100'}`;

// Emulator only: the Auth emulator accepts a made-up Google ID token, so local runs can sign in as
// any address without Google, pop-ups or redirects (which test browsers often block).
function emulatorGoogleCredential(email) {
  return GoogleAuthProvider.credential(
    JSON.stringify({ sub: `emulator-${email}`, email, email_verified: true, name: email.split('@')[0] })
  );
}

function SignIn({ error, onSignIn, busy }) {
  const [email, setEmail] = useState(ADMIN_EMAIL);
  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <div className="max-w-sm w-full bg-white rounded-lg shadow p-8 text-center">
        <h1 className="text-2xl font-display text-stone-800 mb-2">Shop admin</h1>
        <p className="text-sm text-stone-600 mb-6">Sign in with the shop's Google account.</p>
        {error && <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">{error}</p>}
        <button
          onClick={() => onSignIn()}
          disabled={busy}
          className="w-full bg-stone-800 text-white py-3 rounded-lg hover:bg-stone-700 transition disabled:opacity-50"
        >
          {busy ? 'Signing in…' : 'Sign in with Google'}
        </button>
        {useEmulators && (
          <form
            className="mt-6 pt-6 border-t text-left"
            onSubmit={(e) => { e.preventDefault(); onSignIn(email); }}
          >
            <label className="block text-xs text-stone-500 mb-1" htmlFor="emulator-email">
              Local emulators: sign in as any Google address
            </label>
            <div className="flex gap-2">
              <input id="emulator-email" className="flex-1 border rounded px-2 py-1 text-sm" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button type="submit" disabled={busy} className="text-sm border rounded px-3">Sign in as (emulator)</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function NotAuthorized({ user }) {
  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <div className="max-w-sm w-full bg-white rounded-lg shadow p-8 text-center">
        <h1 className="text-2xl font-display text-stone-800 mb-2">Not authorized</h1>
        <p className="text-sm text-stone-600 mb-6">
          {user.email || 'This account'} can't manage the shop. Sign in with {ADMIN_EMAIL}.
        </p>
        <button onClick={() => signOut(auth)} className="w-full border border-stone-300 py-3 rounded-lg hover:bg-stone-50">
          Sign out
        </button>
      </div>
    </div>
  );
}

const SIGN_IN_ERRORS = {
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
  'auth/unauthorized-domain': "This website address isn't allowed to sign in yet (Firebase Auth → authorized domains).",
  'auth/network-request-failed': 'Could not reach Google. Check your connection and try again.',
};

// The message to show for a failed sign-in, or null when the user just closed the window.
function signInErrorMessage(err) {
  if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return null;
  console.error(err);
  return SIGN_IN_ERRORS[err.code] || `Sign-in failed (${err.code || err.message}).`;
}

export default function AdminPage() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  // A pop-up rather than a redirect: redirect sign-in is unreliable when the sign-in domain
  // (firebaseapp.com) differs from the site's, because browsers partition storage.
  const signIn = async (emulatorEmail) => {
    setBusy(true);
    setError(null);
    try {
      if (useEmulators && emulatorEmail) await signInWithCredential(auth, emulatorGoogleCredential(emulatorEmail));
      else await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(signInErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (user === undefined) {
    return <div className="min-h-screen bg-stone-50 flex items-center justify-center text-stone-600">Loading…</div>;
  }
  if (!user) return <SignIn error={error} onSignIn={signIn} busy={busy} />;
  if (!isAdminUser(user)) return <NotAuthorized user={user} />;

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="bg-white shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center gap-2 justify-between">
          <nav className="flex items-center gap-1">
            <span className="font-display text-lg text-stone-800 mr-3">Shop admin</span>
            <NavLink to="/admin" end className={navClass}>Products</NavLink>
            <NavLink to="/admin/orders" className={navClass}>Orders</NavLink>
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <a href="/" className="text-stone-600 underline">View shop</a>
            <span className="text-stone-400 hidden sm:inline">{user.email}</span>
            <button onClick={() => signOut(auth)} className="text-stone-600 underline">Sign out</button>
          </div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-6">
        <Routes>
          <Route index element={<ProductList />} />
          <Route path="new" element={<ProductForm key="new" />} />
          <Route path="edit/:id" element={<EditProduct />} />
          <Route path="orders" element={<Orders />} />
          <Route path="*" element={<p className="text-stone-600">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
