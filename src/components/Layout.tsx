import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../data/auth';
import { useCart } from '../data/cart';

export function Layout({ children }: { children: ReactNode }) {
  const { user, role, signOut } = useAuth();
  const { count } = useCart();
  return (
    <>
      <header className="site-header">
        <Link to="/" className="brand">
          Perfume Store
        </Link>
        <nav aria-label="Navigation principale">
          <NavLink to="/" end>
            Catalogue
          </NavLink>
          <NavLink to="/panier">
            Panier{count > 0 && <span className="badge" aria-label={`${count} articles`}>{count}</span>}
          </NavLink>
          {role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          {user ? (
            <button type="button" className="link" onClick={() => void signOut()}>
              Déconnexion
            </button>
          ) : (
            <NavLink to="/connexion">Connexion</NavLink>
          )}
        </nav>
      </header>
      <main>{children}</main>
    </>
  );
}
