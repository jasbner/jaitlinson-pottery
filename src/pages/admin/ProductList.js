import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { deleteProduct, listProducts, photosOf } from '../../admin/products';
import { deletePhotos } from '../../admin/photos';
import { formatPrice, isOnHold } from '../../lib/shop';

const toDate = (ts) => (ts && typeof ts.toDate === 'function' ? ts.toDate() : null);

export function productStatus(p, nowMs = Date.now()) {
  if (!p.available) {
    const sold = toDate(p.soldAt);
    return { label: p.orderId ? `Sold${sold ? ` ${sold.toLocaleDateString()}` : ''}` : 'Hidden', tone: 'text-stone-500' };
  }
  if (isOnHold(p, nowMs)) return { label: 'On hold (checkout open)', tone: 'text-amber-700' };
  return { label: 'For sale', tone: 'text-green-700' };
}

// Newest first; pieces from before the admin (no createdAt) last.
const byNewest = (a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0);

export default function ProductList() {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      setProducts((await listProducts()).sort(byNewest));
    } catch (err) {
      console.error(err);
      setError(`Could not load products: ${err.message}`);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const remove = async (p) => {
    const held = isOnHold(p)
      ? '\n\nSomeone is paying for this piece right now. If they finish, you will have to refund them.'
      : '';
    if (!window.confirm(`Delete "${p.name}" and its photos? This can't be undone. (Past orders keep their own record.)${held}`)) return;
    try {
      await deleteProduct(p.id);
      await deletePhotos(photosOf(p));
      setProducts((list) => list.filter((x) => x.id !== p.id));
    } catch (err) {
      console.error(err);
      setError(`Could not delete "${p.name}": ${err.message}`);
      load();
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-display text-stone-800">Products</h1>
        <Link to="/admin/new" className="bg-stone-800 text-white px-4 py-2 rounded-lg hover:bg-stone-700 flex items-center gap-2">
          <Plus className="w-4 h-4" /> Add a piece
        </Link>
      </div>
      {error && <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">{error}</p>}
      {products === null && !error && <p className="text-stone-600">Loading…</p>}
      {products && products.length === 0 && <p className="text-stone-600">No products yet. Add your first piece.</p>}
      {products && products.length > 0 && (
        <ul className="bg-white rounded-lg shadow-sm divide-y">
          {products.map((p) => {
            const photo = photosOf(p)[0];
            const status = productStatus(p);
            return (
              <li key={p.id} className="flex items-center gap-4 p-3">
                {photo ? (
                  <img src={photo.url} alt="" className="w-16 h-16 object-cover rounded" />
                ) : (
                  <div className="w-16 h-16 rounded bg-stone-100" aria-hidden="true" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-stone-800 truncate">{p.name || '(no name)'}</p>
                  <p className="text-sm text-stone-600">
                    {formatPrice(p.price)} · <span className={status.tone}>{status.label}</span>
                  </p>
                </div>
                <Link to={`/admin/edit/${p.id}`} className="text-sm underline text-stone-700">Edit</Link>
                <button onClick={() => remove(p)} className="text-sm underline text-red-700" aria-label={`Delete ${p.name}`}>
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
