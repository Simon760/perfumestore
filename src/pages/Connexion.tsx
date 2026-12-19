import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../data/auth';

const ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'Adresse ou mot de passe incorrect.',
  'auth/wrong-password': 'Adresse ou mot de passe incorrect.',
  'auth/user-not-found': 'Adresse ou mot de passe incorrect.',
  'auth/email-already-in-use': 'Un compte existe déjà avec cette adresse.',
  'auth/weak-password': 'Le mot de passe doit compter au moins 6 caractères.',
  'auth/invalid-email': "Cette adresse e-mail n'est pas valide.",
};

export default function Connexion() {
  const { user, loading, signIn, signUp } = useAuth();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (creating) await signUp(email.trim(), password, name.trim());
      else await signIn(email.trim(), password);
    } catch (err) {
      setError(ERRORS[(err as { code?: string }).code ?? ''] ?? 'Connexion impossible. Réessayez dans un instant.');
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
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>
        {creating ? 'Créer mon compte' : 'Me connecter'}
      </button>
      <button type="button" className="link" onClick={() => setCreating(!creating)}>
        {creating ? "J'ai déjà un compte" : 'Créer un compte'}
      </button>
      {creating && (
        <p className="muted">Les tarifs revendeur s'affichent une fois votre compte validé par la boutique.</p>
      )}
    </form>
  );
}
