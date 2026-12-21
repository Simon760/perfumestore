import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ROLE_LABELS, roleFrom, type Role } from '@shared/roles';
import { useAuth } from '../data/auth';
import { db } from '../firebase';
import { Invites } from './Invites';

interface Account {
  uid: string;
  email: string;
  name: string;
  role: Role;
  /** Code d'invitation saisi par ce compte, s'il y en a un. */
  invite: string | null;
}

/** Statuts que l'admin peut donner. Il n'y a qu'un admin : ce statut ne se donne pas ici. */
const ASSIGNABLE: Role[] = ['customer', 'reseller', 'wholesaler'];

export function Accounts() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState('');

  useEffect(
    () =>
      onSnapshot(collection(db, 'users'), (snap) =>
        setAccounts(
          snap.docs
            .map((d) => ({
              uid: d.id,
              email: String(d.data().email ?? ''),
              name: String(d.data().name ?? ''),
              role: roleFrom(d.data().role),
              invite: typeof d.data().invite === 'string' ? (d.data().invite as string) : null,
            }))
            .sort((a, b) => a.email.localeCompare(b.email)),
        ),
      ),
    [],
  );

  // Nombre de comptes créés avec chaque code.
  const uses = useMemo(() => {
    const count: Record<string, number> = {};
    for (const account of accounts ?? []) {
      if (account.invite) count[account.invite] = (count[account.invite] ?? 0) + 1;
    }
    return count;
  }, [accounts]);

  const setRole = async (account: Account, role: Role) => {
    setError('');
    try {
      await updateDoc(doc(db, 'users', account.uid), { role });
    } catch {
      setError(`Le statut de ${account.email} n'a pas pu être changé. Réessayez.`);
    }
  };

  return (
    <>
      <Invites uses={uses} />
      <section aria-labelledby="comptes">
        <h2 id="comptes">Comptes</h2>
        <p className="muted">
          Chaque statut voit ses propres prix : retail, revendeur ou grossiste. Vous pouvez changer le statut d'un
          compte à la main ; vous restez le seul admin.
        </p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="table-wrap">
          <table className="accounts">
            <thead>
              <tr>
                <th scope="col">Compte</th>
                <th scope="col">Nom</th>
                <th scope="col">Statut</th>
              </tr>
            </thead>
            <tbody>
              {accounts?.map((account) => (
                <tr key={account.uid} data-testid="account">
                  <th scope="row">{account.email}</th>
                  <td>
                    {account.name}
                    {account.invite && (
                      <span className="muted account-invite" data-testid="account-invite">
                        code {account.invite}
                      </span>
                    )}
                  </td>
                  <td>
                    {account.role === 'admin' ? (
                      <span className="tag">{ROLE_LABELS.admin}</span>
                    ) : (
                      <select
                        value={account.role}
                        aria-label={`Statut de ${account.email}`}
                        disabled={account.uid === user?.uid}
                        onChange={(e) => void setRole(account, e.target.value as Role)}
                      >
                        {ASSIGNABLE.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
