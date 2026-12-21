/** Codes d'invitation : lecture d'un code connu par tous, gestion par l'admin. */
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  INVITES_COLLECTION,
  inviteFromDoc,
  newInviteCode,
  normalizeInviteCode,
  type Invite,
  type InviteRole,
} from '@shared/roles';
import { db } from '../firebase';

/** Rend l'invitation si ce code existe et sert encore ; null sinon. */
export async function findInvite(text: string): Promise<Invite | null> {
  const code = normalizeInviteCode(text);
  if (!code) return null;
  const snap = await getDoc(doc(db, INVITES_COLLECTION, code));
  const invite = inviteFromDoc(code, snap.data());
  return invite?.active ? invite : null;
}

/** Admin : tous les codes, en direct, les plus récents d'abord. */
export function watchInvites(onChange: (invites: Invite[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    collection(db, INVITES_COLLECTION),
    (snap) =>
      onChange(
        snap.docs
          .map((d) => inviteFromDoc(d.id, d.data()))
          .filter((invite): invite is Invite => invite !== null)
          .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0) || a.code.localeCompare(b.code)),
      ),
    onError,
  );
}

export async function createInvite(role: InviteRole, label: string): Promise<string> {
  const code = newInviteCode((n) => crypto.getRandomValues(new Uint8Array(n)));
  await setDoc(doc(db, INVITES_COLLECTION, code), {
    role,
    label: label.trim(),
    active: true,
    createdAt: Timestamp.now(),
  });
  return code;
}

export async function setInviteActive(code: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, INVITES_COLLECTION, code), { active });
}

export async function deleteInvite(code: string): Promise<void> {
  await deleteDoc(doc(db, INVITES_COLLECTION, code));
}

/** Lien à envoyer : il ouvre la création de compte, code déjà rempli. */
export function inviteLink(code: string): string {
  return new URL(`${import.meta.env.BASE_URL}connexion?code=${encodeURIComponent(code)}`, window.location.origin).href;
}
