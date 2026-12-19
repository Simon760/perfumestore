import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import { loadCatalogue, type Product } from './products';

export interface Catalogue {
  products: Product[] | null;
  failed: boolean;
  /** Vrai pour un revendeur (ou l'admin) : ses prix sont les prix revendeur. */
  isReseller: boolean;
}

export function useCatalogue(): Catalogue {
  const { role, loading } = useAuth();
  const isReseller = role === 'reseller' || role === 'admin';
  const [products, setProducts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    loadCatalogue(isReseller).then(
      (list) => {
        if (cancelled) return;
        setProducts(list);
        setFailed(false);
      },
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [loading, isReseller]);

  return { products, failed, isReseller };
}

/** Prix en AED que paie ce client : revendeur s'il en a un, sinon particulier. */
export function clientUnitAed(product: Product, isReseller: boolean): number {
  return isReseller && product.priceResellerAed !== null ? product.priceResellerAed : product.priceIndividualAed;
}
