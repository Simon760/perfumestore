import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { InviteError, useAuth } from '../data/auth';
import { hasPendingDrop } from '../data/drop';

const ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'Adresse ou mot de passe incorrect.',
  'auth/wrong-password': 'Adresse ou mot de passe incorrect.',
  'auth/user-not-found': 'Adresse ou mot de passe incorrect.',
  'auth/email-already-in-use': 'Un compte existe déjà avec cette adresse.',
  'auth/weak-password': 'Le mot de passe doit compter au moins 6 caractères.',
  'auth/invalid-email': "Cette adresse e-mail n'est pas valide.",
  'invite/invalid': "Ce code d'invitation n'est pas valide. Vérifiez-le auprès de la boutique.",
};

export default function Connexion() {
  const { user, role, loading, signIn, signUp } = useAuth();
  const [params] = useSearchParams();
  // Un lien d'invitation ouvre directement la création de compte, code déjà rempli.
  const invited = params.get('code')?.trim() ?? '';
  const [creating, setCreating] = useState(invited !== '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState(invited);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const createdHere = useRef(false);

  if (!loading && user) {
    // Un compte qui existait déjà et arrive par un lien d'invitation saisit son code sur la page du compte.
    // Un compte créé ici a déjà reçu son statut.
    const applyCode = invited !== '' && !createdHere.current;
    // Un lien d'import ouvert sans être connecté reprend sa route vers l'administration.
    const home = role === 'admin' && hasPendingDrop() ? '/admin' : '/';
    return <Navigate to={applyCode ? `/compte?code=${encodeURIComponent(invited)}` : home} replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (creating) {
        createdHere.current = true;
        await signUp(email.trim(), password, name.trim(), code);
      } else await signIn(email.trim(), password);
    } catch (err) {
      const key = err instanceof InviteError ? err.code : ((err as { code?: string }).code ?? '');
      setError(ERRORS[key] ?? 'Connexion impossible. Réessayez dans un instant.');
      createdHere.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="form narrow" onSubmit={submit}>
      <h1>{creating ? 'Créer un compte' : 'Connexion'}</h1>
      {creating && (
        <label>
          Nom ou boutique
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" required />
        </label>
      )}
      <label>
        Adresse e-mail
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <label>
        Mot de passe
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={creating ? 'new-password' : 'current-password'}
          minLength={6}
          required
        />
      </label>
      {creating && (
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
            aria-describedby="code-help"
          />
          <span className="muted" id="code-help">
            Revendeur ou grossiste : saisissez le code reçu de la boutique, vos tarifs s'affichent tout de suite. Sans
            code, laissez vide.
          </span>
        </label>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>
        {creating ? 'Créer mon compte' : 'Me connecter'}
      </button>
      <button type="button" className="link" onClick={() => setCreating(!creating)}>
        {creating ? "J'ai déjà un compte" : 'Créer un compte'}
      </button>
      {!creating && invited && (
        <p className="muted">Connectez-vous : votre code d'invitation vous sera redemandé juste après.</p>
      )}
    </form>
  );
}
