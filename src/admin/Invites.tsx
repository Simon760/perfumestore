import { INVITE_ROLES, ROLE_LABELS, type Invite, type InviteRole } from '@shared/roles';
import { useEffect, useState, type FormEvent } from 'react';
import { createInvite, deleteInvite, inviteLink, setInviteActive, watchInvites } from '../data/invites';

/** Codes d'invitation : un code donne tout de suite le statut revendeur ou grossiste au compte qui le saisit. */
export function Invites({ uses }: { uses: Record<string, number> }) {
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [role, setRole] = useState<InviteRole>('reseller');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => watchInvites(setInvites, () => setLoadError(true)), []);

  // « Lien copié » ne reste affiché qu'un instant.
  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createInvite(role, label);
      setLabel('');
    } catch {
      setError("Le code n'a pas pu être créé. Réessayez.");
    }
    setBusy(false);
  };

  const copy = async (invite: Invite) => {
    const link = inviteLink(invite.code);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(invite.code);
    } catch {
      // Presse-papiers refusé : le lien est montré pour être copié à la main.
      window.prompt("Copiez ce lien d'invitation :", link);
    }
  };

  const act = async (action: () => Promise<void>) => {
    setError('');
    try {
      await action();
    } catch {
      setError("La modification n'a pas pu être enregistrée. Réessayez.");
    }
  };

  const remove = (invite: Invite) => {
    const used = uses[invite.code] ?? 0;
    const warning = used > 0 ? ` Les ${used} compte(s) déjà créés avec ce code gardent leur statut.` : '';
    if (window.confirm(`Supprimer le code ${invite.code} ?${warning}`)) void act(() => deleteInvite(invite.code));
  };

  return (
    <section aria-labelledby="codes">
      <h2 id="codes">Codes d'invitation</h2>
      <p className="muted">
        Donnez un code à un revendeur ou à un grossiste : il le saisit en créant son compte et voit ses tarifs tout
        de suite. Sans code, un compte est retail. Un code sert autant de fois que vous voulez, jusqu'à ce que vous
        le désactiviez.
      </p>

      <form className="invite-new" onSubmit={create} aria-label="Nouveau code d'invitation">
        <label>
          Statut donné
          <select value={role} onChange={(e) => setRole(e.target.value as InviteRole)}>
            {INVITE_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pour qui (facultatif)
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Boutique Lina" />
        </label>
        <button type="submit" disabled={busy}>
          Créer un code
        </button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {loadError && <p role="alert">Les codes n'ont pas pu être chargés.</p>}
      {invites?.length === 0 && <p>Aucun code pour le moment.</p>}

      {invites && invites.length > 0 && (
        <ul className="invites">
          {invites.map((invite) => {
            const used = uses[invite.code] ?? 0;
            return (
              <li key={invite.code} className={invite.active ? 'invite' : 'invite inactive'} data-testid="invite">
                <div className="invite-main">
                  <p className="invite-code" data-testid="invite-code">
                    {invite.code}
                  </p>
                  <p className="invite-meta">
                    <span className="tag">{ROLE_LABELS[invite.role]}</span>
                    {invite.label && <span>{invite.label}</span>}
                    <span className="muted" data-testid="invite-uses">
                      {used === 0 ? 'pas encore utilisé' : `${used} compte${used > 1 ? 's' : ''}`}
                    </span>
                    {!invite.active && <span className="hidden-badge">désactivé</span>}
                  </p>
                </div>
                <div className="actions">
                  {invite.active && (
                    <button type="button" className="secondary" onClick={() => void copy(invite)}>
                      {copied === invite.code ? 'Lien copié' : 'Copier le lien'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="link"
                    aria-label={`${invite.active ? 'Désactiver' : 'Réactiver'} le code ${invite.code}`}
                    onClick={() => void act(() => setInviteActive(invite.code, !invite.active))}
                  >
                    {invite.active ? 'Désactiver' : 'Réactiver'}
                  </button>
                  <button
                    type="button"
                    className="link danger"
                    aria-label={`Supprimer le code ${invite.code}`}
                    onClick={() => remove(invite)}
                  >
                    Supprimer
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
