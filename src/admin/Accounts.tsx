import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useAuth, type Role } from '../data/auth';
import { db } from '../firebase';

interface Account {
  uid: string;
  email: string;
  name: string;
  role: Role;
}

const ROLE_LABELS: Record<Role, string> = {
  customer: 'Particulier',
  reseller: 'Revendeur',
  admin: 'Admin',
};

export function Accounts() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[] | null>(null);

  useEffect(
    () =>
      onSnapshot(collection(db, 'users'), (snap) =>
        setAccounts(
          snap.docs
            .map((d) => ({
              uid: d.id,
              email: String(d.data().email ?? ''),
              name: String(d.data().name ?? ''),
              role: (d.data().role in ROLE_LABELS ? d.data().role : 'customer') as Role,
            }))
            .sort((a, b) => a.email.localeCompare(b.email)),
        ),
      ),
    [],
  );

  return (
    <section aria-labelledby="comptes">
      <h2 id="comptes">Comptes</h2>
      <p className="muted">Un compte « Revendeur » voit les prix revendeur, la revente conseillée et sa marge.</p>
      <div className="table-wrap">
        <table className="accounts">
          <thead>
            <tr>
              <th scope="col">Compte</th>
              <th scope="col">Nom</th>
              <th scope="col">Rôle</th>
            </tr>
          </thead>
          <tbody>
            {accounts?.map((account) => (
              <tr key={account.uid}>
                <th scope="row">{account.email}</th>
                <td>{account.name}</td>
                <td>
                  <select
                    value={account.role}
                    aria-label={`Rôle de ${account.email}`}
                    disabled={account.uid === user?.uid}
                    onChange={(e) => void updateDoc(doc(db, 'users', account.uid), { role: e.target.value })}
                  >
                    {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
