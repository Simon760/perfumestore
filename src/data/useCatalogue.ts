import { useEffect, useState } from 'react';
import { loadCatalogue, type Product } from './products';

export interface Catalogue {
  products: Product[] | null;
  failed: boolean;
}

/** Fiches produits visibles, chargées une fois. Les prix viennent de `useStorefront`. */
export function useCatalogue(): Catalogue {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadCatalogue().then(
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
  }, []);

  return { products, failed };
}
