import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './data/auth';
import { CartProvider } from './data/cart';
import { PricingProvider } from './data/pricing';
import Catalogue from './pages/Catalogue';
import Connexion from './pages/Connexion';
import Panier from './pages/Panier';

const Admin = lazy(() => import('./pages/Admin'));

function Shell() {
  // L'admin suit le taux en direct ; la boutique le relit toutes les 60 secondes.
  const live = useLocation().pathname.startsWith('/admin');
  return (
    <PricingProvider live={live}>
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
    </PricingProvider>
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
