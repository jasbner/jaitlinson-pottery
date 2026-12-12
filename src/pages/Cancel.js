import React, { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { XCircle, Home } from 'lucide-react';
import { CONTACT_EMAIL } from '../config';
import { clearPendingSession, releaseCheckout } from '../lib/shop';

export default function Cancel() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');

  useEffect(() => {
    // Release the pieces held for this checkout right away, instead of when it expires.
    if (!sessionId) return;
    // Keep the pending ID if this fails, so the next checkout attempt can release it.
    releaseCheckout(sessionId)
      .then(clearPendingSession)
      .catch((err) => console.warn('Could not release checkout:', err.message));
  }, [sessionId]);

  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-8 text-center">
        <div className="flex justify-center mb-6">
          <XCircle className="w-20 h-20 text-amber-600" />
        </div>

        <h1 className="text-3xl font-display text-stone-800 mb-4">
          Checkout Cancelled
        </h1>

        <p className="text-stone-600 mb-6">
          No worries! You weren't charged, and your pieces are still in your cart for when you're ready.
        </p>

        <div className="space-y-3">
          <button
            onClick={() => navigate('/')}
            className="w-full bg-stone-800 text-white py-3 rounded-lg hover:bg-stone-700 transition flex items-center justify-center gap-2"
          >
            <Home className="w-5 h-5" />
            Return to Gallery
          </button>
        </div>

        <p className="text-sm text-stone-500 mt-6">
          Need help? Email{' '}
          <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </div>
    </div>
  );
}
