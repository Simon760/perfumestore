import { ROLE_LABELS, type Role } from '@shared/roles';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { InviteError, useAuth } from '../data/auth';

/** Ce que voit chaque statut, dit simplement. */
const ROLE_NOTES: Record<Role, string> = {
  admin: 'Vous gérez la boutique : produits, prix, codes d’invitation et comptes.',
  wholesaler: 'Vous voyez vos tarifs grossiste, le prix revendeur et la revente conseillée.',
  reseller: 'Vous voyez vos tarifs revendeur, la revente conseillée et votre marge.',
  customer: 'Vous voyez nos prix, déjà remisés par rapport au prix boutique officiel.',
};

const INVITE_ERRORS: Record<InviteError['code'], string> = {
  'invite/invalid': "Ce code d'invitation n'est pas valide. Vérifiez-le auprès de la boutique.",
  'invite/same-role': 'Votre compte a déjà ce statut.',
  'invite/not-needed': "Votre compte n'a pas besoin de code.",
};

export default function Compte() {
  const { user, role, name, loading, redeemInvite, signOut } = useAuth();
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('code')?.trim() ?? '');
  const [error, setError] = useState('');
  const [granted, setGranted] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <p aria-busy="true">Chargement…</p>;
  if (!user) {
    const invited = params.get('code');
    return <Navigate to={invited ? `/connexion?code=${encodeURIComponent(invited)}` : '/connexion'} replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setGranted(null);
    try {
      setGranted(await redeemInvite(code));
      setCode('');
    } catch (err) {
      setError(
        err instanceof InviteError ? INVITE_ERRORS[err.code] : "Le code n'a pas pu être vérifié. Réessayez dans un instant.",
      );
    }
    setBusy(false);
  };

  return (
    <div className="account">
      <h1>Mon compte</h1>
      <dl className="account-card">
        {name && (
          <div>
            <dt>Nom ou boutique</dt>
            <dd>{name}</dd>
          </div>
        )}
        <div>
          <dt>Adresse e-mail</dt>
          <dd>{user.email}</dd>
        </div>
        <div>
          <dt>Statut</dt>
          <dd>
            <span className="tag" data-testid="account-role">
              {ROLE_LABELS[role]}
            </span>
          </dd>
        </div>
      </dl>
      <p className="muted">{ROLE_NOTES[role]}</p>

      {granted && (
        <p role="status" className="note ok" data-testid="invite-ok">
          Code accepté : votre compte est maintenant {ROLE_LABELS[granted].toLowerCase()}.{' '}
          <Link to="/">Voir vos tarifs</Link>
        </p>
      )}

      {(role === 'customer' || role === 'reseller') && (
        <form className="form" onSubmit={submit}>
          <label>
            Code d'invitation
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXXX-XXXXX"
              required
            />
            <span className="muted">
              {role === 'customer'
                ? 'Revendeur ou grossiste : saisissez le code reçu de la boutique.'
                : 'Vous avez reçu un code grossiste ? Saisissez-le ici.'}
            </span>
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            <button type="submit" disabled={busy}>
              Valider le code
            </button>
          </div>
        </form>
      )}

      <button type="button" className="link" onClick={() => void signOut()}>
        Déconnexion
      </button>
    </div>
  );
}
