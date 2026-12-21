/**
 * Publie les prix en euros que lit la boutique.
 * Le tableau de bord de l'admin convertit les AED saisis avec le taux du moment
 * et n'écrit que le résultat : aucun montant en AED n'est mis à la portée d'un client.
 */
import type { FxRate, ShopSettings } from './fx';
import type { ShippingRates } from './shipping';
import {
  AUDIENCES,
  buildStorefront,
  sameStorefront,
  type Audience,
  type PriceBook,
  type Storefront,
} from './storefront';

export interface PublishStore {
  load(): Promise<{
    fx: FxRate | null;
    settings: ShopSettings;
    book: PriceBook;
    /** Tarifs de livraison à publier avec les prix, marge comprise ; null sans grille. */
    shipping: ShippingRates | null;
    /** Ce qui est publié en ce moment. */
    published: Record<Audience, Storefront | null>;
  }>;
  save(audience: Audience, storefront: Storefront): Promise<void>;
}

/** Recalcule les listes de prix et n'écrit que celles qui ont changé. Rend les listes écrites. */
export async function publishStorefronts(store: PublishStore): Promise<Audience[]> {
  const { fx, settings, book, shipping, published } = await store.load();
  // Sans aucun taux connu, rien à publier : la boutique indique que les prix sont indisponibles.
  if (!fx) return [];
  const written: Audience[] = [];
  let failure: unknown = null;
  for (const audience of AUDIENCES) {
    const next = buildStorefront(audience, book, fx, settings, shipping);
    if (sameStorefront(published[audience], next)) continue;
    // Une liste refusée ne retient pas les autres : l'erreur n'est signalée qu'à la fin.
    try {
      await store.save(audience, next);
      written.push(audience);
    } catch (error) {
      failure ??= error;
    }
  }
  if (failure !== null) throw failure;
  return written;
}
