import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { roleFrom, type Invite, type Role } from '@shared/roles';
import { auth, db } from '../firebase';
import { findInvite } from './invites';

export type { Role };

/** Levée quand un code d'invitation n'existe pas, ne sert plus, ou n'apporte rien à ce compte. */
export class InviteError extends Error {
  constructor(readonly code: 'invite/invalid' | 'invite/same-role' | 'invite/not-needed') {
    super(code);
  }
}

interface Profile {
  role: Role;
  name: string;
}

interface AuthState {
  user: User | null;
  /** Un visiteur non connecté est un client retail. */
  role: Role;
  name: string;
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  /** Avec un code d'invitation valide, le compte naît revendeur ou grossiste ; sans code, retail. */
  signUp(email: string, password: string, name: string, inviteCode?: string): Promise<void>;
  /** Un compte déjà créé saisit son code d'invitation. Rend le statut obtenu. */
  redeemInvite(inviteCode: string): Promise<Role>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
const RETAIL: Profile = { role: 'customer', name: '' };

interface Pending {
  name: string;
  invite: Invite | null;
}

async function loadProfile(user: User, pending?: Pending): Promise<Profile> {
  const ref = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data();
    return { role: roleFrom(data.role), name: typeof data.name === 'string' ? data.name : '' };
  }
  // Premier passage : la fiche du compte est créée, avec le statut que donne le code d'invitation.
  const base = { email: user.email ?? '', name: pending?.name ?? '' };
  if (pending?.invite) {
    try {
      await setDoc(ref, { ...base, role: pending.invite.role, invite: pending.invite.code });
      return { role: pending.invite.role, name: base.name };
    } catch {
      // Le code vient d'être désactivé : le compte naît retail, le code pourra être ressaisi.
    }
  }
  await setDoc(ref, { ...base, role: 'customer' });
  return { role: 'customer', name: base.name };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile>(RETAIL);
  const [loading, setLoading] = useState(true);
  const pending = useRef<Pending | undefined>(undefined);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (next) => {
        setUser(next);
        if (!next) {
          setProfile(RETAIL);
          setLoading(false);
          return;
        }
        // Le statut du compte n'est connu qu'une fois sa fiche lue : d'ici là, les pages attendent.
        setLoading(true);
        try {
          setProfile(await loadProfile(next, pending.current));
        } catch {
          setProfile(RETAIL);
        }
        pending.current = undefined;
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
      async signUp(email, password, name, inviteCode) {
        // Le code est vérifié avant de créer le compte : un code faux ne laisse pas de compte derrière lui.
        let invite: Invite | null = null;
        if (inviteCode?.trim()) {
          invite = await findInvite(inviteCode);
          if (!invite) throw new InviteError('invite/invalid');
        }
        pending.current = { name, invite };
        try {
          await createUserWithEmailAndPassword(auth, email, password);
        } catch (error) {
          pending.current = undefined;
          throw error;
        }
      },
      async redeemInvite(inviteCode) {
        if (!user) throw new InviteError('invite/invalid');
        if (profile.role === 'admin' || profile.role === 'wholesaler') throw new InviteError('invite/not-needed');
        const invite = await findInvite(inviteCode);
        if (!invite) throw new InviteError('invite/invalid');
        if (invite.role === profile.role) throw new InviteError('invite/same-role');
        try {
          await updateDoc(doc(db, 'users', user.uid), { role: invite.role, invite: invite.code });
        } catch (error) {
          // Refus de la base : le code a été désactivé entre-temps. Toute autre erreur remonte telle quelle.
          if ((error as { code?: string }).code === 'permission-denied') throw new InviteError('invite/invalid');
          throw error;
        }
        setProfile((current) => ({ ...current, role: invite.role }));
        return invite.role;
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
