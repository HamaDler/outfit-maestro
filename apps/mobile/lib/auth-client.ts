import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { apiUrl } from './config';

/**
 * Talks to Better Auth on the API (/api/auth/*): signUp.email, signIn.email,
 * signOut, and the useSession() hook.
 *
 * Browsers store cookies automatically; React Native doesn't reliably. The
 * expoClient plugin takes over: it saves the session cookie the server sends
 * into SecureStore (the phone's encrypted keychain/keystore, not plain
 * AsyncStorage), and getCookie() reads it back for our own API calls.
 */
export const authClient = createAuthClient({
  // A full path, so the client uses it as is instead of appending /api/auth.
  baseURL: apiUrl('/auth'),
  plugins: [
    expoClient({
      scheme: 'wardrobe', // app.json "scheme"; sent so the server can check the origin
      storagePrefix: 'wardrobe',
      storage: SecureStore,
    }),
  ],
});
