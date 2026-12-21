/**
 * Ce que la boutique lit : les prix en euros, déjà convertis par le tableau de
 * bord de l'admin. Les montants saisis en AED restent dans `private/prices`, que
 * seul l'admin peut lire : ils ne partent jamais vers le navigateur d'un client.
 */
import { FX_SOURCE_LABELS, appliedRate, type FxRate, type ShopSettings } from './fx';
import { aedToEur } from './pricing';
import { shippingRatesFromDoc, shippingRatesToDoc, type ShippingRates } from './shipping';

/** Prix saisis par l'admin, tous produits réunis dans un seul document. */
export const PRICE_BOOK_PATH = 'private/prices';
/** Champ du document qui porte les prix, par identifiant de produit. */
export const PRICE_BOOK_FIELD = 'byProduct';

export const STOREFRONT_PATHS = {
  /** Prix de revente conseillé, celui du client final : lisible par tous. */
  public: 'storefront/public',
  /** Prix revendeur et revente conseillée : lisible par les revendeurs. */
  reseller: 'storefront/reseller',
  /** Prix grossiste, avec le prix revendeur et la revente conseillée : lisible par les grossistes. */
  wholesaler: 'storefront/wholesaler',
} as const;

export type Audience = keyof typeof STOREFRONT_PATHS;
export const AUDIENCES = Object.keys(STOREFRONT_PATHS) as Audience[];

export interface PriceEntry {
  /** Copie du réglage « visible sur le site » du produit. */
  active: boolean;
  supplierAed: number | null;
  /** Prix grossiste, facultatif : sans lui, un grossiste paie le prix revendeur. */
  wholesalerAed: number | null;
  resellerAed: number | null;
  /**
   * Prix de revente conseillé : celui que paie le client final sur le site, et
   * celui auquel revendeurs et grossistes sont invités à revendre.
   */
  individualAed: number | null;
}

export type PriceBook = Record<string, PriceEntry>;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function millis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis(): number }).toMillis();
  }
  return null;
}

export function priceBookFromDoc(data: unknown): PriceBook {
  const raw = (data as Record<string, unknown> | undefined)?.[PRICE_BOOK_FIELD];
  const book: PriceBook = {};
  if (!raw || typeof raw !== 'object') return book;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as Record<string, unknown>;
    book[id] = {
      active: v.active !== false,
      supplierAed: num(v.supplierAed),
      wholesalerAed: num(v.wholesalerAed),
      resellerAed: num(v.resellerAed),
      individualAed: num(v.individualAed),
    };
  }
  return book;
}

export interface StorefrontPrice {
  /** Prix du client en euros entiers. */
  priceEur: number;
  /**
   * Prix de revente conseillé en euros entiers : le prix de la liste publique.
   * Toujours null dans la liste publique elle-même, où c'est `priceEur`.
   */
  resaleEur: number | null;
  /**
   * Prix revendeur en euros entiers, pour un grossiste qui a son propre prix :
   * c'est à ce prix qu'il revend à ses revendeurs. Null partout ailleurs.
   */
  resellerEur: number | null;
}

export interface Storefront {
  /** Taux EUR/AED utilisé pour ces prix, marge de sécurité comprise. */
  rate: number;
  /** Horodatage de ce taux. */
  asOfMs: number;
  sourceLabel: string;
  whatsappNumber: string;
  prices: Record<string, StorefrontPrice>;
  /** Tarifs de livraison, marge comprise ; null tant que l'admin n'a pas saisi de grille. */
  shipping: ShippingRates | null;
}

/** Calcule la liste de prix en euros d'un public. Seuls les produits visibles et chiffrables y figurent. */
export function buildStorefront(
  audience: Audience,
  book: PriceBook,
  fx: FxRate,
  settings: ShopSettings,
  shipping: ShippingRates | null = null,
): Storefront {
  const rate = appliedRate(fx.rate, settings.marginPct);
  const prices: Storefront['prices'] = {};
  for (const [id, entry] of Object.entries(book)) {
    if (!entry.active) continue;
    const convert = (aed: number | null) => (aed === null ? null : aedToEur(aed, rate));
    // Le prix de revente conseillé est le prix public : même montant en AED, même taux, même arrondi.
    const resaleEur = convert(entry.individualAed);
    if (audience === 'public') {
      if (resaleEur !== null) prices[id] = { priceEur: resaleEur, resaleEur: null, resellerEur: null };
      continue;
    }
    const resellerEur = convert(entry.resellerAed);
    if (audience === 'reseller') {
      if (resellerEur !== null) prices[id] = { priceEur: resellerEur, resaleEur, resellerEur: null };
      continue;
    }
    // Grossiste : son prix s'il en a un, sinon le prix revendeur.
    const ownEur = convert(entry.wholesalerAed);
    const priceEur = ownEur ?? resellerEur;
    if (priceEur === null) continue;
    prices[id] = { priceEur, resaleEur, resellerEur: ownEur === null ? null : resellerEur };
  }
  return {
    rate,
    asOfMs: fx.asOfMs,
    sourceLabel: FX_SOURCE_LABELS[fx.source],
    whatsappNumber: settings.whatsappNumber,
    prices,
    shipping,
  };
}

/** Lit un document `storefront/…` ; null s'il est absent ou inutilisable. */
export function storefrontFromDoc(data: unknown): Storefront | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const rate = num(d.rate);
  const asOfMs = millis(d.asOf);
  if (rate === null || rate <= 0 || asOfMs === null) return null;
  const prices: Storefront['prices'] = {};
  if (d.prices && typeof d.prices === 'object') {
    for (const [id, value] of Object.entries(d.prices as Record<string, unknown>)) {
      const v = (value ?? {}) as Record<string, unknown>;
      const priceEur = num(v.priceEur);
      if (priceEur === null) continue;
      prices[id] = { priceEur, resaleEur: num(v.resaleEur), resellerEur: num(v.resellerEur) };
    }
  }
  return {
    rate,
    asOfMs,
    sourceLabel: typeof d.sourceLabel === 'string' ? d.sourceLabel : '',
    whatsappNumber: typeof d.whatsappNumber === 'string' ? d.whatsappNumber : '',
    prices,
    shipping: shippingRatesFromDoc(d.shipping),
  };
}

/** Champs à écrire dans `storefront/…`. `ts` fabrique un Timestamp du SDK utilisé. */
export function storefrontToDoc(storefront: Storefront, ts: (ms: number) => unknown): Record<string, unknown> {
  return {
    rate: storefront.rate,
    asOf: ts(storefront.asOfMs),
    sourceLabel: storefront.sourceLabel,
    whatsappNumber: storefront.whatsappNumber,
    ...(storefront.shipping ? { shipping: shippingRatesToDoc(storefront.shipping) } : {}),
    // Revente conseillée et prix revendeur ne sont écrits que là où ils existent : rien dans la liste publique.
    prices: Object.fromEntries(
      Object.entries(storefront.prices).map(([id, p]) => [
        id,
        {
          priceEur: p.priceEur,
          ...(p.resaleEur === null ? {} : { resaleEur: p.resaleEur }),
          ...(p.resellerEur === null ? {} : { resellerEur: p.resellerEur }),
        },
      ]),
    ),
  };
}

export function sameStorefront(a: Storefront | null, b: Storefront | null): boolean {
  if (a === null || b === null) return a === b;
  const canon = (s: Storefront) =>
    JSON.stringify([
      s.rate,
      s.asOfMs,
      s.sourceLabel,
      s.whatsappNumber,
      Object.keys(s.prices)
        .sort()
        .map((id) => [id, s.prices[id].priceEur, s.prices[id].resaleEur, s.prices[id].resellerEur]),
      s.shipping && shippingRatesToDoc(s.shipping),
    ]);
  return canon(a) === canon(b);
}
