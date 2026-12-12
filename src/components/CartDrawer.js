import React, { useState } from 'react';
import { X } from 'lucide-react';
import { DELIVERY, SHIPPABLE_STATES } from '../config';
import { formatPrice, isOnHold, productImages } from '../lib/shop';

const EMPTY_ADDRESS = { name: '', line1: '', line2: '', city: '', state: '', postalCode: '' };

// Mirrors the server's checks (functions/validate.js) so mistakes show before leaving the page.
function addressProblem(a) {
  if (!a.name.trim()) return 'Enter your full name.';
  if (!a.line1.trim()) return 'Enter your street address.';
  if (!a.city.trim()) return 'Enter your city.';
  if (!SHIPPABLE_STATES.some(([code]) => code === a.state)) return 'Choose a state.';
  if (!/^\d{5}(-\d{4})?$/.test(a.postalCode.trim())) return 'Enter a 5-digit ZIP code.';
  return null;
}

const inputClass =
  'w-full border border-stone-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400';

function Field({ label, children }) {
  return (
    <label className="block text-sm text-stone-700">
      <span className="block mb-1">{label}</span>
      {children}
    </label>
  );
}

function AddressForm({ address, onChange, disabled }) {
  const set = (key) => (e) => onChange({ ...address, [key]: e.target.value });
  return (
    <div className="space-y-3 mt-3">
      <Field label="Full name">
        <input className={inputClass} value={address.name} onChange={set('name')} autoComplete="name" required maxLength={100} disabled={disabled} />
      </Field>
      <Field label="Street address">
        <input className={inputClass} value={address.line1} onChange={set('line1')} autoComplete="address-line1" required maxLength={200} disabled={disabled} />
      </Field>
      <Field label="Apt, suite, etc. (optional)">
        <input className={inputClass} value={address.line2} onChange={set('line2')} autoComplete="address-line2" maxLength={200} disabled={disabled} />
      </Field>
      <Field label="City">
        <input className={inputClass} value={address.city} onChange={set('city')} autoComplete="address-level2" required maxLength={100} disabled={disabled} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="State">
          <select className={inputClass} value={address.state} onChange={set('state')} autoComplete="address-level1" required disabled={disabled}>
            <option value="">Select…</option>
            {SHIPPABLE_STATES.map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </Field>
        <Field label="ZIP code">
          <input className={inputClass} value={address.postalCode} onChange={set('postalCode')} autoComplete="postal-code" inputMode="numeric" pattern="\d{5}(-\d{4})?" required maxLength={10} disabled={disabled} />
        </Field>
      </div>
      <p className="text-xs text-stone-500">
        We ship within the contiguous US only (no Hawaii, Alaska, territories or APO/FPO). Local pickup is always available.
      </p>
    </div>
  );
}

export default function CartDrawer({ items, onRemove, onClose, onCheckout, busy, error }) {
  const [delivery, setDelivery] = useState('ship');
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [formError, setFormError] = useState(null);

  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  const shipping = DELIVERY[delivery].amount;

  const submit = (e) => {
    e.preventDefault();
    const problem = delivery === 'ship' ? addressProblem(address) : null;
    setFormError(problem);
    if (problem) return;
    onCheckout({ delivery, address: delivery === 'ship' ? address : null });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-30 z-20" onClick={onClose}>
      <div
        className="absolute right-0 top-0 h-full w-full max-w-sm bg-white shadow-xl p-6 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Your cart"
      >
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-display text-stone-800">Your Cart</h2>
          <button onClick={onClose} aria-label="Close cart">
            <X className="w-6 h-6 text-stone-600" />
          </button>
        </div>

        {items.length === 0 ? (
          <p className="text-stone-500">Your cart is empty</p>
        ) : (
          <form onSubmit={submit} noValidate>
            <div className="space-y-4 mb-6">
              {items.map((item) => (
                <div key={item.id} className="flex items-center gap-3 pb-4 border-b">
                  {productImages(item)[0] ? (
                    <img src={productImages(item)[0]} alt={item.name} className="w-16 h-16 object-cover rounded" />
                  ) : (
                    <div className="w-16 h-16 rounded bg-stone-100" aria-hidden="true" />
                  )}
                  <div className="flex-1">
                    <h3 className="text-sm font-medium text-stone-800">{item.name}</h3>
                    <p className="text-stone-600">{formatPrice(item.price)}</p>
                    {isOnHold(item) && <p className="text-xs text-amber-700">Reserved in an open checkout</p>}
                  </div>
                  <button type="button" onClick={() => onRemove(item.id)} className="text-stone-400 hover:text-stone-600" aria-label={`Remove ${item.name}`}>
                    <X className="w-5 h-5" />
                  </button>
                </div>
              ))}
            </div>

            <fieldset className="mb-6" disabled={busy}>
              <legend className="text-sm font-medium text-stone-800 mb-2">Delivery</legend>
              {Object.entries(DELIVERY).map(([key, option]) => (
                <label key={key} className="flex items-start gap-2 mb-2 cursor-pointer">
                  <input type="radio" name="delivery" value={key} checked={delivery === key} onChange={() => { setDelivery(key); setFormError(null); }} className="mt-1" />
                  <span className="text-sm">
                    <span className="text-stone-800">{option.label}: {option.amount ? formatPrice(option.amount) : 'free'}</span>
                    <span className="block text-stone-500">{option.detail}</span>
                  </span>
                </label>
              ))}
              {delivery === 'ship' && <AddressForm address={address} onChange={setAddress} disabled={busy} />}
            </fieldset>

            <div className="border-t pt-4 mb-4 space-y-1 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>{formatPrice(subtotal)}</span></div>
              <div className="flex justify-between"><span>{DELIVERY[delivery].label}</span><span>{shipping ? formatPrice(shipping) : 'Free'}</span></div>
              <div className="flex justify-between text-lg font-medium pt-1"><span>Total</span><span>{formatPrice(subtotal + shipping)}</span></div>
            </div>

            {(formError || error) && (
              <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">{formError || error}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full bg-stone-800 text-white py-3 rounded-lg hover:bg-stone-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy ? 'Starting checkout…' : 'Continue to payment'}
            </button>
            <p className="text-xs text-stone-500 mt-2 text-center">Payment is handled securely by Stripe.</p>
          </form>
        )}
      </div>
    </div>
  );
}
