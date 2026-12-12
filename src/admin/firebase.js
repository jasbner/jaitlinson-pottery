// Firebase Auth and Storage, used only by the admin pages. Kept out of src/firebase.js so the
// shop's bundle doesn't include them (the admin is loaded on demand at /admin).
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { app, useEmulators } from '../firebase';
import { ADMIN_EMAIL } from '../config';

export const auth = getAuth(app);
export const storage = getStorage(app);

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account', login_hint: ADMIN_EMAIL });
