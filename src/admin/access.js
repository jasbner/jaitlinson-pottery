import { ADMIN_EMAIL } from '../config';

// Mirrors isAdmin() in firestore.rules / storage.rules. Only decides what the admin page shows;
// the rules are what stop anyone else from changing data.
export function isAdminUser(user) {
  return Boolean(
    user &&
      user.email === ADMIN_EMAIL &&
      user.emailVerified &&
      user.providerData.some((p) => p.providerId === 'google.com')
  );
}
