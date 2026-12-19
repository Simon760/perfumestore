/**
 * Publie les prix en euros que lit la boutique.
 * Le serveur convertit les AED saisis par l'admin avec le taux du moment et
 * n'écrit que le résultat : aucun montant en AED n'est mis à la portée d'un client.
 */
import type { FxRate, ShopSettings } from '../../shared/fx';
import {
  AUDIENCES,
  buildStorefront,
  sameStorefront,
  type Audience,
  type PriceBook,
  type Storefront,
} from '../../shared/storefront';

export interface PublishStore {
  load(): Promise<{
    fx: FxRate | null;
    settings: ShopSettings;
    book: PriceBook;
    /** Ce qui est publié en ce moment. */
    published: Record<Audience, Storefront | null>;
  }>;
  save(audience: Audience, storefront: Storefront): Promise<void>;
}

/** Recalcule les listes de prix et n'écrit que celles qui ont changé. Rend les listes écrites. */
export async function publishStorefronts(store: PublishStore): Promise<Audience[]> {
  const { fx, settings, book, published } = await store.load();
  // Sans aucun taux connu, rien à publier : la boutique indique que les prix sont indisponibles.
  if (!fx) return [];
  const written: Audience[] = [];
  for (const audience of AUDIENCES) {
    const next = buildStorefront(audience, book, fx, settings);
    if (sameStorefront(published[audience], next)) continue;
    await store.save(audience, next);
    written.push(audience);
  }
  return written;
}
