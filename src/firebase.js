// Firebase setup shared by the whole app (modular SDK from the `firebase` npm package).
//
// With REACT_APP_USE_EMULATORS=true in .env.local, the app talks to the local
// Firebase Emulator Suite (`npm run emulators`) under the offline project
// "demo-pottery", so local runs can never read or write live data.
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';

export const useEmulators = process.env.REACT_APP_USE_EMULATORS === 'true';

const DEMO_PROJECT_ID = 'demo-pottery';

export const firebaseConfig = useEmulators
  ? {
      apiKey: 'demo-api-key',
      authDomain: `${DEMO_PROJECT_ID}.firebaseapp.com`,
      projectId: DEMO_PROJECT_ID,
      storageBucket: `${DEMO_PROJECT_ID}.appspot.com`,
      appId: 'demo-app-id',
    }
  : {
      apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
      authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
      storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.REACT_APP_FIREBASE_APP_ID,
      measurementId: process.env.REACT_APP_FIREBASE_MEASUREMENT_ID,
    };

// CRA inlines REACT_APP_* at build time. Without them (no .env.local, or a Cloudflare
// environment with no variables) Firestore would quietly retry against project
// "undefined" forever, so callers check this and show an error instead.
export const missingConfig = !firebaseConfig.projectId;

export const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
if (useEmulators) {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

// Base URL of the HTTPS Cloud Functions (checkout, etc.).
export const functionsBaseUrl = useEmulators
  ? `http://127.0.0.1:5001/${DEMO_PROJECT_ID}/us-central1`
  : `https://us-central1-${firebaseConfig.projectId}.cloudfunctions.net`;
