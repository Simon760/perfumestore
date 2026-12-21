import { Navigate } from 'react-router-dom';
import { Accounts } from '../admin/Accounts';
import { ProductsAdmin } from '../admin/ProductsAdmin';
import { RateBar } from '../admin/RateBar';
import { SettingsForm } from '../admin/SettingsForm';
import { ShippingAdmin } from '../admin/ShippingAdmin';
import { useAuth } from '../data/auth';
import { AdminPricingProvider } from '../data/pricing';

export default function Admin() {
  const { user, role, loading } = useAuth();
  if (loading) return <p aria-busy="true">Chargement…</p>;
  if (!user) return <Navigate to="/connexion" replace />;
  if (role !== 'admin') return <p role="alert">Cette page est réservée à l'administrateur.</p>;
  return (
    <AdminPricingProvider>
      <div className="admin">
        <RateBar />
        <h1>Tableau de bord</h1>
        <ProductsAdmin />
        <ShippingAdmin />
        <SettingsForm />
        <Accounts />
      </div>
    </AdminPricingProvider>
  );
}
