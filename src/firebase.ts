import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const env = import.meta.env;
const useEmulators = env.VITE_USE_EMULATORS === '1';

// Sur les émulateurs, toujours le projet de démonstration : un essai en local ne
// doit jamais dépendre du vrai projet, même quand sa configuration est renseignée.
const app = initializeApp(
  useEmulators
    ? { apiKey: 'demo-key', projectId: 'demo-perfumestore' }
    : {
        apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || undefined,
        projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-perfumestore',
        appId: env.VITE_FIREBASE_APP_ID || undefined,
      },
);

export const auth = getAuth(app);
export const db = getFirestore(app);

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
