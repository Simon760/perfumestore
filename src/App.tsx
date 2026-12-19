import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './data/auth';
import { CartProvider } from './data/cart';
import { StorefrontProvider } from './data/storefront';
import Catalogue from './pages/Catalogue';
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
            <Route path="/admin" element={<Admin />} />
            <Route path="*" element={<p>Page introuvable.</p>} />
          </Routes>
        </Suspense>
      </Layout>
    </StorefrontProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Shell />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
