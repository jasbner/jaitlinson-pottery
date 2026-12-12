// Product photos: shrink in the browser, upload to Storage under products/{productId}/, delete.
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase';

export const MAX_PHOTOS = 12; // also enforced in firestore.rules
const MAX_EDGE = 2000; // px, longest side
const JPEG_QUALITY = 0.85;

// Re-encodes a photo as a JPEG of at most MAX_EDGE px on its longest side. Re-encoding also
// strips camera metadata such as GPS location. Throws a readable error for files the
// browser can't decode (e.g. HEIC on desktop Chrome).
export async function resizePhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`Couldn't read "${file.name}". Save it as a JPEG or PNG and try again.`);
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // transparent PNG areas become white rather than black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error(`Couldn't process "${file.name}".`);
  return blob;
}

const randomId = () => Math.random().toString(36).slice(2, 10);

// Uploads a resized photo and returns { url, path } as stored in the product's `images`.
export async function uploadPhoto(productId, blob) {
  const path = `products/${productId}/${Date.now()}-${randomId()}.jpg`;
  const fileRef = ref(storage, path);
  await uploadBytes(fileRef, blob, {
    contentType: 'image/jpeg',
    cacheControl: 'public, max-age=31536000, immutable', // each upload gets a new name
  });
  return { url: await getDownloadURL(fileRef), path };
}

// Deletes uploaded photos. Photos from before the admin existed have no `path` and are left
// in Storage; a missing file is not an error.
export async function deletePhotos(images) {
  await Promise.all(
    images
      .filter((img) => img && img.path)
      .map((img) =>
        deleteObject(ref(storage, img.path)).catch((err) => {
          if (err.code !== 'storage/object-not-found') throw err;
        })
      )
  );
}
