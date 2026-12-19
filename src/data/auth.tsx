import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { auth, db } from '../firebase';

export type Role = 'admin' | 'reseller' | 'customer';

interface AuthState {
  user: User | null;
  /** Un visiteur non connecté est un particulier. */
  role: Role;
  name: string;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function loadProfile(user: User, name?: string): Promise<{ role: Role; name: string }> {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data();
    const role: Role = data.role === 'admin' || data.role === 'reseller' ? data.role : 'customer';
    return { role, name: typeof data.name === 'string' ? data.name : '' };
  }
  // Premier passage : le compte naît simple client, l'admin lui donne ensuite un rôle.
  const profile = { email: user.email ?? '', name: name ?? '', role: 'customer' as const };
  await setDoc(ref, profile);
  return profile;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<{ role: Role; name: string }>({ role: 'customer', name: '' });
  const [loading, setLoading] = useState(true);
  const pendingName = useRef<string | undefined>(undefined);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (next) => {
        setUser(next);
        if (!next) {
          setProfile({ role: 'customer', name: '' });
          setLoading(false);
          return;
        }
        try {
          setProfile(await loadProfile(next, pendingName.current));
        } catch {
          setProfile({ role: 'customer', name: '' });
        }
        setLoading(false);
      }),
    [],
  );

  const value = useMemo<AuthState>(
    () => ({
      user,
      role: profile.role,
      name: profile.name,
      loading,
      async signIn(email, password) {
        await signInWithEmailAndPassword(auth, email, password);
      },
      async signUp(email, password, name) {
        pendingName.current = name;
        await createUserWithEmailAndPassword(auth, email, password);
      },
      async signOut() {
        await firebaseSignOut(auth);
      },
    }),
    [user, profile, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth doit être appelé sous AuthProvider');
  return value;
}
