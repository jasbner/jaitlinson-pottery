import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Success from './pages/Success';
import Cancel from './pages/Cancel';

// The admin pages (and Firebase Auth/Storage) load only when someone opens /admin.
const AdminPage = lazy(() => import('./pages/admin/AdminPage'));
const loading = <div className="min-h-screen bg-stone-50 flex items-center justify-center text-stone-600">Loading…</div>;

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/success" element={<Success />} />
        <Route path="/cancel" element={<Cancel />} />
        <Route path="/admin/*" element={<Suspense fallback={loading}><AdminPage /></Suspense>} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;