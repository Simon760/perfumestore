import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './data/auth';
import { CartProvider } from './data/cart';
import { StorefrontProvider } from './data/storefront';
import Catalogue from './pages/Catalogue';
import Compte from './pages/Compte';
import Connexion from './pages/Connexion';
import Panier from './pages/Panier';

const Admin = lazy(() => import('./pages/Admin'));

function Shell() {
  // La boutique relit ses prix toutes les 60 secondes ; l'admin a ses propres données, en direct.
  const inAdmin = useLocation().pathname.startsWith('/admin');
  return (
    <StorefrontProvider paused={inAdmin}>
      <Layout>
        <Suspense fallback={<p aria-busy="true">Chargement…</p>}>
          <Routes>
            <Route path="/" element={<Catalogue />} />
            <Route path="/panier" element={<Panier />} />
            <Route path="/connexion" element={<Connexion />} />
            <Route path="/compte" element={<Compte />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="*" element={<p>Page introuvable.</p>} />
          </Routes>
        </Suspense>
      </Layout>
    </StorefrontProvider>
  );
}

// Adresse du site : « / » sur un domaine à soi, « /perfumestore/ » sur GitHub Pages.
// Vite la fixe à la construction (option --base) ; le routeur en retire la barre finale.
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || undefined;

export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <AuthProvider>
        <CartProvider>
          <Shell />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
