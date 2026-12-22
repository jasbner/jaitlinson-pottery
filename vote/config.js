// Bucket vote's Firebase settings. The live values are the same public web config as the
// shop's (.env) — not secrets; the security rules in firestore.rules protect the data.
//
// On localhost the page uses the Firebase emulators (npm run emulators) under the offline
// project "demo-pottery", so a local run can never touch live votes. Add ?live to the URL
// to point a local run at the live project instead.

// Same address as firestore.rules isAdmin(). The rules are what enforce it; this only
// decides which controls the page shows.
export const ADMIN_EMAIL = 'jasbner@gmail.com';

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const useEmulators = local && !new URLSearchParams(location.search).has('live');

export const firebaseConfig = useEmulators
  ? { apiKey: 'demo-api-key', authDomain: 'demo-pottery.firebaseapp.com', projectId: 'demo-pottery', appId: 'demo-app-id' }
  : {
      apiKey: 'AIzaSyBvDeisGU4WnT6WBp6JiTRm3hl_n6_p8pg',
      authDomain: 'jaitlinson-pottery.firebaseapp.com',
      projectId: 'jaitlinson-pottery',
      messagingSenderId: '200425626850',
      appId: '1:200425626850:web:4636120373e6c1a38092bb',
    };

// Firebase JS SDK, loaded from Google's CDN (no build step). Match the shop's version.
export const SDK = 'https://www.gstatic.com/firebasejs/12.7.0';
