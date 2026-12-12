import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import {
  getProduct, newProductRef, photosOf, productProblem, productRef, saveProduct,
} from '../../admin/products';
import { MAX_PHOTOS, deletePhotos, resizePhoto, uploadPhoto } from '../../admin/photos';
import { isOnHold } from '../../lib/shop';

const inputClass =
  'w-full border border-stone-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-stone-400';

let nextKey = 0;
const key = () => `photo-${nextKey++}`;

// Photos in the form: saved ones are {key, url, path}; new ones also carry {blob} until uploaded.
export default function ProductForm() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();

  const [loading, setLoading] = useState(!isNew);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [available, setAvailable] = useState(true);
  const [photos, setPhotos] = useState([]);
  const [removed, setRemoved] = useState([]); // saved photos to delete from Storage after saving
  const [loadedOrderId, setLoadedOrderId] = useState(null);
  const [heldNow, setHeldNow] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const docRef = useRef(isNew ? newProductRef() : productRef(id));
  const previews = useRef([]);

  useEffect(() => {
    if (isNew) return;
    let cancelled = false;
    getProduct(id)
      .then((p) => {
        if (cancelled) return;
        if (!p) { setError('This piece no longer exists.'); return; }
        setName(p.name || '');
        setDescription(p.description || '');
        setPrice(typeof p.price === 'number' ? String(p.price) : '');
        setAvailable(p.available === true);
        setLoadedOrderId(p.orderId || null);
        setHeldNow(p.available === true && isOnHold(p));
        setPhotos(photosOf(p).map((ph) => ({ ...ph, key: key() })));
      })
      .catch((err) => !cancelled && setError(`Could not load this piece: ${err.message}`))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [id, isNew]);

  // Free the in-memory previews of photos chosen but not yet uploaded.
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) {
      setError(`A piece can have at most ${MAX_PHOTOS} photos.`);
      if (room <= 0) return;
    } else {
      setError(null);
    }
    setPreparing(true);
    const added = [];
    for (const file of files.slice(0, Math.max(room, 0))) {
      try {
        const blob = await resizePhoto(file);
        const url = URL.createObjectURL(blob);
        previews.current.push(url);
        added.push({ key: key(), url, path: null, blob });
      } catch (err) {
        setError(err.message);
      }
    }
    setPhotos((list) => [...list, ...added]);
    setPreparing(false);
  };

  const removePhoto = (k) => {
    const photo = photos.find((p) => p.key === k);
    if (photo && photo.path && !photo.blob) setRemoved((r) => [...r, photo]);
    setPhotos((list) => list.filter((p) => p.key !== k));
  };

  const move = (index, delta) => {
    setPhotos((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    const problem = productProblem({ name, price, description });
    if (problem) { setError(problem); return; }
    if (!photos.length && !window.confirm('Save without a photo?')) return;

    setSaving(true);
    setError(null);
    const uploaded = [];
    try {
      const images = [];
      for (const photo of photos) {
        if (photo.blob) {
          const saved = await uploadPhoto(docRef.current.id, photo.blob);
          uploaded.push(saved);
          images.push(saved);
        } else {
          images.push({ url: photo.url, path: photo.path });
        }
      }
      await saveProduct(docRef.current, { name, description, price, available, images }, { isNew, loadedOrderId });
      await deletePhotos(removed).catch((err) => console.warn('Could not delete old photos:', err));
      navigate('/admin');
    } catch (err) {
      console.error(err);
      await deletePhotos(uploaded).catch(() => {});
      setError(err.message || 'Could not save. Please try again.');
      setSaving(false);
    }
  };

  if (loading) return <p className="text-stone-600">Loading…</p>;

  return (
    <form onSubmit={submit} className="bg-white rounded-lg shadow-sm p-6 space-y-5 max-w-2xl" noValidate>
      <h1 className="text-2xl font-display text-stone-800">{isNew ? 'Add a piece' : 'Edit piece'}</h1>

      <label className="block text-sm text-stone-700">
        <span className="block mb-1">Name</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} disabled={saving} />
      </label>

      <label className="block text-sm text-stone-700">
        <span className="block mb-1">Description</span>
        <textarea className={inputClass} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} disabled={saving} />
      </label>

      <label className="block text-sm text-stone-700 max-w-xs">
        <span className="block mb-1">Price (US dollars)</span>
        <input className={inputClass} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="45" disabled={saving} />
      </label>

      <label className="flex items-center gap-2 text-sm text-stone-700">
        <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} disabled={saving} />
        For sale (shown with an Add to Cart button)
        {loadedOrderId && !available && <span className="text-stone-500">: sold; tick to put it back on sale</span>}
      </label>
      {heldNow && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">
          Someone is paying for this piece right now. If you take it off sale and they finish paying, you'll need to refund them.
        </p>
      )}

      <fieldset>
        <legend className="text-sm text-stone-700 mb-2">Photos (the first one is the main photo)</legend>
        {photos.length > 0 && (
          <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3">
            {photos.map((p, i) => (
              <li key={p.key} className="relative border rounded overflow-hidden">
                <img src={p.url} alt={i === 0 ? `${name || "Piece"}, main` : `${name || "Piece"}, view ${i + 1}`} className="w-full aspect-square object-cover" />
                {i === 0 && <span className="absolute top-1 left-1 text-xs bg-stone-800 text-white px-1.5 py-0.5 rounded">Main</span>}
                <div className="flex justify-between bg-white/90 p-1">
                  <div className="flex gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0 || saving} aria-label={`Move photo ${i + 1} earlier`} className="p-1 disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === photos.length - 1 || saving} aria-label={`Move photo ${i + 1} later`} className="p-1 disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                  </div>
                  <button type="button" onClick={() => removePhoto(p.key)} disabled={saving} aria-label={`Remove photo ${i + 1}`} className="p-1 text-red-700"><X className="w-4 h-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {photos.length < MAX_PHOTOS && (
          <label className="inline-block text-sm border border-stone-300 rounded-md px-3 py-2 cursor-pointer hover:bg-stone-50">
            {preparing ? 'Preparing photos…' : 'Add photos'}
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={preparing || saving}
              onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
            />
          </label>
        )}
        <p className="text-xs text-stone-500 mt-1">Photos are resized to 2000 px and saved as JPEG; location data is removed.</p>
      </fieldset>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3" role="alert">{error}</p>}

      <div className="flex gap-3">
        <button type="submit" disabled={saving || preparing} className="bg-stone-800 text-white px-5 py-2 rounded-lg hover:bg-stone-700 disabled:opacity-50">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <Link to="/admin" className="px-5 py-2 rounded-lg border border-stone-300 hover:bg-stone-50">Cancel</Link>
      </div>
    </form>
  );
}
