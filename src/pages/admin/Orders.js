import React, { useEffect, useState } from 'react';
import { listOrders } from '../../admin/products';

const money = (cents) => (typeof cents === 'number' ? `$${(cents / 100).toFixed(2)}` : '—');
const when = (ts) => (ts && typeof ts.toDate === 'function' ? ts.toDate().toLocaleString() : '');

function Address({ shipping }) {
  if (!shipping || !shipping.address) return null;
  const a = shipping.address;
  return (
    <address className="not-italic text-sm text-stone-700">
      {shipping.name}<br />
      {a.line1}{a.line2 ? <>, {a.line2}</> : null}<br />
      {a.city}, {a.state} {a.postal_code}
    </address>
  );
}

export default function Orders() {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    listOrders()
      .then(setOrders)
      .catch((err) => { console.error(err); setError(`Could not load orders: ${err.message}`); });
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-display text-stone-800 mb-4">Orders</h1>
      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">{error}</p>}
      {orders === null && !error && <p className="text-stone-600">Loading…</p>}
      {orders && orders.length === 0 && <p className="text-stone-600">No orders yet.</p>}
      <ul className="space-y-3">
        {(orders || []).map((o) => (
          <li key={o.id} className="bg-white rounded-lg shadow-sm p-4">
            <div className="flex flex-wrap justify-between gap-2 mb-2">
              <span className="font-medium text-stone-800">
                {(o.items || []).map((i) => i.name).join(', ') || 'Order'}
                {!o.livemode && <span className="ml-2 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">TEST</span>}
              </span>
              <span className="text-stone-800">{money(o.totalCents)}</span>
            </div>
            {o.conflicts && o.conflicts.length > 0 && (
              <p className="text-sm text-red-700 mb-2" role="alert">
                Already sold to someone else: {o.conflicts.join(', ')}. Refund the buyer in Stripe.
              </p>
            )}
            <div className="grid sm:grid-cols-3 gap-3 text-sm text-stone-600">
              <div>
                <p>{when(o.createdAt)}</p>
                <p>{o.deliveryLabel || o.delivery}{o.shippingCents ? ` (${money(o.shippingCents)})` : ''}</p>
              </div>
              <div>
                <p className="text-stone-800">{o.customer?.name}</p>
                {o.customer?.email && <a className="underline" href={`mailto:${o.customer.email}`}>{o.customer.email}</a>}
                {o.customer?.phone && <p>{o.customer.phone}</p>}
              </div>
              <div>
                {o.delivery === 'pickup' ? <p>Local pickup: email the buyer to arrange a time.</p> : <Address shipping={o.shippingAddress} />}
                {o.paymentIntentId && (
                  <a
                    className="underline"
                    href={`https://dashboard.stripe.com/${o.livemode ? '' : 'test/'}payments/${encodeURIComponent(o.paymentIntentId)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View in Stripe
                  </a>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
